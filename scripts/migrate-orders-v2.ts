import { mongo } from 'mongoose';

type Document = Record<string, unknown>;

const applyChanges = process.argv.includes('--apply');
const uri = process.env.MONGODB_URI;

if (!uri) throw new Error('MONGODB_URI is required');

const client = new mongo.MongoClient(uri);

function isRecord(value: unknown): value is Document {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function identifierString(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (value instanceof mongo.ObjectId) return value.toHexString();
  return undefined;
}

async function findProduct(
  products: mongo.Collection<Document>,
  productId: unknown,
): Promise<Document | null> {
  if (productId instanceof mongo.ObjectId)
    return products.findOne({ _id: productId });
  if (typeof productId !== 'string') return null;
  if (mongo.ObjectId.isValid(productId)) {
    const byObjectId = await products.findOne({
      _id: new mongo.ObjectId(productId),
    });
    if (byObjectId) return byObjectId;
  }
  return products.findOne({ productId });
}

async function backfillItems(
  order: Document,
  products: mongo.Collection,
): Promise<{ items?: Document[]; unresolved: number }> {
  if (!Array.isArray(order.items)) return { unresolved: 1 };
  let unresolved = 0;
  let changed = false;
  const items: Document[] = [];

  const sourceItems = order.items as unknown[];
  for (const item of sourceItems) {
    if (!isRecord(item)) {
      unresolved++;
      continue;
    }
    if (isRecord(item.variantSnapshot)) {
      const canonicalItem = {
        variantSnapshot: item.variantSnapshot,
        quantity: item.quantity,
        subtotal: item.subtotal,
      };
      items.push(canonicalItem);
      if (
        Object.keys(item).some(
          (key) => !['variantSnapshot', 'quantity', 'subtotal'].includes(key),
        )
      )
        changed = true;
      continue;
    }

    const product = await findProduct(products, item.productId);
    const variants = Array.isArray(product?.variants)
      ? (product.variants as unknown[]).filter(isRecord)
      : [];
    const variant =
      variants.find(
        (candidate: Document) =>
          typeof item.variantId === 'string' &&
          candidate.sku === item.variantId,
      ) ?? (variants.length === 1 ? variants[0] : undefined);
    const sku =
      variant?.sku ??
      item.variantId ??
      product?.productId ??
      identifierString(item.productId);
    const name = item.name ?? variant?.name ?? product?.name;
    const price = item.unitPrice ?? variant?.price ?? product?.pricing;

    if (
      typeof sku !== 'string' ||
      sku.length === 0 ||
      typeof name !== 'string' ||
      name.length === 0 ||
      typeof price !== 'number' ||
      !Number.isFinite(price) ||
      price < 0
    ) {
      unresolved++;
      items.push(item);
      continue;
    }

    const images = Array.isArray(product?.images)
      ? (product.images as unknown[]).filter(isRecord)
      : [];
    const imageUrl = item.imageUrl ?? variant?.imageUrl ?? images[0]?.url;
    items.push({
      variantSnapshot: {
        sku,
        name,
        price,
        attributes: isRecord(item.attributes)
          ? item.attributes
          : isRecord(variant?.attributes)
            ? variant.attributes
            : {},
        ...(typeof imageUrl === 'string' ? { imageUrl } : {}),
      },
      quantity: item.quantity,
      subtotal: item.subtotal,
    });
    changed = true;
  }

  return { ...(changed && unresolved === 0 ? { items } : {}), unresolved };
}

function paymentBackfill(order: Document): {
  values: Document;
  unresolvedPartialCod: boolean;
} {
  const paymentValue = order.payment;
  if (!isRecord(paymentValue))
    return { values: {}, unresolvedPartialCod: false };
  const values: Document = {};
  const payment = paymentValue;
  const pricing = isRecord(order.pricing) ? order.pricing : undefined;
  const grandTotal = pricing?.grandTotal;

  if (payment.merchantOrderId === undefined)
    values['payment.merchantOrderId'] =
      order.orderNumber ?? `LEGACY-${identifierString(order._id) ?? 'UNKNOWN'}`;

  if (
    payment.status === 'paid' &&
    payment.paidAt === undefined &&
    (order.updatedAt || order.createdAt)
  )
    values['payment.paidAt'] = order.updatedAt ?? order.createdAt;

  if (typeof grandTotal !== 'number')
    return { values, unresolvedPartialCod: false };

  if (payment.method === 'cod') {
    if (payment.onlineAmount === undefined) values['payment.onlineAmount'] = 0;
    if (payment.codAmount === undefined)
      values['payment.codAmount'] = grandTotal;
  } else if (payment.method === 'online' || payment.method === 'upi') {
    if (payment.onlineAmount === undefined)
      values['payment.onlineAmount'] = grandTotal;
    if (payment.codAmount === undefined) values['payment.codAmount'] = 0;
  } else if (
    payment.method === 'partial_cod' &&
    (payment.onlineAmount === undefined || payment.codAmount === undefined)
  ) {
    return { values, unresolvedPartialCod: true };
  }

  return { values, unresolvedPartialCod: false };
}

async function createIndexes(orders: mongo.Collection<Document>) {
  await orders.createIndex({ orderNumber: 1 }, { unique: true });
  await orders.createIndex({ createdAt: -1 });
  await orders.createIndex({ 'customer.guestPhone': 1 });
  await orders.createIndex({ 'customer.guestEmail': 1 }, { sparse: true });
  await orders.createIndex({ status: 1, createdAt: -1 });
  await orders.createIndex({ 'payment.status': 1, createdAt: -1 });
  await orders.createIndex({ 'payment.method': 1, createdAt: -1 });
}

async function migrate() {
  await client.connect();
  const database = client.db();
  const orders = database.collection<Document>('orders');
  const products = database.collection<Document>('products');

  const duplicateOrderNumbers = await orders
    .aggregate([
      { $group: { _id: '$orderNumber', count: { $sum: 1 } } },
      { $match: { _id: { $ne: null }, count: { $gt: 1 } } },
      { $limit: 20 },
    ])
    .toArray();
  if (duplicateOrderNumbers.length > 0)
    throw new Error(
      `Duplicate order numbers must be resolved first: ${duplicateOrderNumbers
        .map(({ _id, count }) => `${String(_id)} (${String(count)})`)
        .join(', ')}`,
    );

  const cursor = orders.find({
    $or: [
      { items: { $elemMatch: { variantSnapshot: { $exists: false } } } },
      { 'items.productId': { $exists: true } },
      { 'items.variantId': { $exists: true } },
      { 'items.unitPrice': { $exists: true } },
      { 'items.slug': { $exists: true } },
      { 'payment.onlineAmount': { $exists: false } },
      { 'payment.codAmount': { $exists: false } },
      { 'payment.merchantOrderId': { $exists: false } },
      { 'payment.status': 'paid', 'payment.paidAt': { $exists: false } },
    ],
  });

  let scanned = 0;
  let eligible = 0;
  let updated = 0;
  let unresolvedItems = 0;
  let unresolvedPartialCod = 0;

  for await (const order of cursor) {
    scanned++;
    const itemBackfill = await backfillItems(order, products);
    const payment = paymentBackfill(order);
    unresolvedItems += itemBackfill.unresolved;
    if (payment.unresolvedPartialCod) unresolvedPartialCod++;
    const values = {
      ...(itemBackfill.items ? { items: itemBackfill.items } : {}),
      ...payment.values,
    };
    if (Object.keys(values).length === 0) continue;
    eligible++;
    if (applyChanges) {
      const result = await orders.updateOne(
        { _id: order._id },
        { $set: values },
      );
      updated += result.modifiedCount;
    }
  }

  if (applyChanges) await createIndexes(orders);

  console.log(
    JSON.stringify(
      {
        mode: applyChanges ? 'apply' : 'dry-run',
        scanned,
        eligible,
        updated,
        unresolvedItems,
        unresolvedPartialCod,
        preserved: ['orderNumber', 'transactionId', 'timeline'],
      },
      null,
      2,
    ),
  );
}

migrate()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await client.close();
  });
