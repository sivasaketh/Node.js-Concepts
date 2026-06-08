/**
 * 03 - JWT Middleware
 *
 * Two composable middlewares:
 *
 *   authenticate  — extracts the Bearer token from Authorization header,
 *                   verifies it, attaches decoded payload to req.user
 *
 *   authorize(roles) — checks req.user.roles against required roles,
 *                      returns 403 if the user lacks all of them
 *
 * Usage on routes:
 *   app.get('/profile', authenticate, handler)
 *   app.get('/admin',   authenticate, authorize('admin'), handler)
 *
 * Scenarios tested:
 *   ✓ valid token     → 200
 *   ✓ no token        → 401
 *   ✓ expired token   → 401
 *   ✓ tampered token  → 401
 *   ✓ wrong role      → 403
 *   ✓ admin role      → 200
 */

'use strict';

const http    = require('http');
const express = require('express');
const jwt     = require('jsonwebtoken');

const SECRET = 'dev-secret';
const PORT   = 3001;
const app    = express();
app.use(express.json());

// ─── Middleware ───────────────────────────────────────────────────────────────

function authenticate(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header' });
  }

  try {
    req.user = jwt.verify(auth.slice(7), SECRET);
    next();
  } catch (err) {
    const msg = err.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token';
    res.status(401).json({ error: msg, detail: err.message });
  }
}

function authorize(...roles) {
  return (req, res, next) => {
    const has = req.user?.roles?.some(r => roles.includes(r));
    if (has) return next();
    res.status(403).json({ error: `Forbidden — requires one of: ${roles.join(', ')}` });
  };
}

// ─── Routes ───────────────────────────────────────────────────────────────────

app.post('/login', (req, res) => {
  const users = {
    alice: { id: 'u1', roles: ['user'],          password: 'pass1' },
    bob:   { id: 'u2', roles: ['user', 'admin'], password: 'pass2' },
  };
  const { username, password } = req.body;
  const user = users[username];
  if (!user || user.password !== password) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const token = jwt.sign(
    { sub: user.id, name: username, roles: user.roles },
    SECRET,
    { expiresIn: '1h' }
  );
  res.json({ token });
});

app.get('/profile', authenticate,                     (req, res) => res.json({ user: req.user }));
app.get('/admin',   authenticate, authorize('admin'), (req, res) => res.json({ message: 'Welcome, admin!', user: req.user }));

// ─── HTTP helper ──────────────────────────────────────────────────────────────

function req(method, path, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const r = http.request(
      {
        hostname: 'localhost', port: PORT, path, method,
        headers: {
          'Content-Type': 'application/json',
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', c => data += c);
        res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(data) }));
      }
    );
    r.on('error', reject);
    if (payload) r.write(payload);
    r.end();
  });
}

// ─── Demo ─────────────────────────────────────────────────────────────────────

const SEP = (label) => console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);

const server = app.listen(PORT, async () => {
  try {
    SEP('1. Login as alice (role: user)');
    const { body: { token: aliceToken } } = await req('POST', '/login', { body: { username: 'alice', password: 'pass1' } });
    console.log('\nToken:', aliceToken.slice(0, 40) + '...');

    SEP('2. Login as bob (roles: user, admin)');
    const { body: { token: bobToken } } = await req('POST', '/login', { body: { username: 'bob', password: 'pass2' } });
    console.log('\nToken:', bobToken.slice(0, 40) + '...');

    SEP('3. GET /profile — valid token → 200');
    const r3 = await req('GET', '/profile', { headers: { Authorization: `Bearer ${aliceToken}` } });
    console.log('\nStatus:', r3.status, '| user.name:', r3.body.user.name, '| roles:', r3.body.user.roles);

    SEP('4. GET /admin — alice (user only) → 403 Forbidden');
    const r4 = await req('GET', '/admin', { headers: { Authorization: `Bearer ${aliceToken}` } });
    console.log('\nStatus:', r4.status, '|', JSON.stringify(r4.body));

    SEP('5. GET /admin — bob (admin) → 200');
    const r5 = await req('GET', '/admin', { headers: { Authorization: `Bearer ${bobToken}` } });
    console.log('\nStatus:', r5.status, '|', JSON.stringify(r5.body));

    SEP('6. GET /profile — no Authorization header → 401');
    const r6 = await req('GET', '/profile');
    console.log('\nStatus:', r6.status, '|', JSON.stringify(r6.body));

    SEP('7. GET /profile — expired token → 401 TokenExpiredError');
    const expiredToken = jwt.sign({ sub: 'u1', roles: ['user'] }, SECRET, { expiresIn: '1ms' });
    await new Promise(r => setTimeout(r, 50));
    const r7 = await req('GET', '/profile', { headers: { Authorization: `Bearer ${expiredToken}` } });
    console.log('\nStatus:', r7.status, '|', JSON.stringify(r7.body));

    SEP('8. GET /profile — tampered token → 401 invalid signature');
    const [h, , s]  = aliceToken.split('.');
    const fakeP     = Buffer.from(JSON.stringify({ sub: 'u99', roles: ['admin'] })).toString('base64url');
    const tampered  = `${h}.${fakeP}.${s}`;
    const r8 = await req('GET', '/profile', { headers: { Authorization: `Bearer ${tampered}` } });
    console.log('\nStatus:', r8.status, '|', JSON.stringify(r8.body));

    SEP('9. Wrong password → 401');
    const r9 = await req('POST', '/login', { body: { username: 'alice', password: 'wrong' } });
    console.log('\nStatus:', r9.status, '|', JSON.stringify(r9.body));

  } finally {
    server.close();
    console.log('\n');
  }
});
