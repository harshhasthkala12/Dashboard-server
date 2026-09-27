import { Types } from 'mongoose';
import { toHamperDetailDto, toHamperSummaryDto } from './hamper.mapper';

describe('hamper mapper', () => {
  const hamperId = new Types.ObjectId();
  const productId = new Types.ObjectId();
  const createdAt = new Date('2026-09-27T10:00:00.000Z');
  const updatedAt = new Date('2026-09-27T11:00:00.000Z');
  const hamper = {
    _id: hamperId,
    hamperId: 'HmP123xyz0',
    name: 'Celebration Hamper',
    slug: 'celebration-hamper',
    shortDescription: 'A curated hamper',
    longDescription: 'Detailed hamper description',
    images: [
      {
        url: 'https://example.com/hamper.jpg',
        altText: 'Celebration hamper',
        position: 0,
      },
    ],
    products: [
      {
        product: {
          _id: productId,
          productId: 'AbC123xyz0',
          name: 'Photo Frame',
          images: [
            {
              url: 'https://example.com/product.jpg',
              position: 0,
            },
          ],
          pricing: 1499,
          status: 'active',
          isAvailable: true,
          longDescription: 'Must not leak into the response',
        },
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
    tags: ['gift', 'celebration'],
    createdAt,
    updatedAt,
    internalField: 'Must not leak into the response',
  };

  it('maps a lean object to a lightweight summary DTO', () => {
    const result = toHamperSummaryDto(hamper);

    expect(result).toEqual({
      _id: hamperId.toString(),
      hamperId: 'HmP123xyz0',
      name: 'Celebration Hamper',
      slug: 'celebration-hamper',
      shortDescription: 'A curated hamper',
      images: hamper.images,
      pricing: 2499,
      status: 'active',
      isAvailable: true,
      isFeatured: false,
      tags: ['gift', 'celebration'],
      createdAt,
      updatedAt,
    });
    expect(result).not.toHaveProperty('longDescription');
    expect(result).not.toHaveProperty('products');
    expect(result).not.toHaveProperty('internalField');
  });

  it('maps a Mongoose-like document to a detail DTO with items', () => {
    const document = { toObject: () => hamper };
    const result = toHamperDetailDto(document);

    expect(result).toMatchObject({
      _id: hamperId.toString(),
      longDescription: 'Detailed hamper description',
      items: [
        {
          product: {
            _id: productId.toString(),
            productId: 'AbC123xyz0',
            name: 'Photo Frame',
            images: [
              {
                url: 'https://example.com/product.jpg',
                position: 0,
              },
            ],
            pricing: 1499,
            status: 'active',
            isAvailable: true,
          },
          quantity: 2,
          customization: {
            text: true,
            images: false,
            spotifyLink: true,
          },
        },
      ],
    });
    expect(result).not.toHaveProperty('products');
    expect(result.items[0].product).not.toHaveProperty('longDescription');
  });
});
