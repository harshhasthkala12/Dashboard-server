import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { extname } from 'path';
import {
  StorageService,
  type UploadedImage,
} from '../../firebase/storage.service';
import {
  CreateReviewDto,
  EditReviewDto,
  ReviewQueryDto,
} from './dto/review.dto';
import { ReviewAuthGuard } from './review-auth.guard';
import type { ReviewRequest } from './review-auth.guard';
import { ReviewsService } from './reviews.service';

@ApiTags('reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(
    private readonly reviews: ReviewsService,
    private readonly storage: StorageService,
  ) {}

  @Post('images')
  @UseGuards(ReviewAuthGuard)
  @UseInterceptors(
    FilesInterceptor('images', 5, {
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_request, file, callback) => {
        const allowed = new Map([
          ['.jpg', 'image/jpeg'],
          ['.jpeg', 'image/jpeg'],
          ['.png', 'image/png'],
          ['.gif', 'image/gif'],
          ['.webp', 'image/webp'],
        ]);
        callback(
          null,
          allowed.get(extname(file.originalname).toLowerCase()) ===
            file.mimetype,
        );
      },
    }),
  )
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Upload review images to Firebase Storage' })
  async uploadImages(
    @UploadedFiles() files: UploadedImage[],
    @Req() request: ReviewRequest,
  ) {
    if (request.reviewActor.kind !== 'customer' || !request.reviewActor.uid)
      throw new ForbiddenException('Customer authentication required');
    if (!files?.length)
      throw new BadRequestException('At least one valid image is required');
    return {
      images: await Promise.all(
        files.map((file) =>
          this.storage.uploadReviewImage(request.reviewActor.uid!, file),
        ),
      ),
    };
  }

  @Post()
  @UseGuards(ReviewAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Create a review with a Firebase customer ID token',
  })
  create(@Body() dto: CreateReviewDto, @Req() request: ReviewRequest) {
    return this.reviews.create(dto, request.reviewActor);
  }

  @Get('product/:productId')
  @ApiOperation({ summary: 'Get public product reviews' })
  productReviews(
    @Param('productId') id: string,
    @Query() query: ReviewQueryDto,
  ) {
    return this.reviews.productReviews(id, query);
  }

  @Get('customer/:customerId')
  @UseGuards(ReviewAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get reviews for the authenticated customer' })
  customerReviews(
    @Param('customerId') id: string,
    @Query() query: ReviewQueryDto,
    @Req() request: ReviewRequest,
  ) {
    return this.reviews.customerReviews(id, query, request.reviewActor);
  }

  @Get(':reviewId')
  @ApiOperation({ summary: 'Get one public review' })
  one(@Param('reviewId') id: string) {
    return this.reviews.one(id);
  }

  @Put(':reviewId')
  @UseGuards(ReviewAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update your review with a Firebase customer ID token',
  })
  update(
    @Param('reviewId') id: string,
    @Body() dto: EditReviewDto,
    @Req() request: ReviewRequest,
  ) {
    return this.reviews.update(id, dto, request.reviewActor);
  }

  @Delete(':reviewId')
  @UseGuards(ReviewAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Delete your review, or delete as a dashboard administrator',
  })
  remove(@Param('reviewId') id: string, @Req() request: ReviewRequest) {
    return this.reviews.remove(id, request.reviewActor);
  }
}
