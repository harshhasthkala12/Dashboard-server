import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { FirebaseService } from '../../firebase/firebase.service';

export interface ReviewActor {
  kind: 'customer' | 'admin';
  uid?: string;
}

export interface ReviewRequest extends Request {
  reviewActor: ReviewActor;
}

@Injectable()
export class ReviewAuthGuard implements CanActivate {
  constructor(
    private readonly firebase: FirebaseService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ReviewRequest>();
    const match = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '');
    if (!match) throw new UnauthorizedException('Bearer token required');
    const token = match[1];
    try {
      const uid = await this.firebase.verifyCustomerToken(token);
      request.reviewActor = { kind: 'customer', uid };
      return true;
    } catch {
      // The existing dashboard JWT is accepted only for administrator deletion.
    }
    if (request.method === 'DELETE') {
      try {
        const payload = await this.jwt.verifyAsync<{
          sub: string;
          email: string;
        }>(token, {
          secret: this.config.getOrThrow<string>('jwt.secret'),
        });
        if (payload.sub && payload.sub === payload.email) {
          request.reviewActor = { kind: 'admin' };
          return true;
        }
      } catch {
        // Invalid dashboard JWT.
      }
    }
    throw new UnauthorizedException('Invalid customer or administrator token');
  }
}
