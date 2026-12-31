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
  email?: string;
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
      // A dashboard JWT is considered only on administrator-capable routes.
    }
    if (
      request.method === 'DELETE' ||
      request.method === 'PUT' ||
      (request.method === 'PATCH' &&
        /\/reviews\/[^/]+\/status(?:\?|$)/.test(request.url ?? '')) ||
      request.url?.startsWith('/reviews/admin') ||
      request.url?.startsWith('/reviews/images')
    ) {
      try {
        const payload = await this.jwt.verifyAsync<{
          sub: string;
          email: string;
        }>(token, {
          secret: this.config.getOrThrow<string>('jwt.secret'),
        });
        if (payload.sub && payload.sub === payload.email) {
          request.reviewActor = { kind: 'admin', email: payload.email };
          return true;
        }
      } catch {
        // Invalid dashboard JWT.
      }
    }
    throw new UnauthorizedException('Invalid customer or administrator token');
  }
}

@Injectable()
export class OptionalReviewAuthGuard implements CanActivate {
  constructor(private readonly firebase: FirebaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ReviewRequest>();
    const authorization = request.headers.authorization;
    if (!authorization) return true;
    const match = /^Bearer (\S+)$/i.exec(authorization);
    if (!match) throw new UnauthorizedException('Invalid bearer token');
    try {
      request.reviewActor = {
        kind: 'customer',
        uid: await this.firebase.verifyCustomerToken(match[1]),
      };
      return true;
    } catch {
      throw new UnauthorizedException('Invalid customer token');
    }
  }
}
