import type { HamperSuccessResponse } from './interfaces/hamper.interface';

export function hamperResponse<T>(data: T): HamperSuccessResponse<T> {
  return {
    success: true,
    timestamp: new Date().toISOString(),
    data,
  };
}
