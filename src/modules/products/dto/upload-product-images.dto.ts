import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class UploadProductImagesDto {
  @ApiProperty({
    description:
      'The same 10-character productId that will be supplied to POST /products, or that already belongs to the product being updated',
    example: 'AbC123xyz0',
  })
  @IsString()
  @Matches(/^[A-Za-z0-9]{10}$/, {
    message: 'productId must be exactly 10 alphanumeric characters',
  })
  productId!: string;
}
