import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateManualOrderDto } from './create-manual-order.dto';

const address = {
  fullName: 'Jane Doe',
  phone: '9876543210',
  addressLine1: '1 Main Road',
  city: 'Jaipur',
  state: 'Rajasthan',
  postalCode: '302001',
  country: 'India',
};
const validOrder = () => ({
  customer: { customerName: 'Jane Doe', guestPhone: '9876543210' },
  items: [
    {
      productId: '507f1f77bcf86cd799439011',
      name: 'Vase',
      quantity: 2,
      unitPrice: 100,
      subtotal: 200,
    },
  ],
  pricing: { subtotal: 200, grandTotal: 200 },
  shipping: address,
  billing: address,
  payment: { method: 'cod', status: 'pending' },
});

describe('CreateManualOrderDto', () => {
  it('validates nested input and applies defaults', async () => {
    const dto = plainToInstance(CreateManualOrderDto, validOrder());
    await expect(
      validate(dto, { whitelist: true, forbidNonWhitelisted: true }),
    ).resolves.toHaveLength(0);
    expect(dto.status).toBe('pending');
    expect(dto.pricing).toMatchObject({
      discount: 0,
      shippingFee: 0,
      currency: 'INR',
    });
  });

  it('accepts the target snapshot, discount, and expanded payment shape', async () => {
    const input = validOrder();
    input.items = [
      {
        variantSnapshot: {
          sku: 'HHK-VASE-01',
          name: 'Blue Vase',
          price: 100,
          attributes: { color: 'Blue' },
          imageUrl: 'https://example.com/vase.jpg',
        },
        quantity: 2,
        subtotal: 200,
      } as never,
    ];
    const dto = plainToInstance(CreateManualOrderDto, {
      ...input,
      appliedDiscount: {
        discountId: 'DISC-0001',
        title: 'Ten percent',
        discountMode: 'FLAT',
        discountType: 'PERCENTAGE',
        value: 10,
      },
      payment: {
        method: 'partial_cod',
        status: 'paid',
        onlineAmount: 100,
        codAmount: 100,
        merchantOrderId: 'merchant-1',
        paidAt: '2026-09-08T12:00:00.000Z',
        transactionId: 'txn-1',
      },
    });
    await expect(
      validate(dto, { whitelist: true, forbidNonWhitelisted: true }),
    ).resolves.toHaveLength(0);
  });

  it.each([
    { payment: { method: 'invalid', status: 'pending' } },
    { payment: { method: 'cod', status: 'invalid' } },
    {
      payment: {
        method: 'online',
        status: 'paid',
        paidAt: 'not-a-date',
      },
    },
    {
      payment: { method: 'partial_cod', status: 'pending', codAmount: -1 },
    },
    { status: 'invalid' },
    { customer: { guestPhone: '9876543210' } },
    { customer: { customerName: '   ', guestPhone: '9876543210' } },
    {
      customer: {
        customerName: 'Jane',
        guestPhone: '9876543210',
        guestEmail: 'invalid',
      },
    },
    { shipping: { ...address, email: 'invalid' } },
    { billing: { ...address, email: 'invalid' } },
    { items: [{ ...validOrder().items[0], unitPrice: -1 }] },
    { items: [{ ...validOrder().items[0], quantity: 0 }] },
    { items: [{ ...validOrder().items[0], productId: 'invalid' }] },
    {
      items: [
        {
          variantSnapshot: { name: 'Missing SKU', price: 10, attributes: {} },
          quantity: 1,
          subtotal: 10,
        },
      ],
    },
    { items: [] },
    { pricing: { subtotal: 200, grandTotal: -1 } },
    { pricing: { subtotal: 200, grandTotal: 200, currency: 'USD' } },
    { pricing: { subtotal: 200, grandTotal: 200, discount: null } },
    {
      appliedDiscount: {
        discountId: 'DISC-1',
        title: 'Invalid',
        discountMode: 'FLAT',
        discountType: 'PERCENTAGE',
        value: 101,
      },
    },
    { customer: null },
    { metadata: { source: 'online' } },
  ])('rejects invalid input %j', async (changes) => {
    const dto = plainToInstance(CreateManualOrderDto, {
      ...validOrder(),
      ...changes,
    });
    await expect(
      validate(dto, { whitelist: true, forbidNonWhitelisted: true }),
    ).resolves.not.toHaveLength(0);
  });
});
