import { RequestMethod } from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateHamperDto } from './dto/create-hamper.dto';
import { HamperQueryDto } from './dto/hamper-query.dto';
import { HampersController } from './hampers.controller';
import { HampersService } from './hampers.service';

describe('HampersController', () => {
  it('registers all admin CRUD routes behind JwtAuthGuard', () => {
    const method = (name: keyof HampersController) =>
      Object.getOwnPropertyDescriptor(HampersController.prototype, name)
        ?.value as object;

    expect(Reflect.getMetadata(PATH_METADATA, HampersController)).toBe(
      'admin/hampers',
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, HampersController)).toEqual([
      JwtAuthGuard,
    ]);
    expect(Reflect.getMetadata(METHOD_METADATA, method('create'))).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(METHOD_METADATA, method('findAll'))).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(METHOD_METADATA, method('findOne'))).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(METHOD_METADATA, method('update'))).toBe(
      RequestMethod.PATCH,
    );
    expect(Reflect.getMetadata(METHOD_METADATA, method('remove'))).toBe(
      RequestMethod.DELETE,
    );
  });

  it('delegates create, update, get one, get all, and delete to the service', async () => {
    const createdAt = new Date('2026-09-27T10:00:00.000Z');
    const updatedAt = new Date('2026-09-27T11:00:00.000Z');
    const product = {
      _id: 'product-id',
      productId: 'AbC123xyz0',
      name: 'Photo Frame',
      images: [],
      pricing: 1499,
      status: 'active',
      isAvailable: true,
    };
    const hamper = {
      _id: 'hamper-id',
      hamperId: 'HmP123xyz0',
      name: 'Celebration Hamper',
      slug: 'celebration-hamper',
      shortDescription: 'A curated hamper',
      longDescription: 'Detailed hamper description',
      images: [],
      products: [
        {
          product,
          quantity: 2,
          customization: {
            text: true,
            images: false,
            spotifyLink: true,
          },
        },
      ],
      pricing: 2499,
      status: 'active',
      isAvailable: true,
      isFeatured: false,
      tags: ['gift'],
      createdAt,
      updatedAt,
    };
    const list = {
      hampers: [hamper],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    };
    const hampersService = {
      create: jest.fn().mockResolvedValue({ _id: 'hamper-id' }),
      update: jest.fn().mockResolvedValue({ _id: 'hamper-id' }),
      findOne: jest.fn().mockResolvedValue(hamper),
      findAll: jest.fn().mockResolvedValue(list),
      remove: jest.fn().mockResolvedValue(hamper),
    };
    const controller = new HampersController(hampersService as never);
    const createDto = {
      name: 'Celebration Hamper',
      slug: 'celebration-hamper',
      products: [{ product: '507f1f77bcf86cd799439011', quantity: 1 }],
      pricing: 2499,
    } as CreateHamperDto;
    const query = new HamperQueryDto();

    await expect(controller.create(createDto)).resolves.toMatchObject({
      success: true,
      data: {
        _id: 'hamper-id',
        items: [{ product, quantity: 2 }],
      },
    });
    await expect(
      controller.update('hamper-id', { pricing: 2999 }),
    ).resolves.toMatchObject({
      success: true,
      data: { _id: 'hamper-id', items: [{ product, quantity: 2 }] },
    });
    await expect(controller.findOne('hamper-id')).resolves.toMatchObject({
      success: true,
      data: { _id: 'hamper-id', items: [{ product, quantity: 2 }] },
    });
    await expect(controller.findAll(query)).resolves.toMatchObject({
      success: true,
      data: {
        hampers: [{ _id: 'hamper-id', name: 'Celebration Hamper' }],
        pagination: list.pagination,
      },
    });
    await expect(controller.remove('hamper-id')).resolves.toMatchObject({
      success: true,
      data: hamper,
    });

    expect(hampersService.create).toHaveBeenCalledWith(createDto);
    expect(hampersService.update).toHaveBeenCalledWith('hamper-id', {
      pricing: 2999,
    });
    expect(hampersService.findOne).toHaveBeenCalledTimes(3);
    expect(hampersService.findOne).toHaveBeenNthCalledWith(1, 'hamper-id');
    expect(hampersService.findOne).toHaveBeenNthCalledWith(2, 'hamper-id');
    expect(hampersService.findOne).toHaveBeenNthCalledWith(3, 'hamper-id');
    expect(hampersService.findAll).toHaveBeenCalledWith(query);
    expect(hampersService.remove).toHaveBeenCalledWith('hamper-id');
  });

  it('documents every endpoint and the create DTO in Swagger', async () => {
    const module = await Test.createTestingModule({
      controllers: [HampersController],
      providers: [{ provide: HampersService, useValue: {} }],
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
      const collection = document.paths['/admin/hampers'];
      const detail = document.paths['/admin/hampers/{id}'];

      expect(collection.post?.summary).toBe(
        'Create a hamper for the admin dashboard',
      );
      expect(collection.get?.summary).toBe('List and filter hampers for admin');
      expect(detail.get?.summary).toBe('Get one hamper by ObjectId');
      expect(detail.patch?.summary).toBe('Partially update a hamper');
      expect(detail.delete?.summary).toBe('Delete a hamper');
      expect(collection.post?.security).toEqual([{ bearer: [] }]);
      expect(collection.post?.requestBody).toMatchObject({
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/CreateHamperDto' },
          },
        },
      });
      expect(document.components?.schemas?.HamperItemDto).toMatchObject({
        required: ['product', 'quantity'],
        properties: {
          customization: {
            $ref: '#/components/schemas/HamperCustomizationDto',
          },
        },
      });
      expect(document.components?.schemas?.HamperSummaryDto).toBeDefined();
      expect(document.components?.schemas?.HamperDetailDto).toMatchObject({
        properties: {
          items: {
            type: 'array',
            items: { $ref: '#/components/schemas/HamperDetailItemDto' },
          },
        },
      });
      expect(collection.get?.responses['200']).toMatchObject({
        content: {
          'application/json': {
            schema: {
              properties: {
                data: {
                  properties: {
                    hampers: {
                      items: {
                        $ref: '#/components/schemas/HamperSummaryDto',
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });
      expect(detail.get?.responses['200']).toMatchObject({
        content: {
          'application/json': {
            schema: {
              properties: {
                data: { $ref: '#/components/schemas/HamperDetailDto' },
              },
            },
          },
        },
      });
    } finally {
      await app.close();
    }
  });
});
