# RabbitMQ Concepts

Practical, runnable implementations of core RabbitMQ patterns. Each file covers one concept end-to-end — producers, consumers, and the broker behaviour all in one script.

---

## Setup

```bash
# Start RabbitMQ (Docker)
docker compose up -d

# Management UI → http://localhost:15672  (guest / guest)
# Watch queues, exchanges, and message flow in real time

# Run any demo
node rabbitmq/01-basic-queue.js
```

---

## Files

| File | Concept |
|------|---------|
| `01-basic-queue.js` | Queue, producer, consumer, ack, nack |
| `02-work-queues.js` | Competing consumers, round-robin vs fair dispatch (prefetch) |
| `03-exchange-direct.js` | Direct exchange — route by exact routing key |
| `04-exchange-fanout.js` | Fanout exchange — broadcast to all consumers (pub/sub) |
| `05-exchange-topic.js` | Topic exchange — wildcard routing (`*` and `#`) |
| `06-dead-letter-queue.js` | DLQ — rejection, TTL expiry, retry pattern |

---

## Core Concepts

### Queue

A named buffer that stores messages until a consumer takes them. Producers and consumers are decoupled — they never talk directly.

```
Producer ──► [Queue] ──► Consumer
```

**Options that matter:**
- `durable: true` — queue survives a broker restart
- `persistent: true` (on message) — individual message survives restart
- `noAck: false` — use manual acknowledgement (always do this in production)

**ack vs nack:**
```js
channel.ack(msg)              // success — RabbitMQ deletes the message
channel.nack(msg, false, true)  // failure — requeue for another consumer
channel.nack(msg, false, false) // failure — discard (or dead-letter)
```

Without manual ack, if a consumer crashes mid-processing the message is permanently lost.

---

### Work Queues (Competing Consumers)

Multiple workers consume from the same queue. No two workers get the same message.

```
                     ┌─► Worker 1
Producer ──► Queue ──┤
                     └─► Worker 2
```

**Round-robin (default):** RabbitMQ alternates messages W1, W2, W1, W2... regardless of how busy each worker is.

**Fair dispatch (`prefetch(1)`):** a worker only receives the next message after acknowledging the current one. Fast workers automatically pick up more work.

```js
channel.prefetch(1); // always set this in production
```

---

### Exchanges

Producers never publish directly to queues. They publish to an **exchange**, which routes messages to queues based on rules called **bindings**.

```
Producer ──► Exchange ──► [Queue A]
                      └──► [Queue B]
```

| Exchange type | Routing rule |
|---|---|
| `direct` | exact routing key match |
| `fanout` | ignores key — delivers to ALL bound queues |
| `topic` | wildcard key match (`*` = one word, `#` = zero or more) |
| `headers` | match on message headers (rare) |

**Default exchange:** when you call `sendToQueue('myqueue', ...)` you are using the built-in default exchange, which is a direct exchange where the routing key equals the queue name.

---

### Direct Exchange

Route messages to specific queues by exact routing key.

```
                         ┌─ key "error" ──► [error-queue]
Producer ──► Exchange ───┤
                         └─ key "info"  ──► [info-queue]
```

```js
channel.assertExchange('logs', 'direct', { durable: true });
channel.bindQueue('log.error', 'logs', 'error');
channel.publish('logs', 'error', Buffer.from('DB connection failed'));
```

A message with an unmatched routing key is **silently dropped** (unless an alternate exchange is configured).

---

### Fanout Exchange (Pub/Sub)

Broadcasts every message to all bound queues, routing key is irrelevant.

```
                         ┌──► [email-queue]
Producer ──► Exchange ───┼──► [sms-queue]
                         └──► [push-queue]
```

```js
channel.assertExchange('events', 'fanout', { durable: true });
channel.bindQueue('notify.email', 'events', ''); // '' = ignored
channel.publish('events', '', Buffer.from(JSON.stringify(event)));
```

Use cases: notifications, cache invalidation, live updates, audit logging.

---

### Topic Exchange

Wildcard routing on dot-separated routing keys.

```
"payment.*"  matches  payment.success, payment.failure
             NO match payment.india.refund  (* = exactly one word)

"order.#"    matches  order.created, order.india.shipped, order
             (# = zero or more words)

"#"          matches  everything  (behaves like fanout)
```

A single message can match multiple bindings and be delivered to multiple queues simultaneously.

---

### Dead Letter Queue (DLQ)

A safety net for messages that couldn't be processed.

```
Producer ──► [main-queue] ──► Consumer
                  │  (on failure / TTL)
                  ▼
            [DL Exchange] ──► [dead-letter-queue] ──► DLQ Consumer
```

A message is dead-lettered when:
1. Consumer calls `nack(msg, false, false)` — explicit rejection
2. Message TTL (`x-message-ttl`) expires before a consumer picks it up
3. Queue length limit (`x-max-length`) is exceeded

**Setup:**
```js
// Main queue declares its DL exchange
channel.assertQueue('orders', {
  durable: true,
  arguments: {
    'x-dead-letter-exchange': 'orders.dlx',
    'x-message-ttl': 30000,
  }
});

// DL exchange and queue catch the dead messages
channel.assertExchange('orders.dlx', 'fanout', { durable: true });
channel.assertQueue('orders.dead', { durable: true });
channel.bindQueue('orders.dead', 'orders.dlx', '');
```

**Retry pattern:**
RabbitMQ adds an `x-death` header to dead-lettered messages containing the reason, originating queue, and retry count. The DLQ consumer reads this count, re-enqueues if under the limit, or discards permanently.

```js
const xDeath     = msg.properties.headers['x-death'];
const retryCount = xDeath.reduce((n, d) => n + d.count, 0);

if (retryCount < MAX_RETRIES) {
  channel.sendToQueue('orders', msg.content, { persistent: true });
} else {
  // move to permanent failure store / page on-call
}
```

---

## Key Interview Points

| Question | Answer |
|---|---|
| What happens if a consumer crashes without acking? | Message goes back to the queue and is redelivered to another consumer |
| What's the difference between durable and persistent? | `durable` is a queue property (survives restart); `persistent` is a message property (survives restart) — you need both |
| When would you use fanout vs topic? | Fanout: every consumer needs every message. Topic: consumers need a subset based on routing key patterns |
| What is prefetch and why use it? | `prefetch(1)` stops RabbitMQ flooding a slow worker. Without it, fast workers sit idle while slow ones are overwhelmed |
| How do you handle poison messages? | DLQ — nack without requeue, DLQ consumer inspects x-death, retries up to N times, then moves to a permanent failure queue |
| What's the default exchange? | A built-in direct exchange; `sendToQueue('q', ...)` is shorthand for `publish('', 'q', ...)` |
