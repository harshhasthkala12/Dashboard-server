import { Types } from 'mongoose';
import { CategoriesService } from './categories.service';

describe('CategoriesService', () => {
  const categoryId = new Types.ObjectId();
  const otherCategoryId = new Types.ObjectId();
  const category = { _id: categoryId, name: 'Decor', image: null };

  const categoryExec = jest.fn();
  const categoryLean = jest.fn(() => ({ exec: categoryExec }));
  const categorySelect = jest.fn(() => ({ lean: categoryLean }));
  const categoryFind = jest.fn(() => ({ select: categorySelect }));
  const categoryFindById = jest.fn(() => ({ select: categorySelect }));
  const categoryCountExec = jest.fn();
  const categoryCountDocuments = jest.fn(() => ({
    exec: categoryCountExec,
  }));
  const categoryModel = {
    find: categoryFind,
    findById: categoryFindById,
    countDocuments: categoryCountDocuments,
  };

  const productAggregate = jest.fn();
  const productCountExec = jest.fn();
  const productCountDocuments = jest.fn(() => ({ exec: productCountExec }));
  const productFindExec = jest.fn();
  const productFindSelect = jest.fn(() => ({
    lean: () => ({ exec: productFindExec }),
  }));
  const productFindSort = jest.fn(() => ({ select: productFindSelect }));
  const productFindOne = jest.fn(() => ({ sort: productFindSort }));
  const productModel = {
    aggregate: productAggregate,
    countDocuments: productCountDocuments,
    findOne: productFindOne,
  };

  const service = new CategoriesService(
    categoryModel as never,
    productModel as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('adds grouped product counts to every listed category without N+1 queries', async () => {
    categoryExec.mockResolvedValueOnce([
      category,
      { _id: otherCategoryId, name: 'Frames', image: null },
    ]);
    productAggregate.mockResolvedValueOnce([
      { _id: categoryId, productCount: 12 },
    ]);

    await expect(service.findAll()).resolves.toEqual([
      { ...category, productCount: 12 },
      {
        _id: otherCategoryId,
        name: 'Frames',
        image: null,
        productCount: 0,
      },
    ]);
    expect(productAggregate).toHaveBeenCalledTimes(1);
    expect(productCountDocuments).not.toHaveBeenCalled();
    expect(categorySelect).toHaveBeenCalledWith(
      'name slug description image seo parent ancestors level isActive createdAt updatedAt',
    );
  });

  it('adds a current product count to one category', async () => {
    categoryExec.mockResolvedValueOnce(category);
    productCountExec.mockResolvedValueOnce(3);

    await expect(service.findOne(categoryId.toString())).resolves.toEqual({
      ...category,
      productCount: 3,
    });
    expect(productCountDocuments).toHaveBeenCalledWith({
      category: categoryId,
    });
  });

  it('uses countDocuments for the total category count', async () => {
    categoryCountExec.mockResolvedValueOnce(22);
    await expect(service.count()).resolves.toEqual({ count: 22 });
    expect(categoryFind).not.toHaveBeenCalled();
  });

  it('keeps deriving the image from the first linked product image', async () => {
    productFindExec.mockResolvedValueOnce({ images: [{ url: 'image.jpg' }] });
    const image = await (
      service as unknown as {
        getImage(id: Types.ObjectId): Promise<{ url: string } | null>;
      }
    ).getImage(categoryId);

    expect(image).toEqual({ url: 'image.jpg' });
    expect(productFindOne).toHaveBeenCalledWith({ category: categoryId });
    expect(productFindSort).toHaveBeenCalledWith({ _id: 1 });
    expect(productFindSelect).toHaveBeenCalledWith('images');

    productFindExec.mockResolvedValueOnce(null);
    await expect(
      (
        service as unknown as {
          getImage(id: Types.ObjectId): Promise<{ url: string } | null>;
        }
      ).getImage(categoryId),
    ).resolves.toBeNull();
  });
});
