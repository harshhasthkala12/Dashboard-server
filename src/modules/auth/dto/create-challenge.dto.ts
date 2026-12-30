import { IsEmail, Matches, IsOptional, IsUUID } from 'class-validator';
import { Transform, TransformFnParams } from 'class-transformer';

export class CreateChallengeDto {
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email!: string;

  @Matches(/^\d{6}$/)
  otp!: string;

  @IsOptional()
  @IsUUID()
  challengeId?: string;
}

export class CancelChallengeDto {
  @IsUUID()
  challengeId!: string;
}
