import { Types } from 'mongoose';
import { CategoriesService } from './categories.service';

function queryResult<T>(result: T) {
  const query = {
    select: jest.fn(),
    populate: jest.fn(),
    lean: jest.fn(),
    exec: jest.fn().mockResolvedValue(result),
  };
  query.select.mockReturnValue(query);
  query.populate.mockReturnValue(query);
  query.lean.mockReturnValue(query);
  return query;
}

describe('CategoriesService', () => {
  const categoryId = new Types.ObjectId();
  const parentId = new Types.ObjectId();
  const newParentId = new Types.ObjectId();
  const otherCategoryId = new Types.ObjectId();
  const category = {
    _id: categoryId,
    name: 'Decor',
    parent: parentId,
    children: [],
    image: null,
  };

  const categoryModel = {
    find: jest.fn(),
    findById: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    findByIdAndDelete: jest.fn(),
    updateMany: jest.fn(),
    countDocuments: jest.fn(),
    create: jest.fn(),
    exists: jest.fn(),
  };
  const productModel = {
    aggregate: jest.fn(),
    countDocuments: jest.fn(),
  };
  const storageService = {
    uploadCategoryImage: jest.fn(),
  };

  const service = new CategoriesService(
    categoryModel as never,
    productModel as never,
    storageService as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it('adds grouped product counts to every listed category without N+1 queries', async () => {
    const findQuery = queryResult([
      category,
      { _id: otherCategoryId, name: 'Frames', image: null },
    ]);
    categoryModel.find.mockReturnValueOnce(findQuery);
    productModel.aggregate.mockResolvedValueOnce([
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
    expect(productModel.aggregate).toHaveBeenCalledTimes(1);
    expect(productModel.countDocuments).not.toHaveBeenCalled();
    expect(findQuery.select).toHaveBeenCalledWith(
      'name slug description image seo parent children level isActive createdAt updatedAt',
    );
  });

  it('adds a current product count to one category', async () => {
    categoryModel.findById.mockReturnValueOnce(queryResult(category));
    productModel.countDocuments.mockReturnValueOnce(queryResult(3));

    await expect(service.findOne(categoryId.toString())).resolves.toEqual({
      ...category,
      productCount: 3,
    });
    expect(productModel.countDocuments).toHaveBeenCalledWith({
      category: categoryId,
    });
  });

  it('uses countDocuments for the total category count', async () => {
    categoryModel.countDocuments.mockReturnValueOnce(queryResult(22));

    await expect(service.count()).resolves.toEqual({ count: 22 });
    expect(categoryModel.find).not.toHaveBeenCalled();
  });

  it('lists non-zero-level categories with exactly one children populate', async () => {
    const findQuery = queryResult([category]);
    categoryModel.find.mockReturnValueOnce(findQuery);

    await expect(service.findParents()).resolves.toEqual([category]);
    expect(categoryModel.find).toHaveBeenCalledWith({ level: { $ne: 0 } });
    expect(findQuery.populate).toHaveBeenCalledWith({
      path: 'children',
      select: 'name slug level image isActive',
    });
    expect(findQuery.populate).toHaveBeenCalledTimes(1);
  });

  it('adds a created category to its parent without overriding level or image', async () => {
    const dto = {
      name: 'Decor',
      slug: 'decor',
      parent: parentId.toString(),
      level: 4,
    };
    const created = {
      ...category,
      level: 4,
      toObject: () => ({ ...category, level: 4 }),
    };
    categoryModel.create.mockResolvedValueOnce(created);
    categoryModel.findByIdAndUpdate.mockResolvedValueOnce(null);
    productModel.countDocuments.mockReturnValueOnce(queryResult(0));

    await service.create(dto);

    expect(categoryModel.create).toHaveBeenCalledWith(dto);
    expect(categoryModel.findByIdAndUpdate).toHaveBeenCalledWith(parentId, {
      $addToSet: { children: categoryId },
    });
  });

  it('moves a category between parent children arrays without touching image', async () => {
    const dto = { parent: newParentId.toString(), level: 7 };
    categoryModel.findById.mockReturnValueOnce(
      queryResult({ _id: categoryId, parent: parentId }),
    );
    const updated = {
      ...category,
      parent: newParentId,
      level: 7,
      toObject: () => ({ ...category, parent: newParentId, level: 7 }),
    };
    const updateQuery = queryResult(updated);
    categoryModel.findByIdAndUpdate.mockImplementation(
      (id: unknown, update: unknown) => {
        if (id === categoryId.toString() && update === dto) return updateQuery;
        return Promise.resolve(null);
      },
    );
    productModel.countDocuments.mockReturnValueOnce(queryResult(0));

    await service.update(categoryId.toString(), dto);

    expect(categoryModel.findByIdAndUpdate).toHaveBeenNthCalledWith(
      1,
      categoryId.toString(),
      dto,
      { new: true, runValidators: true },
    );
    expect(categoryModel.findByIdAndUpdate).toHaveBeenNthCalledWith(
      2,
      parentId,
      { $pull: { children: categoryId } },
    );
    expect(categoryModel.findByIdAndUpdate).toHaveBeenNthCalledWith(
      3,
      newParentId,
      { $addToSet: { children: categoryId } },
    );
  });

  it('clears both children and parent references when deleting a category', async () => {
    categoryModel.findByIdAndDelete.mockReturnValueOnce(queryResult(category));
    categoryModel.updateMany
      .mockReturnValueOnce(queryResult({ modifiedCount: 1 }))
      .mockReturnValueOnce(queryResult({ modifiedCount: 2 }));
    productModel.countDocuments.mockReturnValueOnce(queryResult(0));

    await service.remove(categoryId.toString());

    expect(categoryModel.updateMany).toHaveBeenNthCalledWith(
      1,
      { children: categoryId },
      { $pull: { children: categoryId } },
    );
    expect(categoryModel.updateMany).toHaveBeenNthCalledWith(
      2,
      { parent: categoryId },
      { $set: { parent: null } },
    );
  });

  it('uploads a manual image and updates only the category image field', async () => {
    const file = {
      buffer: Buffer.from('image'),
      mimetype: 'image/png',
      originalname: 'decor.png',
    };
    const image = { url: 'https://firebasestorage.example/decor.png' };
    categoryModel.exists.mockResolvedValueOnce({ _id: categoryId });
    storageService.uploadCategoryImage.mockResolvedValueOnce({
      ...image,
      path: `category_images/${categoryId.toString()}/decor.png`,
    });
    categoryModel.findByIdAndUpdate.mockReturnValueOnce(
      queryResult({ ...category, image }),
    );

    await expect(
      service.uploadImage(categoryId.toString(), file),
    ).resolves.toEqual({
      message: 'Category image uploaded successfully',
      image,
    });
    expect(categoryModel.findByIdAndUpdate).toHaveBeenCalledWith(
      categoryId.toString(),
      { image },
      { new: true, runValidators: true },
    );
  });
});
