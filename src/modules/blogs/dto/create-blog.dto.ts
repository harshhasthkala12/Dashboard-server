import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsDefined,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { BLOG_STATUS, Blog } from '../schemas/blog.schema';

export class BlogCoverImageDto {
  @ApiProperty({ example: 'https://example.com/blog-cover.jpg' })
  @IsString()
  @IsNotEmpty()
  url!: string;

  @ApiPropertyOptional({ example: 'Personalized wedding gifts' })
  @IsOptional()
  @IsString()
  altText?: string;
}

export class BlogSeoDto {
  @ApiProperty({ example: '10 Personalized Gifts for Every Occasion' })
  @IsString()
  @IsNotEmpty()
  metaTitle!: string;

  @ApiProperty({ example: 'Discover thoughtful personalized gift ideas.' })
  @IsString()
  @IsNotEmpty()
  metaDescription!: string;

  @ApiPropertyOptional({ type: [String], default: [] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];
}

export class CreateBlogDto {
  @ApiProperty({ example: '10 Personalized Gifts' })
  @IsString()
  @IsNotEmpty()
  title!: Blog['title'];

  @ApiPropertyOptional({ example: '10-personalized-gifts' })
  @IsOptional()
  @IsString()
  slug?: Blog['slug'];

  @ApiProperty({ example: 'Thoughtful personalized gifts for every occasion.' })
  @IsString()
  @IsNotEmpty()
  excerpt!: Blog['excerpt'];

  @ApiProperty({ example: '<p>Personalized gifts make every moment...</p>' })
  @IsString()
  @IsNotEmpty()
  content!: Blog['content'];

  @ApiProperty({ type: BlogCoverImageDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => BlogCoverImageDto)
  coverImage!: BlogCoverImageDto;

  @ApiProperty({ example: 'Harsh Hasthkala' })
  @IsString()
  @IsNotEmpty()
  author!: Blog['author'];

  @ApiPropertyOptional({ type: [String], default: [] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: Blog['tags'];

  @ApiPropertyOptional({ enum: BLOG_STATUS, default: BLOG_STATUS.DRAFT })
  @IsOptional()
  @IsEnum(BLOG_STATUS)
  status?: Blog['status'];

  @ApiProperty({ type: BlogSeoDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => BlogSeoDto)
  seo!: BlogSeoDto;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsDateString()
  publishedAt?: string;
}
