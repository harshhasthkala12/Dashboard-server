# Order document v2 migration

The application can read legacy orders during the transition. New manual orders
are written only in the v2 snapshot shape. Historical order numbers,
transaction IDs, timelines, and timestamps are preserved.

## Deployment order

1. Take a database snapshot or backup of the `orders` collection.
2. Run the migration in dry-run mode:

   ```powershell
   npx ts-node scripts/migrate-orders-v2.ts
   ```

3. Resolve every reported duplicate order number before continuing. The
   migration intentionally never changes an order number.
4. Review `unresolvedItems` and `unresolvedPartialCod` in the report.
   - An unresolved item needs a manual SKU/name/price decision because neither
     its legacy snapshot nor the current product contains enough information.
   - An unresolved partial-COD order needs its historical online/COD split;
     the script will not guess it.
5. Apply the migration:

   ```powershell
   npx ts-node scripts/migrate-orders-v2.ts --apply
   ```

6. Run the dry-run again. Investigate any remaining records, then deploy the
   application.

## Backfills

- Replaces legacy item fields with `variantSnapshot`, `quantity`, and
  `subtotal` when every item in the order can be reconstructed.
- Uses the purchased `unitPrice` before any current catalog price so historical
  price is not changed.
- Uses a matching product variant for missing SKU, attributes, or image data
  where possible.
- Sets missing COD/online amounts deterministically from `pricing.grandTotal`.
- Leaves incomplete partial-COD splits unchanged and reports them.
- Sets missing `merchantOrderId` to the existing `orderNumber`.
- Sets a missing `paidAt` on an already-paid legacy payment from the order's
  last known `updatedAt` (or `createdAt`).
- Does not add an `appliedDiscount` when the historical source is unknown.
- Does not replace `transactionId`, `timeline`, `orderNumber`, `createdAt`, or
  `updatedAt`.

## Index rollout

After applying document changes, the script creates the same idempotent index
set used by `OrdersService`: unique order number, created time, customer phone,
customer email, and status/payment fields paired with created time where useful
for filtered admin lists. The duplicate-number preflight runs before any write.

## Rollback

The application-level rollout can be reverted because the previous service can
still read the shared top-level fields. The item rewrite intentionally removes
mutable legacy fields, so a full data rollback requires restoring the database
snapshot taken in step 1. Do not treat current product data as a reversible
source for historical snapshots.
