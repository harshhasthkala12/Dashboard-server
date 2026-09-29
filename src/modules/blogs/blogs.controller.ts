import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { BlogsService } from './blogs.service';
import { BlogQueryDto } from './dto/blog-query.dto';
import { CreateBlogDto } from './dto/create-blog.dto';
import { UpdateBlogDto } from './dto/update-blog.dto';

@ApiTags('blogs')
@ApiBearerAuth()
@ApiBadRequestResponse({ description: 'Invalid blog data or request values' })
@ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
@UseGuards(JwtAuthGuard)
@Controller('blogs')
export class BlogsController {
  constructor(private readonly blogsService: BlogsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a blog' })
  @ApiBody({ type: CreateBlogDto })
  @ApiCreatedResponse({ description: 'Blog created' })
  @ApiConflictResponse({ description: 'Blog slug or blogId conflict' })
  create(@Body() dto: CreateBlogDto) {
    return this.blogsService.create(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List and filter blogs for admin',
    description:
      'Search checks title, excerpt, and tags. Status, pagination, and creation-date sort can be combined.',
  })
  @ApiOkResponse({
    description: 'Paginated blog list',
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
  findAll(@Query() query: BlogQueryDto) {
    return this.blogsService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one blog by ObjectId' })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiOkResponse({ description: 'Blog found' })
  @ApiNotFoundResponse({ description: 'Blog not found' })
  findOne(@Param('id') id: string) {
    return this.blogsService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Partially update a blog' })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiBody({ type: UpdateBlogDto })
  @ApiOkResponse({ description: 'Blog updated' })
  @ApiNotFoundResponse({ description: 'Blog not found' })
  @ApiConflictResponse({ description: 'Blog slug conflict' })
  update(@Param('id') id: string, @Body() dto: UpdateBlogDto) {
    return this.blogsService.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a blog' })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiOkResponse({ description: 'Deleted blog' })
  @ApiNotFoundResponse({ description: 'Blog not found' })
  remove(@Param('id') id: string) {
    return this.blogsService.remove(id);
  }
}
