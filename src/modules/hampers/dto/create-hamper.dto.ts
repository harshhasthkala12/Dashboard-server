import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import type {
  Hamper,
  HamperCustomization,
  HamperImage,
  HamperItem,
} from '../interfaces/hamper.interface';
import {
  HAMPER_MAX_IMAGES,
  HAMPER_MAX_TAGS,
  HAMPER_STATUS,
} from '../schemas/hamper.schema';

export class HamperImageDto {
  @ApiProperty({ example: 'https://firebasestorage.googleapis.com/example' })
  @IsString()
  url!: HamperImage['url'];

  @ApiPropertyOptional({ example: 'Gift hamper' })
  @IsOptional()
  @IsString()
  altText?: HamperImage['altText'];

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  position?: HamperImage['position'];
}

export class HamperCustomizationDto {
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  text?: HamperCustomization['text'];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  images?: HamperCustomization['images'];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  spotifyLink?: HamperCustomization['spotifyLink'];
}

export class HamperItemDto {
  @ApiProperty({
    description: 'Existing Product ObjectId',
    example: '507f1f77bcf86cd799439011',
  })
  @IsMongoId()
  product!: string;

  @ApiProperty({ minimum: 1, example: 2 })
  @IsInt()
  @Min(1)
  quantity!: HamperItem['quantity'];

  @ApiPropertyOptional({ type: HamperCustomizationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => HamperCustomizationDto)
  customization?: HamperCustomizationDto;
}

export class CreateHamperDto {
  @ApiPropertyOptional({
    description:
      'Optional 10-character alphanumeric hamper ID; generated when omitted',
    example: 'HmP123xyz0',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9]{10}$/)
  hamperId?: Hamper['hamperId'];

  @ApiProperty({ example: 'Celebration Gift Hamper' })
  @IsString()
  @MaxLength(200)
  name!: Hamper['name'];

  @ApiProperty({ example: 'celebration-gift-hamper' })
  @IsString()
  @MaxLength(220)
  slug!: Hamper['slug'];

  @ApiPropertyOptional({ example: 'A curated handmade gift hamper' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  shortDescription?: Hamper['shortDescription'];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  longDescription?: Hamper['longDescription'];

  @ApiPropertyOptional({
    type: [HamperImageDto],
    maxItems: HAMPER_MAX_IMAGES,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(HAMPER_MAX_IMAGES)
  @ValidateNested({ each: true })
  @Type(() => HamperImageDto)
  images?: HamperImageDto[];

  @ApiProperty({ type: [HamperItemDto], minItems: 1 })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => HamperItemDto)
  products!: HamperItemDto[];

  @ApiProperty({ example: 2499, minimum: 0 })
  @IsNumber({ allowInfinity: false, allowNaN: false })
  @Min(0)
  pricing!: Hamper['pricing'];

  @ApiPropertyOptional({ type: [String], maxItems: HAMPER_MAX_TAGS })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(HAMPER_MAX_TAGS)
  @IsString({ each: true })
  tags?: Hamper['tags'];

  @ApiPropertyOptional({ enum: HAMPER_STATUS, default: HAMPER_STATUS.DRAFT })
  @IsOptional()
  @IsEnum(HAMPER_STATUS)
  status?: Hamper['status'];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isAvailable?: Hamper['isAvailable'];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isFeatured?: Hamper['isFeatured'];
}
