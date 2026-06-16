/**
 * 05 - Topic Exchange
 *
 * Like a direct exchange but with wildcard pattern matching on the routing key.
 * Routing keys are dot-separated words: "payment.success", "order.india.created"
 *
 * Wildcards in binding keys:
 *   *  matches exactly ONE word
 *   #  matches ZERO or more words
 *
 * Examples:
 *   binding "payment.*"     matches  "payment.success", "payment.failure"
 *                           NO match "payment.india.refund" (two words after dot)
 *
 *   binding "*.failure"     matches  "payment.failure", "order.failure"
 *                           NO match "payment.india.failure"
 *
 *   binding "order.#"       matches  "order.created", "order.india.shipped", "order"
 *                           (# = zero or more words)
 *
 *   binding "#"             matches  EVERYTHING (behaves like fanout)
 *
 *                              ┌─ "payment.*" ──► [payment-queue]
 *   Producer ──► Exchange ─────┼─ "*.failure" ──► [alert-queue]
 *                              └─ "order.#"   ──► [order-queue]
 */

'use strict';

const amqp = require('amqplib');

const EXCHANGE = 'app_events';
const SEP = (label) => console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);

(async () => {
  const conn    = await amqp.connect('amqp://localhost');
  const setupCh = await conn.createChannel();

  await setupCh.assertExchange(EXCHANGE, 'topic', { durable: true });

  // payment-queue: only payment events (any single-word status)
  await setupCh.assertQueue('payment.events', { durable: true });
  await setupCh.bindQueue('payment.events', EXCHANGE, 'payment.*');

  // alert-queue: any failure, from any domain
  await setupCh.assertQueue('alert.failures', { durable: true });
  await setupCh.bindQueue('alert.failures', EXCHANGE, '*.failure');

  // order-queue: any order event, any depth
  await setupCh.assertQueue('order.events', { durable: true });
  await setupCh.bindQueue('order.events', EXCHANGE, 'order.#');

  await setupCh.purgeQueue('payment.events');
  await setupCh.purgeQueue('alert.failures');
  await setupCh.purgeQueue('order.events');

  SEP('Bindings');
  console.log(`
  Exchange: ${EXCHANGE} (topic)

  "payment.*"  ──► payment.events   (* = exactly one word)
  "*.failure"  ──► alert.failures   (* = exactly one word)
  "order.#"    ──► order.events     (# = zero or more words)
  `);

  // ── Consumers ─────────────────────────────────────────────────────────────

  const consCh  = await conn.createChannel();
  const received = { payment: [], alert: [], order: [] };

  consCh.consume('payment.events', (msg) => {
    if (!msg) return;
    received.payment.push(msg.fields.routingKey);
    console.log(`  [Payment Queue] ◄ ${msg.fields.routingKey}`);
    consCh.ack(msg);
  }, { noAck: false });

  consCh.consume('alert.failures', (msg) => {
    if (!msg) return;
    received.alert.push(msg.fields.routingKey);
    console.log(`  [Alert Queue]   ◄ ${msg.fields.routingKey}  🚨`);
    consCh.ack(msg);
  }, { noAck: false });

  consCh.consume('order.events', (msg) => {
    if (!msg) return;
    received.order.push(msg.fields.routingKey);
    console.log(`  [Order Queue]   ◄ ${msg.fields.routingKey}`);
    consCh.ack(msg);
  }, { noAck: false });

  // ── Producer ──────────────────────────────────────────────────────────────

  const prodCh = await conn.createChannel();
  const events = [
    'payment.success',          // → payment.events only
    'payment.failure',          // → payment.events AND alert.failures (matches both!)
    'order.created',            // → order.events only
    'order.india.shipped',      // → order.events only (# matches multi-word)
    'order.failure',            // → order.events AND alert.failures
    'auth.failure',             // → alert.failures only (no payment.* or order.# match)
    'payment.india.refund',     // → DROPPED (* only matches one word, 'india.refund' is two)
  ];

  SEP('Producer — publishing with topic routing keys');
  console.log();

  for (const key of events) {
    prodCh.publish(EXCHANGE, key, Buffer.from(`event: ${key}`));
    console.log(`  [Producer] ► "${key}"`);
    await new Promise(r => setTimeout(r, 100));
  }

  await new Promise(r => setTimeout(r, 600));

  SEP('Result — which queues received what');
  console.log(`
  payment.events  (binding "payment.*"):
    ${received.payment.join(', ')}

  alert.failures  (binding "*.failure"):
    ${received.alert.join(', ')}

  order.events    (binding "order.#"):
    ${received.order.join(', ')}

  "payment.india.refund" was DROPPED — no binding matched (payment.* needs exactly one word after dot)

  Note: "payment.failure" matched TWO queues — a message can route to multiple queues
        if multiple bindings match the same routing key.
  `);

  await conn.close();
})().catch(console.error);
