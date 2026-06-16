/**
 * 04 - Fanout Exchange (Publish / Subscribe)
 *
 * A fanout exchange ignores the routing key entirely.
 * It broadcasts every message to ALL queues bound to it.
 *
 *                          ┌──► [email-queue]  ──► Email Service
 *   Producer ──► Exchange ─┼──► [sms-queue]    ──► SMS Service
 *                          └──► [push-queue]   ──► Push Notification
 *
 * Classic use cases:
 *   - Notifications (one event → multiple delivery channels)
 *   - Cache invalidation (one update → all cache nodes clear)
 *   - Live leaderboards (one score update → all connected clients)
 *   - Audit logging (every action → audit queue AND app queue)
 *
 * Each subscriber gets its own private queue.
 * If a subscriber is offline, its queue holds messages until it reconnects.
 * If a subscriber doesn't care about old messages, use an exclusive queue
 * (auto-deleted when the consumer disconnects).
 */

'use strict';

const amqp = require('amqplib');

const EXCHANGE = 'user_events';
const SEP = (label) => console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);

(async () => {
  const conn = await amqp.connect('amqp://localhost');

  // ── Setup ─────────────────────────────────────────────────────────────────

  const setupCh = await conn.createChannel();
  await setupCh.assertExchange(EXCHANGE, 'fanout', { durable: true });

  // Each service gets its own durable queue
  const services = ['email', 'sms', 'push'];
  for (const svc of services) {
    await setupCh.assertQueue(`notify.${svc}`, { durable: true });
    // fanout ignores routing key — pass '' (empty string)
    await setupCh.bindQueue(`notify.${svc}`, EXCHANGE, '');
    await setupCh.purgeQueue(`notify.${svc}`);
  }

  SEP('Setup');
  console.log('\n[Exchange] user_events (fanout)');
  for (const svc of services) {
    console.log(`  ALL messages ──► notify.${svc} queue ──► ${svc} service`);
  }

  // ── Consumers ─────────────────────────────────────────────────────────────

  const consCh = await conn.createChannel();

  for (const svc of services) {
    await consCh.consume(`notify.${svc}`, (msg) => {
      if (!msg) return;
      const event = JSON.parse(msg.content.toString());
      console.log(`  [${svc.padEnd(5)} service] received: ${event.type} for user ${event.userId}`);
      consCh.ack(msg);
    }, { noAck: false });
  }

  // ── Producer ──────────────────────────────────────────────────────────────

  const prodCh = await conn.createChannel();
  const events = [
    { type: 'user.registered', userId: 'u001', data: { name: 'Alice' } },
    { type: 'order.placed',    userId: 'u002', data: { orderId: 'ord_99' } },
    { type: 'password.reset',  userId: 'u001', data: { token: 'abc123' } },
  ];

  SEP('Producer — publishing events (routing key ignored)');
  console.log();

  for (const event of events) {
    // routing key '' — fanout ignores it anyway
    prodCh.publish(EXCHANGE, '', Buffer.from(JSON.stringify(event)));
    console.log(`  [Producer] ► ${event.type}  (userId: ${event.userId})`);
    await new Promise(r => setTimeout(r, 200));
  }

  await new Promise(r => setTimeout(r, 600));

  SEP('Result');
  console.log(`
  Each event was received by ALL THREE services independently.
  Email, SMS, and Push each process the message at their own pace.
  One producer call → N consumers, zero routing logic on the producer side.

  vs Direct exchange: producer controls WHO gets the message (via routing key)
     Fanout exchange: ALL bound consumers always get every message
  `);

  await conn.close();
})().catch(console.error);
