import type { Request, Response } from 'express';
import { isGeminiConfigured } from '../ai/geminiClient.js';
import { getDatabaseStatus } from '../config/db.js';
import { isSimulatorRunning } from '../services/simulator.service.js';

export function getHealth(_req: Request, res: Response): void {
  const dbStatus = getDatabaseStatus();
  const isHealthy = dbStatus === 'connected';

  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 'ok' : 'degraded',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    services: {
      database: dbStatus,
      websocket: 'ready',
      gemini: isGeminiConfigured() ? 'configured' : 'fallback_mode',
      demoSimulator: isSimulatorRunning('demo') ? 'running' : 'stopped',
    },
  });
}
