import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { createHmac, timingSafeEqual, randomUUID } from 'crypto';
import { Model } from 'mongoose';
import {
  OtpChallenge,
  OtpChallengeDocument,
  OtpSendLimit,
  OtpSendLimitDocument,
} from './schemas/otp-challenge.schema';

const OTP_LIFETIME_MS = 5 * 60_000;
const RESEND_COOLDOWN_MS = 60_000;
const SEND_WINDOW_MS = 10 * 60_000;
const MAX_SENDS_PER_WINDOW = 10;
const MAX_ATTEMPTS = 5;
class TooManyRequestsException extends HttpException {
  constructor(message: string) {
    super(message, HttpStatus.TOO_MANY_REQUESTS);
  }
}

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @InjectModel(OtpChallenge.name)
    private readonly challenges: Model<OtpChallengeDocument>,
    @InjectModel(OtpSendLimit.name)
    private readonly sendLimits: Model<OtpSendLimitDocument>,
  ) {}

  async createChallenge(
    email: string,
    otp: string,
    issuerSecret: string | undefined,
    challengeId?: string,
  ) {
    this.assertIssuer(issuerSecret);
    const now = new Date();
    if (challengeId) {
      const current = await this.challenges
        .findOne({
          _id: challengeId,
          email,
          consumedAt: null,
          expiresAt: { $gt: now },
        })
        .lean();
      if (!current)
        throw new UnauthorizedException(
          'Invalid or expired OTP. Request a new OTP.',
        );
      if (current.lastSentAt.getTime() > now.getTime() - RESEND_COOLDOWN_MS) {
        throw new TooManyRequestsException(
          'Please wait 60 seconds before resending.',
        );
      }
    }
    await this.reserveSend(email, now);
    const id = challengeId ?? randomUUID();
    const digest = this.otpDigest(id, email, otp);
    if (challengeId) {
      const updated = await this.challenges.findOneAndUpdate(
        {
          _id: id,
          email,
          consumedAt: null,
          expiresAt: { $gt: now },
          lastSentAt: { $lte: new Date(now.getTime() - RESEND_COOLDOWN_MS) },
        },
        {
          $set: {
            digest,
            createdAt: now,
            expiresAt: new Date(now.getTime() + OTP_LIFETIME_MS),
            failedAttempts: 0,
            lastSentAt: now,
          },
        },
        { new: true },
      );
      if (!updated)
        throw new TooManyRequestsException(
          'Please request a new OTP or wait before resending.',
        );
    } else {
      await this.challenges.create({
        _id: id,
        email,
        digest,
        createdAt: now,
        expiresAt: new Date(now.getTime() + OTP_LIFETIME_MS),
        failedAttempts: 0,
        lastSentAt: now,
        consumedAt: null,
      });
    }
    return { challengeId: id };
  }

  async cancelChallenge(challengeId: string, issuerSecret: string | undefined) {
    this.assertIssuer(issuerSecret);
    await this.challenges.deleteOne({ _id: challengeId });
    return { cancelled: true };
  }

  async login(
    email: string,
    challengeId: string,
    otp: string,
    issuerSecret: string | undefined,
  ) {
    this.assertIssuer(issuerSecret);
    const now = new Date();
    const filter = {
      _id: challengeId,
      email,
      consumedAt: null,
      expiresAt: { $gt: now },
      failedAttempts: { $lt: MAX_ATTEMPTS },
    };
    const challenge = await this.challenges.findOne(filter).lean();
    if (!challenge)
      throw new UnauthorizedException(
        'Invalid or expired OTP. Request a new OTP.',
      );
    const expected = Buffer.from(challenge.digest, 'hex');
    const actual = Buffer.from(this.otpDigest(challengeId, email, otp), 'hex');
    const valid =
      expected.length === actual.length && timingSafeEqual(expected, actual);
    if (!valid) {
      await this.challenges.updateOne(filter, { $inc: { failedAttempts: 1 } });
      throw new UnauthorizedException(
        'Invalid or expired OTP. Request a new OTP.',
      );
    }
    const consumed = await this.challenges.findOneAndUpdate(
      { ...filter, digest: challenge.digest },
      { $set: { consumedAt: now } },
      { new: true },
    );
    if (!consumed)
      throw new UnauthorizedException(
        'Invalid or expired OTP. Request a new OTP.',
      );
    try {
      return { token: this.jwtService.sign({ sub: email, email }) };
    } catch {
      throw new ServiceUnavailableException(
        'Unable to finish sign-in. Request a new OTP.',
      );
    }
  }

  private otpDigest(challengeId: string, email: string, otp: string) {
    const secret = this.configService.getOrThrow<string>('auth.otpHmacSecret');
    return createHmac('sha256', secret)
      .update(`otp:${challengeId}:${email}:${otp}`)
      .digest('hex');
  }

  private async reserveSend(email: string, now: Date) {
    const window = Math.floor(now.getTime() / SEND_WINDOW_MS);
    const secret = this.configService.getOrThrow<string>('auth.otpHmacSecret');
    const id = createHmac('sha256', secret)
      .update(`send:${email}:${window}`)
      .digest('hex');
    try {
      const result = await this.sendLimits.findOneAndUpdate(
        { _id: id, count: { $lt: MAX_SENDS_PER_WINDOW } },
        {
          $inc: { count: 1 },
          $setOnInsert: { expiresAt: new Date((window + 2) * SEND_WINDOW_MS) },
        },
        { upsert: true, new: true },
      );
      if (!result)
        throw new TooManyRequestsException(
          'Please wait before requesting another OTP.',
        );
    } catch (error) {
      if (error instanceof TooManyRequestsException) throw error;
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code: unknown }).code === 11000
      ) {
        const retry = await this.sendLimits.findOneAndUpdate(
          { _id: id, count: { $lt: MAX_SENDS_PER_WINDOW } },
          { $inc: { count: 1 } },
          { new: true },
        );
        if (retry) return;
        throw new TooManyRequestsException(
          'Please wait before requesting another OTP.',
        );
      }
      throw error;
    }
  }

  private assertIssuer(candidate: string | undefined) {
    const expected = this.configService.getOrThrow<string>('auth.issuerSecret');
    const candidateBuffer = Buffer.from(candidate ?? '');
    const expectedBuffer = Buffer.from(expected);
    if (
      candidateBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(candidateBuffer, expectedBuffer)
    ) {
      throw new ForbiddenException('Invalid auth issuer credentials.');
    }
  }
}
