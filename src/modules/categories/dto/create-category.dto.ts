import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class CategorySeoDto {
  @ApiPropertyOptional() @IsOptional() @IsString() title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];
}

export class CreateCategoryDto {
  @ApiProperty({ example: 'Wall Decor' }) @IsString() name!: string;
  @ApiProperty({ example: 'wall-decor' }) @IsString() slug!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional({ type: CategorySeoDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CategorySeoDto)
  seo?: CategorySeoDto;
  @ApiPropertyOptional({
    nullable: true,
    description: 'Parent Category ObjectId; null for a root category',
  })
  @IsOptional()
  @IsMongoId()
  parent?: string | null;
  @ApiPropertyOptional({
    type: [String],
    description: 'Direct child category ObjectIds',
  })
  @IsOptional()
  @IsArray()
  @IsMongoId({ each: true })
  children?: string[];
  @ApiPropertyOptional({
    default: 0,
    minimum: 0,
    description: 'Frontend-supplied hierarchy level; persisted as provided',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  level?: number;
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
