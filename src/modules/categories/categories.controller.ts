import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

const categoryResponseSchema = {
  type: 'object' as const,
  additionalProperties: true,
  properties: {
    productCount: { type: 'number' as const, example: 12 },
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
      'The image is derived from the first image of the first product linked to the new category. It is null when no such image exists.',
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
      'Updates supplied category fields and recalculates the single image reference from the first linked product.',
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
