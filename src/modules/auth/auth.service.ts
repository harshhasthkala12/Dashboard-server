import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from './services/mail.service';
import { OtpService } from './services/otp.service';
import { Model } from 'mongoose';
import { AdminUser, AdminUserDocument } from './schemas/admin-user.schema';
import { InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import { VerifyOtpDto } from './dto/verify-otp.dto';

@Injectable()
export class AuthService {
    constructor(
        @InjectModel(AdminUser.name)
        private readonly adminModel: Model<AdminUserDocument>,

        private readonly otpService: OtpService,

        private readonly mailService: MailService,

        private readonly jwtService: JwtService,

        private readonly configService: ConfigService,
    ) { }
    private isAllowedEmail(email: string): boolean {

        const allowed =
            this.configService.get<string[]>('admin.emails') ?? [];

        return allowed.includes(email.toLowerCase());
    }
    async sendOtp(email: string) {

        if (!this.isAllowedEmail(email)) {
            throw new ForbiddenException(
                'This email is not authorized.',
            );
        }

        const otp =
            await this.otpService.createOtp(email);

        await this.mailService.sendOtp(
            email,
            otp,
        );

        return {
            message: 'OTP sent successfully',
        };
    }

    async verifyOtp(dto: VerifyOtpDto) {
        await this.otpService.verifyOtp(
            dto.email,
            dto.otp,
        );

        let admin = await this.adminModel.findOne({
            email: dto.email,
        });

        if (!admin) {
            admin = await this.adminModel.create({
                email: dto.email,
                isVerified: true,
            });
        }

        const token = this.jwtService.sign({
            sub: admin._id,
            email: admin.email,
        });

        return {
            token,
            admin,
        };
    }
}
