/**
 * 01 - JWT Basics
 *
 * A JWT has three Base64URL-encoded segments separated by dots:
 *
 *   eyJhbGciOiJIUzI1NiJ9  .  eyJzdWIiOiJ1c2VyXzEyMyJ9  .  <signature>
 *       header                      payload                    signature
 *
 *   header    → { alg, typ }
 *   payload   → your claims (sub, iat, exp, custom fields)  ← NOT encrypted
 *   signature → HMACSHA256(header + "." + payload, secret)
 *
 * The signature proves the token was not tampered with.
 * The payload is only encoded — anyone can read it. Never store secrets in a JWT.
 */

'use strict';

const jwt = require('jsonwebtoken');

const SEP = (label) => console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);

const SECRET = 'dev-secret-never-hardcode-in-production';

// ─── 1. Sign ──────────────────────────────────────────────────────────────────

SEP('1. Signing a token');

const token = jwt.sign(
  {
    sub:   'user_123',              // subject — who the token represents
    name:  'Alice',
    roles: ['user', 'editor'],
  },
  SECRET,
  {
    algorithm: 'HS256',             // HMAC + SHA-256 (symmetric key)
    expiresIn: '1h',                // adds exp claim automatically
    issuer:    'myapp',             // iss claim
    audience:  'myapp-api',         // aud claim
  }
);

console.log('\nSigned JWT:\n', token);

// ─── 2. Anatomy ───────────────────────────────────────────────────────────────

SEP('2. Anatomy — header . payload . signature');

const [rawHeader, rawPayload, sig] = token.split('.');
const header  = JSON.parse(Buffer.from(rawHeader,  'base64url'));
const payload = JSON.parse(Buffer.from(rawPayload, 'base64url'));

console.log('\nHeader: ', header);   // { alg: 'HS256', typ: 'JWT' }
console.log('Payload:', payload);    // your claims + iat + exp
console.log('Sig:    ', sig.slice(0, 20) + '...');
console.log('\n⚠  Payload is ENCODED not ENCRYPTED — any party can decode it without a key.');

// ─── 3. Verify — valid ────────────────────────────────────────────────────────

SEP('3. Verifying a valid token');

const verified = jwt.verify(token, SECRET, { issuer: 'myapp', audience: 'myapp-api' });
console.log('\njwt.verify() →', verified);

// ─── 4. jwt.decode() — no verification ───────────────────────────────────────

SEP('4. jwt.decode() — skips signature check (never use for auth)');

const decoded = jwt.decode(token);
console.log('\njwt.decode() →', decoded);
console.log('\n⚠  Use jwt.decode() only for non-security purposes (logging, debugging, header inspection).');

// ─── 5. Expired token ─────────────────────────────────────────────────────────

SEP('5. Expired token — TokenExpiredError');

const shortLived = jwt.sign({ sub: 'user_123' }, SECRET, { expiresIn: '1ms' });

setTimeout(() => {
  try {
    jwt.verify(shortLived, SECRET);
  } catch (err) {
    console.log('\nError name:  ', err.name);       // TokenExpiredError
    console.log('Message:     ', err.message);
    console.log('Expired at:  ', err.expiredAt);
  }
}, 50);

// ─── 6. Tampered payload ──────────────────────────────────────────────────────

SEP('6. Tampered payload — signature mismatch');

// Attacker changes the payload but keeps the original signature
const [h, , s]    = token.split('.');
const fakePayload = Buffer.from(JSON.stringify({ sub: 'admin_1', roles: ['admin'] })).toString('base64url');
const tampered    = `${h}.${fakePayload}.${s}`;

try {
  jwt.verify(tampered, SECRET);
} catch (err) {
  console.log('\nError name: ', err.name);     // JsonWebTokenError
  console.log('Message:    ', err.message);   // invalid signature
}

// ─── 7. Wrong secret ──────────────────────────────────────────────────────────

SEP('7. Wrong secret — JsonWebTokenError');

try {
  jwt.verify(token, 'wrong-secret');
} catch (err) {
  console.log('\nError name: ', err.name);
  console.log('Message:    ', err.message);
}

// ─── 8. Audience / issuer mismatch ────────────────────────────────────────────

SEP('8. Audience mismatch — token issued for wrong audience');

try {
  jwt.verify(token, SECRET, { audience: 'other-service' });
} catch (err) {
  console.log('\nError name: ', err.name);
  console.log('Message:    ', err.message);
}

console.log('\n');
