# Docker CLI Reference

Practical commands grouped by what you're trying to do.

---

## Images

```bash
# Build an image from a Dockerfile in the current directory
docker build -t myapp:1.0 .

# Build with a specific Dockerfile
docker build -f Dockerfile.prod -t myapp:prod .

# Build with a build argument
docker build --build-arg NODE_ENV=staging -t myapp:staging .

# List all local images
docker images

# Remove an image
docker rmi myapp:1.0

# Remove all unused images (dangling + unreferenced)
docker image prune -a

# Pull an image from Docker Hub
docker pull node:20-alpine

# Inspect image layers and metadata
docker inspect myapp:1.0

# See how an image was built (layer history + sizes)
docker history myapp:1.0

# Tag an existing image (before pushing to a registry)
docker tag myapp:1.0 myregistry.io/myapp:1.0
```

---

## Containers

```bash
# Run a container from an image
docker run myapp:1.0

# Common flags:
docker run \
  -d \                          # detached (background)
  -p 3000:3000 \                # host:container port mapping
  --name my-container \         # assign a name (else random)
  -e NODE_ENV=production \      # set an environment variable
  --rm \                        # auto-remove container on exit
  myapp:1.0

# Run interactively (useful for debugging)
docker run -it node:20-alpine sh

# List running containers
docker ps

# List ALL containers (including stopped)
docker ps -a

# Stop a running container (sends SIGTERM, waits, then SIGKILL)
docker stop my-container

# Kill immediately (SIGKILL — no graceful shutdown)
docker kill my-container

# Start a stopped container
docker start my-container

# Remove a stopped container
docker rm my-container

# Remove a running container forcefully
docker rm -f my-container

# Remove all stopped containers
docker container prune
```

---

## Exec & Logs

```bash
# Open a shell inside a running container (most used for debugging)
docker exec -it my-container sh

# Run a one-off command inside a running container
docker exec my-container node --version

# Stream live logs
docker logs -f my-container

# Show last 50 log lines
docker logs --tail 50 my-container

# Show logs with timestamps
docker logs -t my-container

# Copy a file FROM a container to your host
docker cp my-container:/app/logs/error.log ./error.log

# Copy a file TO a container from your host
docker cp ./config.json my-container:/app/config.json
```

---

## Volumes

```bash
# Create a named volume
docker volume create mydata

# List volumes
docker volume ls

# Mount a named volume into a container
docker run -v mydata:/app/data myapp:1.0

# Mount a host directory (bind mount) — good for local dev
docker run -v $(pwd):/app myapp:1.0

# Remove a volume
docker volume rm mydata

# Remove all unused volumes
docker volume prune

# Inspect a volume (see where it's stored on host)
docker volume inspect mydata
```

**Named volume vs bind mount:**
```
Named volume   → managed by Docker, lives in Docker's storage area
                  persists across container restarts and removals
                  best for production data (databases, uploads)

Bind mount     → maps a specific host path into the container
                  changes on host reflect immediately in container
                  best for local development (live reload)
```

---

## Networks

```bash
# List networks
docker network ls

# Create a custom bridge network
docker network create my-network

# Run a container on a specific network
docker run --network my-network myapp:1.0

# Connect a running container to a network
docker network connect my-network my-container

# Inspect a network (see which containers are on it)
docker network inspect my-network

# Remove a network
docker network rm my-network
```

**Network types:**
```
bridge   → default, containers on same bridge can talk by IP
           with custom bridge: containers talk by NAME (DNS)
host     → container shares the host's network stack (no isolation)
none     → no network — fully isolated
```

---

## Docker Compose

```bash
# Start all services (build if needed)
docker compose up

# Start in background
docker compose up -d

# Force rebuild images before starting
docker compose up --build

# Stop and remove containers (keeps volumes)
docker compose down

# Stop, remove containers AND volumes
docker compose down -v

# View logs for all services
docker compose logs -f

# View logs for a specific service
docker compose logs -f api

# List running compose services
docker compose ps

# Run a one-off command in a service container
docker compose exec api sh
docker compose exec api node --version

# Scale a service to N instances
docker compose up --scale api=3

# Pull latest images for all services
docker compose pull

# Validate docker-compose.yml syntax
docker compose config
```

---

## System & Cleanup

```bash
# Show disk usage by images, containers, volumes
docker system df

# Remove ALL unused objects (images, containers, networks, volumes)
# ⚠ destructive — will ask for confirmation
docker system prune -a --volumes

# Show real-time resource stats for running containers
docker stats

# Show detailed info about the Docker installation
docker info
```

---

## Common Flags Cheat Sheet

| Flag | Meaning |
|---|---|
| `-d` | Detached — run in background |
| `-it` | Interactive + TTY — open a shell |
| `-p host:container` | Publish port |
| `-e KEY=VALUE` | Set environment variable |
| `-v src:dst` | Mount volume or bind mount |
| `--name` | Assign a container name |
| `--rm` | Remove container automatically on exit |
| `--network` | Connect to a specific network |
| `--build-arg` | Pass variable to Dockerfile ARG |
| `-f` | Specify a non-default Dockerfile |
| `--no-cache` | Build without using layer cache |

---

## Interview Quick Reference

| Question | Answer |
|---|---|
| Difference between image and container? | Image = read-only template; Container = running instance of an image |
| How to persist data across container restarts? | Named volumes (`-v mydata:/path`) or bind mounts |
| How do containers on the same Compose network find each other? | By service name — Compose sets up DNS automatically |
| What does `depends_on` guarantee? | Start ORDER only. Use `condition: service_healthy` with a healthcheck to wait for readiness |
| What's the difference between `COPY` and `ADD`? | `ADD` can untar archives and fetch URLs; `COPY` is explicit and predictable — prefer `COPY` |
| Why use non-root USER in Dockerfile? | If the container is compromised, the attacker doesn't have root privileges on the host |
| What's a dangling image? | An untagged image left behind after a rebuild — cleaned up with `docker image prune` |
| `docker stop` vs `docker kill`? | `stop` sends SIGTERM (graceful), waits 10s, then SIGKILL. `kill` sends SIGKILL immediately |
