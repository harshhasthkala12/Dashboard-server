export enum OrderStatus {
  PENDING = 'pending',
  CONFIRMED = 'confirmed',
  SHIPPED = 'shipped',
  DELIVERED = 'delivered',
  CANCELLED = 'cancelled',
  FAILED = 'failed',
  RETURNED = 'returned',
  REFUNDED = 'refunded',
}

export enum PaymentMethod {
  COD = 'cod',
  ONLINE = 'online',
  PARTIAL_COD = 'partial_cod',
  // Retained for existing orders and clients. It is treated as an online payment.
  UPI = 'upi',
}

export enum PaymentStatus {
  PENDING = 'pending',
  PAID = 'paid',
  FAILED = 'failed',
  REFUNDED = 'refunded',
}
