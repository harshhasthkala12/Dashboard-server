import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class DeleteProductImageDto {
  @ApiProperty({
    example: 'product_images/AbC123xyz0/image1.jpg',
  })
  @IsString()
  @Matches(/^product_images\/[A-Za-z0-9]{10}\/(?!.*\.\.).+[^/]$/, {
    message:
      'path must be a valid object path under product_images/{productId}/',
  })
  path!: string;
}
