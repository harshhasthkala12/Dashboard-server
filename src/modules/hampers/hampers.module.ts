import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Product, ProductSchema } from '../products/schemas/product.schema';
import { HampersController } from './hampers.controller';
import { HampersService } from './hampers.service';
import { Hamper, HamperSchema } from './schemas/hamper.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Hamper.name, schema: HamperSchema },
      { name: Product.name, schema: ProductSchema },
    ]),
  ],
  controllers: [HampersController],
  providers: [HampersService],
})
export class HampersModule {}
