import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiBody,
  ApiConsumes,
  ApiTags,
} from '@nestjs/swagger';
import { extname } from 'path';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { StorageService, UploadedImage } from '../../firebase/storage.service';
import { CreateProductDto } from './dto/create-product.dto';
import { DeleteProductImageDto } from './dto/delete-product-image.dto';
import { UploadProductImagesDto } from './dto/upload-product-images.dto';
import { ProductQueryDto } from './dto/product-query.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductsService } from './products.service';

@ApiTags('products')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly storageService: StorageService,
  ) { }

  @Get()
  @ApiOperation({
    summary: 'List and filter products for admin',
    description:
      'Filters can be combined. Search checks name, slug, productId, and variant SKU without category lookups.',
  })
  @ApiOkResponse({
    description: 'Paginated product list',
    schema: {
      example: {
        products: [],
        pagination: {
          page: 1,
          limit: 20,
          total: 100,
          totalPages: 5,
        },
      },
    },
  })
  findAll(@Query() query: ProductQueryDto) {
    return this.productsService.findAll(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a product',
    description:
      'To create a product with images, first generate a 10-character alphanumeric productId in the frontend, upload files through POST /products/images using that ID, then submit the same productId and the returned Firebase URLs in images. If productId is omitted, the backend generates one, which is suitable only when no pre-uploaded images need to be associated.',
  })
  @ApiCreatedResponse({ description: 'Product created' })
  create(@Body() dto: CreateProductDto) {
    return this.productsService.create(dto);
  }

  @Post('images')
  @UseInterceptors(
    FilesInterceptor('images', 20, {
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
    summary: 'Upload one or more product images',
    description:
      'Uploads images before product creation or update. Files are stored at product_images/{productId}/{originalFilename}. Add the returned URLs to the images array in the subsequent POST /products or PATCH /products/:id request.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['productId', 'images'],
      properties: {
        productId: { type: 'string', example: 'AbC123xyz0' },
        images: {
          type: 'array',
          description: 'One or more image files, maximum 10 MB each',
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiCreatedResponse({
    description: 'Images uploaded to the existing Firebase bucket',
  })
  async uploadImages(
    @Body() dto: UploadProductImagesDto,
    @UploadedFiles() files: UploadedImage[],
  ) {
    if (!files?.length)
      throw new BadRequestException('At least one image is required');
    return {
      images: await Promise.all(
        files.map((file) =>
          this.storageService.uploadImage(dto.productId, file),
        ),
      ),
    };
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get product statistics' })
  @ApiOkResponse({
    description: 'Total and active product counts',
    schema: {
      example: {
        totalProducts: 120,
        activeProducts: 85,
      },
    },
  })
  getStats() {
    return this.productsService.getStats();
  }

  @Delete('images')
  @ApiOperation({
    summary: 'Delete a product image from Firebase Storage',
    description:
      'Deletes only the exact Firebase object identified by path. Remove its URL from the product images array separately through PATCH /products/:id.',
  })
  @ApiOkResponse({ description: 'Image deleted' })
  deleteImage(@Body() dto: DeleteProductImageDto) {
    return this.storageService.deleteImage(dto.path);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one product by ObjectId' })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiOkResponse({ description: 'Product found' })
  @ApiNotFoundResponse({ description: 'Product not found' })
  findOne(@Param('id') id: string) {
    return this.productsService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Partially update a product',
    description:
      'The images array is persisted as supplied. Existing Firebase objects are not uploaded or deleted automatically. Upload new files through POST /products/images first; delete removed files explicitly through DELETE /products/images.',
  })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiOkResponse({ description: 'Product updated' })
  update(@Param('id') id: string, @Body() dto: UpdateProductDto) {
    return this.productsService.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a product' })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiOkResponse({ description: 'Deleted product' })
  remove(@Param('id') id: string) {
    return this.productsService.remove(id);
  }
}
