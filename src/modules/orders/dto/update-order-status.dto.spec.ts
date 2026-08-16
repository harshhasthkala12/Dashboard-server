import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DeleteOrdersByCustomerDto } from './delete-orders-by-customer.dto';
import { UpdateOrderStatusDto } from './update-order-status.dto';

describe('Admin order mutation DTOs', () => {
  it('rejects invalid status enums and unrelated order fields', async () => {
    const dto = plainToInstance(UpdateOrderStatusDto, {
      status: 'unknown',
      paymentStatus: 'unknown',
      pricing: 1,
    });
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    expect(errors.map(({ property }) => property).sort()).toEqual([
      'paymentStatus',
      'pricing',
      'status',
    ]);
  });

  it('requires a non-empty customer name and trims valid names', async () => {
    const empty = plainToInstance(DeleteOrdersByCustomerDto, {
      customerName: '   ',
    });
    await expect(validate(empty)).resolves.not.toHaveLength(0);

    const valid = plainToInstance(DeleteOrdersByCustomerDto, {
      customerName: '  John Doe  ',
    });
    await expect(validate(valid)).resolves.toHaveLength(0);
    expect(valid.customerName).toBe('John Doe');
  });
});
