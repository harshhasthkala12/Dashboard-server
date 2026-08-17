import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { timingSafeEqual } from 'crypto';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  login(email: string, issuerSecret: string | undefined) {
    if (!this.isValidIssuerSecret(issuerSecret)) {
      throw new ForbiddenException('Invalid auth issuer credentials.');
    }

    const normalizedEmail = email.trim().toLowerCase();
    const token = this.jwtService.sign({
      sub: normalizedEmail,
      email: normalizedEmail,
    });

    return { token };
  }

  private isValidIssuerSecret(candidate: string | undefined): boolean {
    if (!candidate) return false;

    const expected = this.configService.getOrThrow<string>('auth.issuerSecret');
    const candidateBuffer = Buffer.from(candidate);
    const expectedBuffer = Buffer.from(expected);

    return (
      candidateBuffer.length === expectedBuffer.length &&
      timingSafeEqual(candidateBuffer, expectedBuffer)
    );
  }
}
