import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

describe('Manual order Swagger documentation', () => {
  it('documents the protected POST endpoint and nested request body', async () => {
    const module = await Test.createTestingModule({
      controllers: [OrdersController],
      providers: [{ provide: OrdersService, useValue: {} }],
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
      const operation = document.paths['/orders/manual'].post!;
      expect(operation.summary).toBe('Create a manual offline order');
      expect(operation.security).toEqual([{ bearer: [] }]);
      expect(operation.responses['201']).toBeDefined();
      expect(operation.requestBody).toMatchObject({
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/CreateManualOrderDto' },
          },
        },
      });
      expect(document.components?.schemas?.CreateManualOrderDto).toMatchObject({
        properties: {
          items: {
            type: 'array',
            items: { $ref: '#/components/schemas/ManualOrderItemDto' },
          },
        },
      });
    } finally {
      await app.close();
    }
  });
});
