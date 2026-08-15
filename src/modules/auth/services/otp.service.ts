import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Otp, OtpDocument } from '../schemas/otp.schema';

@Injectable()
export class OtpService {

    constructor(
        @InjectModel(Otp.name)
        private readonly otpModel: Model<OtpDocument>,
    ) { }

    private generateOtp(): string {
        return Math.floor(
            100000 + Math.random() * 900000,
        ).toString();
    }

    async createOtp(email: string) {

        const otp = this.generateOtp();

        await this.otpModel.deleteMany({ email });

        const expiresAt = new Date(
            Date.now() + 5 * 60 * 1000,
        );

        await this.otpModel.create({
            email,
            otp,
            expiresAt,
        });

        return otp;
    }

    async verifyOtp(email: string, otp: string) {
        const record = await this.otpModel.findOne({
            email,
            otp,
        });

        if (!record) {
            throw new BadRequestException('Invalid OTP');
        }

        if (record.expiresAt < new Date()) {
            throw new BadRequestException('OTP expired');
        }

        await this.otpModel.deleteOne({
            _id: record._id,
        });

        return true;
    }
}
