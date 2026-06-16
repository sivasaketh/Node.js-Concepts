/**
 * 03 - Direct Exchange
 *
 * An exchange receives messages from producers and routes them to queues
 * based on a routing key. With a DIRECT exchange, the routing key must
 * match the binding key exactly.
 *
 *                          ┌─ binding: 'error' ──► [error-queue] ──► Error Logger
 *   Producer ──► Exchange ─┤
 *                          └─ binding: 'info'  ──► [info-queue]  ──► Info Logger
 *                          └─ binding: 'warn'  ──► [info-queue]  ──► (same queue, two bindings)
 *
 * Without exchanges: sendToQueue routes directly to a named queue.
 *   Tight coupling — producer must know every queue name.
 *
 * With exchanges: producer only knows the exchange and routing key.
 *   RabbitMQ handles which queue(s) receive the message.
 *
 * Interview note: the default exchange IS a direct exchange — when you call
 *   sendToQueue('myqueue', ...), you're using the default exchange with
 *   routing key = queue name.
 */

'use strict';

const amqp = require('amqplib');

const EXCHANGE = 'logs_direct';
const SEP = (label) => console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);

(async () => {
  const conn = await amqp.connect('amqp://localhost');

  // ── Setup exchange and queues ─────────────────────────────────────────────

  const setupCh = await conn.createChannel();

  // 'direct' = route by exact routing key match
  await setupCh.assertExchange(EXCHANGE, 'direct', { durable: true });

  // error queue — only receives messages with routing key 'error'
  await setupCh.assertQueue('log.error', { durable: true });
  await setupCh.bindQueue('log.error', EXCHANGE, 'error'); // binding key = 'error'

  // info queue — receives 'info' AND 'warn' (one queue, two bindings)
  await setupCh.assertQueue('log.info', { durable: true });
  await setupCh.bindQueue('log.info', EXCHANGE, 'info');   // binding key = 'info'
  await setupCh.bindQueue('log.info', EXCHANGE, 'warn');   // binding key = 'warn'

  await setupCh.purgeQueue('log.error');
  await setupCh.purgeQueue('log.info');

  SEP('Setup');
  console.log('\n[Exchange] logs_direct (direct)');
  console.log('  routing key "error" ──► log.error queue');
  console.log('  routing key "info"  ──► log.info  queue');
  console.log('  routing key "warn"  ──► log.info  queue  (two keys, one queue)');

  // ── Consumers ─────────────────────────────────────────────────────────────

  const consCh = await conn.createChannel();

  consCh.consume('log.error', (msg) => {
    if (!msg) return;
    console.log(`  [Error Logger] 🔴 ${msg.content.toString()}`);
    consCh.ack(msg);
  }, { noAck: false });

  consCh.consume('log.info', (msg) => {
    if (!msg) return;
    console.log(`  [Info Logger]  🔵 ${msg.content.toString()}`);
    consCh.ack(msg);
  }, { noAck: false });

  // ── Producer ──────────────────────────────────────────────────────────────

  const prodCh = await conn.createChannel();
  // key = routing key (must match a binding key on the exchange to reach a queue)
  const logs = [
    { key: 'info',  msg: 'Server started on port 3000' },
    { key: 'warn',  msg: 'Memory usage above 80%'       },
    { key: 'error', msg: 'DB connection failed'         },
    { key: 'info',  msg: 'Request completed in 120ms'   },
    { key: 'error', msg: 'Unhandled exception in worker'},
    { key: 'warn',  msg: 'Rate limit approaching'       },
  ];

  SEP('Producer — publishing with routing keys');
  console.log();

  for (const { key, msg } of logs) {
    // publish(exchange, routingKey, content) — 'key' here is the routing key
    prodCh.publish(EXCHANGE, key, Buffer.from(msg)); // routing key = key ('info' | 'warn' | 'error')
    console.log(`  [Producer] ► key="${key.padEnd(5)}"  ${msg}`);
    await new Promise(r => setTimeout(r, 80));
  }

  await new Promise(r => setTimeout(r, 500));

  SEP('Result');
  console.log(`
  Direct exchange routes by EXACT key match.
  'error' messages → only error logger received them.
  'info' + 'warn'  → both went to the same info-logger queue.
  A message with key 'debug' would be DROPPED (no binding for it).
  `);

  await conn.close();
})().catch(console.error);
