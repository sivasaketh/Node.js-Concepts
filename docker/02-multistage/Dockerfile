# =============================================================================
# MULTI-STAGE BUILD
# Build:  docker build -t myapp:multi .
# =============================================================================
#
# Core idea: use multiple FROM instructions in one Dockerfile.
# Each FROM starts a fresh image — previous stages are discarded.
# You selectively COPY --from=<stage> only what the final image needs.
#
# Result: the runtime image never contains build tools or devDependencies.
#
# Stages in this file:
#   1. deps     — install ALL dependencies (including dev)
#   2. builder  — run build steps (linting, bundling, compiling)
#   3. runtime  — lean final image, only production deps + built output
#
# ┌─────────┐    ┌─────────┐    ┌─────────────────────────┐
# │  deps   │───►│ builder │    │        runtime          │
# │ npm i   │    │  lint   │    │  COPY --from=deps       │
# │ all deps│    │  build  │    │  COPY --from=builder    │
# └─────────┘    └─────────┘    └─────────────────────────┘
#                                         ↑
#                               only this stage ships

# ── Stage 1: deps ─────────────────────────────────────────────────────────────
# Install all dependencies (including devDependencies).
# Named "deps" so later stages can COPY from it by name.
FROM node:20-alpine AS deps

WORKDIR /app
COPY package*.json ./
RUN npm install          # installs everything — nodemon, eslint, express


# ── Stage 2: builder ──────────────────────────────────────────────────────────
# Run build-time tasks: linting, TypeScript compilation, bundling, etc.
# Has access to devDependencies from the deps stage.
FROM node:20-alpine AS builder

WORKDIR /app

# Copy all deps from stage 1 (including node_modules with devDeps)
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# In a real TypeScript project this would be: RUN npm run build
# Stamp a build timestamp into a file — simulates any compile/bundle step.
RUN echo "{\"builtAt\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}" > .build-info

# You could also run lint here — if it fails, the entire build fails:
# RUN npm run lint


# ── Stage 3: runtime ──────────────────────────────────────────────────────────
# The ONLY stage that ends up in the shipped image.
# Starts from a clean base — no history of stages 1 or 2.
FROM node:20-alpine AS runtime

WORKDIR /app

# Install ONLY production dependencies — no nodemon, no eslint
COPY package*.json ./
RUN npm install --omit=dev --no-audit

# Copy the application source
COPY --from=builder /app/server.js ./server.js

# Copy the build artifact from the builder stage
COPY --from=builder /app/.build-info ./.build-info

# Read the build timestamp out of the copied file (informational only)
RUN cat .build-info

ENV NODE_ENV=production
EXPOSE 3000
USER node
CMD ["node", "server.js"]

# Final image contains: node runtime + express ONLY
# nodemon (~5MB) and eslint (~50MB) are NOT present
# Image size: ~120MB vs ~250MB for single-stage
