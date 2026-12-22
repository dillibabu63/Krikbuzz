import { Router } from 'express';

export function createHealthRouter({ wsHub, eventBus, config }) {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      instanceId: config.instanceId,
      busMode: eventBus.mode,
      wsConnections: wsHub ? wsHub.getStats().connections : 0,
      uptimeSec: Math.floor(process.uptime()),
    });
  });
  return router;
}
