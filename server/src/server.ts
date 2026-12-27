import http from 'node:http';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { getEnv } from './config/env.js';
import {
  DEMO_MATCH_SLUG,
  ensureDemoMatch,
  startSimulator,
  stopAllSimulators,
} from './services/simulator.service.js';
import { logger } from './utils/logger.js';
import { attachWebSocketServer, closeWebSocketServer } from './ws/wsServer.js';

async function bootstrap(): Promise<void> {
  const env = getEnv();
  await connectDatabase(env.MONGODB_URI);

  // Ensure the always-live match with ID exactly "demo" exists
  await ensureDemoMatch();

  const app = createApp();
  const server = http.createServer(app);

  // Attach native WebSocket server on exact path /ws?matchId=:id&since=:seq
  attachWebSocketServer(server);

  server.listen(env.PORT, () => {
    logger.info('Krikbuzz Live backend listening', {
      port: env.PORT,
      env: env.NODE_ENV,
      corsOrigins: env.CORS_ORIGINS,
      aiProvider: 'groq',
      groqConfigured: Boolean(env.GROQ_API_KEY),
      groqModel: env.GROQ_MODEL,
      groqMaxRpm: env.GROQ_MAX_RPM,
      commentaryIntervalBalls: env.GROQ_COMMENTARY_INTERVAL_BALLS,
    });

    if (env.SIMULATOR_AUTO_START) {
      void startSimulator(DEMO_MATCH_SLUG, env.SIMULATOR_INTERVAL_MS).catch((err) => {
        logger.error('Failed to auto-start demo simulator', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }
  });

  const shutdown = async (signal: string) => {
    logger.info('Shutdown signal received', { signal });
    stopAllSimulators();
    await closeWebSocketServer();
    server.close(async () => {
      try {
        await disconnectDatabase();
        process.exit(0);
      } catch (err) {
        logger.error('Error during shutdown', {
          error: err instanceof Error ? err.message : String(err),
        });
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Failed to start server', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
