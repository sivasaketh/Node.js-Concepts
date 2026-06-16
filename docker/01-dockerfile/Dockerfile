# =============================================================================
# Dockerfile — every instruction explained
# Build:  docker build -t myapp:1.0 .
# Run:    docker run -p 3000:3000 myapp:1.0
# =============================================================================

# ── FROM ──────────────────────────────────────────────────────────────────────
# Every Dockerfile starts with FROM — it defines the base image.
#
#   node:20        → Node.js LTS on Debian (~900MB)
#   node:20-slim   → Node.js on minimal Debian (~200MB)
#   node:20-alpine → Node.js on Alpine Linux (~50MB)  ← preferred for production
#
# Always pin a specific version tag.
# `node:latest` breaks silently when the base image updates.
FROM node:20-alpine

# ── LABEL ─────────────────────────────────────────────────────────────────────
# Metadata — searchable with `docker inspect`. No runtime effect.
LABEL maintainer="you@example.com" \
      version="1.0"

# ── WORKDIR ───────────────────────────────────────────────────────────────────
# Sets the working directory for all subsequent instructions.
# Creates the path if it doesn't exist.
# All COPY/RUN/CMD paths are relative to WORKDIR.
WORKDIR /app

# ── COPY package files BEFORE source code ─────────────────────────────────────
# Docker builds images in layers. Each instruction = one cached layer.
#
# Layer cache rule: if a layer's inputs haven't changed, Docker reuses the cache.
# By copying package.json first:
#   - `npm install` layer is cached until package.json changes
#   - changing server.js only invalidates layers AFTER this COPY
#   - without this pattern, every code change triggers a full `npm install`
#
# This is the single most impactful Dockerfile optimisation.
COPY package*.json ./

# ── RUN ───────────────────────────────────────────────────────────────────────
# Executes a shell command DURING BUILD (not at container startup).
# Each RUN creates a new image layer.
#
# --omit=dev   skip devDependencies (test tools, linters, etc.)
# --no-audit   skip audit check in build CI (speeds up builds)
# Chain commands with && to keep related steps in a single layer:
#   RUN apt-get update && apt-get install -y curl && rm -rf /var/lib/apt/lists/*
RUN npm install --omit=dev --no-audit

# ── COPY source ───────────────────────────────────────────────────────────────
# Now copy the rest of the app. Files in .dockerignore are excluded.
# This layer changes on every code edit — that's fine because npm install
# (the expensive step above) is already cached.
COPY . .

# ── ENV ───────────────────────────────────────────────────────────────────────
# Set environment variables baked into the image.
# Available at both build time and runtime.
# Override at runtime: docker run -e NODE_ENV=staging ...
#                      or in docker-compose.yml under `environment:`
ENV NODE_ENV=production \
    PORT=3000

# ── ARG ───────────────────────────────────────────────────────────────────────
# Build-time variable — available only during `docker build`, NOT at runtime.
# Pass with: docker build --build-arg BUILD_VERSION=1.2.3 .
# Common use: inject CI build numbers or git SHAs into the image.
ARG BUILD_VERSION=local
RUN echo "Build version: $BUILD_VERSION"

# ── EXPOSE ────────────────────────────────────────────────────────────────────
# Documents which port the app listens on — purely informational metadata.
# Does NOT publish the port to the host. That's done with:
#   docker run -p 3000:3000   (host:container)
EXPOSE 3000

# ── USER ──────────────────────────────────────────────────────────────────────
# Switch to a non-root user for security.
# Running as root inside a container means a compromised process has root
# privileges on the host (if container escapes).
# node:alpine ships with a built-in 'node' user (UID 1000).
USER node

# ── CMD vs ENTRYPOINT ─────────────────────────────────────────────────────────
# ENTRYPOINT: the executable that always runs — cannot be overridden easily
# CMD:        default arguments — overridden by anything after the image name
#
#   docker run myapp                     → runs: node server.js
#   docker run myapp node other.js       → runs: node other.js  (CMD overridden)
#
# Use JSON array form ["node", "server.js"] not shell form "node server.js".
# Shell form wraps in /bin/sh -c, which means signals (SIGTERM) are NOT
# forwarded to your Node process — graceful shutdown breaks.
CMD ["node", "server.js"]
