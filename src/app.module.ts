import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import configuration from './config/configuration';
import { envValidationSchema } from './config/env.validation';
import { AuthModule } from './modules/auth/auth.module';
import { ProductsModule } from './modules/products/products.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { OrdersModule } from './modules/orders/orders.module';
import { DiscountModule } from './modules/discount/discount.module';
import { CustomersModule } from './modules/customers/customers.module';
import { HampersModule } from './modules/hampers/hampers.module';
import { BlogsModule } from './modules/blogs/blogs.module';
import { ReviewsModule } from './modules/reviews/reviews.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema: envValidationSchema,
    }),

    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.get<string>('database.uri'),
      }),
    }),

    AuthModule,
    ProductsModule,
    CategoriesModule,
    OrdersModule,
    DiscountModule,
    CustomersModule,
    HampersModule,
    BlogsModule,
    ReviewsModule,
  ],

  controllers: [AppController],

  providers: [AppService],
})
export class AppModule {}
