# Docker

Practical Docker examples for interviews — Dockerfile instructions, multi-stage builds, Docker Compose, and CLI commands.

---

## Prerequisites

- Docker Desktop running
- Node.js v18+

---

## Folders

| Folder / File | Concept |
|---|---|
| `01-dockerfile/` | Every Dockerfile instruction explained: FROM, WORKDIR, COPY, RUN, ENV, ARG, EXPOSE, USER, CMD, ENTRYPOINT |
| `02-multistage/` | Single-stage vs multi-stage builds — why source code and build tools don't belong in production images |
| `03-compose/` | Multi-container app (Node + Redis) — build, networks, volumes, healthcheck, depends_on, env_file |
| `04-cli-reference.md` | Every important Docker command with flags, explained |

---

## Running the Examples

```bash
# 01 — Build and run the annotated Dockerfile
cd docker/01-dockerfile
docker build -t myapp:1.0 .
docker run -p 3000:3000 --rm myapp:1.0
# open http://localhost:3000

# 02 — Compare single-stage vs multi-stage image sizes
cd docker/02-multistage
docker build -f Dockerfile.single -t myapp:single .
docker build -f Dockerfile       -t myapp:multi  .
docker images myapp   # compare sizes

# 03 — Run multi-container app with Docker Compose
cd docker/03-compose
docker compose up --build
# open http://localhost:3000        (visit counter, increments each refresh)
# open http://localhost:3000/health (Redis health check)
docker compose down
```

---

## 01 — Dockerfile Instructions

Key points for interviews:

**Layer caching — copy `package.json` before source code:**
```dockerfile
COPY package*.json ./   # ← only re-runs npm install when package.json changes
RUN npm install
COPY . .                # ← source changes only invalidate layers from here
```

**CMD vs ENTRYPOINT:**
```dockerfile
# CMD — fully replaceable
CMD ["node", "server.js"]
# docker run myapp node other.js  → runs: node other.js

# ENTRYPOINT + CMD — entrypoint is fixed, CMD is default args
ENTRYPOINT ["node"]
CMD ["server.js"]
# docker run myapp other.js       → runs: node other.js
```

**Always use JSON array form** — shell form wraps in `/bin/sh -c`, which means SIGTERM never reaches your process (graceful shutdown breaks).

**Always use a non-root USER** — running as root inside a container means a compromised process has root on the host.

---

## 02 — Multi-Stage Builds

A single-stage build with `--omit=dev` handles devDependencies. Multi-stage handles things `--omit=dev` can't:

| Problem | Single-stage | Multi-stage |
|---|---|---|
| devDependencies in image | `--omit=dev` fixes it | ✓ |
| TypeScript compiler in image | ✗ still there | ✓ removed |
| Source `.ts` files in image | ✗ still there | ✓ only `.js` ships |
| Secrets used during build | ✗ baked into a layer | ✓ never in final image |

```dockerfile
FROM node:20-alpine AS builder   # stage 1 — has all tools
RUN npm install                  # includes devDependencies, compilers
RUN npm run build                # TypeScript → JavaScript

FROM node:20-alpine AS runtime   # stage 2 — clean slate
COPY --from=builder /app/dist .  # only the compiled output
RUN npm install --omit=dev       # only production deps
```

The `runtime` stage has no history of the `builder` stage — build tools and source files are gone.

---

## 03 — Docker Compose

Docker Compose defines and runs multi-container apps from a single `docker-compose.yml`.

**Service discovery by name:**
```
# Services on the same network reach each other by service name
REDIS_URL=redis://redis:6379   ← 'redis' is the service name, not localhost
```

**`depends_on` + healthcheck:**
```yaml
depends_on:
  redis:
    condition: service_healthy   # wait until Redis passes its healthcheck
```
Without `condition: service_healthy`, Compose starts your app the moment the Redis *container* starts — but Redis might not be ready to accept connections yet.

**Volumes — persist data across restarts:**
```yaml
volumes:
  - redis-data:/data    # named volume — survives docker compose down
```
`docker compose down -v` removes volumes too.

**Networks — isolated by default:**
```yaml
networks:
  - app-network
```
Services on different networks cannot reach each other. Ports are only published to the host via the `ports:` mapping.

---

## Key Interview Points

| Question | Answer |
|---|---|
| Image vs container? | Image = read-only template; Container = running instance |
| How do containers talk to each other in Compose? | By service name on a shared network (Docker DNS) |
| `depends_on` guarantee? | Start order only — add `condition: service_healthy` for readiness |
| Why multi-stage? | Keeps build tools, source, and secrets out of the runtime image |
| Named volume vs bind mount? | Named = Docker-managed, for production data; Bind = host path, for local dev |
| Why not run as root? | Compromised container would have root on the host |
| `docker stop` vs `docker kill`? | `stop` = SIGTERM + 10s grace + SIGKILL; `kill` = immediate SIGKILL |
| What's `.dockerignore`? | Excludes files from build context — always exclude `node_modules` and `.env` |
