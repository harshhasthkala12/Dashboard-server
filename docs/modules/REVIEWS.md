# Reviews

Dashboard and E-commerce use the same MongoDB `reviews` collection. Review documents use `product_id`, `customer_id` when associated with a registered customer, `customer_name`, `rating`, `comment`, image URL strings in `images`, private `image_paths`, `status` (`pending`, `approved`, `rejected`), and timestamps. Product documents use scalar `rating` and an array of review IDs in `review_id`.

The Dashboard admin list includes every moderation status and supports pagination, customer-name search, and product filtering. Admin JWT authentication is required for the list, create, edit, delete, and approve/reject actions. The status action is `PATCH /reviews/:reviewId/status` with `{ "status": "approved" | "rejected" }`. Public product listings include approved reviews only.

Each review write updates the existing review and recalculates the product's one-decimal rating from approved reviews in the same transaction. An empty approved set yields `0`. Creation uses `$addToSet` for `Product.review_id`; deletion uses `$pull`.

The Product collection has already been migrated. Do not run another document migration.

Guest creation remains available on the Dashboard backend. Guest reviews have no `customer_id`. The registered-customer unique index must use a partial filter on `customer_id` so multiple guests can review one product; check the deployed index before enabling guest writes. No index or document change was run here.
