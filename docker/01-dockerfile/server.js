'use strict';

const express = require('express');
const os      = require('os');

const app  = express();
const PORT = process.env.PORT || 3000;

app.get('/', (req, res) => {
  res.json({
    message:  'Hello from Docker!',
    hostname: os.hostname(),   // shows the container ID — different on every `docker run`
    env:      process.env.NODE_ENV,
    pid:      process.pid,
  });
});

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.listen(PORT, () => console.log(`[server] listening on port ${PORT}`));
