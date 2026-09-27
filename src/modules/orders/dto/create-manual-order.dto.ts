import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  Equals,
  IsDateString,
  IsArray,
  IsDefined,
  IsEmail,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Min,
  Validate,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { DiscountValueConstraint } from '../../discount/dto/discount-validation';
import { DiscountMode, DiscountType } from '../../discount/enums/discount.enum';
import { OrderStatus, PaymentMethod, PaymentStatus } from '../enums/order.enum';

export class ManualOrderCustomerDto {
  @ApiProperty()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  customerName: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  guestPhone: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  guestEmail?: string;
}

export class ManualOrderAddressDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  fullName: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  addressLine1: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  addressLine2?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  city: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  state: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  postalCode: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  country: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  landmark?: string;
}

export class ManualOrderVariantSnapshotDto {
  @ApiProperty({ example: 'HHK-000001' })
  @IsString()
  @IsNotEmpty()
  sku: string;

  @ApiProperty({ example: 'Blue / Medium' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ minimum: 0, example: 999 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  price: number;

  @ApiProperty({ type: 'object', additionalProperties: true, default: {} })
  @IsObject()
  attributes: Record<string, unknown> = {};

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  imageUrl?: string;
}

export class ManualOrderItemDto {
  @ApiPropertyOptional({
    description:
      'Deprecated legacy input. Accepted for transition but never stored on new orders.',
  })
  @ValidateIf((item: ManualOrderItemDto) => item.variantSnapshot === undefined)
  @IsMongoId()
  productId?: string;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  @IsString()
  variantId?: string;

  @ApiPropertyOptional({ deprecated: true })
  @ValidateIf((item: ManualOrderItemDto) => item.variantSnapshot === undefined)
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiPropertyOptional({ deprecated: true })
  @IsOptional()
  @IsString()
  imageUrl?: string;

  @ApiPropertyOptional({ type: () => ManualOrderVariantSnapshotDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ManualOrderVariantSnapshotDto)
  variantSnapshot?: ManualOrderVariantSnapshotDto;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiPropertyOptional({
    minimum: 0,
    deprecated: true,
    description:
      'Deprecated legacy input. Use variantSnapshot.price for new requests.',
  })
  @ValidateIf((item: ManualOrderItemDto) => item.variantSnapshot === undefined)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice?: number;

  @ApiProperty({ minimum: 0 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  subtotal: number;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    deprecated: true,
  })
  @IsOptional()
  @IsObject()
  attributes?: Record<string, unknown>;
}

export class ManualOrderPricingDto {
  @ApiProperty({ minimum: 0 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  subtotal: number;

  @ApiPropertyOptional({ minimum: 0, default: 0 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discount: number = 0;

  @ApiPropertyOptional({ minimum: 0, default: 0 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  shippingFee: number = 0;

  @ApiProperty({ minimum: 0 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  grandTotal: number;

  @ApiPropertyOptional({ enum: ['INR'], default: 'INR' })
  @Equals('INR')
  currency: string = 'INR';
}

export class ManualOrderPaymentDto {
  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @ApiProperty({ enum: PaymentStatus })
  @IsEnum(PaymentStatus)
  status: PaymentStatus;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  onlineAmount?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  codAmount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  merchantOrderId?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional()
  @IsDateString({ strict: true })
  paidAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  transactionId?: string;
}

export class ManualOrderAppliedDiscountDto {
  @ApiProperty({ example: 'DISC-0001' })
  @IsString()
  @IsNotEmpty()
  discountId: string;

  @ApiProperty({ example: 'Diwali Offer' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ enum: DiscountMode })
  @IsEnum(DiscountMode)
  discountMode: DiscountMode;

  @ApiProperty({ enum: DiscountType })
  @IsEnum(DiscountType)
  discountType: DiscountType;

  @ApiProperty({ minimum: 1 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Validate(DiscountValueConstraint)
  value: number;
}

export class CreateManualOrderDto {
  @ApiProperty({ type: ManualOrderCustomerDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => ManualOrderCustomerDto)
  customer: ManualOrderCustomerDto;

  @ApiProperty({ type: [ManualOrderItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ManualOrderItemDto)
  items: ManualOrderItemDto[];

  @ApiProperty({ type: ManualOrderPricingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => ManualOrderPricingDto)
  pricing: ManualOrderPricingDto;

  @ApiPropertyOptional({ type: ManualOrderAppliedDiscountDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ManualOrderAppliedDiscountDto)
  appliedDiscount?: ManualOrderAppliedDiscountDto;

  @ApiProperty({ type: ManualOrderAddressDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => ManualOrderAddressDto)
  shipping: ManualOrderAddressDto;

  @ApiProperty({ type: ManualOrderAddressDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => ManualOrderAddressDto)
  billing: ManualOrderAddressDto;

  @ApiProperty({ type: ManualOrderPaymentDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => ManualOrderPaymentDto)
  payment: ManualOrderPaymentDto;

  @ApiPropertyOptional({ enum: OrderStatus, default: OrderStatus.PENDING })
  @IsEnum(OrderStatus)
  status: OrderStatus = OrderStatus.PENDING;
}
