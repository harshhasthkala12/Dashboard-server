import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private transporter: nodemailer.Transporter;

  constructor(private readonly configService: ConfigService) {
    this.transporter = nodemailer.createTransport({
      host: this.configService.get('mail.host'),
      port: this.configService.get('mail.port'),
      secure: false,
      auth: {
        user: this.configService.get('mail.user'),
        pass: this.configService.get('mail.pass'),
      },
    });
  }

  async sendOtp(email: string, otp: string) {
    await this.transporter.sendMail({
      from: this.configService.get('mail.from'),
      to: email,
      subject: 'Admin Dashboard Login OTP',
      html: `
        <div style="font-family:Arial,sans-serif">
          <h2>Your Login OTP</h2>

          <p>Your OTP is</p>

          <h1>${otp}</h1>

          <p>This OTP will expire in 5 minutes.</p>

          <p>If you didn't request this email, simply ignore it.</p>
        </div>
      `,
    });
  }
}