import { GoogleGenAI } from '@google/genai';
import { getEnv } from '../config/env.js';
import { logger } from '../utils/logger.js';

export interface GeminiGenerateOptions {
  systemInstruction?: string;
  prompt: string;
  jsonMode?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  maxRetries?: number;
}

export interface GeminiGenerateResult {
  text: string;
  model: string;
}

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

export function isGeminiConfigured(): boolean {
  try {
    return Boolean(getEnv().GEMINI_API_KEY);
  } catch {
    return Boolean(process.env.GEMINI_API_KEY?.trim());
  }
}

function getClient(): GoogleGenAI | null {
  const apiKey = getEnv().GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

// Test seam allowing unit/integration tests to inject stubbed Gemini responses
// (timeouts, malformed JSON, outages) without hitting the live API.
type GeminiRunner = (opts: GeminiGenerateOptions) => Promise<GeminiGenerateResult>;
let testRunner: GeminiRunner | null = null;

export function setGeminiTestRunner(runner: GeminiRunner | null): void {
  testRunner = runner;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Gemini request timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  if (msg.includes('api key') || msg.includes('401') || msg.includes('403') || msg.includes('400')) {
    return false;
  }
  return (
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('network') ||
    msg.includes('econnreset')
  );
}

export async function generateWithGemini(
  options: GeminiGenerateOptions,
): Promise<GeminiGenerateResult> {
  if (testRunner) {
    const env = getEnv();
    const timeoutMs = options.timeoutMs ?? env.GEMINI_TIMEOUT_MS;
    return withTimeout(testRunner(options), timeoutMs);
  }

  const client = getClient();
  if (!client) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const env = getEnv();
  const model = env.GEMINI_MODEL;
  const timeoutMs = options.timeoutMs ?? env.GEMINI_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? 2;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await withTimeout(
        client.models.generateContent({
          model,
          contents: options.prompt,
          config: {
            ...(options.systemInstruction ? { systemInstruction: options.systemInstruction } : {}),
            ...(options.jsonMode ? { responseMimeType: 'application/json' } : {}),
            temperature: options.temperature ?? 0.3,
            maxOutputTokens: options.maxOutputTokens ?? 256,
          },
        }),
        timeoutMs,
      );

      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('Gemini returned an empty response');
      }
      return { text, model };
    } catch (err) {
      lastError = err;
      const shouldRetry = attempt < maxRetries && isRetryableError(err);
      logger.warn('Gemini call failed', {
        attempt: attempt + 1,
        maxRetries: maxRetries + 1,
        retry: shouldRetry,
        error: err instanceof Error ? err.message : String(err),
      });
      if (!shouldRetry) break;
      await new Promise((r) => setTimeout(r, 250 * 2 ** attempt));
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
