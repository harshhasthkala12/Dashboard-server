import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { BlogComment } from '../schemas/blog.schema';
import { CreateBlogDto } from './create-blog.dto';

export class BlogCommentDto {
  @ApiProperty({ example: 'Customer' })
  @IsString()
  @IsNotEmpty()
  name!: BlogComment['name'];

  @ApiProperty({ example: '+919876543210' })
  @IsString()
  @IsNotEmpty()
  number!: BlogComment['number'];

  @ApiProperty({ example: 'Very helpful article.' })
  @IsString()
  @IsNotEmpty()
  comment!: BlogComment['comment'];
}

export class UpdateBlogDto extends PartialType(CreateBlogDto) {
  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  likes?: number;

  @ApiPropertyOptional({ type: [BlogCommentDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BlogCommentDto)
  comments?: BlogCommentDto[];
}
