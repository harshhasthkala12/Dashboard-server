import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';

describe('Auth endpoints', () => {
  const jwtSecret = 'test-jwt-secret-that-is-long-enough';
  const issuerSecret = 'test-issuer-secret-that-is-long-enough';
  let app: INestApplication<App>;
  let jwtService: JwtService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule,
        JwtModule.register({
          secret: jwtSecret,
          signOptions: { expiresIn: '1h' },
        }),
      ],
      controllers: [AuthController],
      providers: [
        AuthService,
        JwtStrategy,
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: (key: string) => {
              if (key === 'jwt.secret') return jwtSecret;
              if (key === 'auth.issuerSecret') return issuerSecret;
              throw new Error(`Unexpected config key: ${key}`);
            },
          },
        },
      ],
    }).compile();

    jwtService = moduleRef.get(JwtService);
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('issues a compatible JWT and accepts it on a guarded endpoint', async () => {
    const loginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .set('X-Auth-Issuer-Secret', issuerSecret)
      .send({ email: ' Admin@Example.com ' })
      .expect(200);

    const responseBody: unknown = loginResponse.body;
    if (
      typeof responseBody !== 'object' ||
      responseBody === null ||
      !('token' in responseBody) ||
      typeof responseBody.token !== 'string'
    ) {
      throw new Error('Login response did not contain a token');
    }
    const token = responseBody.token;
    expect(jwtService.verify(token)).toEqual(
      expect.objectContaining({
        sub: 'admin@example.com',
        email: 'admin@example.com',
      }),
    );

    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect({
        _id: 'admin@example.com',
        email: 'admin@example.com',
        isVerified: true,
      });
  });

  it('rejects an invalid login request', () =>
    request(app.getHttpServer())
      .post('/auth/login')
      .set('X-Auth-Issuer-Secret', issuerSecret)
      .send({ email: 'not-an-email' })
      .expect(400));

  it('rejects calls not made by the trusted auth issuer', () =>
    request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'admin@example.com' })
      .expect(403));

  it.each(['/auth/send-otp', '/auth/verify-otp'])(
    'does not expose POST %s',
    (path) => request(app.getHttpServer()).post(path).send({}).expect(404),
  );
});
