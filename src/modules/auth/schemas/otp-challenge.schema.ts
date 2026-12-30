import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ collection: 'auth_otp_challenges', versionKey: false })
export class OtpChallenge {
  @Prop({ required: true }) _id!: string;
  @Prop({ required: true }) email!: string;
  @Prop({ required: true }) digest!: string;
  @Prop({ required: true }) createdAt!: Date;
  @Prop({ required: true }) expiresAt!: Date;
  @Prop({ required: true, default: 0 }) failedAttempts!: number;
  @Prop({ required: true }) lastSentAt!: Date;
  @Prop({ type: Date, default: null }) consumedAt!: Date | null;
}

export type OtpChallengeDocument = HydratedDocument<OtpChallenge>;
export const OtpChallengeSchema = SchemaFactory.createForClass(OtpChallenge);
OtpChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
OtpChallengeSchema.index({ email: 1, createdAt: -1 });

@Schema({ collection: 'auth_otp_send_limits', versionKey: false })
export class OtpSendLimit {
  @Prop({ required: true }) _id!: string;
  @Prop({ required: true, default: 0 }) count!: number;
  @Prop({ required: true }) expiresAt!: Date;
}

export type OtpSendLimitDocument = HydratedDocument<OtpSendLimit>;
export const OtpSendLimitSchema = SchemaFactory.createForClass(OtpSendLimit);
OtpSendLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
