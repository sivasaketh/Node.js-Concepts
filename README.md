# Node.js Concepts

Practical, runnable implementations of core Node.js concepts. Each folder is self-contained with working code and a dedicated README explaining the concept in depth.

## Prerequisites

- Node.js v18+
- Docker Desktop (for `rabbitmq/` and `docker/` examples)

## Concepts

| Folder | What you'll learn |
|--------|-------------------|
| [`event-loop/`](./event-loop/README.md) | Call stack, callbacks, Promises, async/await, event loop execution order, Promise combinators |
| [`threading/`](./threading/README.md) | Main thread vs libuv thread pool vs Worker threads, CPU vs I/O concurrency |
| [`auth/`](./auth/README.md) | JWT anatomy & verification, refresh token rotation, Express middleware, OAuth 2.0 + PKCE |
| [`rabbitmq/`](./rabbitmq/README.md) | Queues, work queues, direct/fanout/topic exchanges, dead letter queues & retry pattern |
| [`docker/`](./docker/README.md) | Dockerfile instructions, multi-stage builds, Docker Compose, CLI reference |

## How to Run

```bash
# Run any individual demo file
node event-loop/01-synchronous.js
node event-loop/05-execution-order.js

# Or navigate into a folder and run from there
cd event-loop
node 04-async-await.js
```

## Structure

```
Node.js-Concepts/
├── event-loop/
│   ├── 01-synchronous.js        ← call stack & blocking
│   ├── 02-callbacks.js          ← error-first callbacks, callback hell
│   ├── 03-promises.js           ← Promise API, chaining, promisify
│   ├── 04-async-await.js        ← async/await, sequential vs parallel
│   ├── 05-execution-order.js    ← nextTick → microtasks → timers → setImmediate
│   ├── 06-promise-combinators.js← all, race, allSettled, any
│   └── README.md
├── threading/
│   ├── 01-threading-model.js    ← main thread, libuv pool, Worker threads
│   ├── fib-worker.js            ← worker script for CPU-bound fib(42)
│   └── README.md
├── auth/
│   ├── 01-jwt-basics.js         ← sign, verify, anatomy, error scenarios
│   ├── 02-jwt-refresh.js        ← access + refresh token rotation, replay detection
│   ├── 03-jwt-middleware.js     ← authenticate + authorize(role) Express middleware
│   ├── 04-oauth2-pkce.js        ← full OAuth 2.0 Authorization Code + PKCE flow
│   └── README.md
├── rabbitmq/
│   ├── 01-basic-queue.js        ← queue, producer, consumer, ack/nack
│   ├── 02-work-queues.js        ← competing consumers, prefetch, fair dispatch
│   ├── 03-exchange-direct.js    ← route by exact routing key
│   ├── 04-exchange-fanout.js    ← broadcast to all consumers
│   ├── 05-exchange-topic.js     ← wildcard routing (* and #)
│   ├── 06-dead-letter-queue.js  ← rejection, TTL expiry, retry pattern
│   ├── docker-compose.yml       ← RabbitMQ + management UI
│   └── README.md
├── docker/
│   ├── 01-dockerfile/           ← every Dockerfile instruction explained
│   ├── 02-multistage/           ← single-stage vs multi-stage, size comparison
│   ├── 03-compose/              ← Node + Redis, networks, volumes, healthcheck
│   ├── 04-cli-reference.md      ← all Docker CLI commands annotated
│   └── README.md
└── README.md
```
