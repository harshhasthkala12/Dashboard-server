import { Transform, TransformFnParams } from 'class-transformer';
import { IsEmail, IsUUID, Matches } from 'class-validator';

export class LoginDto {
  @Transform(({ value }: TransformFnParams): unknown => {
    const input: unknown = value;
    return typeof input === 'string' ? input.trim().toLowerCase() : input;
  })
  @IsEmail()
  email!: string;

  @IsUUID()
  challengeId!: string;

  @Matches(/^\d{6}$/)
  otp!: string;
}
