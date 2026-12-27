import { getEnv } from '../config/env.js';
import { logger } from '../utils/logger.js';

export type GroqPurpose = 'commentary' | 'ask' | 'moderation' | 'general';

export interface GroqGenerateOptions {
  systemInstruction?: string;
  prompt: string;
  jsonMode?: boolean;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  maxRetries?: number;
  purpose?: GroqPurpose;
  dedupKey?: string;
}

export interface GroqGenerateResult {
  text: string;
  model: string;
}

export type GroqErrorCode =
  | 'NOT_CONFIGURED'
  | 'INVALID_API_KEY'
  | 'MODEL_UNAVAILABLE'
  | 'RATE_LIMIT'
  | 'QUOTA_EXHAUSTED'
  | 'COOLDOWN_ACTIVE'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'MALFORMED_RESPONSE'
  | 'PROVIDER_ERROR';

export class GroqError extends Error {
  public readonly code: GroqErrorCode;
  public readonly status?: number;
  public readonly retryAfterMs?: number;

  constructor(
    code: GroqErrorCode,
    message: string,
    options?: { status?: number; retryAfterMs?: number },
  ) {
    super(message);
    this.name = 'GroqError';
    this.code = code;
    this.status = options?.status;
    this.retryAfterMs = options?.retryAfterMs;
  }
}

const RPM_WINDOW_MS = 60_000;
const MAX_INLINE_RETRY_WAIT_MS = 8_000;

// Shared global sliding-window limiter across commentary, Ask Match, and moderation.
const outboundTimestamps: number[] = [];
// In-flight deduplication map keyed by dedupKey.
const inFlightRequests = new Map<string, Promise<GroqGenerateResult>>();
// Circuit breaker cooldown timestamp after quota exhaustion, rate-limit header 0, or long Retry-After.
let cooldownUntilMs = 0;

// Observability counters (safe to expose via health/debug without secrets).
const metrics = {
  requested: 0,
  succeeded: 0,
  skippedRateLimit: 0,
  skippedCooldown: 0,
  skippedDuplicate: 0,
  quotaFailures: 0,
  authFailures: 0,
  modelFailures: 0,
  otherFailures: 0,
};

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;
let customFetchForTests: FetchLike | null = null;

export function setGroqFetchForTests(fn: FetchLike | null): void {
  customFetchForTests = fn;
}

export function resetGroqLimiterForTests(): void {
  outboundTimestamps.length = 0;
  inFlightRequests.clear();
  cooldownUntilMs = 0;
  metrics.requested = 0;
  metrics.succeeded = 0;
  metrics.skippedRateLimit = 0;
  metrics.skippedCooldown = 0;
  metrics.skippedDuplicate = 0;
  metrics.quotaFailures = 0;
  metrics.authFailures = 0;
  metrics.modelFailures = 0;
  metrics.otherFailures = 0;
}

export function getGroqMetrics() {
  const now = Date.now();
  pruneTimestamps(now);
  let maxRpm = 10;
  try {
    maxRpm = getEnv().GROQ_MAX_RPM;
  } catch {
    // default
  }
  return {
    ...metrics,
    rpmUsed: outboundTimestamps.length,
    maxRpm,
    inFlight: inFlightRequests.size,
    cooldownRemainingMs: Math.max(0, cooldownUntilMs - now),
  };
}

export function isGroqConfigured(): boolean {
  try {
    return Boolean(getEnv().GROQ_API_KEY);
  } catch {
    return Boolean(process.env.GROQ_API_KEY?.trim());
  }
}

export function getActiveGroqModel(): string {
  try {
    return getEnv().GROQ_MODEL;
  } catch {
    return process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-20b';
  }
}

function pruneTimestamps(now: number): void {
  const cutoff = now - RPM_WINDOW_MS;
  while (outboundTimestamps.length > 0 && outboundTimestamps[0] <= cutoff) {
    outboundTimestamps.shift();
  }
}

function parseDurationHeaderMs(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const numeric = Number(trimmed);
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.round(numeric * 1000);
  }
  // Groq reset headers look like "1m2.5s", "12.3s", "450ms"
  let totalMs = 0;
  let matched = false;
  const minMatch = trimmed.match(/(\d+(?:\.\d+)?)m(?!s)/i);
  if (minMatch) {
    totalMs += Number(minMatch[1]) * 60_000;
    matched = true;
  }
  const secMatch = trimmed.match(/(\d+(?:\.\d+)?)s/i);
  if (secMatch) {
    totalMs += Number(secMatch[1]) * 1000;
    matched = true;
  }
  const msMatch = trimmed.match(/(\d+(?:\.\d+)?)ms/i);
  if (msMatch) {
    totalMs += Number(msMatch[1]);
    matched = true;
  }
  if (matched && totalMs > 0) return Math.round(totalMs);

  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate) && parsedDate > Date.now()) {
    return parsedDate - Date.now();
  }
  return null;
}

function inspectRateLimitHeaders(headers: Headers): void {
  const remainingRaw = headers.get('x-ratelimit-remaining-requests');
  if (remainingRaw !== null) {
    const remaining = Number(remainingRaw);
    if (Number.isFinite(remaining) && remaining <= 0) {
      const resetMs =
        parseDurationHeaderMs(headers.get('x-ratelimit-reset-requests')) ??
        parseDurationHeaderMs(headers.get('retry-after')) ??
        5_000;
      cooldownUntilMs = Math.max(cooldownUntilMs, Date.now() + resetMs);
      logger.warn('Groq remaining request header hit 0 — activating cooldown', {
        event: 'groq_header_cooldown',
        remaining,
        resetMs,
        cooldownUntil: new Date(cooldownUntilMs).toISOString(),
      });
    }
  }
}

function isQuotaExhaustedMessage(msg: string, code?: string): boolean {
  const lower = `${msg} ${code ?? ''}`.toLowerCase();
  return (
    lower.includes('insufficient_quota') ||
    lower.includes('quota exceeded') ||
    lower.includes('exceeded your current quota') ||
    lower.includes('daily') ||
    lower.includes('tokens per day') ||
    lower.includes('requests per day') ||
    lower.includes('limit: 0') ||
    lower.includes('billing')
  );
}

function reserveRpmSlot(purpose: GroqPurpose): { rpmUsed: number; maxRpm: number } {
  const now = Date.now();
  const maxRpm = getEnv().GROQ_MAX_RPM;

  if (now < cooldownUntilMs) {
    const retryAfterMs = cooldownUntilMs - now;
    metrics.skippedCooldown += 1;
    logger.warn('Groq request skipped (cooldown active)', {
      event: 'groq_skipped_cooldown',
      purpose,
      retryAfterMs,
    });
    throw new GroqError(
      'COOLDOWN_ACTIVE',
      `Groq cooldown active; retry after ${Math.ceil(retryAfterMs / 1000)}s`,
      { retryAfterMs },
    );
  }

  pruneTimestamps(now);
  if (outboundTimestamps.length >= maxRpm) {
    const retryAfterMs = Math.max(250, RPM_WINDOW_MS - (now - outboundTimestamps[0]));
    metrics.skippedRateLimit += 1;
    logger.warn('Groq request skipped (global RPM limit reached)', {
      event: 'groq_skipped_rate_limit',
      purpose,
      rpmUsed: outboundTimestamps.length,
      maxRpm,
      retryAfterMs,
    });
    throw new GroqError(
      'RATE_LIMIT',
      `Global Groq rate limit reached (${maxRpm} RPM); retry after ${Math.ceil(retryAfterMs / 1000)}s`,
      { status: 429, retryAfterMs },
    );
  }

  outboundTimestamps.push(now);
  return { rpmUsed: outboundTimestamps.length, maxRpm };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const impl = customFetchForTests ?? fetch;
    return await impl(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new GroqError('TIMEOUT', `Groq request timed out after ${timeoutMs}ms`);
    }
    throw new GroqError(
      'NETWORK_ERROR',
      err instanceof Error ? err.message : 'Groq network error',
    );
  } finally {
    clearTimeout(timer);
  }
}

async function executeGroqRequest(options: GroqGenerateOptions): Promise<GroqGenerateResult> {
  const env = getEnv();
  const apiKey = env.GROQ_API_KEY;
  if (!apiKey) {
    throw new GroqError('NOT_CONFIGURED', 'GROQ_API_KEY is not configured');
  }

  const model = env.GROQ_MODEL;
  const endpoint = `${env.GROQ_BASE_URL.replace(/\/$/, '')}/chat/completions`;
  const timeoutMs = options.timeoutMs ?? env.GROQ_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? 1;
  const purpose: GroqPurpose = options.purpose ?? 'general';

  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  if (options.systemInstruction) {
    messages.push({ role: 'system', content: options.systemInstruction });
  }
  messages.push({ role: 'user', content: options.prompt });

  const body = JSON.stringify({
    model,
    messages,
    temperature: options.temperature ?? 0.3,
    max_tokens: options.maxTokens ?? 256,
    ...(options.jsonMode ? { response_format: { type: 'json_object' } } : {}),
  });

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const slot = reserveRpmSlot(purpose);
    metrics.requested += 1;
    const startedAt = Date.now();

    logger.info('Groq request sent', {
      event: 'groq_request',
      purpose,
      model,
      attempt: attempt + 1,
      maxAttempts: maxRetries + 1,
      rpmUsed: slot.rpmUsed,
      maxRpm: slot.maxRpm,
      ...(options.dedupKey ? { dedupKey: options.dedupKey } : {}),
    });

    try {
      const response = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body,
        },
        timeoutMs,
      );

      inspectRateLimitHeaders(response.headers);

      if (!response.ok) {
        const rawErrText = await response.text().catch(() => '');
        let errMessage = rawErrText.slice(0, 240) || `HTTP ${response.status}`;
        let errCode: string | undefined;
        try {
          const parsed = JSON.parse(rawErrText) as {
            error?: { message?: string; code?: string; type?: string };
          };
          errMessage = parsed.error?.message ?? errMessage;
          errCode = parsed.error?.code ?? parsed.error?.type;
        } catch {
          // keep text fallback
        }

        // 1. Invalid / revoked API key — NEVER retry
        if (response.status === 401 || response.status === 403 || errCode === 'invalid_api_key') {
          metrics.authFailures += 1;
          logger.error('Groq authentication failed (check GROQ_API_KEY)', {
            event: 'groq_auth_error',
            purpose,
            status: response.status,
            code: errCode,
          });
          throw new GroqError('INVALID_API_KEY', 'Groq API authentication failed', {
            status: response.status,
          });
        }

        // 2. Model unavailable / decommissioned — NEVER retry
        if (
          response.status === 404 ||
          errCode === 'model_not_found' ||
          errCode === 'model_decommissioned' ||
          /model.*(not found|decommissioned|does not exist|unavailable)/i.test(errMessage)
        ) {
          metrics.modelFailures += 1;
          logger.error('Groq model unavailable (check GROQ_MODEL)', {
            event: 'groq_model_unavailable',
            purpose,
            model,
            status: response.status,
            code: errCode,
          });
          throw new GroqError(
            'MODEL_UNAVAILABLE',
            `Groq model unavailable: ${model}`,
            { status: response.status },
          );
        }

        // 3. HTTP 429 — distinguish hard quota exhaustion vs transient rate limit
        if (response.status === 429) {
          const retryAfterMs =
            parseDurationHeaderMs(response.headers.get('retry-after')) ??
            parseDurationHeaderMs(response.headers.get('x-ratelimit-reset-requests'));
          metrics.quotaFailures += 1;

          if (isQuotaExhaustedMessage(errMessage, errCode)) {
            const cooldown = Math.max(env.GROQ_QUOTA_COOLDOWN_MS, retryAfterMs ?? 0);
            cooldownUntilMs = Math.max(cooldownUntilMs, Date.now() + cooldown);
            logger.error('Groq quota exhausted — entering cooldown, no retry', {
              event: 'groq_quota_exhausted',
              purpose,
              status: 429,
              cooldownMs: cooldown,
              cooldownUntil: new Date(cooldownUntilMs).toISOString(),
              error: errMessage.slice(0, 240),
            });
            throw new GroqError('QUOTA_EXHAUSTED', errMessage, {
              status: 429,
              retryAfterMs: cooldown,
            });
          }

          if (retryAfterMs !== null && retryAfterMs > MAX_INLINE_RETRY_WAIT_MS) {
            cooldownUntilMs = Math.max(cooldownUntilMs, Date.now() + retryAfterMs);
            logger.warn('Groq 429 with long Retry-After — entering cooldown', {
              event: 'groq_429_cooldown',
              purpose,
              retryAfterMs,
              cooldownUntil: new Date(cooldownUntilMs).toISOString(),
            });
            throw new GroqError('RATE_LIMIT', errMessage, {
              status: 429,
              retryAfterMs,
            });
          }

          const rateErr = new GroqError('RATE_LIMIT', errMessage, {
            status: 429,
            retryAfterMs: retryAfterMs ?? undefined,
          });
          lastError = rateErr;
          if (attempt < maxRetries) {
            const waitMs = Math.min(
              MAX_INLINE_RETRY_WAIT_MS,
              Math.max(500 * 2 ** attempt, retryAfterMs ?? 0),
            );
            logger.warn('Groq 429 rate limited — backing off before retry', {
              event: 'groq_retry',
              purpose,
              status: 429,
              attempt: attempt + 1,
              waitMs,
              respectedRetryAfter: retryAfterMs !== null,
            });
            await new Promise((r) => setTimeout(r, waitMs));
            continue;
          }
          throw rateErr;
        }

        // 4. Other 5xx provider outages — bounded retry
        const providerErr = new GroqError('PROVIDER_ERROR', errMessage, {
          status: response.status,
        });
        lastError = providerErr;
        metrics.otherFailures += 1;
        if (response.status >= 500 && attempt < maxRetries) {
          const waitMs = 500 * 2 ** attempt;
          logger.warn('Groq provider 5xx — retrying', {
            event: 'groq_retry',
            purpose,
            status: response.status,
            attempt: attempt + 1,
            waitMs,
          });
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        throw providerErr;
      }

      // Parse Chat Completions response safely
      let data: unknown;
      try {
        data = await response.json();
      } catch {
        metrics.otherFailures += 1;
        throw new GroqError('MALFORMED_RESPONSE', 'Groq returned invalid JSON');
      }

      const content = (
        data as {
          choices?: Array<{ message?: { content?: unknown } }>;
          model?: string;
        }
      )?.choices?.[0]?.message?.content;

      if (typeof content !== 'string' || !content.trim()) {
        metrics.otherFailures += 1;
        throw new GroqError('MALFORMED_RESPONSE', 'Groq response missing completion content');
      }

      const usedModel =
        (data as { model?: string })?.model || model;
      metrics.succeeded += 1;

      logger.info('Groq request succeeded', {
        event: 'groq_success',
        purpose,
        model: usedModel,
        durationMs: Date.now() - startedAt,
        rpmUsed: outboundTimestamps.length,
        maxRpm: slot.maxRpm,
      });

      return { text: content.trim(), model: usedModel };
    } catch (err) {
      lastError = err;
      if (err instanceof GroqError) {
        if (
          err.code === 'INVALID_API_KEY' ||
          err.code === 'MODEL_UNAVAILABLE' ||
          err.code === 'QUOTA_EXHAUSTED' ||
          err.code === 'COOLDOWN_ACTIVE' ||
          err.code === 'MALFORMED_RESPONSE'
        ) {
          throw err;
        }
        if ((err.code === 'TIMEOUT' || err.code === 'NETWORK_ERROR') && attempt < maxRetries) {
          metrics.otherFailures += 1;
          const waitMs = 400 * 2 ** attempt;
          logger.warn('Groq timeout/network failure — retrying', {
            event: 'groq_retry',
            purpose,
            code: err.code,
            attempt: attempt + 1,
            waitMs,
          });
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        if (err.code === 'TIMEOUT' || err.code === 'NETWORK_ERROR') {
          metrics.otherFailures += 1;
        }
      } else {
        metrics.otherFailures += 1;
      }

      logger.warn('Groq request failed', {
        event: 'groq_failed',
        purpose,
        attempt: attempt + 1,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err instanceof Error ? err : new Error(String(err));
    }
  }

  throw lastError instanceof Error ? lastError : new GroqError('PROVIDER_ERROR', String(lastError));
}

export async function generateWithGroq(
  options: GroqGenerateOptions,
): Promise<GroqGenerateResult> {
  const purpose: GroqPurpose = options.purpose ?? 'general';
  const key = options.dedupKey;

  if (key) {
    const existing = inFlightRequests.get(key);
    if (existing) {
      metrics.skippedDuplicate += 1;
      logger.info('Groq duplicate in-flight request deduplicated', {
        event: 'groq_skipped_duplicate',
        purpose,
        dedupKey: key,
      });
      return existing;
    }
  }

  const promise = executeGroqRequest(options);
  if (key) {
    inFlightRequests.set(key, promise);
    promise
      .finally(() => {
        if (inFlightRequests.get(key) === promise) {
          inFlightRequests.delete(key);
        }
      })
      .catch(() => {});
  }

  return promise;
}
