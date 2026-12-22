import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { createDatabase } from './db/index.js';
import { createAuthMiddleware } from './lib/auth.js';
import { createEventBus } from './lib/eventBus.js';
import { createMatchService } from './services/matchService.js';
import { startBallSimulator } from './services/simulator.js';
import { attachWebSocketHub } from './ws/hub.js';
import { createHealthRouter } from './routes/health.js';
import { createAuthRouter } from './routes/auth.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPredictionsRouter } from './routes/predictions.js';
import { createChatRouter } from './routes/chat.js';
import { createAskRouter } from './routes/ask.js';

export async function createAppServer(overrides = {}) {
  const effectiveConfig = { ...config, ...overrides };
  const db = overrides.db || createDatabase(effectiveConfig.dbPath);
  const eventBus = overrides.eventBus || (await createEventBus(effectiveConfig));
  const matchService = createMatchService({ db, eventBus });
  const auth = createAuthMiddleware(db);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const server = http.createServer(app);
  const wsHub = attachWebSocketHub({ server, matchService, eventBus });

  // Mount API routes
  app.use('/api', createHealthRouter({ wsHub, eventBus, config: effectiveConfig }));
  app.use('/api', createAuthRouter({ db, auth }));
  app.use('/api', createMatchesRouter({ matchService, auth }));
  app.use('/api', createPredictionsRouter({ db, matchService, auth }));
  app.use('/api', createChatRouter({ db, matchService, eventBus, auth }));
  app.use('/api', createAskRouter({ matchService, auth }));

  // 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Serve built frontend static files in production / unified mode
  if (fs.existsSync(effectiveConfig.webDistDir)) {
    app.use(express.static(effectiveConfig.webDistDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(effectiveConfig.webDistDir, 'index.html'));
    });
  }

  // Centralized error handler
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    console.error('[Server Error]', err);
    return res.status(err.status || 500).json({
      error: effectiveConfig.nodeEnv === 'production' ? 'Internal server error.' : err.message,
    });
  });

  const simulator =
    effectiveConfig.simulatorEnabled
      ? startBallSimulator({
          matchService,
          matchId: 'demo',
          intervalMs: effectiveConfig.simulatorIntervalMs,
        })
      : null;

  async function start(port = effectiveConfig.port) {
    await new Promise((resolve) => server.listen(port, resolve));
    if (simulator) simulator.start();
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    return actualPort;
  }

  async function close() {
    simulator?.stop();
    await new Promise((resolve) => wsHub.wss.close(resolve));
    await new Promise((resolve) => server.close(resolve));
    await eventBus.close();
    if (!overrides.db) db.close();
  }

  return { app, server, db, wsHub, eventBus, matchService, simulator, start, close };
}

// Run directly when invoked as main script
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  const instance = await createAppServer();
  const port = await instance.start(config.port);
  console.log(`\nKrikbuzz Live server running at http://localhost:${port}`);
  console.log(`WebSocket hub listening at ws://localhost:${port}/ws?matchId=demo&since=0`);
  console.log(`Event bus mode: ${instance.eventBus.mode}`);

  const shutdown = async () => {
    console.log('\nShutting down Krikbuzz Live...');
    await instance.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
