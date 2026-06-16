'use strict';

const express          = require('express');
const { createClient } = require('redis');

const app  = express();
const PORT = process.env.PORT || 3000;

// In Docker Compose, services talk to each other by SERVICE NAME, not localhost.
// REDIS_URL=redis://redis:6379  ← 'redis' is the service name in docker-compose.yml
// Outside Docker (local dev): redis://localhost:6379
const redisClient = createClient({ url: process.env.REDIS_URL || 'redis://localhost:6379' });

redisClient.on('error', (err) => console.error('[redis] error:', err.message));

(async () => {
  await redisClient.connect();
  console.log('[redis] connected to', process.env.REDIS_URL);

  // GET / — increment and return a visit counter stored in Redis
  app.get('/', async (_req, res) => {
    const visits = await redisClient.incr('visits');
    res.json({
      message:  'Hello from Docker Compose!',
      visits,
      hostname: require('os').hostname(), // container ID
    });
  });

  // GET /health — verifies both app and Redis are alive
  // Used by Docker Compose healthcheck
  app.get('/health', async (_req, res) => {
    try {
      await redisClient.ping();
      res.json({ status: 'ok', redis: 'connected' });
    } catch {
      res.status(500).json({ status: 'error', redis: 'disconnected' });
    }
  });

  app.listen(PORT, () => console.log(`[server] listening on port ${PORT}`));
})();
