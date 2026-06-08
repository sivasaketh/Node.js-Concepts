/**
 * 04 - OAuth 2.0 Authorization Code Flow + PKCE
 *
 * PKCE (Proof Key for Code Exchange, RFC 7636) prevents authorization code
 * interception attacks. It is mandatory for public clients (SPAs, mobile apps,
 * CLI tools) that cannot safely hold a client_secret.
 *
 * Without PKCE: an attacker who intercepts the authorization code can exchange
 * it for a token directly.
 * With PKCE: they also need the code_verifier, which never travels over the
 * network until the legitimate client uses it exactly once.
 *
 * Full flow:
 *
 *   Client                      Auth Server          Resource
 *     │                              │                  │
 *     │ 1. code_verifier (random)    │                  │
 *     │    code_challenge=SHA256(v)  │                  │
 *     │                              │                  │
 *     │─── GET /authorize ──────────►│                  │
 *     │    ?code_challenge=C         │                  │
 *     │    &state=CSRF_TOKEN         │                  │
 *     │                              │ store(code→C)    │
 *     │◄── 302 /callback?code=X ────│                  │
 *     │                              │                  │
 *     │─── POST /token ─────────────►│                  │
 *     │    code_verifier=V           │ SHA256(V) === C? │
 *     │                              │ ✓ issue JWT      │
 *     │◄── { access_token } ────────│                  │
 *     │                              │                  │
 *     │─── GET /userinfo ───────────────────────────►  │
 *     │    Authorization: Bearer <token>               │
 *     │◄── { sub, name, email } ───────────────────── │
 *
 * This file runs a local auth server on :3001 and a one-shot callback listener
 * on :3002, then drives the entire flow programmatically.
 */

'use strict';

const http    = require('http');
const express = require('express');
const jwt     = require('jsonwebtoken');
const crypto  = require('crypto');

const AUTH_PORT     = 3001;
const CALLBACK_PORT = 3002;
const REDIRECT_URI  = `http://localhost:${CALLBACK_PORT}/callback`;
const TOKEN_SECRET  = 'oauth-token-secret';

// ─── PKCE helpers ─────────────────────────────────────────────────────────────

function generateCodeVerifier() {
  // 32 random bytes → 43-char base64url string, within RFC 7636's 43–128 char range
  return crypto.randomBytes(32).toString('base64url');
}

function computeCodeChallenge(verifier) {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

// ─── HTTP client helpers ──────────────────────────────────────────────────────

function httpRequest(method, urlStr, { headers = {}, form } = {}) {
  return new Promise((resolve, reject) => {
    const url  = new URL(urlStr);
    const body = form ? new URLSearchParams(form).toString() : null;
    const r    = http.request(
      {
        hostname: url.hostname,
        port:     +url.port || 80,
        path:     url.pathname + url.search,
        method,
        headers: {
          ...(body ? {
            'Content-Type':   'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(body),
          } : {}),
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', c => data += c);
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
      }
    );
    r.on('error', reject);
    if (body) r.write(body);
    r.end();
  });
}

// Persistent callback server — queues up resolvers so each waitForCallback()
// call gets the next incoming redirect. Avoids port-reuse race conditions.
const _callbackQueue = [];
const _callbackServer = http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${CALLBACK_PORT}`);
  res.end('Auth complete — you may close this tab.');
  if (_callbackQueue.length > 0) _callbackQueue.shift()(Object.fromEntries(url.searchParams));
});
_callbackServer.listen(CALLBACK_PORT);

function waitForCallback() {
  return new Promise(resolve => _callbackQueue.push(resolve));
}

// ─── Auth Server ──────────────────────────────────────────────────────────────

const authApp = express();
authApp.use(express.urlencoded({ extended: false }));
authApp.use(express.json());

// authorization code store: code → { challenge, redirectUri, clientId, userId, expiresAt }
const authCodes = new Map();

// GET /authorize
// In a real app this shows a login/consent UI. Here we auto-approve for the demo.
authApp.get('/authorize', (req, res) => {
  const {
    response_type, client_id, redirect_uri, state,
    code_challenge, code_challenge_method,
  } = req.query;

  if (response_type !== 'code')
    return res.status(400).json({ error: 'unsupported_response_type' });
  if (!code_challenge)
    return res.status(400).json({ error: 'invalid_request — code_challenge required (PKCE mandatory)' });
  if (code_challenge_method !== 'S256')
    return res.status(400).json({ error: 'invalid_request — only S256 supported' });

  const code = crypto.randomBytes(16).toString('hex');
  authCodes.set(code, {
    challenge:   code_challenge,
    redirectUri: redirect_uri,
    clientId:    client_id,
    userId:      'user_123',      // in production: comes from the authenticated session
    expiresAt:   Date.now() + 60_000,
  });

  console.log(`\n[Auth Server] /authorize — issued code ${code.slice(0, 8)}… for ${client_id}`);
  res.redirect(`${redirect_uri}?code=${code}&state=${encodeURIComponent(state)}`);
});

// POST /token
authApp.post('/token', (req, res) => {
  const { grant_type, code, redirect_uri, client_id, code_verifier } = req.body;

  if (grant_type !== 'authorization_code')
    return res.status(400).json({ error: 'unsupported_grant_type' });

  const stored = authCodes.get(code);
  if (!stored)
    return res.status(400).json({ error: 'invalid_grant — unknown or already-used code' });

  if (Date.now() > stored.expiresAt) {
    authCodes.delete(code);
    return res.status(400).json({ error: 'invalid_grant — code expired' });
  }

  if (stored.redirectUri !== redirect_uri)
    return res.status(400).json({ error: 'invalid_grant — redirect_uri mismatch' });

  // ─ PKCE verification ─────────────────────────────────────────────────────
  // Recompute challenge from the verifier the client just sent. If it matches
  // what was registered in /authorize, the client is the same party.
  const computed = computeCodeChallenge(code_verifier);
  if (computed !== stored.challenge)
    return res.status(400).json({ error: 'invalid_grant — code_verifier does not match code_challenge' });

  authCodes.delete(code); // auth codes are single-use

  const accessToken = jwt.sign(
    { sub: stored.userId, cid: client_id, scope: 'openid profile' },
    TOKEN_SECRET,
    { expiresIn: '1h', issuer: 'demo-auth-server' }
  );

  console.log(`[Auth Server] /token — PKCE verified ✓, issued access token for ${stored.userId}`);
  res.json({ access_token: accessToken, token_type: 'Bearer', expires_in: 3600 });
});

// GET /userinfo — protected resource (acts as both auth + resource server here)
authApp.get('/userinfo', (req, res) => {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer '))
    return res.status(401).json({ error: 'unauthorized' });

  try {
    const payload = jwt.verify(auth.slice(7), TOKEN_SECRET, { issuer: 'demo-auth-server' });
    res.json({ sub: payload.sub, name: 'Alice Demo', email: 'alice@example.com', scope: payload.scope });
  } catch {
    res.status(401).json({ error: 'invalid_token' });
  }
});

// ─── Demo ─────────────────────────────────────────────────────────────────────

const SEP = (label) => console.log(`\n${'─'.repeat(65)}\n  ${label}\n${'─'.repeat(65)}`);

// Helper to build an authorization URL
function buildAuthUrl(challenge, state) {
  const url = new URL(`http://localhost:${AUTH_PORT}/authorize`);
  url.searchParams.set('response_type',         'code');
  url.searchParams.set('client_id',             'demo-spa');
  url.searchParams.set('redirect_uri',          REDIRECT_URI);
  url.searchParams.set('scope',                 'openid profile');
  url.searchParams.set('state',                 state);
  url.searchParams.set('code_challenge',        challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}

const authServer = authApp.listen(AUTH_PORT, async () => {
  console.log(`\n[Auth Server] running on http://localhost:${AUTH_PORT}`);

  // ── Step 1: Generate PKCE pair ─────────────────────────────────────────────
  SEP('Step 1 — Client generates PKCE pair (stays on the client)');

  const verifier  = generateCodeVerifier();
  const challenge = computeCodeChallenge(verifier);
  const state     = crypto.randomBytes(8).toString('hex'); // CSRF protection

  console.log(`\ncode_verifier  : ${verifier}`);
  console.log(`code_challenge : ${challenge}  ← SHA256(verifier)`);
  console.log(`state          : ${state}  ← CSRF token`);
  console.log('\nThe auth server only ever receives the challenge (a one-way hash).');
  console.log('An intercepted auth code is useless without the verifier.');

  // ── Step 2: Authorization request ─────────────────────────────────────────
  SEP('Step 2 — Client sends GET /authorize with code_challenge');

  const authUrl    = buildAuthUrl(challenge, state);
  const cbPromise  = waitForCallback(); // enqueue a resolver before triggering the redirect

  const authorizeRes = await httpRequest('GET', authUrl);
  // Auth server returns 302 → REDIRECT_URI?code=...&state=...
  console.log(`\nGET /authorize → ${authorizeRes.status}`);
  console.log('Location:', authorizeRes.headers.location);

  // Simulate browser following the 302 redirect
  await httpRequest('GET', authorizeRes.headers.location);

  // ── Step 3: Callback receives authorization code ───────────────────────────
  SEP('Step 3 — Callback captures authorization code + state');

  const params = await cbPromise;
  console.log('\nCallback received:', params);
  console.log('State matches:    ', params.state === state, ' ← CSRF check passes');

  // ── Step 4: Token exchange ─────────────────────────────────────────────────
  SEP('Step 4 — POST /token with code + code_verifier');

  const tokenRes = await httpRequest('POST', `http://localhost:${AUTH_PORT}/token`, {
    form: {
      grant_type:    'authorization_code',
      code:          params.code,
      redirect_uri:  REDIRECT_URI,
      client_id:     'demo-spa',
      code_verifier: verifier, // ← first time the verifier leaves the client
    },
  });

  const { access_token } = JSON.parse(tokenRes.body);
  console.log('\nToken response:', tokenRes.body);

  // ── Step 5: Call protected resource ───────────────────────────────────────
  SEP('Step 5 — Use access token to call /userinfo');

  const userinfoRes = await httpRequest('GET', `http://localhost:${AUTH_PORT}/userinfo`, {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  console.log('\n/userinfo response:', userinfoRes.body);

  // ── Step 6: Replay attack — reuse same auth code ───────────────────────────
  SEP('Step 6 — Replay attack: reuse the same authorization code → rejected');

  const replayRes = await httpRequest('POST', `http://localhost:${AUTH_PORT}/token`, {
    form: {
      grant_type:    'authorization_code',
      code:          params.code, // same code, already consumed in Step 4
      redirect_uri:  REDIRECT_URI,
      client_id:     'demo-spa',
      code_verifier: verifier,
    },
  });
  console.log('\nStatus:', replayRes.status, '|', replayRes.body);

  // ── Step 7: Wrong code_verifier — PKCE protection ─────────────────────────
  SEP('Step 7 — PKCE protection: wrong code_verifier → rejected');

  // Get a fresh auth code with a new verifier
  const v2       = generateCodeVerifier();
  const c2       = computeCodeChallenge(v2);
  const s2       = crypto.randomBytes(8).toString('hex');
  const cb2      = waitForCallback();
  const auth2Res = await httpRequest('GET', buildAuthUrl(c2, s2));
  await httpRequest('GET', auth2Res.headers.location);
  const params2  = await cb2;

  // But send a wrong verifier during token exchange
  const wrongVerifierRes = await httpRequest('POST', `http://localhost:${AUTH_PORT}/token`, {
    form: {
      grant_type:    'authorization_code',
      code:          params2.code,
      redirect_uri:  REDIRECT_URI,
      client_id:     'demo-spa',
      code_verifier: 'not-the-right-verifier', // attacker does not have the real verifier
    },
  });
  console.log('\nStatus:', wrongVerifierRes.status, '|', wrongVerifierRes.body);
  console.log('\n→ Even with a valid auth code, no token without the correct verifier.');

  authServer.close();
  _callbackServer.close();
  console.log('\n');
});
