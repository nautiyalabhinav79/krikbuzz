import type { Request, Response } from 'express';
import { getActiveGroqModel, getGroqMetrics, isGroqConfigured } from '../ai/groqClient.js';
import { getDatabaseStatus } from '../config/db.js';
import { isSimulatorRunning } from '../services/simulator.service.js';

export function getHealth(_req: Request, res: Response): void {
  const dbStatus = getDatabaseStatus();
  const isHealthy = dbStatus === 'connected';
  const groqConfigured = isGroqConfigured();
  const groqMetrics = getGroqMetrics();

  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 'ok' : 'degraded',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    services: {
      database: dbStatus,
      websocket: 'ready',
      ai: groqConfigured ? 'configured' : 'fallback_mode',
      aiProvider: 'groq',
      aiModel: getActiveGroqModel(),
      aiRpmUsed: groqMetrics.rpmUsed,
      aiMaxRpm: groqMetrics.maxRpm,
      demoSimulator: isSimulatorRunning('demo') ? 'running' : 'stopped',
    },
  });
}
