import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type OtpDocument = HydratedDocument<Otp>;

@Schema({
  timestamps: true,
  collection: 'otps',
})
export class Otp {
  @Prop({
    required: true,
    lowercase: true,
  })
  email!: string;

  @Prop({
    required: true,
  })
  otp!: string;

  @Prop({
    required: true,
  })
  expiresAt!: Date;

  @Prop({
    default: 0,
  })
  attempts?: number;
}

export const OtpSchema =
  SchemaFactory.createForClass(Otp);

OtpSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 },
);