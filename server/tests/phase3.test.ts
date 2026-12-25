import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import bcrypt from 'bcrypt';
import express, { type Express } from 'express';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { resetEnvCacheForTests } from '../src/config/env.js';
import { requireAuth } from '../src/middleware/auth.middleware.js';
import { errorHandler } from '../src/middleware/error.middleware.js';
import { requireRole } from '../src/middleware/role.middleware.js';
import { Match } from '../src/models/Match.js';
import { User } from '../src/models/User.js';

const TEST_JWT_SECRET = 'test-jwt-secret-must-be-at-least-32-chars-long!!';

let mongoServer: MongoMemoryServer;
let app: Express;

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = mongoServer.getUri();
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.BCRYPT_ROUNDS = '4'; // Fast hashing strictly in test env
  process.env.CORS_ORIGINS = 'http://localhost:3000';
  process.env.RATE_LIMIT_MAX = '1000';
  process.env.AUTH_RATE_LIMIT_MAX = '100';
  resetEnvCacheForTests();

  await connectDatabase(process.env.MONGODB_URI);
  app = createApp();
});

beforeEach(async () => {
  await User.deleteMany({});
  await Match.deleteMany({});
});

after(async () => {
  await disconnectDatabase();
  await mongoServer.stop();
});

describe('Phase 3: GET /api/health', () => {
  it('returns 200 with connected database status', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.services.database, 'connected');
    assert.equal(typeof res.body.uptimeSeconds, 'number');
    assert.equal(typeof res.body.timestamp, 'string');
  });
});

describe('Phase 3: POST /api/auth/signup', () => {
  it('creates a fan user, hashes password with bcrypt, returns JWT and public user DTO', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'Rahul Verma',
      email: 'RAHUL@Example.com',
      password: 'StrongPassword123',
    });

    assert.equal(res.status, 201);
    assert.equal(typeof res.body.token, 'string');
    assert.equal(res.body.user.email, 'rahul@example.com');
    assert.equal(res.body.user.name, 'Rahul Verma');
    assert.equal(res.body.user.role, 'fan');
    assert.equal(res.body.user.badge, 'Novice');
    assert.equal(res.body.user.points, 0);
    assert.equal('passwordHash' in res.body.user, false);
    assert.equal('password' in res.body.user, false);

    // Verify stored hash in MongoDB
    const dbUser = await User.findOne({ email: 'rahul@example.com' }).select('+passwordHash').lean();
    assert.ok(dbUser);
    assert.equal(dbUser.role, 'fan');
    assert.notEqual(dbUser.passwordHash, 'StrongPassword123');
    assert.equal(await bcrypt.compare('StrongPassword123', dbUser.passwordHash), true);

    // Verify JWT payload and algorithm
    const decoded = jwt.verify(res.body.token, TEST_JWT_SECRET, { algorithms: ['HS256'] }) as jwt.JwtPayload;
    assert.equal(decoded.sub, dbUser._id.toString());
    assert.equal(decoded.role, 'fan');
  });

  it('rejects self-assignment of admin role on signup (400 VALIDATION_ERROR)', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'Evil User',
      email: 'evil@example.com',
      password: 'StrongPassword123',
      role: 'admin',
    });

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    assert.equal(await User.countDocuments({ email: 'evil@example.com' }), 0);
  });

  it('rejects duplicate email with 409 EMAIL_EXISTS', async () => {
    const payload = {
      name: 'Priya Patel',
      email: 'priya@example.com',
      password: 'StrongPassword123',
    };
    const first = await request(app).post('/api/auth/signup').send(payload);
    assert.equal(first.status, 201);

    const dup = await request(app).post('/api/auth/signup').send({
      ...payload,
      email: 'PRIYA@example.com',
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.body.error.code, 'EMAIL_EXISTS');
  });

  it('rejects invalid input (weak password, bad email, short name)', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'A',
      email: 'not-an-email',
      password: 'short',
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(res.body.error.details));
    assert.ok(res.body.error.details.length >= 3);
  });
});

describe('Phase 3: POST /api/auth/login', () => {
  it('authenticates valid credentials and returns JWT', async () => {
    await request(app).post('/api/auth/signup').send({
      name: 'Ananya Sharma',
      email: 'ananya@example.com',
      password: 'StrongPassword123',
    });

    const res = await request(app).post('/api/auth/login').send({
      email: 'ananya@example.com',
      password: 'StrongPassword123',
    });

    assert.equal(res.status, 200);
    assert.equal(typeof res.body.token, 'string');
    assert.equal(res.body.user.email, 'ananya@example.com');
    assert.equal(res.body.user.role, 'fan');
    assert.equal('passwordHash' in res.body.user, false);
  });

  it('rejects wrong password with generic 401 INVALID_CREDENTIALS', async () => {
    await request(app).post('/api/auth/signup').send({
      name: 'Vikram Singh',
      email: 'vikram@example.com',
      password: 'StrongPassword123',
    });

    const res = await request(app).post('/api/auth/login').send({
      email: 'vikram@example.com',
      password: 'WrongPassword999',
    });
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, 'INVALID_CREDENTIALS');
  });

  it('rejects unknown email with identical generic 401 INVALID_CREDENTIALS', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'missing@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, 'INVALID_CREDENTIALS');
  });

  it('rejects banned user with 403 ACCOUNT_SUSPENDED', async () => {
    const passwordHash = await bcrypt.hash('StrongPassword123', 4);
    await User.create({
      name: 'Banned Fan',
      email: 'banned@example.com',
      passwordHash,
      role: 'fan',
      badge: 'Novice',
      isBanned: true,
    });

    const res = await request(app).post('/api/auth/login').send({
      email: 'banned@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'ACCOUNT_SUSPENDED');
  });
});

describe('Phase 3: Server-side RBAC middleware (requireAuth + requireRole)', () => {
  const rbacApp = express();
  rbacApp.get('/admin-only', requireAuth, requireRole('admin'), (_req, res) => {
    res.json({ ok: true });
  });
  rbacApp.get('/fan-or-admin', requireAuth, requireRole('fan', 'admin'), (req, res) => {
    res.json({ ok: true, role: req.user?.role });
  });
  rbacApp.use(errorHandler);

  it('blocks unauthenticated and tampered JWT requests with 401', async () => {
    const noToken = await request(rbacApp).get('/admin-only');
    assert.equal(noToken.status, 401);

    const forgedToken = jwt.sign({ role: 'admin' }, 'wrong-secret-012345678901234567890', {
      subject: new mongoose.Types.ObjectId().toString(),
      algorithm: 'HS256',
    });
    const badSig = await request(rbacApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${forgedToken}`);
    assert.equal(badSig.status, 401);
  });

  it('blocks fan users from admin-only routes even if JWT claims admin (DB authoritative)', async () => {
    const signupRes = await request(app).post('/api/auth/signup').send({
      name: 'Regular Fan',
      email: 'fan@example.com',
      password: 'StrongPassword123',
    });
    const fanUser = await User.findOne({ email: 'fan@example.com' }).lean();
    assert.ok(fanUser);

    const forbidden = await request(rbacApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${signupRes.body.token}`);
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.body.error.code, 'FORBIDDEN');

    // Forged claim inside validly signed token still loses to DB role check
    const staleAdminToken = jwt.sign({ role: 'admin' }, TEST_JWT_SECRET, {
      subject: fanUser._id.toString(),
      algorithm: 'HS256',
    });
    const staleCheck = await request(rbacApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${staleAdminToken}`);
    assert.equal(staleCheck.status, 403);

    const fanAllowed = await request(rbacApp)
      .get('/fan-or-admin')
      .set('Authorization', `Bearer ${signupRes.body.token}`);
    assert.equal(fanAllowed.status, 200);
    assert.equal(fanAllowed.body.role, 'fan');
  });

  it('allows server-provisioned admin users onto admin-only routes', async () => {
    const passwordHash = await bcrypt.hash('AdminPassword123!', 4);
    await User.create({
      name: 'Seeded Admin',
      email: 'admin@example.com',
      passwordHash,
      role: 'admin',
      badge: 'Admin',
    });

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'admin@example.com',
      password: 'AdminPassword123!',
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.user.role, 'admin');

    const allowed = await request(rbacApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    assert.equal(allowed.status, 200);
    assert.equal(allowed.body.ok, true);
  });
});

describe('Phase 3: GET /api/matches', () => {
  const sampleMatches = [
    {
      slug: 'match-1',
      title: '1st T20I • India tour of Australia',
      format: 'T20',
      maxOversPerInnings: 20,
      status: 'live',
      series: 'Ind vs Aus T20I Series 2026',
      venue: 'MCG',
      team1: { name: 'India', shortName: 'IND', flag: '🇮🇳', color: '#008080' },
      team2: { name: 'Australia', shortName: 'AUS', flag: '🇦🇺', color: '#FFD700' },
      toss: 'Australia won the toss and elected to field.',
      currentInnings: 2,
      lastSeq: 92,
      innings1: { teamName: 'India', score: 184, wickets: 5, legalBalls: 120, runRate: 9.2 },
      innings2: { teamName: 'Australia', score: 142, wickets: 3, legalBalls: 92, target: 185, runRate: 9.26, requiredRunRate: 9.21 },
      winProbability: { team1: 42, team2: 58 },
      summary: 'Australia need 43 runs in 28 balls.',
      aiInsight: 'Competitive chase.',
    },
    {
      slug: 'match-3',
      title: 'Final • IPL 2026 Mega Clash',
      format: 'T20',
      maxOversPerInnings: 20,
      status: 'upcoming',
      series: 'IPL 2026',
      venue: 'Ahmedabad',
      team1: { name: 'Mumbai Indians', shortName: 'MI', flag: '🔵', color: '#004BA0' },
      team2: { name: 'Chennai Super Kings', shortName: 'CSK', flag: '🟡', color: '#FFFF33' },
      toss: 'TBD',
      currentInnings: 1,
      lastSeq: 0,
      innings1: { teamName: 'Mumbai Indians', score: 0, wickets: 0, legalBalls: 0, runRate: 0 },
      innings2: { teamName: 'Chennai Super Kings', score: 0, wickets: 0, legalBalls: 0, runRate: 0 },
      winProbability: { team1: 50, team2: 50 },
      summary: 'Starts soon.',
      aiInsight: 'Dew expected.',
    },
  ];

  it('lists matches and derives oversDisplay/overs from integer legalBalls', async () => {
    await Match.insertMany(sampleMatches);
    const res = await request(app).get('/api/matches');

    assert.equal(res.status, 200);
    assert.equal(res.body.matches.length, 2);
    const indAus = res.body.matches.find((m: { slug: string }) => m.slug === 'match-1');
    assert.ok(indAus);
    assert.equal(indAus.innings1.overs, 20);
    assert.equal(indAus.innings1.oversDisplay, '20');
    assert.equal(indAus.innings2.overs, 15.2);
    assert.equal(indAus.innings2.oversDisplay, '15.2');
    assert.equal(indAus.innings2.legalBalls, 92);
    assert.equal(indAus.lastSeq, 92);
  });

  it('filters by status and format and rejects invalid query values', async () => {
    await Match.insertMany(sampleMatches);

    const liveRes = await request(app).get('/api/matches?status=live&format=T20');
    assert.equal(liveRes.status, 200);
    assert.equal(liveRes.body.matches.length, 1);
    assert.equal(liveRes.body.matches[0].slug, 'match-1');

    const badQuery = await request(app).get('/api/matches?status=invalid_state');
    assert.equal(badQuery.status, 400);
    assert.equal(badQuery.body.error.code, 'VALIDATION_ERROR');
  });
});

describe('Phase 3: Security & Error Handling', () => {
  it('returns 404 JSON envelope on unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });

  it('returns 400 INVALID_JSON on malformed JSON payloads', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{ bad json');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'INVALID_JSON');
  });

  it('strips MongoDB operator keys ($ne) from login request body', async () => {
    await request(app).post('/api/auth/signup').send({
      name: 'Safe User',
      email: 'safe@example.com',
      password: 'StrongPassword123',
    });

    const res = await request(app).post('/api/auth/login').send({
      email: { $ne: '' },
      password: { $ne: '' },
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  });

  it('sets Helmet headers and disables x-powered-by', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.headers['x-powered-by'], undefined);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
  });
});
