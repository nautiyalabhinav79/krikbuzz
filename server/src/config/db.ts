import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';

export type DbHealthStatus = 'connected' | 'connecting' | 'disconnected' | 'disconnecting';

export async function connectDatabase(mongoUri: string): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true);
  const conn = await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 20,
  });
  logger.info('MongoDB connected', { host: conn.connection.host, db: conn.connection.name });
  return conn;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected');
  }
}

export function getDatabaseStatus(): DbHealthStatus {
  switch (mongoose.connection.readyState) {
    case 1:
      return 'connected';
    case 2:
      return 'connecting';
    case 3:
      return 'disconnecting';
    default:
      return 'disconnected';
  }
}

// Shared per-match in-process mutex used by BOTH scoring.service and prediction.service
// so delivery recording and prediction submission serialize cleanly inside a Node process.
// Multi-instance serialization is enforced by MongoDB transactions touching the Match document.
const matchLocks = new Map<string, Promise<unknown>>();

export async function withMatchLock<T>(matchId: string, fn: () => Promise<T>): Promise<T> {
  const prev = matchLocks.get(matchId) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((res) => {
    release = res;
  });
  const tail = prev.catch(() => {}).then(() => next);
  matchLocks.set(matchId, tail);
  await prev.catch(() => {});
  try {
    return await fn();
  } finally {
    release();
    // Compare against the exact tail promise stored in the map so completed entries
    // are always cleaned up when no later waiter has chained behind us.
    if (matchLocks.get(matchId) === tail) {
      matchLocks.delete(matchId);
    }
  }
}

export function getActiveMatchLockCountForTests(): number {
  return matchLocks.size;
}

let cachedSupportsTx: boolean | null = null;
let cachedConnRef: unknown = null;

export async function supportsMongoTransactions(): Promise<boolean> {
  const client = mongoose.connection.getClient?.();
  if (cachedSupportsTx !== null && cachedConnRef === client) {
    return cachedSupportsTx;
  }
  try {
    const db = mongoose.connection.db;
    if (!db) return false;
    const hello = await db.admin().command({ hello: 1 }) as {
      setName?: string;
      msg?: string;
    };
    const isReplicaOrMongos = Boolean(hello.setName || hello.msg === 'isdbgrid');
    cachedSupportsTx = isReplicaOrMongos;
    cachedConnRef = client;
    return isReplicaOrMongos;
  } catch {
    return false;
  }
}
