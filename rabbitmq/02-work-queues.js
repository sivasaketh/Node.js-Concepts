/**
 * 02 - Work Queues (Competing Consumers)
 *
 * Multiple workers consume from the same queue. RabbitMQ distributes
 * messages between them — no two workers get the same message.
 *
 *                      ┌─► Worker 1 (fast)
 *   Producer ──► Queue ┤
 *                      └─► Worker 2 (slow)
 *
 * Two dispatch strategies:
 *
 *   Round-robin (default, prefetch off):
 *     RabbitMQ gives messages alternately — W1, W2, W1, W2...
 *     Problem: if W2 is slow, it piles up with messages while W1 is idle.
 *
 *   Fair dispatch (prefetch=1):
 *     RabbitMQ never sends a worker more than 1 unacked message.
 *     A worker only gets the next message after it acks the current one.
 *     Result: fast workers do more work automatically.
 *
 * This demo shows both strategies side-by-side.
 */

'use strict';

const amqp = require('amqplib');

const SEP = (label) => console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);

async function runDemo(label, usePrefetch) {
  SEP(`${label} — prefetch: ${usePrefetch ? '1 (fair dispatch)' : 'off (round-robin)'}`);

  const conn  = await amqp.connect('amqp://localhost');
  const queue = usePrefetch ? 'work_fair' : 'work_roundrobin';

  // ── Producer ────────────────────────────────────────────────────────────────
  const prodCh = await conn.createChannel();
  await prodCh.assertQueue(queue, { durable: true });
  await prodCh.purgeQueue(queue); // clean slate

  const jobs = Array.from({ length: 8 }, (_, i) => `job-${i + 1}`);
  for (const job of jobs) {
    prodCh.sendToQueue(queue, Buffer.from(job), { persistent: true });
  }
  console.log(`\n[Producer] sent ${jobs.length} jobs: ${jobs.join(', ')}`);

  // ── Workers ──────────────────────────────────────────────────────────────────
  const w1Done = [], w2Done = [];

  async function createWorker(id, processingMs) {
    const ch = await conn.createChannel();

    if (usePrefetch) {
      // prefetch(1) = "don't give me the next message until I ack the current one"
      await ch.prefetch(1);
    }

    await ch.assertQueue(queue, { durable: true });
    await ch.consume(queue, async (msg) => {
      if (!msg) return;
      const job = msg.content.toString();
      await new Promise(r => setTimeout(r, processingMs)); // simulate work
      ch.ack(msg);
      (id === 1 ? w1Done : w2Done).push(job);
      console.log(`  [Worker ${id}] ✓ ${job}  (takes ${processingMs}ms)`);
    }, { noAck: false });
  }

  await createWorker(1, 100);  // fast worker
  await createWorker(2, 400);  // slow worker

  // Wait long enough for all messages to be processed
  await new Promise(r => setTimeout(r, 4000));

  console.log(`\n  Worker 1 (fast) processed: ${w1Done.length} jobs → ${w1Done.join(', ')}`);
  console.log(`  Worker 2 (slow) processed: ${w2Done.length} jobs → ${w2Done.join(', ')}`);

  await conn.close();
}

(async () => {
  // Round-robin: RabbitMQ alternates regardless of worker speed
  await runDemo('ROUND-ROBIN', false);

  await new Promise(r => setTimeout(r, 500));

  // Fair dispatch: fast worker does more because it's always ready
  await runDemo('FAIR DISPATCH', true);

  console.log(`\n${'─'.repeat(60)}`);
  console.log(`
  Round-robin  → messages split evenly regardless of processing speed
                 fast worker sits idle while slow worker is backed up

  Fair dispatch (prefetch=1) → fast workers automatically pick up more
                 each worker only gets the next message after acking current

  In production: always use prefetch(1) unless workers are identical speed.
  `);
})().catch(console.error);
