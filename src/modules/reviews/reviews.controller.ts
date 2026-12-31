import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Get,
  Param,
  Patch,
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
  AdminCreateReviewDto,
  AdminReviewQueryDto,
  EditReviewDto,
  ModerateReviewDto,
  ReviewQueryDto,
} from './dto/review.dto';
import { OptionalReviewAuthGuard, ReviewAuthGuard } from './review-auth.guard';
import type { ReviewRequest } from './review-auth.guard';
import { ReviewsService } from './reviews.service';

@ApiTags('reviews')
@Controller('reviews')
export class ReviewsController {
  private readonly guestAttempts = new Map<
    string,
    { count: number; reset: number }
  >();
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
    const owner =
      request.reviewActor.kind === 'admin'
        ? request.reviewActor.email
        : request.reviewActor.uid;
    if (!owner) throw new ForbiddenException('Authentication required');
    if (!files?.length)
      throw new BadRequestException('At least one valid image is required');
    return {
      images: await Promise.all(
        files.map((file) => this.storage.uploadReviewImage(owner, file)),
      ),
    };
  }

  @Post()
  @UseGuards(OptionalReviewAuthGuard)
  @ApiOperation({ summary: 'Create a guest or Firebase customer review' })
  create(@Body() dto: CreateReviewDto, @Req() request: ReviewRequest) {
    if (!request.reviewActor) this.limitGuest(request.ip ?? 'unknown');
    return this.reviews.create(dto, request.reviewActor);
  }

  @Post('admin')
  @UseGuards(ReviewAuthGuard)
  @ApiBearerAuth()
  adminCreate(
    @Body() dto: AdminCreateReviewDto,
    @Req() request: ReviewRequest,
  ) {
    return this.reviews.adminCreate(dto, request.reviewActor);
  }

  @Get('admin')
  @UseGuards(ReviewAuthGuard)
  @ApiBearerAuth()
  adminList(
    @Query() query: AdminReviewQueryDto,
    @Req() request: ReviewRequest,
  ) {
    return this.reviews.adminReviews(query, request.reviewActor);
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
  @ApiOperation({ summary: 'Update your review or update as an administrator' })
  update(
    @Param('reviewId') id: string,
    @Body() dto: EditReviewDto,
    @Req() request: ReviewRequest,
  ) {
    return this.reviews.update(id, dto, request.reviewActor);
  }

  @Patch(':reviewId/status')
  @UseGuards(ReviewAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Approve or reject a review as an administrator' })
  moderate(
    @Param('reviewId') id: string,
    @Body() body: ModerateReviewDto,
    @Req() request: ReviewRequest,
  ) {
    if (body?.status !== 'approved' && body?.status !== 'rejected')
      throw new BadRequestException('Status must be approved or rejected');
    return this.reviews.moderate(id, body.status, request.reviewActor);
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

  private limitGuest(ip: string) {
    const now = Date.now();
    const attempt = this.guestAttempts.get(ip);
    const current =
      attempt && attempt.reset > now
        ? attempt
        : { count: 0, reset: now + 60 * 60_000 };
    if (current.count >= 5)
      throw new HttpException(
        'Too many guest reviews. Try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    current.count += 1;
    this.guestAttempts.set(ip, current);
  }
}
