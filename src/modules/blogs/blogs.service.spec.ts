import { BadRequestException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Types } from 'mongoose';
import { BlogQueryDto, BlogSortOrder } from './dto/blog-query.dto';
import { CreateBlogDto } from './dto/create-blog.dto';
import { UpdateBlogDto } from './dto/update-blog.dto';
import { BlogsService } from './blogs.service';
import { BLOG_STATUS } from './schemas/blog.schema';

function queryResult<T>(result: T) {
  const query = {
    sort: jest.fn(),
    select: jest.fn(),
    skip: jest.fn(),
    limit: jest.fn(),
    lean: jest.fn(),
    exec: jest.fn().mockResolvedValue(result),
  };
  query.sort.mockReturnValue(query);
  query.select.mockReturnValue(query);
  query.skip.mockReturnValue(query);
  query.limit.mockReturnValue(query);
  query.lean.mockReturnValue(query);
  return query;
}

describe('BlogsService', () => {
  const blogId = new Types.ObjectId();
  const blog = {
    _id: blogId,
    blogId: 'BLG-000010',
    title: '10 Personalized Gifts',
    slug: '10-personalized-gifts',
    excerpt: 'Gift ideas',
    content: 'Blog content',
    coverImage: { url: 'https://example.com/cover.jpg', altText: '' },
    author: 'Harsh Hasthkala',
    tags: ['gifts'],
    status: BLOG_STATUS.DRAFT,
    likes: 0,
    comments: [],
    seo: {
      metaTitle: 'Personalized gifts',
      metaDescription: 'Personalized gift ideas',
      keywords: [],
    },
  };
  const blogModel = {
    findOne: jest.fn(),
    exists: jest.fn(),
    create: jest.fn(),
    find: jest.fn(),
    countDocuments: jest.fn(),
    findById: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    findByIdAndDelete: jest.fn(),
  };
  const service = new BlogsService(blogModel as never);

  beforeEach(() => jest.clearAllMocks());

  it('generates the next blogId and a unique slug while initializing engagement', async () => {
    blogModel.findOne.mockReturnValueOnce(
      queryResult({ blogId: 'BLG-000009' }),
    );
    blogModel.exists
      .mockResolvedValueOnce({ _id: new Types.ObjectId() })
      .mockResolvedValueOnce(null);
    blogModel.create.mockResolvedValueOnce(blog);
    const dto = {
      title: '10 Personalized Gifts!',
      excerpt: blog.excerpt,
      content: blog.content,
      coverImage: blog.coverImage,
      author: blog.author,
      seo: blog.seo,
    };

    await expect(service.create(dto)).resolves.toBe(blog);
    expect(blogModel.create).toHaveBeenCalledWith({
      ...dto,
      blogId: 'BLG-000010',
      slug: '10-personalized-gifts-1',
      likes: 0,
      comments: [],
    });
  });

  it('lists blogs with escaped search, status, pagination, and sorting', async () => {
    const findQuery = queryResult([blog]);
    let capturedFilter: unknown;
    blogModel.find.mockImplementationOnce((filter) => {
      capturedFilter = filter;
      return findQuery;
    });
    blogModel.countDocuments.mockReturnValueOnce(queryResult(11));
    const query = Object.assign(new BlogQueryDto(), {
      search: 'gift.+',
      status: BLOG_STATUS.PUBLISHED,
      page: 2,
      limit: 10,
      sort: BlogSortOrder.ASC,
    });

    await expect(service.findAll(query)).resolves.toEqual({
      blogs: [blog],
      pagination: { page: 2, limit: 10, total: 11, totalPages: 2 },
    });
    const filter = capturedFilter as {
      $or: Array<Record<string, RegExp>>;
      status: string;
    };
    expect(filter.$or.map((condition) => Object.keys(condition)[0])).toEqual([
      'title',
      'excerpt',
      'tags',
    ]);
    expect(filter.$or[0].title.source).toBe('gift\\.\\+');
    expect(filter.status).toBe(BLOG_STATUS.PUBLISHED);
    expect(findQuery.sort).toHaveBeenCalledWith({ createdAt: 1 });
    expect(findQuery.skip).toHaveBeenCalledWith(10);
    expect(findQuery.limit).toHaveBeenCalledWith(10);
    expect(blogModel.countDocuments).toHaveBeenCalledWith(filter);
  });

  it('updates only explicitly supplied fields', async () => {
    blogModel.findByIdAndUpdate.mockReturnValueOnce(
      queryResult({ ...blog, title: 'Updated title' }),
    );

    await service.update(blogId.toString(), { title: 'Updated title' });

    expect(blogModel.findByIdAndUpdate).toHaveBeenCalledWith(
      blogId.toString(),
      { title: 'Updated title' },
      { new: true, runValidators: true },
    );
  });

  it('returns one complete lean blog', async () => {
    const findQuery = queryResult(blog);
    blogModel.findById.mockReturnValueOnce(findQuery);

    await expect(service.findOne(blogId.toString())).resolves.toBe(blog);
    expect(findQuery.lean).toHaveBeenCalledTimes(1);
  });

  it('throws when a blog does not exist', async () => {
    blogModel.findById.mockReturnValueOnce(queryResult(null));

    await expect(service.findOne(blogId.toString())).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('deletes and returns one lean blog', async () => {
    const deleteQuery = queryResult(blog);
    blogModel.findByIdAndDelete.mockReturnValueOnce(deleteQuery);

    await expect(service.remove(blogId.toString())).resolves.toBe(blog);
    expect(deleteQuery.lean).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['findOne', () => service.findOne('invalid-id')],
    ['update', () => service.update('invalid-id', { title: 'New title' })],
    ['remove', () => service.remove('invalid-id')],
  ])('rejects an invalid ObjectId in %s', async (_name, action) => {
    await expect(action()).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('Blog DTO validation', () => {
  const createInput = {
    title: '10 Personalized Gifts',
    excerpt: 'Gift ideas',
    content: 'Blog content',
    coverImage: { url: 'https://example.com/cover.jpg' },
    author: 'Harsh Hasthkala',
    seo: {
      metaTitle: 'Personalized gifts',
      metaDescription: 'Personalized gift ideas',
    },
  };

  it('accepts a complete create payload', async () => {
    const dto = plainToInstance(CreateBlogDto, createInput);
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it.each([
    { ...createInput, title: '' },
    { ...createInput, excerpt: '' },
    { ...createInput, content: '' },
    { ...createInput, author: '' },
    { ...createInput, coverImage: undefined },
    { ...createInput, coverImage: { url: '' } },
    { ...createInput, seo: undefined },
    { ...createInput, seo: { metaTitle: '', metaDescription: 'Description' } },
    { ...createInput, seo: { metaTitle: 'Title', metaDescription: '' } },
  ])('rejects an invalid required field in %o', async (input) => {
    const dto = plainToInstance(CreateBlogDto, input);
    await expect(validate(dto)).resolves.not.toHaveLength(0);
  });

  it('accepts explicit likes and comments on update', async () => {
    const dto = plainToInstance(UpdateBlogDto, {
      likes: 3,
      comments: [
        { name: 'Customer', number: '+919876543210', comment: 'Helpful' },
      ],
    });
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects blogId as an editable field', async () => {
    const dto = plainToInstance(UpdateBlogDto, { blogId: 'BLG-000099' });
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    expect(errors.some(({ property }) => property === 'blogId')).toBe(true);
  });

  it('transforms and accepts supported blog query values', async () => {
    const dto = plainToInstance(BlogQueryDto, {
      page: '2',
      limit: '10',
      status: BLOG_STATUS.PUBLISHED,
      sort: BlogSortOrder.ASC,
    });
    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto).toEqual(
      expect.objectContaining({
        page: 2,
        limit: 10,
        status: BLOG_STATUS.PUBLISHED,
        sort: BlogSortOrder.ASC,
      }),
    );
  });

  it.each([
    { page: '0' },
    { limit: '101' },
    { status: 'unknown' },
    { sort: 'newest' },
  ])('rejects invalid blog query values: %o', async (input) => {
    const dto = plainToInstance(BlogQueryDto, input);
    await expect(validate(dto)).resolves.not.toHaveLength(0);
  });
});
