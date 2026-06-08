/**
 * 02 - Access + Refresh Token Rotation
 *
 * Short-lived access tokens limit blast radius if leaked.
 * Long-lived refresh tokens let clients renew access without re-login.
 *
 *   Login  → { accessToken (15 min), refreshToken (7 days) }
 *   Request → send accessToken in Authorization header
 *   Expired → POST refreshToken to /refresh → new pair, old refresh token revoked
 *   Logout  → revoke refreshToken
 *
 * Rotation + replay detection:
 *   Each refresh token is single-use. If a revoked token is used again, the entire
 *   "family" (all tokens from that login session) is revoked immediately — this limits
 *   damage if an attacker steals a refresh token and the legitimate client hasn't used
 *   it yet.
 *
 * In production: store refresh tokens in Redis or a DB, not in-memory.
 */

'use strict';

const jwt    = require('jsonwebtoken');
const crypto = require('crypto');

const ACCESS_SECRET  = 'access-secret';
const REFRESH_SECRET = 'refresh-secret'; // separate secret limits blast radius per token type

// In-memory store: token → { userId, family, used }
const refreshStore = new Map();

// ─── Token helpers ────────────────────────────────────────────────────────────

function issueAccessToken(userId, roles) {
  return jwt.sign({ sub: userId, roles }, ACCESS_SECRET, { expiresIn: '15m' });
}

function issueRefreshToken(userId, family) {
  // jti (JWT ID) makes every token unique even when issued within the same second.
  // Without it, jwt.sign produces the same string if sub/family/iat are identical,
  // so a rotated token would silently overwrite its predecessor in the Map.
  const token = jwt.sign(
    { sub: userId, family, jti: crypto.randomUUID() },
    REFRESH_SECRET,
    { expiresIn: '7d' }
  );
  refreshStore.set(token, { userId, family, used: false });
  return token;
}

// ─── Auth operations ──────────────────────────────────────────────────────────

function login(userId) {
  const family = crypto.randomUUID(); // groups all tokens from one login session
  return {
    accessToken:  issueAccessToken(userId, ['user']),
    refreshToken: issueRefreshToken(userId, family),
  };
}

function refresh(oldRefreshToken) {
  let payload;
  try {
    payload = jwt.verify(oldRefreshToken, REFRESH_SECRET);
  } catch {
    throw new Error('Invalid or expired refresh token');
  }

  const stored = refreshStore.get(oldRefreshToken);
  if (!stored) throw new Error('Refresh token not found — already revoked or never issued');

  if (stored.used) {
    // Reuse detected: an attacker may have a copy. Nuke the whole family.
    revokeFamily(payload.family);
    throw new Error('Refresh token reuse detected — entire session family revoked');
  }

  stored.used = true; // mark old token consumed (single-use)

  return {
    accessToken:  issueAccessToken(payload.sub, ['user']),
    refreshToken: issueRefreshToken(payload.sub, payload.family), // same family, new token
  };
}

function revokeFamily(family) {
  for (const [token, data] of refreshStore) {
    if (data.family === family) refreshStore.delete(token);
  }
}

function logout(refreshToken) {
  refreshStore.delete(refreshToken);
}

// ─── Demo ─────────────────────────────────────────────────────────────────────

const SEP = (label) => console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);
const peek = (t) => t.slice(0, 36) + '...';

SEP('1. Login');
const session = login('user_123');
console.log('\nAccess token:  ', peek(session.accessToken));
console.log('Refresh token: ', peek(session.refreshToken));
console.log('Store size:    ', refreshStore.size);

SEP('2. Normal refresh — issues new pair, marks old refresh token as used');
const rotated = refresh(session.refreshToken);
console.log('\nNew access token:  ', peek(rotated.accessToken));
console.log('New refresh token: ', peek(rotated.refreshToken));
console.log('Store size:        ', refreshStore.size, '(old marked used, new added)');

SEP('3. Replay attack — reuse the already-consumed refresh token');
try {
  refresh(session.refreshToken);
} catch (err) {
  console.log('\nCaught:', err.message);
  console.log('Store size after family revocation:', refreshStore.size, '(entire family wiped)');
}

SEP('4. Logout — revoke refresh token');
const session2 = login('user_456');
console.log('\nStore size before logout:', refreshStore.size);
logout(session2.refreshToken);
console.log('Store size after logout: ', refreshStore.size);

SEP('5. Attempt to refresh after logout');
try {
  refresh(session2.refreshToken);
} catch (err) {
  console.log('\nCaught:', err.message);
}

SEP('6. Verifying an access token (what your middleware does on every request)');
const { accessToken } = login('user_789');
const claims = jwt.verify(accessToken, ACCESS_SECRET);
console.log('\nVerified claims:', claims);

console.log('\n');
