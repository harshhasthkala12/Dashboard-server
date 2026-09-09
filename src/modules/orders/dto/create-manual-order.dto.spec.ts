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

  it.each([
    { payment: { method: 'invalid', status: 'pending' } },
    { payment: { method: 'cod', status: 'invalid' } },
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
    { items: [] },
    { pricing: { subtotal: 200, grandTotal: -1 } },
    { pricing: { subtotal: 200, grandTotal: 200, currency: 'USD' } },
    { pricing: { subtotal: 200, grandTotal: 200, discount: null } },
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
