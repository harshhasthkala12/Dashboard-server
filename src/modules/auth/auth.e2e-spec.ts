import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { OtpChallenge, OtpSendLimit } from './schemas/otp-challenge.schema';

type Row = Record<string, unknown> & { _id: string };
type Filter = Record<string, unknown>;
function matches(row: Row, filter: Filter): boolean {
  return Object.entries(filter).every(([key, value]) => {
    const actual = row[key];
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      const check = value as Record<string, unknown>;
      if ('$gt' in check)
        return actual instanceof Date && actual > (check.$gt as Date);
      if ('$lte' in check)
        return actual instanceof Date && actual <= (check.$lte as Date);
      if ('$lt' in check)
        return typeof actual === 'number' && actual < (check.$lt as number);
    }
    return actual === value;
  });
}
function memoryModel() {
  const rows = new Map<string, Row>();
  return {
    rows,
    findOne: (filter: Filter) => ({
      lean: () =>
        Promise.resolve(
          [...rows.values()].find((row) => matches(row, filter)) ?? null,
        ),
    }),
    create: (row: Row) => {
      rows.set(row._id, { ...row });
      return Promise.resolve(row);
    },
    deleteOne: (filter: Filter) => {
      if (typeof filter._id === 'string') rows.delete(filter._id);
      return Promise.resolve();
    },
    updateOne: (filter: Filter, update: { $inc?: Record<string, number> }) => {
      const row = [...rows.values()].find((item) => matches(item, filter));
      if (row && update.$inc)
        for (const [key, amount] of Object.entries(update.$inc))
          row[key] = (row[key] as number) + amount;
      return Promise.resolve({ modifiedCount: row ? 1 : 0 });
    },
    findOneAndUpdate: (
      filter: Filter,
      update: {
        $set?: Filter;
        $inc?: Record<string, number>;
        $setOnInsert?: Filter;
      },
      options: { upsert?: boolean },
    ) => {
      let row = [...rows.values()].find((item) => matches(item, filter));
      if (!row && options.upsert) {
        const id = filter._id as string;
        if (rows.has(id))
          throw Object.assign(new Error('Duplicate key'), { code: 11000 });
        row = { _id: id, ...update.$setOnInsert };
        rows.set(id, row);
      }
      if (!row) return Promise.resolve(null);
      if (update.$set) Object.assign(row, update.$set);
      if (update.$inc)
        for (const [key, amount] of Object.entries(update.$inc))
          row[key] = ((row[key] as number) ?? 0) + amount;
      return Promise.resolve(row);
    },
  };
}

describe('Auth endpoints', () => {
  const jwtSecret = 'test-jwt-secret-that-is-long-enough';
  const issuerSecret = 'test-issuer-secret-that-is-long-enough';
  const otpSecret = 'test-otp-secret-that-is-different-and-long-enough';
  const challenges = memoryModel();
  const limits = memoryModel();
  let app: INestApplication<App>;
  let jwt: JwtService;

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
        { provide: getModelToken(OtpChallenge.name), useValue: challenges },
        { provide: getModelToken(OtpSendLimit.name), useValue: limits },
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: (key: string) => {
              if (key === 'jwt.secret') return jwtSecret;
              if (key === 'auth.issuerSecret') return issuerSecret;
              if (key === 'auth.otpHmacSecret') return otpSecret;
              throw new Error(`Unexpected config key: ${key}`);
            },
          },
        },
      ],
    }).compile();
    jwt = moduleRef.get(JwtService);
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
  beforeEach(() => {
    challenges.rows.clear();
    limits.rows.clear();
  });

  async function challenge(email: string, otp: string) {
    const response = await request(app.getHttpServer())
      .post('/auth/challenge')
      .set('X-Auth-Issuer-Secret', issuerSecret)
      .send({ email, otp })
      .expect(200);
    return (response.body as { challengeId: string }).challengeId;
  }
  async function login(
    email: string,
    challengeId: string,
    otp: string,
    status = 200,
  ) {
    return request(app.getHttpServer())
      .post('/auth/login')
      .set('X-Auth-Issuer-Secret', issuerSecret)
      .send({ email, challengeId, otp })
      .expect(status);
  }

  it('closes email-only issuance and requires the issuer secret', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .set('X-Auth-Issuer-Secret', issuerSecret)
      .send({ email: 'admin@example.com' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/auth/challenge')
      .send({ email: 'admin@example.com', otp: '123456' })
      .expect(403);
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'admin@example.com',
        challengeId: '123e4567-e89b-42d3-a456-426614174000',
        otp: '123456',
      })
      .expect(403);
  });

  it('signs only after a correct OTP and rejects reuse', async () => {
    const id = await challenge('admin@example.com', '123456');
    await login('admin@example.com', id, '654321', 401);
    const response = await login('admin@example.com', id, '123456');
    const token = (response.body as { token: string }).token;
    expect(jwt.verify(token)).toEqual(
      expect.objectContaining({ sub: 'admin@example.com' }),
    );
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    await login('admin@example.com', id, '123456', 401);
  });

  it('permits exactly one concurrent verification and caps concurrent wrong attempts', async () => {
    const id = await challenge('admin@example.com', '123456');
    const results = await Promise.all(
      Array.from({ length: 2 }, () =>
        login('admin@example.com', id, '123456', 200).then(
          () => 200,
          () => 401,
        ),
      ),
    );
    expect(results.sort()).toEqual([200, 401]);
    const other = await challenge('admin@example.com', '234567');
    await Promise.all(
      Array.from({ length: 12 }, () =>
        login('admin@example.com', other, '000000', 401),
      ),
    );
    expect(challenges.rows.get(other)?.failedAttempts).toBe(5);
    await login('admin@example.com', other, '234567', 401);
  });

  it('enforces expiry, resend cooldown, and aggregate send limit', async () => {
    const id = await challenge('admin@example.com', '123456');
    await request(app.getHttpServer())
      .post('/auth/challenge')
      .set('X-Auth-Issuer-Secret', issuerSecret)
      .send({ email: 'admin@example.com', otp: '234567', challengeId: id })
      .expect(429);
    const row = challenges.rows.get(id);
    if (!row) throw new Error('Challenge missing');
    row.expiresAt = new Date(Date.now() - 1);
    await login('admin@example.com', id, '123456', 401);
    for (let i = 0; i < 9; i++) await challenge('admin@example.com', '123456');
    await request(app.getHttpServer())
      .post('/auth/challenge')
      .set('X-Auth-Issuer-Secret', issuerSecret)
      .send({ email: 'admin@example.com', otp: '123456' })
      .expect(429);
  });

  it('keeps two device JWTs and pending challenges independent', async () => {
    const [a, b] = await Promise.all([
      challenge('admin@example.com', '123456'),
      challenge('admin@example.com', '234567'),
    ]);
    const tokenA = (
      (await login('admin@example.com', a, '123456')).body as { token: string }
    ).token;
    const tokenB = (
      (await login('admin@example.com', b, '234567')).body as { token: string }
    ).token;
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
    const expired = jwt.sign(
      { sub: 'admin@example.com', email: 'admin@example.com' },
      { expiresIn: -1 },
    );
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${expired}`)
      .expect(401);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
  });

  it('resending one device does not invalidate another device challenge', async () => {
    const a = await challenge('admin@example.com', '123456');
    const b = await challenge('admin@example.com', '234567');
    const row = challenges.rows.get(a);
    if (!row) throw new Error('Challenge missing');
    row.lastSentAt = new Date(Date.now() - 61_000);
    await request(app.getHttpServer())
      .post('/auth/challenge')
      .set('X-Auth-Issuer-Secret', issuerSecret)
      .send({ email: 'admin@example.com', challengeId: a, otp: '345678' })
      .expect(200);
    await login('admin@example.com', a, '123456', 401);
    await login('admin@example.com', a, '345678', 200);
    await login('admin@example.com', b, '234567', 200);
  });

  it('consumes the OTP and offers recovery if JWT signing fails', async () => {
    const id = await challenge('admin@example.com', '123456');
    const sign = jest.spyOn(jwt, 'sign').mockImplementationOnce(() => {
      throw new Error('sign failed');
    });
    await login('admin@example.com', id, '123456', 503);
    sign.mockRestore();
    await login('admin@example.com', id, '123456', 401);
    const newId = await challenge('admin@example.com', '234567');
    await login('admin@example.com', newId, '234567', 200);
  });

  it('preserves previously issued compatible JWTs', async () => {
    const previous = jwt.sign({
      sub: 'admin@example.com',
      email: 'admin@example.com',
    });
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${previous}`)
      .expect(200);
  });

  it('does not issue a JWT when MongoDB challenge lookup fails', async () => {
    const id = await challenge('admin@example.com', '123456');
    const lookup = jest
      .spyOn(challenges, 'findOne')
      .mockImplementationOnce(() => {
        throw new Error('MongoDB unavailable');
      });
    const response = await login('admin@example.com', id, '123456', 500);
    lookup.mockRestore();
    expect((response.body as Record<string, unknown>).token).toBeUndefined();
    await login('admin@example.com', id, '123456', 200);
  });
});
