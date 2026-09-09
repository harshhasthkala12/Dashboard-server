import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DiscountController } from './discount.controller';
import { DiscountService } from './discount.service';

describe('DiscountController documentation and security', () => {
  it('protects all routes and documents every operation and request DTO', async () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, DiscountController)).toEqual([
      JwtAuthGuard,
    ]);
    const module = await Test.createTestingModule({
      controllers: [DiscountController],
      providers: [{ provide: DiscountService, useValue: {} }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();
    const app = module.createNestApplication();
    try {
      const document = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      );
      for (const [path, method, response] of [
        ['/discounts', 'post', '201'],
        ['/discounts', 'get', '200'],
        ['/discounts/{discountId}', 'get', '200'],
        ['/discounts/{discountId}', 'patch', '200'],
        ['/discounts/{discountId}', 'delete', '200'],
        ['/discounts/{discountId}/stop', 'patch', '200'],
        ['/discounts/{discountId}/resume', 'patch', '200'],
      ] as const) {
        const operation = document.paths[path][method]!;
        expect(operation.summary).toBeTruthy();
        expect(operation.security).toEqual([{ bearer: [] }]);
        expect(operation.responses[response]).toMatchObject({
          content: {
            'application/json': {
              schema: { example: expect.any(Object) as unknown },
            },
          },
        });
      }
      expect(document.paths['/discounts'].post!.requestBody).toMatchObject({
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/CreateDiscountDto' },
          },
        },
      });
      expect(
        document.paths['/discounts/{discountId}'].patch!.requestBody,
      ).toMatchObject({
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/UpdateDiscountDto' },
          },
        },
      });
      expect(document.components?.schemas?.CreateDiscountDto).toMatchObject({
        required: [
          'title',
          'discountMode',
          'discountType',
          'value',
          'startAt',
          'endAt',
        ],
        properties: {
          discountMode: { enum: ['FLAT', 'UPTO'] },
          discountType: { enum: ['AMOUNT', 'PERCENTAGE'] },
        },
      });
    } finally {
      await app.close();
    }
  });
});
