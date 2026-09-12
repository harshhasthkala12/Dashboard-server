import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { extname } from 'path';
import type { UploadedImage } from '../../firebase/storage.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

const categoryResponseSchema = {
  type: 'object' as const,
  additionalProperties: true,
  properties: {
    _id: { type: 'string' as const, example: '507f1f77bcf86cd799439011' },
    name: { type: 'string' as const, example: 'Wall Decor' },
    slug: { type: 'string' as const, example: 'wall-decor' },
    parent: {
      type: 'string' as const,
      nullable: true,
      example: '507f1f77bcf86cd799439012',
    },
    children: {
      type: 'array' as const,
      items: { type: 'string' as const },
      example: ['507f1f77bcf86cd799439013'],
    },
    level: { type: 'number' as const, example: 2 },
    image: {
      type: 'object' as const,
      nullable: true,
      properties: {
        url: {
          type: 'string' as const,
          example: 'https://firebasestorage.googleapis.com/example',
        },
      },
    },
    productCount: { type: 'number' as const, example: 12 },
  },
};

const parentCategoryResponseSchema = {
  type: 'object' as const,
  additionalProperties: true,
  properties: {
    _id: { type: 'string' as const, example: '507f1f77bcf86cd799439011' },
    name: { type: 'string' as const, example: 'Home Decor' },
    level: { type: 'number' as const, example: 1 },
    children: {
      type: 'array' as const,
      items: {
        type: 'object' as const,
        properties: {
          _id: { type: 'string' as const },
          name: { type: 'string' as const, example: 'Wall Decor' },
          slug: { type: 'string' as const, example: 'wall-decor' },
          level: { type: 'number' as const, example: 2 },
          image: {
            type: 'object' as const,
            nullable: true,
            properties: { url: { type: 'string' as const } },
          },
          isActive: { type: 'boolean' as const, example: true },
        },
      },
    },
  },
};

@ApiTags('categories')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @ApiOperation({ summary: 'List categories for admin' })
  @ApiOkResponse({
    description: 'Categories returned with current product counts',
    schema: { type: 'array', items: categoryResponseSchema },
  })
  findAll() {
    return this.categoriesService.findAll();
  }

  @Get('count')
  @ApiOperation({ summary: 'Get the total number of categories' })
  @ApiOkResponse({
    description: 'Total category count',
    schema: { example: { count: 22 } },
  })
  count() {
    return this.categoriesService.count();
  }

  @Get('parents')
  @ApiOperation({
    summary: 'List parent categories',
    description:
      'Returns categories whose level is not zero and populates one level of children. Grandchildren are not populated.',
  })
  @ApiOkResponse({
    description: 'Parent categories with one populated level of children',
    schema: { type: 'array', items: parentCategoryResponseSchema },
  })
  findParents() {
    return this.categoriesService.findParents();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one category' })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiOkResponse({
    description: 'Category found with its current product count',
    schema: categoryResponseSchema,
  })
  @ApiNotFoundResponse({ description: 'Category not found' })
  findOne(@Param('id') id: string) {
    return this.categoriesService.findOne(id);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a category',
    description:
      'Creates the category with the supplied level. Its image remains null until uploaded separately through POST /categories/image/:id.',
  })
  @ApiCreatedResponse({
    description: 'Category created with its current product count',
    schema: categoryResponseSchema,
  })
  create(@Body() dto: CreateCategoryDto) {
    return this.categoriesService.create(dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Partially update a category',
    description:
      'Updates only supplied category fields. Use POST /categories/image/:id to change the image.',
  })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiOkResponse({
    description: 'Category updated with its current product count',
    schema: categoryResponseSchema,
  })
  @ApiNotFoundResponse({ description: 'Category not found' })
  update(@Param('id') id: string, @Body() dto: UpdateCategoryDto) {
    return this.categoriesService.update(id, dto);
  }

  @Post('image/:id')
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_request, file, callback) => {
        const allowedExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
        const allowedMimeTypes = [
          'image/jpeg',
          'image/png',
          'image/gif',
          'image/webp',
        ];
        const accepted =
          allowedExtensions.includes(
            extname(file.originalname).toLowerCase(),
          ) && allowedMimeTypes.includes(file.mimetype);
        callback(
          accepted
            ? null
            : new BadRequestException(
                'Only JPG, JPEG, PNG, GIF, and WEBP images are allowed',
              ),
          accepted,
        );
      },
    }),
  )
  @ApiOperation({
    summary: 'Upload a category image',
    description:
      'Uploads one image to category_images/{categoryId}/{originalFilename}, preserving the original filename, then updates the category image URL.',
  })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['image'],
      properties: {
        image: {
          type: 'string',
          format: 'binary',
          description: 'JPG, JPEG, PNG, GIF, or WEBP image; maximum 10 MB',
        },
      },
    },
  })
  @ApiCreatedResponse({
    description: 'Category image uploaded and category updated',
    schema: {
      example: {
        message: 'Category image uploaded successfully',
        image: {
          url: 'https://firebasestorage.googleapis.com/example',
        },
      },
    },
  })
  @ApiConflictResponse({
    description:
      'An image with the same filename already exists for this category',
  })
  @ApiNotFoundResponse({ description: 'Category not found' })
  uploadImage(@Param('id') id: string, @UploadedFile() file: UploadedImage) {
    if (!file) throw new BadRequestException('An image is required');
    return this.categoriesService.uploadImage(id, file);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a category' })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiOkResponse({
    description: 'Category deleted, including its current product count',
    schema: categoryResponseSchema,
  })
  @ApiNotFoundResponse({ description: 'Category not found' })
  remove(@Param('id') id: string) {
    return this.categoriesService.remove(id);
  }
}
