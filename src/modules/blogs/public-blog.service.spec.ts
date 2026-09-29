import { NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BlogsService } from './blogs.service';
import { CreateBlogCommentDto } from './dto/create-blog-comment.dto';
import {
  PublicBlogQueryDto,
  PublicBlogSort,
} from './dto/public-blog-query.dto';
import { BLOG_STATUS } from './schemas/blog.schema';

function queryResult<T>(result: T) {
  const query = {
    select: jest.fn(),
    sort: jest.fn(),
    skip: jest.fn(),
    limit: jest.fn(),
    lean: jest.fn(),
    exec: jest.fn().mockResolvedValue(result),
  };
  query.select.mockReturnValue(query);
  query.sort.mockReturnValue(query);
  query.skip.mockReturnValue(query);
  query.limit.mockReturnValue(query);
  query.lean.mockReturnValue(query);
  return query;
}

describe('BlogsService public APIs', () => {
  const publishedBlog = {
    blogId: 'BLG-000001',
    title: 'Wedding Gift Ideas',
    slug: 'wedding-gift-ideas',
    excerpt: 'Thoughtful wedding gifts',
    content: 'Complete article',
    coverImage: { url: 'https://example.com/cover.jpg', altText: 'Gifts' },
    author: 'Harsh Hasthkala',
    tags: ['wedding', 'gifts'],
    likes: 4,
    comments: [],
    publishedAt: new Date('2026-09-20T00:00:00.000Z'),
    seo: {
      metaTitle: 'Wedding Gift Ideas',
      metaDescription: 'Thoughtful wedding gift ideas',
      keywords: ['wedding gifts'],
    },
  };
  const blogModel = {
    find: jest.fn(),
    countDocuments: jest.fn(),
    findOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
  };
  const service = new BlogsService(blogModel as never);

  beforeEach(() => jest.clearAllMocks());

  describe('findPublished', () => {
    it('returns only projected published blogs with pagination', async () => {
      const findQuery = queryResult([publishedBlog]);
      let capturedFilter: unknown;
      blogModel.find.mockImplementationOnce((filter) => {
        capturedFilter = filter;
        return findQuery;
      });
      blogModel.countDocuments.mockReturnValueOnce(queryResult(1));

      await expect(
        service.findPublished(new PublicBlogQueryDto()),
      ).resolves.toEqual({
        blogs: [publishedBlog],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });
      expect(capturedFilter).toEqual({ status: BLOG_STATUS.PUBLISHED });
      expect(findQuery.select).toHaveBeenCalledWith(
        'blogId title slug excerpt coverImage author tags likes publishedAt seo -_id',
      );
      expect(findQuery.sort).toHaveBeenCalledWith({ publishedAt: -1 });
    });

    it('combines escaped search and exact tag filtering', async () => {
      const findQuery = queryResult([]);
      let capturedFilter: unknown;
      blogModel.find.mockImplementationOnce((filter) => {
        capturedFilter = filter;
        return findQuery;
      });
      blogModel.countDocuments.mockReturnValueOnce(queryResult(0));
      const query = Object.assign(new PublicBlogQueryDto(), {
        search: 'gift.+',
        tag: 'wedding',
      });

      await service.findPublished(query);

      const filter = capturedFilter as {
        status: string;
        tags: string;
        $or: Array<Record<string, RegExp>>;
      };
      expect(filter.status).toBe(BLOG_STATUS.PUBLISHED);
      expect(filter.tags).toBe('wedding');
      expect(filter.$or.map((condition) => Object.keys(condition)[0])).toEqual([
        'title',
        'excerpt',
        'tags',
      ]);
      expect(filter.$or[0].title.source).toBe('gift\\.\\+');
    });

    it('applies page offsets and oldest published-date sorting', async () => {
      const findQuery = queryResult([]);
      blogModel.find.mockReturnValueOnce(findQuery);
      blogModel.countDocuments.mockReturnValueOnce(queryResult(25));
      const query = Object.assign(new PublicBlogQueryDto(), {
        page: 3,
        limit: 10,
        sort: PublicBlogSort.OLDEST,
      });

      await expect(service.findPublished(query)).resolves.toEqual({
        blogs: [],
        pagination: { page: 3, limit: 10, total: 25, totalPages: 3 },
      });
      expect(findQuery.sort).toHaveBeenCalledWith({ publishedAt: 1 });
      expect(findQuery.skip).toHaveBeenCalledWith(20);
      expect(findQuery.limit).toHaveBeenCalledWith(10);
    });
  });

  describe('findPublishedBySlug', () => {
    it('returns a complete projected published blog', async () => {
      const findQuery = queryResult(publishedBlog);
      blogModel.findOne.mockReturnValueOnce(findQuery);

      await expect(
        service.findPublishedBySlug(publishedBlog.slug),
      ).resolves.toBe(publishedBlog);
      expect(blogModel.findOne).toHaveBeenCalledWith({
        slug: publishedBlog.slug,
        status: BLOG_STATUS.PUBLISHED,
      });
      expect(findQuery.select).toHaveBeenCalledWith(
        'blogId title slug excerpt content coverImage author tags likes comments publishedAt seo -_id',
      );
    });

    it('returns 404 for a draft slug', async () => {
      blogModel.findOne.mockReturnValueOnce(queryResult(null));

      await expect(
        service.findPublishedBySlug('draft-blog'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(blogModel.findOne).toHaveBeenCalledWith({
        slug: 'draft-blog',
        status: BLOG_STATUS.PUBLISHED,
      });
    });

    it('returns 404 for an unknown slug', async () => {
      blogModel.findOne.mockReturnValueOnce(queryResult(null));
      await expect(
        service.findPublishedBySlug('unknown-blog'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('incrementLikes', () => {
    it('atomically increments a published blog by exactly one', async () => {
      const updateQuery = queryResult({ likes: 5 });
      blogModel.findOneAndUpdate.mockReturnValueOnce(updateQuery);

      await expect(service.incrementLikes(publishedBlog.slug)).resolves.toEqual(
        {
          likes: 5,
        },
      );
      expect(blogModel.findOneAndUpdate).toHaveBeenCalledWith(
        { slug: publishedBlog.slug, status: BLOG_STATUS.PUBLISHED },
        { $inc: { likes: 1 } },
        { new: true, runValidators: true },
      );
      expect(updateQuery.select).toHaveBeenCalledWith('likes -_id');
    });

    it('does not allow a draft blog to be liked', async () => {
      blogModel.findOneAndUpdate.mockReturnValueOnce(queryResult(null));

      await expect(service.incrementLikes('draft-blog')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(blogModel.findOneAndUpdate).toHaveBeenCalledWith(
        { slug: 'draft-blog', status: BLOG_STATUS.PUBLISHED },
        { $inc: { likes: 1 } },
        { new: true, runValidators: true },
      );
    });

    it('returns 404 when liking an unknown slug', async () => {
      blogModel.findOneAndUpdate.mockReturnValueOnce(queryResult(null));
      await expect(
        service.incrementLikes('unknown-blog'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('addComment', () => {
    const comment = {
      name: 'Rahul',
      number: '9876543210',
      comment: 'Loved this article!',
    };

    it('atomically adds a valid comment to a published blog', async () => {
      const updateQuery = queryResult({ comments: [comment] });
      blogModel.findOneAndUpdate.mockReturnValueOnce(updateQuery);

      await expect(
        service.addComment(publishedBlog.slug, comment),
      ).resolves.toEqual({ commentCount: 1 });
      expect(blogModel.findOneAndUpdate).toHaveBeenCalledWith(
        { slug: publishedBlog.slug, status: BLOG_STATUS.PUBLISHED },
        { $push: { comments: comment } },
        { new: true, runValidators: true },
      );
      expect(updateQuery.select).toHaveBeenCalledWith('comments -_id');
    });

    it('does not allow a draft blog to receive comments', async () => {
      blogModel.findOneAndUpdate.mockReturnValueOnce(queryResult(null));

      await expect(
        service.addComment('draft-blog', comment),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(blogModel.findOneAndUpdate).toHaveBeenCalledWith(
        { slug: 'draft-blog', status: BLOG_STATUS.PUBLISHED },
        { $push: { comments: comment } },
        { new: true, runValidators: true },
      );
    });

    it('returns 404 when commenting on an unknown slug', async () => {
      blogModel.findOneAndUpdate.mockReturnValueOnce(queryResult(null));
      await expect(
        service.addComment('unknown-blog', comment),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});

describe('Public Blog DTO validation', () => {
  const validComment = {
    name: ' Rahul ',
    number: ' 9876543210 ',
    comment: ' Loved this article! ',
  };

  it('trims and accepts a valid comment', async () => {
    const dto = plainToInstance(CreateBlogCommentDto, validComment);
    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto).toEqual({
      name: 'Rahul',
      number: '9876543210',
      comment: 'Loved this article!',
    });
  });

  it.each([
    [{ ...validComment, name: '   ' }, 'empty name'],
    [{ ...validComment, number: 'not-a-number' }, 'invalid number'],
    [{ ...validComment, number: '123' }, 'short number'],
    [{ ...validComment, comment: '   ' }, 'empty comment'],
  ])('rejects %s (%s)', async (input) => {
    const dto = plainToInstance(CreateBlogCommentDto, input);
    await expect(validate(dto)).resolves.not.toHaveLength(0);
  });

  it('rejects arbitrary comment properties under the global pipe settings', async () => {
    const dto = plainToInstance(CreateBlogCommentDto, {
      ...validComment,
      isAdmin: true,
    });
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    expect(errors.some(({ property }) => property === 'isAdmin')).toBe(true);
  });

  it('transforms and accepts supported public query values', async () => {
    const dto = plainToInstance(PublicBlogQueryDto, {
      page: '2',
      limit: '10',
      search: 'gifts',
      tag: 'wedding',
      sort: PublicBlogSort.OLDEST,
    });
    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto).toEqual(
      expect.objectContaining({
        page: 2,
        limit: 10,
        sort: PublicBlogSort.OLDEST,
      }),
    );
  });

  it.each([
    { page: '0' },
    { limit: '101' },
    { sort: 'ascending' },
    { search: 'x'.repeat(201) },
    { tag: 'x'.repeat(101) },
  ])('rejects invalid public query values: %o', async (input) => {
    const dto = plainToInstance(PublicBlogQueryDto, input);
    await expect(validate(dto)).resolves.not.toHaveLength(0);
  });
});
