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
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiInternalServerErrorResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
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
import { ProductExceptionFilter } from './filters/product-exception.filter';
import { productResponse } from './product-response';

const errorExample = (code: string, message: string) => ({
  success: false,
  timestamp: '2026-08-23T12:00:00.000Z',
  error: { code, message },
});

@ApiTags('products')
@ApiBearerAuth()
@ApiBadRequestResponse({
  description: 'Validation failed',
  schema: { example: errorExample('VALIDATION_ERROR', 'Validation failed') },
})
@ApiUnauthorizedResponse({
  description: 'Missing, invalid, or expired bearer token',
  schema: { example: errorExample('UNAUTHORIZED', 'Unauthorized') },
})
@ApiInternalServerErrorResponse({
  description: 'Unhandled server error',
  schema: {
    example: errorExample('INTERNAL_SERVER_ERROR', 'Internal server error'),
  },
})
@UseGuards(JwtAuthGuard)
@UseFilters(ProductExceptionFilter)
@Controller('products')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly storageService: StorageService,
  ) {}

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
        success: true,
        timestamp: '2026-08-23T12:00:00.000Z',
        data: {
          products: [],
          pagination: {
            page: 1,
            limit: 20,
            total: 100,
            totalPages: 5,
          },
        },
      },
    },
  })
  async findAll(@Query() query: ProductQueryDto) {
    return productResponse(await this.productsService.findAll(query));
  }

  @Post()
  @ApiOperation({
    summary: 'Create a product',
    description:
      'To create a product with images, first generate a 10-character alphanumeric productId in the frontend, upload files through POST /products/images using that ID, then submit the same productId and the returned Firebase URLs in images. If productId is omitted, the backend generates one, which is suitable only when no pre-uploaded images need to be associated.',
  })
  @ApiCreatedResponse({
    description: 'Created product in the standard success envelope',
  })
  @ApiConflictResponse({
    description: 'Slug, productId, or variant SKU conflict',
    schema: {
      example: errorExample(
        'PRODUCT_CONFLICT',
        'Product slug or variant SKU already exists',
      ),
    },
  })
  async create(@Body() dto: CreateProductDto) {
    return productResponse(await this.productsService.create(dto));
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
      'Uploads images before product creation or update. Files are stored at product_images/{productId}/{originalFilename}. Add the returned URLs to the images array in the subsequent POST /products or PATCH /products/:id request. Product images are displayed in ascending position order; the lowest position is primary.',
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
    schema: {
      example: {
        success: true,
        timestamp: '2026-08-23T12:00:00.000Z',
        data: {
          images: [
            {
              url: 'https://firebasestorage.googleapis.com/example',
              path: 'product_images/AbC123xyz0/image.jpg',
            },
          ],
        },
      },
    },
  })
  @ApiConflictResponse({
    description: 'An object with the same productId and filename exists',
    schema: {
      example: errorExample(
        'PRODUCT_CONFLICT',
        'An image named "image.jpg" already exists for this product',
      ),
    },
  })
  async uploadImages(
    @Body() dto: UploadProductImagesDto,
    @UploadedFiles() files: UploadedImage[],
  ) {
    if (!files?.length)
      throw new BadRequestException('At least one image is required');
    return productResponse({
      images: await Promise.all(
        files.map((file) =>
          this.storageService.uploadImage(dto.productId, file),
        ),
      ),
    });
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get product statistics' })
  @ApiOkResponse({
    description: 'Total and active product counts',
    schema: {
      example: productResponse({ totalProducts: 120, activeProducts: 85 }),
    },
  })
  async getStats() {
    return productResponse(await this.productsService.getStats());
  }

  @Delete('images')
  @ApiOperation({
    summary: 'Delete a product image from Firebase Storage',
    description:
      'Deletes only the exact Firebase object identified by path. Remove its URL from the product images array separately through PATCH /products/:id.',
  })
  @ApiOkResponse({ description: 'Image deletion result in success envelope' })
  @ApiNotFoundResponse({
    description: 'Firebase image not found',
    schema: { example: errorExample('PRODUCT_NOT_FOUND', 'Image not found') },
  })
  async deleteImage(@Body() dto: DeleteProductImageDto) {
    return productResponse(await this.storageService.deleteImage(dto.path));
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one product by ObjectId' })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiOkResponse({ description: 'Product found' })
  @ApiNotFoundResponse({
    description: 'Product not found',
    schema: { example: errorExample('PRODUCT_NOT_FOUND', 'Product not found') },
  })
  async findOne(@Param('id') id: string) {
    return productResponse(await this.productsService.findOne(id));
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Partially update a product',
    description:
      'The images array is persisted as supplied. Existing Firebase objects are not uploaded or deleted automatically. Upload new files through POST /products/images first; delete removed files explicitly through DELETE /products/images.',
  })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiOkResponse({ description: 'Product updated' })
  @ApiNotFoundResponse({
    description: 'Product not found',
    schema: { example: errorExample('PRODUCT_NOT_FOUND', 'Product not found') },
  })
  @ApiConflictResponse({
    description: 'Slug, productId, or variant SKU conflict',
    schema: {
      example: errorExample(
        'PRODUCT_CONFLICT',
        'Product slug or variant SKU already exists',
      ),
    },
  })
  async update(@Param('id') id: string, @Body() dto: UpdateProductDto) {
    return productResponse(await this.productsService.update(id, dto));
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a product' })
  @ApiParam({ name: 'id', example: '507f1f77bcf86cd799439011' })
  @ApiOkResponse({ description: 'Deleted product' })
  @ApiNotFoundResponse({
    description: 'Product not found',
    schema: { example: errorExample('PRODUCT_NOT_FOUND', 'Product not found') },
  })
  async remove(@Param('id') id: string) {
    return productResponse(await this.productsService.remove(id));
  }
}
