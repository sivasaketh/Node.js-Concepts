/**
 * 01 - Basic Queue (Point-to-Point)
 *
 * The simplest RabbitMQ pattern. A producer sends messages into a queue,
 * a consumer pulls them out one by one.
 *
 *   Producer ──► [Queue] ──► Consumer
 *
 * Key concepts:
 *   Queue    — named buffer that holds messages until a consumer takes them
 *   durable  — queue survives a broker restart (stored to disk)
 *   persistent — individual message survives a broker restart
 *   ack      — consumer tells RabbitMQ "done, delete this message"
 *   nack     — consumer tells RabbitMQ "failed, put it back"
 *
 * Without ack: if the consumer crashes mid-processing, the message is lost.
 * With ack:    RabbitMQ only removes the message after the consumer confirms it.
 */

'use strict';

const amqp = require('amqplib');

const QUEUE = 'tasks';
const SEP   = (label) => console.log(`\n${'─'.repeat(55)}\n  ${label}\n${'─'.repeat(55)}`);

async function runProducer(channel) {
  // assertQueue is idempotent — creates if not exists, no-ops if already there
  await channel.assertQueue(QUEUE, { durable: true });

  const jobs = ['resize-image', 'send-email', 'generate-report', 'sync-db', 'compress-file'];

  SEP('Producer — sending messages');
  for (const job of jobs) {
    const payload = JSON.stringify({ job, ts: Date.now() });
    // persistent:true — message survives broker restart (works with durable queue)
    channel.sendToQueue(QUEUE, Buffer.from(payload), { persistent: true });
    console.log(`[Producer] ► sent: ${job}`);
  }
  console.log(`\n[Producer] ${jobs.length} messages in queue`);
}

async function runConsumer(channel) {
  await channel.assertQueue(QUEUE, { durable: true });

  // noAck:false — we will manually acknowledge each message
  // Without this, RabbitMQ removes the message the moment it's delivered,
  // even if the consumer crashes before finishing.
  await channel.consume(QUEUE, async (msg) => {
    if (!msg) return; // consumer cancelled

    const { job } = JSON.parse(msg.content.toString());
    console.log(`[Consumer] ◄ received: ${job} — processing...`);

    try {
      await simulateWork(job);
      channel.ack(msg); // ✓ success — tell RabbitMQ to delete this message
      console.log(`[Consumer] ✓ acked:    ${job}`);
    } catch (err) {
      // requeue:false — don't put it back (would loop forever on a bad message)
      // In production you'd send this to a dead-letter queue instead
      channel.nack(msg, false, false);
      console.log(`[Consumer] ✗ nacked:   ${job} — ${err.message}`);
    }
  }, { noAck: false });
}

function simulateWork(job) {
  return new Promise((resolve, reject) => {
    // Simulate one deliberate failure to show nack
    if (job === 'sync-db') return reject(new Error('DB connection refused'));
    setTimeout(resolve, 150);
  });
}

// ─── Main ─────────────────────────────────────────────────────────────────────

(async () => {
  const conn    = await amqp.connect('amqp://localhost');
  const prodCh  = await conn.createChannel();
  const consCh  = await conn.createChannel();

  SEP('Connecting');
  console.log('\n[RabbitMQ] connected');

  await runProducer(prodCh);

  SEP('Consumer — processing messages');
  await runConsumer(consCh);

  // Wait for all messages to be processed then exit
  await new Promise(resolve => setTimeout(resolve, 1500));

  const q = await consCh.checkQueue(QUEUE);
  console.log(`\n[Queue]  messages remaining: ${q.messageCount}`);

  await conn.close();

  SEP('Summary');
  console.log(`
  Queue      → named buffer, durable = survives restart
  Producer   → sendToQueue(name, Buffer, { persistent:true })
  Consumer   → consume(name, handler, { noAck:false })
  ack(msg)   → processing succeeded, RabbitMQ deletes message
  nack(msg)  → processing failed, RabbitMQ requeues or discards
  `);
})().catch(console.error);
