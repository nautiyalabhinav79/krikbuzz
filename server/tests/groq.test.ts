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
  flushCommentaryBatchesForTests,
  generateBallCommentaryAsync,
  resetCommentaryBatcherForTests,
} from '../src/ai/commentary.service.js';
import {
  generateWithGroq,
  getGroqMetrics,
  GroqError,
  resetGroqLimiterForTests,
  setGroqFetchForTests,
} from '../src/ai/groqClient.js';
import { createApp } from '../src/app.js';
import {
  connectDatabase,
  disconnectDatabase,
  getActiveMatchLockCountForTests,
  withMatchLock,
} from '../src/config/db.js';
import { resetEnvCacheForTests } from '../src/config/env.js';
import { Ball } from '../src/models/Ball.js';
import { Commentary } from '../src/models/Commentary.js';
import { Match } from '../src/models/Match.js';
import { Prediction } from '../src/models/Prediction.js';
import { User } from '../src/models/User.js';
import { ensureDemoMatch, stopAllSimulators } from '../src/services/simulator.service.js';
import {
  recoverUnappliedSettlements,
  setSettlementHookForTests,
  settlePredictionsForOver,
  submitPrediction,
} from '../src/services/prediction.service.js';
import { recordDelivery } from '../src/services/scoring.service.js';
import {
  attachWebSocketServer,
  broadcastBall,
  broadcastRoomEvent,
  closeWebSocketServer,
  getRoomClientCount,
  setReplayBatchHookForTests,
} from '../src/ws/wsServer.js';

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
  setSettlementHookForTests(null);
  setReplayBatchHookForTests(null);
  resetCommentaryBatcherForTests();
  resetGroqLimiterForTests();
  clearAskCacheForTests();
  setGroqFetchForTests(null);
  process.env.GROQ_API_KEY = 'mock-groq-key-never-real';
  process.env.GROQ_MAX_RPM = '10';
  process.env.GROQ_COMMENTARY_INTERVAL_BALLS = '12';
  process.env.GROQ_COMMENTARY_BATCH_SIZE = '4';
  process.env.GROQ_COMMENTARY_BATCH_FLUSH_MS = '10000';
  resetEnvCacheForTests();

  await Promise.all([
    User.deleteMany({}),
    Match.deleteMany({}),
    Ball.deleteMany({}),
    Commentary.deleteMany({}),
    Prediction.deleteMany({}),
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

describe('Groq Micro-Batched & Event-Priority Commentary (Strict M6)', () => {
  it('classifies high-priority events immediately and ordinary deliveries for micro-batching', () => {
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

    const ordinary = evaluateCommentaryTrigger({ seq: 1, isSix: false, isBoundary: false, wicket: { isWicket: false } }, baseCtx, 12);
    assert.equal(ordinary.shouldCallAi, false);
    assert.equal(ordinary.priority, 'batch');
    assert.equal(evaluateCommentaryTrigger({ seq: 2, isSix: false, isBoundary: true, wicket: { isWicket: false } }, baseCtx, 12).reason, 'boundary_four');
    assert.equal(evaluateCommentaryTrigger({ seq: 3, isSix: true, isBoundary: false, wicket: { isWicket: false } }, baseCtx, 12).reason, 'six');
    assert.equal(evaluateCommentaryTrigger({ seq: 4, isSix: false, isBoundary: false, wicket: { isWicket: true } }, baseCtx, 12).reason, 'wicket');
    assert.equal(evaluateCommentaryTrigger({ seq: 5, isSix: false, isBoundary: false, wicket: { isWicket: false } }, { ...baseCtx, previousBatterRuns: 49, newBatterRuns: 50 }, 12).reason, 'batter_milestone_50');
    assert.equal(evaluateCommentaryTrigger({ seq: 6, isSix: false, isBoundary: false, wicket: { isWicket: false } }, { ...baseCtx, previousScore: 98, score: 100 }, 12).reason, 'team_milestone_100');
    assert.equal(evaluateCommentaryTrigger({ seq: 7, isSix: false, isBoundary: false, wicket: { isWicket: false } }, { ...baseCtx, inningsCompleted: true }, 12).reason, 'innings_complete');
    assert.equal(evaluateCommentaryTrigger({ seq: 12, isSix: false, isBoundary: false, wicket: { isWicket: false } }, baseCtx, 12).reason, 'interval_12');
  });

  it('batches ordinary balls into one Groq call while keeping template commentary immediate and boundaries high-priority', async () => {
    resetGroqLimiterForTests();
    let batchCalls = 0;
    let priorityCalls = 0;

    setGroqFetchForTests(async (_url, init) => {
      const body = JSON.parse(String(init.body)) as { response_format?: { type: string } };
      if (body.response_format?.type === 'json_object') {
        batchCalls += 1;
        return groqOk(JSON.stringify({
          lines: [
            { seq: 1, text: 'AI line for dot ball one.' },
            { seq: 2, text: 'AI line for single ball two.' },
            { seq: 3, text: 'AI line for dot ball three.' },
            { seq: 4, text: 'AI line for single ball four.' },
          ],
        }));
      }
      priorityCalls += 1;
      return groqOk('Cracking cover drive races away for four!');
    });

    const wsMessages: Array<{ type: string; seq?: number; source?: string; text?: string; delivery?: { commentarySource?: string } }> = [];
    const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=0`);
    await new Promise<void>((resolve) => {
      ws.on('message', (d) => {
        const msg = JSON.parse(d.toString());
        wsMessages.push(msg);
        if (msg.type === 'replay_complete') resolve();
      });
    });

    // Send 4 ordinary balls -> each arrives IMMEDIATELY as 'template', then 1 batched Groq call upgrades all 4
    for (const r of [0, 1, 0, 1]) {
      const res = await request(baseUrl)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step', runs: r });
      assert.equal(res.status, 201);
      assert.equal(res.body.delivery.commentarySource, 'template');
    }

    await new Promise((r) => setTimeout(r, 200));
    await flushCommentaryBatchesForTests();

    assert.equal(batchCalls, 1, '4 ordinary deliveries must trigger exactly 1 micro-batch Groq call');
    for (const seq of [1, 2, 3, 4]) {
      const c = await Commentary.findOne({ seq }).lean();
      assert.equal(c?.status, 'completed');
      assert.equal(c?.source, 'groq');
      const b = await Ball.findOne({ seq }).lean();
      assert.equal(b?.commentarySource, 'groq');
      assert.ok(wsMessages.some((m) => m.type === 'commentary' && m.seq === seq && m.source === 'groq'));
    }

    // Boundary 4 -> immediate high-priority single-ball Groq call
    const four = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 4 });
    assert.equal(four.status, 201);

    await new Promise((r) => setTimeout(r, 150));
    assert.equal(priorityCalls, 1, 'Boundary must trigger exactly one high-priority Groq call');
    const c5 = await Commentary.findOne({ seq: 5 }).lean();
    assert.equal(c5?.status, 'completed');
    assert.equal(c5?.source, 'groq');
    assert.ok(wsMessages.some((m) => m.type === 'commentary' && m.seq === 5 && m.source === 'groq'));
    assert.deepEqual(
      wsMessages.filter((m) => m.type === 'ball').map((m) => m.seq),
      [1, 2, 3, 4, 5],
    );

    ws.close();
  });

  it('prevents duplicate commentary generation for the same ball', async () => {
    resetGroqLimiterForTests();
    let calls = 0;
    setGroqFetchForTests(async () => {
      calls += 1;
      return groqOk('Unique six smashed over long-on!');
    });

    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 6 });

    await new Promise((r) => setTimeout(r, 120));
    const ball = await Ball.findOne({ seq: 1 }).exec();
    assert.ok(ball);

    await generateBallCommentaryAsync(ball, {
      matchTitle: 'Demo',
      battingTeam: 'India',
      bowlingTeam: 'Australia',
      score: 6,
      wickets: 0,
      oversDisplay: '0.1',
    });

    assert.equal(calls, 1, 'Duplicate trigger must not call Groq a second time');
  });

  it('retains provisional template commentary on batch quota exhaustion without retrying', async () => {
    resetGroqLimiterForTests();
    let calls = 0;
    setGroqFetchForTests(async () => {
      calls += 1;
      return new Response(
        JSON.stringify({ error: { message: 'daily quota exceeded', code: 'insufficient_quota' } }),
        { status: 429 },
      );
    });

    for (const r of [0, 1, 0, 1]) {
      await request(baseUrl)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step', runs: r });
    }

    await new Promise((r) => setTimeout(r, 180));
    await flushCommentaryBatchesForTests();

    assert.equal(calls, 1, 'Quota exhaustion must not repeatedly retry');
    for (const seq of [1, 2, 3, 4]) {
      const b = await Ball.findOne({ seq }).lean();
      assert.equal(b?.commentarySource, 'template');
      const c = await Commentary.findOne({ seq }).lean();
      assert.equal(c?.status, 'fallback');
      assert.equal(c?.source, 'template');
    }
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

  it('never exceeds configured RPM under concurrent bursts', async () => {
    resetGroqLimiterForTests();
    let calls = 0;
    setGroqFetchForTests(async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 30));
      return groqOk('ok');
    });

    const results = await Promise.allSettled(
      Array.from({ length: 15 }, (_, i) =>
        generateWithGroq({ prompt: `burst-${i}`, maxRetries: 0, purpose: 'ask' }),
      ),
    );
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rateLimited = results.filter(
      (r) =>
        r.status === 'rejected' &&
        r.reason instanceof GroqError &&
        r.reason.code === 'RATE_LIMIT',
    );
    assert.equal(calls, 10);
    assert.equal(fulfilled.length, 10);
    assert.equal(rateLimited.length, 5);
    assert.equal(getGroqMetrics().skippedRateLimit, 5);
  });

  it('aborts retry with COOLDOWN_ACTIVE if cooldown activates during the retry wait', async () => {
    resetGroqLimiterForTests();
    let callsA = 0;
    let callsB = 0;

    setGroqFetchForTests(async (_url, init) => {
      const body = String(init.body);
      if (body.includes('request-A')) {
        callsA += 1;
        return new Response(
          JSON.stringify({ error: { message: 'Temporary RPM limit reached, please try again shortly' } }),
          { status: 429 },
        );
      }
      callsB += 1;
      return new Response(
        JSON.stringify({ error: { message: 'Insufficient quota', code: 'insufficient_quota' } }),
        { status: 429 },
      );
    });

    // Request A starts first and enters the 500ms transient retry wait
    const promiseA = generateWithGroq({ prompt: 'request-A', maxRetries: 1, purpose: 'commentary' });
    await new Promise((r) => setTimeout(r, 50));

    // Request B runs during Request A's wait and activates global cooldown
    await assert.rejects(
      () => generateWithGroq({ prompt: 'request-B', maxRetries: 0, purpose: 'ask' }),
      (err: unknown) => err instanceof GroqError && err.code === 'QUOTA_EXHAUSTED',
    );

    // When Request A wakes up to retry, it MUST re-check cooldown and NOT send a second request
    await assert.rejects(
      () => promiseA,
      (err: unknown) => err instanceof GroqError && err.code === 'COOLDOWN_ACTIVE',
    );
    assert.equal(callsA, 1, 'Request A must never send a retry while cooldown is active');
    assert.equal(callsB, 1);
  });

  it('does not misclassify transient 429 mentioning daily/billing as permanent quota exhaustion', async () => {
    resetGroqLimiterForTests();
    let calls = 0;
    setGroqFetchForTests(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(
          JSON.stringify({
            error: {
              message: 'Temporary rate limit during daily peak — see billing docs for higher tier.',
            },
          }),
          { status: 429 },
        );
      }
      return groqOk('recovered after transient 429');
    });

    const res = await generateWithGroq({ prompt: 'transient-daily-word', maxRetries: 1, purpose: 'ask' });
    assert.equal(res.text, 'recovered after transient 429');
    assert.equal(calls, 2);
    assert.equal(getGroqMetrics().cooldownRemainingMs, 0);
    assert.equal(getGroqMetrics().rpmUsed, 2, 'Retry must reserve its own RPM slot');
  });

  it('reserves a separate RPM slot for timeout retries', async () => {
    resetGroqLimiterForTests();
    let calls = 0;
    setGroqFetchForTests(async (_url, init) => {
      calls += 1;
      if (calls === 1) {
        return await new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            const abortErr = new Error('aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        });
      }
      return groqOk('succeeded on retry');
    });

    const res = await generateWithGroq({
      prompt: 'timeout-retry',
      timeoutMs: 60,
      maxRetries: 1,
      purpose: 'ask',
    });
    assert.equal(res.text, 'succeeded on retry');
    assert.equal(calls, 2);
    assert.equal(getGroqMetrics().requested, 2);
    assert.equal(getGroqMetrics().rpmUsed, 2, 'Initial attempt and retry must consume 2 distinct RPM slots');
  });

  it('rejects malformed provider response structures safely', async () => {
    resetGroqLimiterForTests();
    const badPayloads: unknown[] = [
      null,
      [],
      'not-an-object',
      { choices: [] },
      { choices: [null] },
      { choices: [{ message: [] }] },
      { choices: [{ message: { content: 123 } }] },
      { choices: [{ message: { content: '   ' } }] },
    ];

    for (let i = 0; i < badPayloads.length; i++) {
      setGroqFetchForTests(async () =>
        new Response(JSON.stringify(badPayloads[i]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
      await assert.rejects(
        () => generateWithGroq({ prompt: `bad-${i}`, maxRetries: 0, purpose: 'commentary' }),
        (err: unknown) => err instanceof GroqError && err.code === 'MALFORMED_RESPONSE',
      );
    }
    assert.equal(getGroqMetrics().otherFailures, badPayloads.length);
  });

  it('redacts API key if echoed in provider error payloads', async () => {
    resetGroqLimiterForTests();
    setGroqFetchForTests(async () =>
      new Response(
        JSON.stringify({
          error: { message: 'Upstream rejected token mock-groq-key-never-real' },
        }),
        { status: 500 },
      ),
    );

    await assert.rejects(
      () => generateWithGroq({ prompt: 'redact-check', maxRetries: 0, purpose: 'ask' }),
      (err: unknown) => {
        assert.ok(err instanceof GroqError);
        assert.ok(!err.message.includes('mock-groq-key-never-real'));
        assert.ok(err.message.includes('[REDACTED]'));
        return true;
      },
    );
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

    // Over 2 must still be OPEN between overs (legalBalls === 6) and nextOpenOver must be 2
    const mineBetween = await request(baseUrl)
      .get('/api/matches/demo/predictions/me')
      .set('Authorization', `Bearer ${fanToken}`);
    assert.equal(mineBetween.status, 200);
    assert.equal(mineBetween.body.nextOpenOver, 2);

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

  it('locks Over 2 immediately on an illegal opening delivery (wide / no-ball) and advances nextOpenOver to 3', async () => {
    const fanToken = (
      await request(baseUrl).post('/api/auth/signup').send({
        name: 'Wide Tester',
        email: 'wide@test.com',
        password: 'Password123!',
      })
    ).body.token;

    // Complete Over 1 (6 legal balls)
    for (let i = 0; i < 6; i++) {
      await request(baseUrl)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step', runs: 1 });
    }

    // Bowl an illegal WIDE opening Over 2 -> legalBalls stays 6!
    const wide = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 0, extrasType: 'wide', extrasRuns: 1 });
    assert.equal(wide.status, 201);
    assert.equal(wide.body.match.innings1.legalBalls, 6);

    // Over 2 must be LOCKED and nextOpenOver must advance to 3
    const mineAfterWide = await request(baseUrl)
      .get('/api/matches/demo/predictions/me')
      .set('Authorization', `Bearer ${fanToken}`);
    assert.equal(mineAfterWide.body.nextOpenOver, 3);

    const ov2AfterWide = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 2, bucket: '6-10' });
    assert.equal(ov2AfterWide.status, 409);
    assert.equal(ov2AfterWide.body.error.code, 'OVER_LOCKED');

    // Over 3 stays open
    const ov3 = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 3, bucket: '6-10' });
    assert.equal(ov3.status, 201);
  });

  it('scopes predictions and settlement by demoCycle across demo resets', async () => {
    const fanToken = (
      await request(baseUrl).post('/api/auth/signup').send({
        name: 'Cycle Fan',
        email: 'cycle@test.com',
        password: 'Password123!',
      })
    ).body.token;

    // Cycle 1: predict Over 1 = '11+' and score 12 runs (6 twos) -> +10 exact
    const p1 = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '11+' });
    assert.equal(p1.status, 201);
    assert.equal(p1.body.prediction.demoCycle, 1);

    for (let i = 0; i < 6; i++) {
      await request(baseUrl)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step', runs: 2 });
    }
    await new Promise((r) => setTimeout(r, 120));

    // Reset demo match -> demoCycle increments to 2
    const reset = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'reset' });
    assert.equal(reset.status, 200);
    assert.equal(reset.body.match.demoCycle, 2);

    // Cycle 2: same fan CAN predict Over 1 again; score 0 runs -> must settle as 0 ('0-5'), NOT 12!
    const p2 = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    assert.equal(p2.status, 201);
    assert.equal(p2.body.prediction.demoCycle, 2);

    for (let i = 0; i < 6; i++) {
      await request(baseUrl)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step', runs: 0 });
    }
    await new Promise((r) => setTimeout(r, 120));

    const settledCycle2 = await Prediction.findOne({ demoCycle: 2, innings: 1, over: 1 }).lean();
    assert.equal(settledCycle2?.status, 'settled');
    assert.equal(settledCycle2?.actualRuns, 0);
    assert.equal(settledCycle2?.actualBucket, '0-5');
    assert.equal(settledCycle2?.resultType, 'exact');
    assert.equal(settledCycle2?.pointsEarned, 10);
  });

  it('serializes prediction submission racing with delivery creation (including wides/no-balls)', async () => {
    const fanSignup = await request(baseUrl).post('/api/auth/signup').send({
      name: 'Race Fan',
      email: 'race-pred@test.com',
      password: 'Password123!',
    });
    const fanId = fanSignup.body.user.id as string;

    // Fire delivery recording (wide opening Over 1) and prediction submission concurrently
    const [deliveryRes, predRes] = await Promise.allSettled([
      recordDelivery('demo', {
        batter: 'Rohit Sharma',
        bowler: 'Mitchell Starc',
        runs: 0,
        extrasType: 'wide',
        extrasRuns: 1,
      }),
      submitPrediction('demo', {
        userId: fanId,
        userName: 'Race Fan',
        innings: 1,
        over: 1,
        bucket: '6-10',
      }),
    ]);

    assert.equal(deliveryRes.status, 'fulfilled');
    // Regardless of which won the mutex first, a follow-up submission MUST be locked!
    const lateFan = await request(baseUrl).post('/api/auth/signup').send({
      name: 'Late Race Fan',
      email: 'late-race@test.com',
      password: 'Password123!',
    });
    await assert.rejects(
      () =>
        submitPrediction('demo', {
          userId: lateFan.body.user.id,
          userName: 'Late Race Fan',
          innings: 1,
          over: 1,
          bucket: '0-5',
        }),
      (err: unknown) =>
        err instanceof Error && 'code' in err && (err as { code: string }).code === 'OVER_LOCKED',
    );
    assert.ok(predRes.status === 'fulfilled' || predRes.status === 'rejected');
  });

  it('prevents double-crediting under concurrent duplicate settlement calls', async () => {
    const fanSignup = await request(baseUrl).post('/api/auth/signup').send({
      name: 'Dup Settle Fan',
      email: 'dupsettle@test.com',
      password: 'Password123!',
    });
    const fanId = fanSignup.body.user.id as string;

    await submitPrediction('demo', {
      userId: fanId,
      userName: 'Dup Settle Fan',
      innings: 1,
      over: 1,
      bucket: '6-10',
    });

    const matchDoc = await Match.findOne({ slug: 'demo' }).exec();
    assert.ok(matchDoc);
    // Score exactly 6 runs (6 singles) in Over 1
    for (let i = 0; i < 6; i++) {
      await recordDelivery('demo', { batter: 'Rohit', bowler: 'Starc', runs: 1 });
    }

    // Fire 5 concurrent settlements
    await Promise.all(
      Array.from({ length: 5 }, () =>
        settlePredictionsForOver(matchDoc._id, 'demo', 1, 1, 1),
      ),
    );

    const userDoc = await User.findById(fanId).lean();
    assert.equal(userDoc?.points, 10);
    assert.equal(userDoc?.stats?.totalPredictions, 1);
    assert.equal(userDoc?.stats?.exactMatches, 1);
    assert.equal(userDoc?.stats?.adjacentMatches, 0);
    assert.equal(userDoc?.stats?.accuracyPct, 100);

    const predDoc = await Prediction.findOne({ userId: fanId, over: 1 }).lean();
    assert.equal(predDoc?.status, 'settled');
    assert.equal(predDoc?.pointsApplied, true);
  });

  it('rolls back failed settlement and recovers hard-crash unapplied credits exactly once', async () => {
    const fanSignup = await request(baseUrl).post('/api/auth/signup').send({
      name: 'Recover Fan',
      email: 'recover@test.com',
      password: 'Password123!',
    });
    const fanId = fanSignup.body.user.id as string;

    await submitPrediction('demo', {
      userId: fanId,
      userName: 'Recover Fan',
      innings: 1,
      over: 1,
      bucket: '6-10',
    });

    const matchDoc = await Match.findOne({ slug: 'demo' }).exec();
    assert.ok(matchDoc);
    for (let i = 0; i < 6; i++) {
      await recordDelivery('demo', { batter: 'Rohit', bowler: 'Starc', runs: 1 });
    }
    await new Promise((r) => setTimeout(r, 120));

    // Reset back to submitted so we can test our injected failure deterministically
    await Prediction.updateOne(
      { userId: fanId, over: 1 },
      {
        $set: { status: 'submitted', pointsEarned: 0 },
        $unset: { pointsApplied: '', actualRuns: '', actualBucket: '', resultType: '', settledAt: '' },
      },
    );
    await User.findByIdAndUpdate(fanId, {
      $set: {
        points: 0,
        'stats.totalPredictions': 0,
        'stats.exactMatches': 0,
        'stats.adjacentMatches': 0,
        'stats.accuracyPct': 0,
        appliedPredictionIds: [],
      },
    });

    // 1. Inject failure between Prediction update and User update -> must revert cleanly
    setSettlementHookForTests(() => {
      throw new Error('simulated failure before user update');
    });
    await assert.rejects(
      () => settlePredictionsForOver(matchDoc._id, 'demo', 1, 1, 1),
      /simulated failure before user update/,
    );
    setSettlementHookForTests(null);

    const revertedPred = await Prediction.findOne({ userId: fanId, over: 1 }).lean();
    assert.equal(revertedPred?.status, 'submitted');
    assert.equal(revertedPred?.pointsEarned, 0);
    const userAfterFail = await User.findById(fanId).lean();
    assert.equal(userAfterFail?.points, 0);

    // 2. Retry succeeds cleanly
    const retryRes = await settlePredictionsForOver(matchDoc._id, 'demo', 1, 1, 1);
    assert.equal(retryRes.settledCount, 1);
    let userNow = await User.findById(fanId).lean();
    assert.equal(userNow?.points, 10);
    assert.equal(userNow?.stats?.accuracyPct, 100);

    // 3. Simulate hard crash leaving pointsApplied: false with uncredited User
    await Prediction.updateOne(
      { userId: fanId, over: 1 },
      { $set: { status: 'settled', pointsApplied: false, pointsEarned: 10, resultType: 'exact' } },
    );
    await User.findByIdAndUpdate(fanId, {
      $set: {
        points: 0,
        'stats.totalPredictions': 0,
        'stats.exactMatches': 0,
        'stats.adjacentMatches': 0,
        'stats.accuracyPct': 0,
        appliedPredictionIds: [],
      },
    });

    await Promise.all([recoverUnappliedSettlements(), recoverUnappliedSettlements()]);
    userNow = await User.findById(fanId).lean();
    assert.equal(userNow?.points, 10);
    assert.equal(userNow?.stats?.totalPredictions, 1);
    assert.equal(userNow?.stats?.exactMatches, 1);
    assert.equal(userNow?.stats?.accuracyPct, 100);
    const recoveredPred = await Prediction.findOne({ userId: fanId, over: 1 }).lean();
    assert.equal(recoveredPred?.pointsApplied, true);
  });

  it('keeps points, stats, and accuracyPct consistent under concurrent multi-over settlements', async () => {
    const fanSignup = await request(baseUrl).post('/api/auth/signup').send({
      name: 'Accuracy Fan',
      email: 'accuracy@test.com',
      password: 'Password123!',
    });
    const fanId = fanSignup.body.user.id as string;

    const matchDoc = await Match.findOne({ slug: 'demo' }).exec();
    assert.ok(matchDoc);

    // Create 3 predictions before any over starts:
    // Over 1 actual=0 (0-5)   -> pick 0-5   = exact (10)
    // Over 2 actual=6 (6-10)  -> pick 0-5   = adjacent (3)
    // Over 3 actual=12 (11+)  -> pick 0-5   = incorrect (0)
    await Prediction.insertMany([
      { userId: fanId, userName: 'Accuracy Fan', matchId: matchDoc._id, matchSlug: 'demo', demoCycle: 1, innings: 1, over: 1, bucket: '0-5', status: 'submitted', pointsEarned: 0 },
      { userId: fanId, userName: 'Accuracy Fan', matchId: matchDoc._id, matchSlug: 'demo', demoCycle: 1, innings: 1, over: 2, bucket: '0-5', status: 'submitted', pointsEarned: 0 },
      { userId: fanId, userName: 'Accuracy Fan', matchId: matchDoc._id, matchSlug: 'demo', demoCycle: 1, innings: 1, over: 3, bucket: '0-5', status: 'submitted', pointsEarned: 0 },
    ]);

    // Seed Ball docs for Overs 1, 2, 3 without triggering auto-settlement so we can settle ALL 3 concurrently
    const seedOver = (overNumber: number, runsPerBall: number) =>
      Array.from({ length: 6 }, (_, i) => {
        const seq = (overNumber - 1) * 6 + i + 1;
        return {
          matchId: matchDoc._id,
          matchSlug: 'demo',
          demoCycle: 1,
          seq,
          innings: 1 as const,
          over: overNumber - 1,
          overNumber,
          ball: i + 1,
          legalBallCountAfter: seq,
          batter: 'Rohit',
          nonStriker: 'Jaiswal',
          bowler: 'Starc',
          runs: runsPerBall,
          extras: { type: 'none' as const, runs: 0 },
          totalRuns: runsPerBall,
          isLegalDelivery: true,
          isBoundary: false,
          isSix: false,
          wicket: { isWicket: false },
          commentary: 'test ball',
          commentarySource: 'template' as const,
          snapshotAfter: {
            score: seq,
            wickets: 0,
            legalBalls: seq,
            overs: Number(`${Math.floor(seq / 6)}.${seq % 6}`),
            oversDisplay: `${Math.floor(seq / 6)}.${seq % 6}`,
            runRate: 6,
            winProbability: { team1: 50, team2: 50 },
          },
          timestamp: new Date(),
        };
      });
    await Ball.insertMany([...seedOver(1, 0), ...seedOver(2, 1), ...seedOver(3, 2)]);

    // Settle all 3 overs CONCURRENTLY
    await Promise.all([
      settlePredictionsForOver(matchDoc._id, 'demo', 1, 1, 1),
      settlePredictionsForOver(matchDoc._id, 'demo', 1, 2, 1),
      settlePredictionsForOver(matchDoc._id, 'demo', 1, 3, 1),
    ]);

    const userDoc = await User.findById(fanId).lean();
    assert.equal(userDoc?.points, 13);
    assert.equal(userDoc?.stats?.totalPredictions, 3);
    assert.equal(userDoc?.stats?.exactMatches, 1);
    assert.equal(userDoc?.stats?.adjacentMatches, 1);
    assert.equal(userDoc?.stats?.accuracyPct, 33.3);
  });

  it('cleans up completed withMatchLock entries, preserves FIFO order, handles rejections, and isolates different matches', async () => {
    const order: string[] = [];
    let matchBStartedDuringMatchA = false;
    let matchAActive = false;

    const p1 = withMatchLock('lock-A', async () => {
      matchAActive = true;
      order.push('A1-start');
      await new Promise((r) => setTimeout(r, 40));
      order.push('A1-end');
      matchAActive = false;
      return 1;
    });

    const p2 = withMatchLock('lock-A', async () => {
      order.push('A2-fail');
      throw new Error('intentional failure');
    });

    const p3 = withMatchLock('lock-A', async () => {
      order.push('A3-after-fail');
      return 3;
    });

    const pB = withMatchLock('lock-B', async () => {
      if (matchAActive) matchBStartedDuringMatchA = true;
      order.push('B1');
      return 'B';
    });

    const [r1, r2, r3, rB] = await Promise.allSettled([p1, p2, p3, pB]);
    assert.equal(r1.status, 'fulfilled');
    assert.equal(r2.status, 'rejected');
    assert.equal(r3.status, 'fulfilled');
    assert.equal(rB.status, 'fulfilled');
    assert.equal(matchBStartedDuringMatchA, true, 'Different matches must execute concurrently');
    assert.ok(order.indexOf('A1-start') < order.indexOf('A1-end'));
    assert.ok(order.indexOf('A1-end') < order.indexOf('A2-fail'));
    assert.ok(order.indexOf('A2-fail') < order.indexOf('A3-after-fail'));
    assert.equal(getActiveMatchLockCountForTests(), 0, 'Completed lock entries must be cleaned up');
  });

  it('does not overwrite newer Match state during failed standalone Ball insertion rollback', async () => {
    const matchDoc = await Match.findOne({ slug: 'demo' }).exec();
    assert.ok(matchDoc);

    const originalCreate = Ball.create.bind(Ball);
    (Ball as unknown as { create: typeof Ball.create }).create = (async () => {
      // Simulate another instance committing a newer delivery right before our Ball insert fails
      await Match.findByIdAndUpdate(matchDoc._id, {
        $set: { lastSeq: 99, 'innings1.score': 42, summary: 'Newer concurrent state' },
      }).exec();
      throw new Error('simulated ball insert failure');
    }) as typeof Ball.create;

    try {
      await assert.rejects(
        () =>
          recordDelivery('demo', {
            batter: 'Rohit Sharma',
            bowler: 'Mitchell Starc',
            runs: 4,
          }),
        /simulated ball insert failure/,
      );
    } finally {
      (Ball as unknown as { create: typeof Ball.create }).create = originalCreate;
    }

    const after = await Match.findById(matchDoc._id).lean();
    assert.equal(after?.lastSeq, 99, 'CAS rollback must NOT overwrite newer concurrent lastSeq');
    assert.equal(after?.innings1.score, 42, 'CAS rollback must NOT revert newer concurrent score');
    assert.equal(after?.summary, 'Newer concurrent state');
  });

  it('recovers crash-before-credit, crash-after-credit, and concurrent recovery workers idempotently', async () => {
    const makeFan = async (email: string) =>
      (await request(baseUrl).post('/api/auth/signup').send({
        name: 'Recovery Tester',
        email,
        password: 'Password123!',
      })).body.user.id as string;

    const matchDoc = await Match.findOne({ slug: 'demo' }).exec();
    assert.ok(matchDoc);

    // Case A: Crash BEFORE User credit (Prediction settled + pointsApplied: false, User untouched)
    const fanA = await makeFan('crash-before@test.com');
    const predA = await Prediction.create({
      userId: fanA,
      userName: 'Recovery Tester',
      matchId: matchDoc._id,
      matchSlug: 'demo',
      demoCycle: 1,
      innings: 1,
      over: 1,
      bucket: '6-10',
      status: 'settled',
      pointsApplied: false,
      actualRuns: 8,
      actualBucket: '6-10',
      resultType: 'exact',
      pointsEarned: 10,
      settledAt: new Date(),
    });

    // Case B: Crash AFTER User credit (User already has points + appliedPredictionIds, Prediction still pointsApplied: false)
    const fanB = await makeFan('crash-after@test.com');
    const predB = await Prediction.create({
      userId: fanB,
      userName: 'Recovery Tester',
      matchId: matchDoc._id,
      matchSlug: 'demo',
      demoCycle: 1,
      innings: 1,
      over: 2,
      bucket: '6-10',
      status: 'settled',
      pointsApplied: false,
      actualRuns: 8,
      actualBucket: '6-10',
      resultType: 'exact',
      pointsEarned: 10,
      settledAt: new Date(),
    });
    await User.findByIdAndUpdate(fanB, {
      $set: {
        points: 10,
        'stats.totalPredictions': 1,
        'stats.exactMatches': 1,
        'stats.adjacentMatches': 0,
        'stats.accuracyPct': 100,
        appliedPredictionIds: [predB._id],
      },
    }).exec();

    // Run 5 concurrent recovery workers across both cases
    const recoveredCounts = await Promise.all(
      Array.from({ length: 5 }, () => recoverUnappliedSettlements()),
    );
    assert.equal(
      recoveredCounts.reduce((s, n) => s + n, 0),
      1,
      'Only Case A should be newly credited across all 5 concurrent recovery workers',
    );

    const userA = await User.findById(fanA).lean();
    assert.equal(userA?.points, 10);
    assert.equal(userA?.stats?.totalPredictions, 1);
    assert.equal(userA?.stats?.exactMatches, 1);
    assert.equal(userA?.stats?.accuracyPct, 100);
    assert.equal((await Prediction.findById(predA._id).lean())?.pointsApplied, true);

    const userB = await User.findById(fanB).lean();
    assert.equal(userB?.points, 10, 'Case B must NOT double-credit an already applied prediction');
    assert.equal(userB?.stats?.totalPredictions, 1);
    assert.equal(userB?.stats?.exactMatches, 1);
    assert.equal(userB?.stats?.accuracyPct, 100);
    assert.equal((await Prediction.findById(predB._id).lean())?.pointsApplied, true);

    // Ensure appliedPredictionIds is excluded from default User projections (API privacy)
    assert.equal((userA as unknown as Record<string, unknown>)?.appliedPredictionIds, undefined);
  });

  it('orders WebSocket replay before live commentary and cleans up presence on error', async () => {
    resetGroqLimiterForTests();
    setGroqFetchForTests(async () => groqOk('Delayed AI line for replay ordering test!'));

    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 4 });
    await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'step', runs: 6 });

    const observerEvents: Array<{ type: string; count?: number }> = [];
    const observer = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=2`);
    await new Promise<void>((resolve) => {
      observer.on('message', (d) => {
        const msg = JSON.parse(d.toString());
        observerEvents.push(msg);
        if (msg.type === 'replay_complete') resolve();
      });
    });

    const replayerEvents: Array<{ type: string; seq?: number }> = [];
    const replayer = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=0`);
    await new Promise<void>((resolve) => {
      replayer.on('message', (d) => {
        const msg = JSON.parse(d.toString());
        replayerEvents.push(msg);
        if (msg.type === 'replay_complete') resolve();
      });
    });

    // Wait briefly for presence count=2 and replay balls
    await new Promise((r) => setTimeout(r, 120));
    const replayedSeqs = replayerEvents.filter((m) => m.type === 'ball').map((m) => m.seq);
    assert.deepEqual(replayedSeqs, [1, 2]);
    // Any commentary event received must come AFTER its matching ball frame
    for (let i = 0; i < replayerEvents.length; i++) {
      const ev = replayerEvents[i];
      if (ev.type === 'commentary' && ev.seq) {
        const ballIdx = replayerEvents.findIndex((m) => m.type === 'ball' && m.seq === ev.seq);
        assert.ok(ballIdx !== -1 && ballIdx < i, 'Commentary event must never precede its ball frame');
      }
    }

    // Abrupt terminate must decrement presence back to 1
    replayer.terminate();
    await new Promise((r) => setTimeout(r, 120));
    const lastPresence = [...observerEvents].reverse().find((m) => m.type === 'presence');
    assert.equal(lastPresence?.count, 1);
    observer.close();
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

  it('replays all 600 missed balls across paginated batches, merges live balls & commentary in order, and cleans up mid-replay disconnects', async () => {
    const matchDoc = await Match.findOne({ slug: 'demo' }).exec();
    assert.ok(matchDoc);
    const matchId = matchDoc._id.toString();

    // Seed 600 persisted balls (requires 3 batches: 250 + 250 + 100)
    const docs = Array.from({ length: 600 }, (_, idx) => {
      const seq = idx + 1;
      const legalBefore = idx;
      const over = Math.floor(legalBefore / 6);
      const ball = (legalBefore % 6) + 1;
      return {
        matchId: matchDoc._id,
        matchSlug: 'demo',
        demoCycle: 1,
        seq,
        innings: 1 as const,
        over,
        overNumber: over + 1,
        ball,
        legalBallCountAfter: seq,
        batter: 'Rohit Sharma',
        nonStriker: 'Yashasvi Jaiswal',
        bowler: 'Mitchell Starc',
        runs: 1,
        extras: { type: 'none' as const, runs: 0 },
        totalRuns: 1,
        isLegalDelivery: true,
        isBoundary: false,
        isSix: false,
        wicket: { isWicket: false },
        commentary: `Ball ${seq} pushed for one.`,
        commentarySource: 'template' as const,
        snapshotAfter: {
          score: seq,
          wickets: 0,
          legalBalls: seq,
          overs: Number(`${Math.floor(seq / 6)}.${seq % 6}`),
          oversDisplay: seq % 6 === 0 ? `${Math.floor(seq / 6)}` : `${Math.floor(seq / 6)}.${seq % 6}`,
          runRate: 6,
          winProbability: { team1: 50, team2: 50 },
        },
        timestamp: new Date(),
      };
    });
    await Ball.insertMany(docs);
    await Match.findByIdAndUpdate(matchDoc._id, { $set: { lastSeq: 600 } }).exec();

    let hookFired = false;
    setReplayBatchHookForTests(({ batchIndex }) => {
      if (batchIndex === 1 && !hookFired) {
        hookFired = true;
        const makeLiveDto = (seq: number) => ({
          id: `live-${seq}`,
          matchId,
          matchSlug: 'demo',
          demoCycle: 1,
          seq,
          innings: 1 as const,
          over: Math.floor((seq - 1) / 6),
          overNumber: Math.floor((seq - 1) / 6) + 1,
          ball: ((seq - 1) % 6) + 1,
          legalBallCountAfter: seq,
          batter: 'Rohit Sharma',
          nonStriker: 'Yashasvi Jaiswal',
          bowler: 'Mitchell Starc',
          runs: 4,
          extras: { type: 'none' as const, runs: 0 },
          totalRuns: 4,
          isLegalDelivery: true,
          isBoundary: true,
          isSix: false,
          isWicket: false,
          wicket: { isWicket: false },
          commentary: `Live ball ${seq}`,
          commentarySource: 'template' as const,
          snapshotAfter: {
            score: seq,
            wickets: 0,
            legalBalls: seq,
            overs: 100,
            oversDisplay: '100',
            runRate: 6,
            winProbability: { team1: 50, team2: 50 },
          },
          timestamp: new Date().toISOString(),
        });

        // Duplicate live frame already in batch 1 (must be deduplicated)
        broadcastBall(matchId, 'demo', makeLiveDto(250));
        // Out-of-order live frames arriving mid-replay (must be buffered and emitted strictly in order)
        broadcastBall(matchId, 'demo', makeLiveDto(602));
        broadcastBall(matchId, 'demo', makeLiveDto(601));
        // Live commentary update for 601 arriving during replay (must arrive AFTER ball 601)
        broadcastRoomEvent(matchId, {
          type: 'commentary',
          matchId,
          matchSlug: 'demo',
          seq: 601,
          text: 'Groq AI line for live ball 601!',
          source: 'groq',
        });
      }
    });

    const events: Array<{ type: string; seq?: number; replay?: boolean; replayedCount?: number; batches?: number; lastSeq?: number; text?: string; source?: string }> = [];
    const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=0`);
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Replay timed out')), 5000);
      ws.on('message', (d) => {
        const msg = JSON.parse(d.toString());
        events.push(msg);
        if (msg.type === 'replay_complete') {
          clearTimeout(timeout);
          resolve();
        }
      });
    });

    assert.ok(hookFired, 'Batch hook must fire after batch 1');

    const ballEvents = events.filter((e) => e.type === 'ball');
    assert.equal(ballEvents.length, 602, 'Must deliver ALL 600 replayed balls + 2 live balls with zero drops/dups');
    for (let i = 0; i < 602; i++) {
      assert.equal(ballEvents[i].seq, i + 1, `Sequence mismatch at index ${i}`);
      assert.equal(ballEvents[i].replay, i < 600);
    }

    const ball601Idx = events.findIndex((e) => e.type === 'ball' && e.seq === 601);
    const comm601Idx = events.findIndex((e) => e.type === 'commentary' && e.seq === 601);
    const completeIdx = events.findIndex((e) => e.type === 'replay_complete');
    assert.ok(ball601Idx !== -1 && comm601Idx > ball601Idx, 'Commentary 601 must follow ball 601');
    assert.ok(completeIdx > ball601Idx && completeIdx > comm601Idx, 'replay_complete must be strictly last');
    assert.equal(events[completeIdx].replayedCount, 600);
    assert.equal(events[completeIdx].batches, 3);
    assert.equal(events[completeIdx].lastSeq, 602);
    assert.equal(events[comm601Idx].source, 'groq');

    ws.close();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(getRoomClientCount(matchId), 0);

    // Mid-replay abrupt disconnect must leave zero leaked client registrations
    setReplayBatchHookForTests(async ({ batchIndex }) => {
      if (batchIndex === 1) {
        abruptWs.terminate();
        await new Promise((r) => setTimeout(r, 20));
      }
    });
    const abruptWs = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=0`);
    await new Promise<void>((resolve) => {
      abruptWs.on('close', () => resolve());
    });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(getRoomClientCount(matchId), 0);
  });
});
