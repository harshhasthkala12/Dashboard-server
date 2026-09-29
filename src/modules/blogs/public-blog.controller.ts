import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { BlogsService } from './blogs.service';
import { CreateBlogCommentDto } from './dto/create-blog-comment.dto';
import { PublicBlogQueryDto } from './dto/public-blog-query.dto';

@ApiTags('public blogs')
@Controller('public/blogs')
export class PublicBlogController {
  constructor(private readonly blogsService: BlogsService) {}

  @Get()
  @ApiOperation({
    summary: 'List published blogs',
    description:
      'Search checks title, excerpt, and tags. Tag, pagination, and published-date sort can be combined.',
  })
  @ApiOkResponse({
    description: 'Paginated public blog cards',
    schema: {
      example: {
        blogs: [],
        pagination: {
          page: 1,
          limit: 20,
          total: 0,
          totalPages: 0,
        },
      },
    },
  })
  findPublished(@Query() query: PublicBlogQueryDto) {
    return this.blogsService.findPublished(query);
  }

  @Get(':slug')
  @ApiOperation({ summary: 'Get a published blog by slug' })
  @ApiParam({ name: 'slug', example: '10-personalized-gifts' })
  @ApiOkResponse({ description: 'Complete published blog' })
  @ApiNotFoundResponse({ description: 'Published blog not found' })
  findPublishedBySlug(@Param('slug') slug: string) {
    return this.blogsService.findPublishedBySlug(slug);
  }

  @Post(':slug/like')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Increment the like count of a published blog' })
  @ApiParam({ name: 'slug', example: '10-personalized-gifts' })
  @ApiOkResponse({ schema: { example: { likes: 128 } } })
  @ApiNotFoundResponse({ description: 'Published blog not found' })
  incrementLikes(@Param('slug') slug: string) {
    return this.blogsService.incrementLikes(slug);
  }

  @Post(':slug/comment')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Add a comment to a published blog' })
  @ApiParam({ name: 'slug', example: '10-personalized-gifts' })
  @ApiBody({ type: CreateBlogCommentDto })
  @ApiOkResponse({ schema: { example: { commentCount: 4 } } })
  @ApiBadRequestResponse({ description: 'Invalid comment data' })
  @ApiNotFoundResponse({ description: 'Published blog not found' })
  addComment(@Param('slug') slug: string, @Body() dto: CreateBlogCommentDto) {
    return this.blogsService.addComment(slug, dto);
  }
}
