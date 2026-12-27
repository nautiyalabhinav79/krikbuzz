import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_EXPIRES_IN: z.string().min(1).default('1h'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000,http://127.0.0.1:3000')
    .transform((val) =>
      val
        .split(',')
        .map((origin) => origin.trim().replace(/\/+$/, ''))
        .filter(Boolean),
    ),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(120),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(15),

  // Primary LLM provider: Groq (backend-only)
  GROQ_API_KEY: z.string().optional().transform((v) => (v?.trim() ? v.trim() : undefined)),
  GROQ_MODEL: z.string().default('openai/gpt-oss-20b'),
  GROQ_BASE_URL: z.string().url().default('https://api.groq.com/openai/v1'),
  GROQ_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(8000),
  GROQ_MAX_RPM: z.coerce.number().int().min(1).max(60).default(10),
  GROQ_COMMENTARY_INTERVAL_BALLS: z.coerce.number().int().min(1).max(120).default(12),
  GROQ_COMMENTARY_BATCH_SIZE: z.coerce.number().int().min(1).max(10).default(4),
  GROQ_COMMENTARY_BATCH_FLUSH_MS: z.coerce.number().int().min(200).max(30000).default(10000),
  GROQ_ASK_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(60).default(6),
  GROQ_QUOTA_COOLDOWN_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),

  // Legacy optional Gemini configuration (not used for primary AI paths)
  GEMINI_API_KEY: z.string().optional().transform((v) => (v?.trim() ? v.trim() : undefined)),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  GEMINI_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(8000),
  GEMINI_MAX_RPM: z.coerce.number().int().min(1).max(10).default(10),
  GEMINI_COMMENTARY_INTERVAL_BALLS: z.coerce.number().int().min(1).max(120).default(12),
  GEMINI_ASK_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(30).default(6),
  GEMINI_QUOTA_COOLDOWN_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),

  SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(200).max(10000).default(2500),
  SIMULATOR_AUTO_START: z
    .enum(['true', 'false'])
    .optional()
    .default('true')
    .transform((v) => v === 'true'),
});

export type EnvConfig = z.infer<typeof envSchema>;

let cachedEnv: EnvConfig | null = null;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): EnvConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return parsed.data;
}

export function getEnv(): EnvConfig {
  if (!cachedEnv) {
    cachedEnv = loadEnv();
  }
  return cachedEnv;
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}
