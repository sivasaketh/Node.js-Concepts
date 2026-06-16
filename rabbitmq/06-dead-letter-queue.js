/**
 * 06 - Dead Letter Queue (DLQ)
 *
 * A dead letter queue catches messages that couldn't be processed.
 * A message is "dead-lettered" when:
 *
 *   1. Consumer nacks it with requeue:false  (explicit rejection)
 *   2. Message TTL expires before consumption (timeout)
 *   3. Queue length limit is exceeded         (overflow)
 *
 * Setup:
 *   Main queue declares a dead-letter-exchange (x-dead-letter-exchange).
 *   When a message dies, RabbitMQ forwards it to that exchange.
 *   A separate DLQ is bound to that exchange to catch dead messages.
 *
 *   Producer ──► [main-queue] ──► Consumer
 *                    │  (on failure / TTL)
 *                    ▼
 *              [DL Exchange] ──► [dead-letter-queue] ──► DLQ Consumer
 *
 * Retry pattern (common interview topic):
 *   DLQ consumer inspects x-death header (retry count).
 *   If retries < MAX → republish to main queue (with a delay).
 *   If retries >= MAX → move to permanent failure store / alert.
 */

'use strict';

const amqp = require('amqplib');

const MAIN_QUEUE  = 'orders';
const DL_EXCHANGE = 'orders.dlx';
const DL_QUEUE    = 'orders.dead';
const MAX_RETRIES = 3;
const SEP = (label) => console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);

async function setup(conn) {
  const ch = await conn.createChannel();

  // Tear down any leftover queues/exchange from a previous run so argument
  // changes don't cause a PRECONDITION_FAILED mismatch error.
  await ch.deleteQueue(MAIN_QUEUE).catch(() => {});
  await ch.deleteQueue(DL_QUEUE).catch(() => {});
  await ch.deleteExchange(DL_EXCHANGE).catch(() => {});

  // Dead letter exchange — fanout so routing key of the original message
  // doesn't need to match any binding key (simplest DLX pattern).
  await ch.assertExchange(DL_EXCHANGE, 'fanout', { durable: true });

  // Dead letter queue — bound to the DL exchange
  await ch.assertQueue(DL_QUEUE, { durable: true });
  await ch.bindQueue(DL_QUEUE, DL_EXCHANGE, '');

  // Main queue — declares DLX so dead messages get forwarded
  await ch.assertQueue(MAIN_QUEUE, {
    durable: true,
    arguments: {
      'x-dead-letter-exchange': DL_EXCHANGE,  // where dead messages go
      'x-message-ttl':          3000,          // messages expire after 3s if unprocessed
    },
  });

  SEP('Setup');
  console.log(`
  [${MAIN_QUEUE}]           ── durable, DLX=${DL_EXCHANGE}, TTL=3000ms
      │ on nack / TTL
      ▼
  [${DL_EXCHANGE}]    (direct exchange)
      │
      ▼
  [${DL_QUEUE}]     ── catches all dead messages
  `);

  return ch;
}

// ─── Scenario 1: Explicit rejection (nack, requeue:false) ─────────────────────

async function scenarioRejection(conn) {
  SEP('Scenario 1 — Explicit rejection (nack requeue:false)');

  const prodCh = await conn.createChannel();
  const consCh = await conn.createChannel();
  const dlqCh  = await conn.createChannel();

  const messages = [
    { id: 1, data: 'process-payment',  shouldFail: false },
    { id: 2, data: 'invalid-payload',  shouldFail: true  }, // ← this will be rejected
    { id: 3, data: 'create-shipment',  shouldFail: false },
  ];

  // Send messages
  for (const msg of messages) {
    prodCh.sendToQueue(MAIN_QUEUE, Buffer.from(JSON.stringify(msg)), { persistent: true });
    console.log(`\n[Producer] ► ${msg.data} (shouldFail: ${msg.shouldFail})`);
  }

  // Main consumer
  consCh.consume(MAIN_QUEUE, (msg) => {
    if (!msg) return;
    const payload = JSON.parse(msg.content.toString());
    if (payload.shouldFail) {
      console.log(`[Consumer] ✗ rejecting ${payload.data} → dead-lettering`);
      consCh.nack(msg, false, false); // requeue:false → goes to DLX
    } else {
      console.log(`[Consumer] ✓ processed ${payload.data}`);
      consCh.ack(msg);
    }
  }, { noAck: false });

  // DLQ consumer — inspect what arrived
  dlqCh.consume(DL_QUEUE, (msg) => {
    if (!msg) return;
    const payload  = JSON.parse(msg.content.toString());
    const xDeath   = msg.properties.headers?.['x-death']?.[0];
    console.log(`[DLQ]      ☠  received: ${payload.data}`);
    console.log(`           reason: ${xDeath?.reason}, queue: ${xDeath?.queue}, count: ${xDeath?.count}`);
    dlqCh.ack(msg);
  }, { noAck: false });

  await new Promise(r => setTimeout(r, 800));
  await consCh.close();
  await dlqCh.close();
}

// ─── Scenario 2: TTL expiry ────────────────────────────────────────────────────

async function scenarioTTL(conn) {
  SEP('Scenario 2 — TTL expiry (message not consumed in time)');

  const prodCh = await conn.createChannel();
  const dlqCh  = await conn.createChannel();

  // Send a message but start NO consumer → TTL will expire it after 3s
  const msg = { id: 99, data: 'order-export', note: 'no consumer running' };
  prodCh.sendToQueue(MAIN_QUEUE, Buffer.from(JSON.stringify(msg)), { persistent: true });
  console.log(`\n[Producer] ► ${msg.data} (no consumer will pick it up)`);
  console.log(`[Producer]   waiting for 3s TTL to expire...`);

  // DLQ consumer catches the expired message
  dlqCh.consume(DL_QUEUE, (msg) => {
    if (!msg) return;
    const payload = JSON.parse(msg.content.toString());
    const xDeath  = msg.properties.headers?.['x-death']?.[0];
    console.log(`\n[DLQ]      ☠  received: ${payload.data}`);
    console.log(`           reason: ${xDeath?.reason}  (expired after ${xDeath?.['original-expiration']}ms)`);
    dlqCh.ack(msg);
  }, { noAck: false });

  await new Promise(r => setTimeout(r, 4000)); // wait for TTL + delivery
  await dlqCh.close();
}

// ─── Scenario 3: Retry pattern ────────────────────────────────────────────────

async function scenarioRetry(conn) {
  SEP('Scenario 3 — Retry pattern (DLQ → re-enqueue with backoff)');

  const prodCh = await conn.createChannel();
  const consCh = await conn.createChannel();
  const dlqCh  = await conn.createChannel();

  // Simulated flaky job — fails first 2 attempts, succeeds on 3rd
  let attempts = 0;

  consCh.consume(MAIN_QUEUE, async (msg) => {
    if (!msg) return;
    const payload = JSON.parse(msg.content.toString());
    attempts++;
    console.log(`\n[Consumer] attempt #${attempts} for ${payload.data}`);

    if (attempts < 3) {
      console.log(`[Consumer] ✗ failed attempt #${attempts} → nacking`);
      consCh.nack(msg, false, false); // → goes to DLQ
    } else {
      console.log(`[Consumer] ✓ succeeded on attempt #${attempts}`);
      consCh.ack(msg);
    }
  }, { noAck: false });

  // DLQ consumer — inspects retry count, republishes or gives up
  dlqCh.consume(DL_QUEUE, async (msg) => {
    if (!msg) return;
    const payload  = JSON.parse(msg.content.toString());
    const xDeath   = msg.properties.headers?.['x-death'] ?? [];
    const retryCount = xDeath.reduce((sum, d) => sum + (d.count ?? 0), 0);

    console.log(`[DLQ]      ☠  ${payload.data} — retry count: ${retryCount}`);

    if (retryCount < MAX_RETRIES) {
      // Republish to main queue after a short delay (exponential backoff in production)
      await new Promise(r => setTimeout(r, 300));
      prodCh.sendToQueue(MAIN_QUEUE, msg.content, { persistent: true, headers: msg.properties.headers });
      console.log(`[DLQ]      ↩  re-enqueued (attempt ${retryCount + 1} of ${MAX_RETRIES})`);
    } else {
      console.log(`[DLQ]      💀 max retries reached — sending to permanent failure store`);
    }
    dlqCh.ack(msg);
  }, { noAck: false });

  const job = { id: 10, data: 'sync-inventory' };
  prodCh.sendToQueue(MAIN_QUEUE, Buffer.from(JSON.stringify(job)), { persistent: true });
  console.log(`\n[Producer] ► ${job.data}`);

  await new Promise(r => setTimeout(r, 5000));
  await consCh.close();
  await dlqCh.close();
}

// ─── Main ─────────────────────────────────────────────────────────────────────

(async () => {
  const conn = await amqp.connect('amqp://localhost');
  await setup(conn);
  await scenarioRejection(conn);
  await scenarioTTL(conn);
  await scenarioRetry(conn);

  SEP('Summary');
  console.log(`
  Dead-lettered when:
    1. nack(msg, false, false)    explicit rejection, no requeue
    2. x-message-ttl expires      message sat in queue too long
    3. x-max-length exceeded      queue is full

  x-death header: added by RabbitMQ, contains reason/queue/count per hop
  Retry pattern:  DLQ consumer checks count → republish or discard
  `);

  await conn.close();
})().catch(console.error);
