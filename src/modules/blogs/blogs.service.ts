import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { BlogQueryDto, BlogSortOrder } from './dto/blog-query.dto';
import { CreateBlogDto } from './dto/create-blog.dto';
import { CreateBlogCommentDto } from './dto/create-blog-comment.dto';
import {
  PublicBlogQueryDto,
  PublicBlogSort,
} from './dto/public-blog-query.dto';
import { UpdateBlogDto } from './dto/update-blog.dto';
import { BLOG_STATUS, Blog, BlogDocument } from './schemas/blog.schema';

const PUBLIC_BLOG_LIST_FIELDS =
  'blogId title slug excerpt coverImage author tags likes publishedAt seo -_id';
const PUBLIC_BLOG_DETAIL_FIELDS =
  'blogId title slug excerpt content coverImage author tags likes comments publishedAt seo -_id';

@Injectable()
export class BlogsService {
  constructor(
    @InjectModel(Blog.name)
    private readonly blogModel: Model<BlogDocument>,
  ) {}

  async create(dto: CreateBlogDto) {
    const baseSlug = this.slugify(dto.slug ?? dto.title);

    for (let attempt = 0; attempt < 10; attempt++) {
      const [blogId, slug] = await Promise.all([
        this.generateBlogId(),
        this.generateUniqueSlug(baseSlug),
      ]);

      try {
        return await this.blogModel.create({
          ...dto,
          blogId,
          slug,
          likes: 0,
          comments: [],
        });
      } catch (error) {
        if (!this.isDuplicateKeyError(error)) this.handleWriteError(error);
      }
    }

    throw new ServiceUnavailableException(
      'Unable to allocate a unique blog ID or slug; retry',
    );
  }

  async findAll(query: BlogQueryDto) {
    const filter: QueryFilter<Blog> = {};
    const search = query.search?.trim();

    if (search) {
      const pattern = new RegExp(this.escapeRegExp(search), 'i');
      filter.$or = [
        { title: pattern },
        { excerpt: pattern },
        { tags: pattern },
      ];
    }
    if (query.status) filter.status = query.status;

    const skip = (query.page - 1) * query.limit;
    const [blogs, total] = await Promise.all([
      this.blogModel
        .find(filter)
        .sort({ createdAt: query.sort === BlogSortOrder.ASC ? 1 : -1 })
        .skip(skip)
        .limit(query.limit)
        .lean()
        .exec(),
      this.blogModel.countDocuments(filter).exec(),
    ]);

    return {
      blogs,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findOne(id: string) {
    this.validateId(id);
    const blog = await this.blogModel.findById(id).lean().exec();
    if (!blog) throw new NotFoundException('Blog not found');
    return blog;
  }

  async findPublished(query: PublicBlogQueryDto) {
    const filter: QueryFilter<Blog> = { status: BLOG_STATUS.PUBLISHED };
    const search = query.search?.trim();

    if (search) {
      const pattern = new RegExp(this.escapeRegExp(search), 'i');
      filter.$or = [
        { title: pattern },
        { excerpt: pattern },
        { tags: pattern },
      ];
    }
    if (query.tag) filter.tags = query.tag.trim();

    const skip = (query.page - 1) * query.limit;
    const [blogs, total] = await Promise.all([
      this.blogModel
        .find(filter)
        .select(PUBLIC_BLOG_LIST_FIELDS)
        .sort({ publishedAt: query.sort === PublicBlogSort.OLDEST ? 1 : -1 })
        .skip(skip)
        .limit(query.limit)
        .lean()
        .exec(),
      this.blogModel.countDocuments(filter).exec(),
    ]);

    return {
      blogs,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findPublishedBySlug(slug: string) {
    const blog = await this.blogModel
      .findOne({ slug, status: BLOG_STATUS.PUBLISHED })
      .select(PUBLIC_BLOG_DETAIL_FIELDS)
      .lean()
      .exec();
    if (!blog) throw new NotFoundException('Blog not found');
    return blog;
  }

  async incrementLikes(slug: string) {
    const blog = await this.blogModel
      .findOneAndUpdate(
        { slug, status: BLOG_STATUS.PUBLISHED },
        { $inc: { likes: 1 } },
        { new: true, runValidators: true },
      )
      .select('likes -_id')
      .lean<Pick<Blog, 'likes'>>()
      .exec();
    if (!blog) throw new NotFoundException('Blog not found');
    return { likes: blog.likes };
  }

  async addComment(slug: string, dto: CreateBlogCommentDto) {
    const blog = await this.blogModel
      .findOneAndUpdate(
        { slug, status: BLOG_STATUS.PUBLISHED },
        { $push: { comments: dto } },
        { new: true, runValidators: true },
      )
      .select('comments -_id')
      .lean<Pick<Blog, 'comments'>>()
      .exec();
    if (!blog) throw new NotFoundException('Blog not found');
    return { commentCount: blog.comments.length };
  }

  async update(id: string, dto: UpdateBlogDto) {
    this.validateId(id);
    const baseSlug =
      dto.slug === undefined ? undefined : this.slugify(dto.slug);

    for (let attempt = 0; attempt < 10; attempt++) {
      const update = {
        ...dto,
        ...(baseSlug === undefined
          ? {}
          : { slug: await this.generateUniqueSlug(baseSlug, id) }),
      };

      try {
        const blog = await this.blogModel
          .findByIdAndUpdate(id, update, { new: true, runValidators: true })
          .exec();
        if (!blog) throw new NotFoundException('Blog not found');
        return blog;
      } catch (error) {
        if (error instanceof NotFoundException) throw error;
        if (!this.isDuplicateKeyError(error)) this.handleWriteError(error);
      }
    }

    throw new ConflictException('Blog slug already exists');
  }

  async remove(id: string) {
    this.validateId(id);
    const blog = await this.blogModel.findByIdAndDelete(id).lean().exec();
    if (!blog) throw new NotFoundException('Blog not found');
    return blog;
  }

  private async generateBlogId(): Promise<string> {
    const latest = await this.blogModel
      .findOne({ blogId: { $regex: '^BLG-[0-9]{6}$' } })
      .sort({ blogId: -1 })
      .select('blogId')
      .lean<Pick<Blog, 'blogId'>>()
      .exec();
    const sequence = latest ? Number(latest.blogId.slice(4)) + 1 : 1;
    if (!Number.isSafeInteger(sequence) || sequence > 999999)
      throw new ServiceUnavailableException('Blog number limit reached');
    return `BLG-${String(sequence).padStart(6, '0')}`;
  }

  private async generateUniqueSlug(
    baseSlug: string,
    excludeId?: string,
  ): Promise<string> {
    let slug = baseSlug;
    let suffix = 0;

    while (
      await this.blogModel.exists({
        slug,
        ...(excludeId ? { _id: { $ne: new Types.ObjectId(excludeId) } } : {}),
      })
    ) {
      suffix += 1;
      slug = `${baseSlug}-${suffix}`;
    }

    return slug;
  }

  private slugify(value: string): string {
    const slug = value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!slug) throw new BadRequestException('A valid blog slug is required');
    return slug;
  }

  private validateId(id: string) {
    if (!Types.ObjectId.isValid(id))
      throw new BadRequestException('Invalid blog ID');
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    );
  }

  private handleWriteError(error: unknown): never {
    if (this.isDuplicateKeyError(error))
      throw new ConflictException('Blog slug or blogId already exists');
    const message =
      error instanceof Error ? error.message : 'Invalid blog data';
    throw new BadRequestException(message);
  }
}
