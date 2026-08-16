import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule, JwtModuleOptions } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

import { AdminUser, AdminUserSchema } from './schemas/admin-user.schema';
import { Otp, OtpSchema } from './schemas/otp.schema';

import { MailService } from './services/mail.service';
import { OtpService } from './services/otp.service';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    PassportModule,
    MongooseModule.forFeature([
      {
        name: AdminUser.name,
        schema: AdminUserSchema,
      },
      {
        name: Otp.name,
        schema: OtpSchema,
      },
    ]),

    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService): JwtModuleOptions => ({
        secret: config.get<string>('jwt.secret'),
        signOptions: {
          expiresIn: config.get('jwt.expiresIn') as any,
        },
      }),
    }),
  ],

  controllers: [AuthController],

  providers: [AuthService, MailService, OtpService, JwtStrategy],
})
export class AuthModule {}
