import type { ProductSuccessResponse } from './contracts/product.contract';

export function productResponse<T>(data: T): ProductSuccessResponse<T> {
  return {
    success: true,
    timestamp: new Date().toISOString(),
    data,
  };
}
