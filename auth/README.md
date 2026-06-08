# Auth — JWT, OAuth 2.0, and PKCE

Practical implementations of the three core web auth patterns: token anatomy, token lifecycle management, Express middleware, and a full OAuth 2.0 + PKCE flow — all self-contained and runnable with `node`.

---

## Files

| File | Concept |
|------|---------|
| `01-jwt-basics.js` | JWT anatomy, sign, verify, `jwt.decode`, expired/tampered/wrong-secret errors |
| `02-jwt-refresh.js` | Access + refresh token rotation with replay detection and family revocation |
| `03-jwt-middleware.js` | `authenticate` + `authorize(role)` Express middleware, all failure scenarios |
| `04-oauth2-pkce.js` | Full OAuth 2.0 Authorization Code + PKCE flow with local auth server |

---

## Running the Demos

```bash
# From the repo root
node auth/01-jwt-basics.js
node auth/02-jwt-refresh.js
node auth/03-jwt-middleware.js
node auth/04-oauth2-pkce.js
```

Each file starts, runs a scripted sequence of scenarios, prints annotated output, and exits.

---

## 01 — JWT Basics

A JWT is three Base64URL-encoded segments separated by dots:

```
eyJhbGciOiJIUzI1NiJ9 . eyJzdWIiOiJ1c2VyXzEyMyJ9 . <signature>
      header                     payload                 signature
```

- **header** → `{ alg, typ }`
- **payload** → your claims (`sub`, `iat`, `exp`, custom fields) — NOT encrypted
- **signature** → `HMACSHA256(header + "." + payload, secret)`

The signature proves the token was not tampered with. The payload is only encoded — anyone can decode it. Never put secrets in a JWT.

```js
// Sign
const token = jwt.sign(
  { sub: 'user_123', roles: ['user'] },
  SECRET,
  { algorithm: 'HS256', expiresIn: '1h', issuer: 'myapp', audience: 'myapp-api' }
);

// Verify — throws on failure
const payload = jwt.verify(token, SECRET, { issuer: 'myapp', audience: 'myapp-api' });

// Decode — skips signature check, NEVER use for auth
const unsafe = jwt.decode(token);
```

**Error types:**

| Scenario | Error name |
|---|---|
| Token past `exp` | `TokenExpiredError` |
| Wrong secret or tampered payload | `JsonWebTokenError` (invalid signature) |
| Wrong `iss` or `aud` claim | `JsonWebTokenError` (jwt issuer/audience invalid) |

---

## 02 — Access + Refresh Token Rotation

Short-lived access tokens limit blast radius if leaked. Long-lived refresh tokens allow silent renewal without re-login.

```
Login      → { accessToken (15 min), refreshToken (7 days) }
API call   → Authorization: Bearer <accessToken>
Expired    → POST refreshToken → new pair, old refresh token revoked
Logout     → DELETE refreshToken from server store
```

**Why rotation matters:**

Each refresh token is single-use. When a client refreshes, the old token is marked used and a new one is issued. If the old token is presented again (replay attack), the entire *family* — all tokens from that login session — is revoked immediately.

```
Login ────────────────► [ token1 (used:false) ]
Refresh (token1) ─────► [ token1 (used:true), token2 (used:false) ]
Replay token1 ────────► DETECT REUSE → revoke family → []
                                  ↑ attacker locked out
```

**Critical implementation detail:** each refresh token must include a unique `jti` (JWT ID) claim. Without it, two tokens created within the same second are identical strings — the rotated token silently overwrites its predecessor in the store and the replay check never fires.

```js
function issueRefreshToken(userId, family) {
  return jwt.sign(
    { sub: userId, family, jti: crypto.randomUUID() }, // jti ensures uniqueness
    REFRESH_SECRET,
    { expiresIn: '7d' }
  );
}
```

---

## 03 — JWT Middleware

Two composable Express middlewares:

```js
// 1. Verify Bearer token, attach payload to req.user
function authenticate(req, res, next) {
  const token = req.headers.authorization?.slice(7);
  if (!token) return res.status(401).json({ error: 'Missing token' });
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch (err) {
    res.status(401).json({ error: err.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token' });
  }
}

// 2. Check that req.user has at least one of the required roles
function authorize(...roles) {
  return (req, res, next) => {
    if (req.user?.roles?.some(r => roles.includes(r))) return next();
    res.status(403).json({ error: `Forbidden — requires: ${roles.join(', ')}` });
  };
}

// Compose on routes
app.get('/profile', authenticate,                    profileHandler);
app.get('/admin',   authenticate, authorize('admin'), adminHandler);
```

**Scenarios covered by the demo:**

| Scenario | Status |
|---|---|
| Valid token | 200 |
| No Authorization header | 401 |
| Expired token | 401 + `"Token expired"` |
| Tampered payload | 401 + `"Invalid token"` |
| Valid token, wrong role | 403 |
| Valid token, correct role | 200 |

---

## 04 — OAuth 2.0 Authorization Code + PKCE

**Why PKCE?** In the basic Authorization Code flow, an attacker who intercepts the authorization code can exchange it for a token. PKCE (RFC 7636) ties the code to the client that requested it using a cryptographic proof — without that proof, the code is useless.

### The PKCE Proof

```
Client side (secret):        code_verifier  = 32 random bytes → base64url
Sent to auth server:         code_challenge = BASE64URL(SHA256(code_verifier))
```

The auth server stores the challenge. When the client later exchanges the code for a token, it sends the verifier. The server recomputes `SHA256(verifier)` and checks it matches the stored challenge. An attacker with the code but not the verifier gets rejected.

### Full Flow

```
Client                           Auth Server (3001)        Callback (3002)
  │                                     │                       │
  │  1. generate verifier + challenge   │                       │
  │                                     │                       │
  │──── GET /authorize?challenge=C ────►│                       │
  │     state=CSRF_TOKEN                │ store(code → C)       │
  │                              302 ──►│──── redirect ────────►│
  │                                     │                       │ code captured
  │◄────────────────────────────────────────── code + state ────│
  │                                     │                       │
  │  verify state === CSRF_TOKEN  ✓     │                       │
  │                                     │                       │
  │──── POST /token ────────────────────►                        
  │     code + code_verifier            │ SHA256(verifier) === C?
  │                                     │  ✓ issue JWT          
  │◄─── { access_token } ──────────────│                       
  │                                     │                       
  │──── GET /userinfo ─────────────────►│                       
  │     Authorization: Bearer ...       │ verify JWT            
  │◄─── { sub, name, email } ──────────│                       
```

### Security properties demonstrated

| Attack | Protection |
|---|---|
| Intercept authorization code | Code is useless without `code_verifier` (PKCE) |
| Replay authorization code | Codes are single-use, deleted on first exchange |
| CSRF on the callback | `state` parameter is validated before token exchange |
| Use expired/invalid access token | JWT `exp` checked on every resource request |

```js
// Client — PKCE pair generation
function generateCodeVerifier() {
  return crypto.randomBytes(32).toString('base64url'); // 43 chars, RFC 7636 compliant
}
function computeCodeChallenge(verifier) {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

// Server — PKCE verification in /token handler
const computed = computeCodeChallenge(code_verifier); // recompute from what client sent
if (computed !== stored.challenge) {
  return res.status(400).json({ error: 'invalid_grant — code_verifier does not match' });
}
```

---

## Key Takeaways

1. **JWT payload is public.** The signature proves integrity, not confidentiality. Store only non-sensitive claims.
2. **Always `jwt.verify()`, never `jwt.decode()` for auth.** `decode` skips the signature check entirely.
3. **Add `jti` to refresh tokens.** Without a unique ID, tokens created in the same second are identical strings and break your token store.
4. **Rotate refresh tokens on every use.** Single-use + family revocation on replay limits the damage window of a stolen token.
5. **PKCE is mandatory for public clients.** Any client that cannot securely hold a `client_secret` (SPA, mobile, CLI) must use PKCE.
6. **Always validate `state`.** The `state` parameter is the only CSRF protection in the OAuth callback.
