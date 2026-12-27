import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import bcrypt from 'bcrypt';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import WebSocket from 'ws';
import { askTheMatch, clearAskCacheForTests } from '../src/ai/askMatch.service.js';
import {
  evaluateCommentaryTrigger,
} from '../src/ai/commentary.service.js';
import {
  generateWithGroq,
  getGroqMetrics,
  GroqError,
  resetGroqLimiterForTests,
  setGroqFetchForTests,
} from '../src/ai/groqClient.js';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { resetEnvCacheForTests } from '../src/config/env.js';
import { Ball } from '../src/models/Ball.js';
import { Commentary } from '../src/models/Commentary.js';
import { Match } from '../src/models/Match.js';
import { User } from '../src/models/User.js';
import { ensureDemoMatch, stopAllSimulators } from '../src/services/simulator.service.js';
import { attachWebSocketServer, closeWebSocketServer } from '../src/ws/wsServer.js';

const TEST_JWT_SECRET = 'test-jwt-secret-must-be-at-least-32-chars-long!!';

let mongoServer: MongoMemoryServer;
let httpServer: http.Server;
let baseUrl: string;
let wsBaseUrl: string;
let adminToken: string;

function groqOk(content: string, model = 'openai/gpt-oss-20b', headers?: Record<string, string>): Response {
  return new Response(
    JSON.stringify({ model, choices: [{ message: { content } }] }),
    { status: 200, headers: { 'Content-Type': 'application/json', ...(headers ?? {}) } },
  );
}

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = mongoServer.getUri();
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.BCRYPT_ROUNDS = '4';
  process.env.CORS_ORIGINS = 'http://localhost:3000';
  process.env.RATE_LIMIT_MAX = '5000';
  process.env.AUTH_RATE_LIMIT_MAX = '500';
  process.env.SIMULATOR_AUTO_START = 'false';
  process.env.GROQ_API_KEY = 'mock-groq-key-never-real';
  process.env.GROQ_MODEL = 'openai/gpt-oss-20b';
  process.env.GROQ_MAX_RPM = '10';
  process.env.GROQ_COMMENTARY_INTERVAL_BALLS = '12';
  process.env.GROQ_ASK_RATE_LIMIT_MAX = '30';
  process.env.GROQ_QUOTA_COOLDOWN_MS = '30000';
  process.env.GROQ_TIMEOUT_MS = '1000';
  resetEnvCacheForTests();

  await connectDatabase(process.env.MONGODB_URI);
  httpServer = http.createServer(createApp());
  attachWebSocketServer(httpServer);
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()));
  const addr = httpServer.address();
  if (!addr || typeof addr === 'string') throw new Error('Bad address');
  baseUrl = `http://127.0.0.1:${addr.port}`;
  wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
});

beforeEach(async () => {
  stopAllSimulators();
  resetGroqLimiterForTests();
  clearAskCacheForTests();
  setGroqFetchForTests(null);
  process.env.GROQ_API_KEY = 'mock-groq-key-never-real';
  process.env.GROQ_MAX_RPM = '10';
  process.env.GROQ_COMMENTARY_INTERVAL_BALLS = '12';
  resetEnvCacheForTests();

  await Promise.all([
    User.deleteMany({}),
    Match.deleteMany({}),
    Ball.deleteMany({}),
    Commentary.deleteMany({}),
  ]);
  await ensureDemoMatch();
  const hash = await bcrypt.hash('Password123!', 4);
  await User.create({
    name: 'Groq Admin',
    email: 'groq-admin@test.com',
    passwordHash: hash,
    role: 'admin',
    badge: 'Admin',
  });
  adminToken = (
    await request(baseUrl).post('/api/auth/login').send({
      email: 'groq-admin@test.com',
      password: 'Password123!',
    })
  ).body.token;
});

after(async () => {
  stopAllSimulators();
  setGroqFetchForTests(null);
  await closeWebSocketServer();
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  await disconnectDatabase();
  await mongoServer.stop();
});

describe('Groq Event-Based Commentary Triggering', () => {
  it('triggers AI commentary only for meaningful events or interval, skipping ordinary deliveries', () => {
    const baseCtx = {
      matchTitle: 'Demo',
      battingTeam: 'India',
      bowlingTeam: 'Australia',
      score: 10,
      wickets: 0,
      oversDisplay: '1.1',
      previousScore: 9,
      previousBatterRuns: 4,
      newBatterRuns: 5,
    };

    assert.equal(evaluateCommentaryTrigger({ seq: 1, isSix: false, isBoundary: false, wicket: { isWicket: false } }, baseCtx, 12).shouldCallAi, false);
    assert.equal(evaluateCommentaryTrigger({ seq: 2, isSix: false, isBoundary: true, wicket: { isWicket: false } }, baseCtx, 12).reason, 'boundary_four');
    assert.equal(evaluateCommentaryTrigger({ seq: 3, isSix: true, isBoundary: false, wicket: { isWicket: false } }, baseCtx, 12).reason, 'six');
    assert.equal(evaluateCommentaryTrigger({ seq: 4, isSix: false, isBoundary: false, wicket: { isWicket: true } }, baseCtx, 12).reason, 'wicket');
    assert.equal(evaluateCommentaryTrigger({ seq: 5, isSix: false, isBoundary: false, wicket: { isWicket: false } }, { ...baseCtx, previousBatterRuns: 49, newBatterRuns: 50 }, 12).reason, 'batter_milestone_50');
    assert.equal(evaluateCommentaryTrigger({ seq: 6, isSix: false, isBoundary: false, wicket: { isWicket: false } }, { ...baseCtx, previousScore: 98, score: 100 }, 12).reason, 'team_milestone_100');
    assert.equal(evaluateCommentaryTrigger({ seq: 7, isSix: false, isBoundary: false, wicket: { isWicket: false } }, { ...baseCtx, inningsCompleted: true }, 12).reason, 'innings_complete');
    assert.equal(evaluateCommentaryTrigger({ seq: 12, isSix: false, isBoundary: false, wicket: { isWicket: false } }, baseCtx, 12).reason, 'interval_12');
  });

  it('skips Groq for ordinary balls and calls Groq for boundaries while persisting and broadcasting all balls', async () => {
    // Reset limiter cleanly inside the test so prior async commentary ticks don't share the window
    resetGroqLimiterForTests();
    let calls = 0;
    setGroqFetchForTests(async () => {
      calls += 1;
      return groqOk('Cracking cover drive races away for four!');
    });

    const wsMessages: Array<{ type: string; seq?: number; source?: string; text?: string }> = [];
    const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=0`);
    await new Promise<void>((resolve) => {
      ws.on('message', (d) => {
        const msg = JSON.parse(d.toString());
        wsMessages.push(msg);
        if (msg.type === 'replay_complete') resolve();
      });
    });

    // Ordinary dot ball -> MUST skip Groq
    const dot = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 0 });
    assert.equal(dot.status, 201);

    // Ordinary single -> MUST skip Groq
    const single = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 1 });
    assert.equal(single.status, 201);

    await new Promise((r) => setTimeout(r, 120));
    assert.equal(calls, 0, 'Ordinary deliveries must NOT call Groq');
    const c1 = await Commentary.findOne({ seq: 1 }).lean();
    assert.equal(c1?.status, 'skipped');
    assert.equal(c1?.source, 'template');

    // Boundary 4 -> MUST call Groq and emit commentary event
    const four = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 4 });
    assert.equal(four.status, 201);

    await new Promise((r) => setTimeout(r, 150));
    assert.equal(calls, 1, 'Boundary must trigger exactly one Groq call');
    const c3 = await Commentary.findOne({ seq: 3 }).lean();
    assert.equal(c3?.status, 'completed');
    assert.equal(c3?.source, 'groq');
    assert.ok(wsMessages.some((m) => m.type === 'commentary' && m.seq === 3 && m.source === 'groq'));
    assert.deepEqual(
      wsMessages.filter((m) => m.type === 'ball').map((m) => m.seq),
      [1, 2, 3],
    );

    ws.close();
  });
});

describe('Groq Client: Error Handling, Rate Limiting, Backoff & Deduplication', () => {
  it('fails immediately without retries on invalid API key (401)', async () => {
    // Reset limiter cleanly inside the test so prior async commentary ticks don't share the window
    resetGroqLimiterForTests();
    let calls = 0;
    setGroqFetchForTests(async () => {
      calls += 1;
      return new Response(JSON.stringify({ error: { message: 'Invalid API Key', code: 'invalid_api_key' } }), { status: 401 });
    });

    await assert.rejects(
      () => generateWithGroq({ prompt: 'test', maxRetries: 2, purpose: 'commentary' }),
      (err: unknown) => err instanceof GroqError && err.code === 'INVALID_API_KEY',
    );
    assert.equal(calls, 1);
  });

  it('fails immediately without retries when model is unavailable (404 / model_not_found)', async () => {
    // Reset limiter cleanly inside the test so prior async commentary ticks don't share the window
    resetGroqLimiterForTests();
    let calls = 0;
    setGroqFetchForTests(async () => {
      calls += 1;
      return new Response(JSON.stringify({ error: { message: 'The model does not exist', code: 'model_not_found' } }), { status: 404 });
    });

    await assert.rejects(
      () => generateWithGroq({ prompt: 'test', maxRetries: 2, purpose: 'commentary' }),
      (err: unknown) => err instanceof GroqError && err.code === 'MODEL_UNAVAILABLE',
    );
    assert.equal(calls, 1);
  });

  it('does not retry when quota is exhausted (429) and engages cooldown immediately', async () => {
    // Reset limiter cleanly inside the test so prior async commentary ticks don't share the window
    resetGroqLimiterForTests();
    let calls = 0;
    setGroqFetchForTests(async () => {
      calls += 1;
      return new Response(
        JSON.stringify({ error: { message: 'Rate limit exceeded: daily quota exceeded for model', code: 'insufficient_quota' } }),
        { status: 429, headers: { 'retry-after': '60' } },
      );
    });

    await assert.rejects(
      () => generateWithGroq({ prompt: 'test', maxRetries: 2, purpose: 'commentary' }),
      (err: unknown) => err instanceof GroqError && err.code === 'QUOTA_EXHAUSTED',
    );
    assert.equal(calls, 1);

    // Subsequent call during cooldown MUST skip without hitting fetch
    await assert.rejects(
      () => generateWithGroq({ prompt: 'test 2', maxRetries: 2, purpose: 'commentary' }),
      (err: unknown) => err instanceof GroqError && err.code === 'COOLDOWN_ACTIVE',
    );
    assert.equal(calls, 1);
    assert.ok(getGroqMetrics().skippedCooldown >= 1);
  });

  it('backs off cleanly on transient HTTP 429 respecting Retry-After header', async () => {
    // Reset limiter cleanly inside the test so prior async commentary ticks don't share the window
    resetGroqLimiterForTests();
    let calls = 0;
    setGroqFetchForTests(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(
          JSON.stringify({ error: { message: 'Rate limit reached, please try again shortly' } }),
          { status: 429, headers: { 'retry-after': '0.2' } },
        );
      }
      return groqOk('Recovered after backoff!');
    });

    const t0 = Date.now();
    const res = await generateWithGroq({ prompt: 'test', maxRetries: 1, purpose: 'commentary' });
    assert.equal(res.text, 'Recovered after backoff!');
    assert.equal(calls, 2);
    assert.ok(Date.now() - t0 >= 400);
  });

  it('handles timeout and network failures cleanly without blocking simulation or WebSocket', async () => {
    setGroqFetchForTests(async (_url, init) => {
      await new Promise((_res, rej) => {
        init.signal?.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          rej(err);
        });
      });
      return groqOk('never');
    });

    const step = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 6 });
    assert.equal(step.status, 201);
    assert.equal(step.body.delivery.seq, 1);
    assert.equal(step.body.delivery.commentarySource, 'template');

    // Network error fallback check
    setGroqFetchForTests(async () => {
      throw new Error('ECONNRESET');
    });
    await assert.rejects(
      () => generateWithGroq({ prompt: 'net test', maxRetries: 0, purpose: 'ask' }),
      (err: unknown) => err instanceof GroqError && err.code === 'NETWORK_ERROR',
    );
  });

  it('enforces global 10 RPM limit across the entire backend', async () => {
    // Reset limiter cleanly inside the test so prior async commentary ticks don't share the window
    resetGroqLimiterForTests();
    let calls = 0;
    setGroqFetchForTests(async () => {
      calls += 1;
      return groqOk(`ok-${calls}`);
    });

    for (let i = 1; i <= 10; i++) {
      const res = await generateWithGroq({ prompt: `q${i}`, maxRetries: 0, purpose: 'ask' });
      assert.equal(res.text, `ok-${i}`);
    }
    assert.equal(calls, 10);

    // 11th request in same minute must be skipped by global limiter
    await assert.rejects(
      () => generateWithGroq({ prompt: 'q11', maxRetries: 0, purpose: 'commentary' }),
      (err: unknown) => err instanceof GroqError && err.code === 'RATE_LIMIT',
    );
    assert.equal(calls, 10);
    assert.equal(getGroqMetrics().skippedRateLimit, 1);
  });

  it('deduplicates simultaneous identical in-flight requests', async () => {
    // Reset limiter cleanly inside the test so prior async commentary ticks don't share the window
    resetGroqLimiterForTests();
    let calls = 0;
    setGroqFetchForTests(async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 80));
      return groqOk('shared response');
    });

    const [a, b, c] = await Promise.all([
      generateWithGroq({ prompt: 'same', dedupKey: 'dup-1', purpose: 'ask' }),
      generateWithGroq({ prompt: 'same', dedupKey: 'dup-1', purpose: 'ask' }),
      generateWithGroq({ prompt: 'same', dedupKey: 'dup-1', purpose: 'ask' }),
    ]);
    assert.equal(calls, 1);
    assert.equal(a.text, 'shared response');
    assert.equal(b.text, 'shared response');
    assert.equal(c.text, 'shared response');
    assert.equal(getGroqMetrics().skippedDuplicate, 2);
  });

  it('caches repeated Ask Match responses on same match seq without calling Groq twice', async () => {
    // Reset limiter cleanly inside the test so prior async commentary ticks don't share the window
    resetGroqLimiterForTests();
    let calls = 0;
    setGroqFetchForTests(async () => {
      calls += 1;
      return groqOk('India are 0/0 in 0 overs.');
    });

    const match = await Match.findOne({ slug: 'demo' }).exec();
    assert.ok(match);

    const r1 = await askTheMatch(match, 'What is the current score?');
    const r2 = await askTheMatch(match, '  what is the current score?  ');
    assert.equal(r1.source, 'groq');
    assert.equal(r2.cached, true);
    assert.equal(calls, 1);
  });

  it('allows predicting Over 2 right after Over 1 completes (before ball 2.1) and locks once Over 2 starts', async () => {
    const fanToken = (
      await request(baseUrl).post('/api/auth/signup').send({
        name: 'Boundary Tester',
        email: 'boundary@test.com',
        password: 'Password123!',
      })
    ).body.token;

    // Bowl exactly 6 legal balls to complete Over 1
    for (let i = 0; i < 6; i++) {
      await request(baseUrl)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step', runs: 1 });
    }

    // Over 1 must be LOCKED
    const ov1 = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    assert.equal(ov1.status, 409);

    // Over 2 must still be OPEN between overs (legalBalls === 6)
    const ov2 = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 2, bucket: '6-10' });
    assert.equal(ov2.status, 201);

    // Bowl ball 2.1 -> Over 2 is now LOCKED
    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 0 });

    const fan2Token = (
      await request(baseUrl).post('/api/auth/signup').send({
        name: 'Late Fan',
        email: 'late@test.com',
        password: 'Password123!',
      })
    ).body.token;

    const ov2Late = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 2, bucket: '0-5' });
    assert.equal(ov2Late.status, 409);
  });

  it('generates and persists 3-highlight AI innings summary when innings ends (G2)', async () => {
    resetGroqLimiterForTests();
    setGroqFetchForTests(async () =>
      groqOk(JSON.stringify({
        highlights: [
          'India finished innings 1 cleanly at 0/10.',
          'All wickets fell inside the opening phase.',
          'Bowlers dominated the contest throughout.',
        ],
      })),
    );

    const wsMessages: Array<{ type: string; innings?: number; highlights?: string[] }> = [];
    const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=0`);
    await new Promise<void>((resolve) => {
      ws.on('message', (d) => {
        const msg = JSON.parse(d.toString());
        wsMessages.push(msg);
        if (msg.type === 'replay_complete') resolve();
      });
    });

    // Take 10 wickets to end innings 1 immediately
    for (let i = 0; i < 10; i++) {
      await request(baseUrl)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step', runs: 0, isWicket: true, wicketType: 'bowled' });
    }

    await new Promise((r) => setTimeout(r, 250));
    const matchDoc = await Match.findOne({ slug: 'demo' }).lean();
    assert.ok(matchDoc?.inningsSummaries?.innings1?.length === 3);
    assert.ok(
      wsMessages.some((m) => m.type === 'innings_summary' && m.innings === 1 && m.highlights?.length === 3),
    );
    ws.close();
  });
});
