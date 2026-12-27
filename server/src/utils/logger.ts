const REDACT_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'authorization',
  'jwtSecret',
  'JWT_SECRET',
  'MONGODB_URI',
  'GROQ_API_KEY',
]);

function scrubGroqKey(text: string): string {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key || !text) return text;
  let out = text;
  const variants = [
    key,
    encodeURIComponent(key),
    Buffer.from(key, 'utf8').toString('base64'),
  ];
  for (const variant of variants) {
    if (variant && out.includes(variant)) {
      out = out.split(variant).join('[REDACTED]');
    }
  }
  return out;
}

function redact(value: unknown): unknown {
  if (typeof value === 'string') {
    return scrubGroqKey(value);
  }
  if (Array.isArray(value)) {
    return value.map(redact);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = REDACT_KEYS.has(k) ? '[REDACTED]' : redact(v);
    }
    return out;
  }
  return value;
}

function log(level: 'info' | 'warn' | 'error', message: string, meta?: Record<string, unknown>): void {
  const entry = {
    level,
    time: new Date().toISOString(),
    message: scrubGroqKey(message),
    ...(meta ? { meta: redact(meta) } : {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>) => log('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => log('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => log('error', message, meta),
};
