'use strict';

const express = require('express');
const os      = require('os');

const app  = express();
const PORT = process.env.PORT || 3000;

app.get('/', (_req, res) => {
  res.json({
    message:  'Multi-stage build demo',
    hostname: os.hostname(),
    env:      process.env.NODE_ENV,
    builtAt:  process.env.BUILT_AT || 'unknown',
  });
});

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.listen(PORT, () => console.log(`[server] listening on port ${PORT}`));
