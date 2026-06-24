/**
 * 01 - Classes & Encapsulation
 *
 * Encapsulation = bundling data + the methods that operate on that data
 * into a single unit (class), and hiding internal state from the outside.
 *
 * Why it matters:
 *   - Prevents external code from putting the object into an invalid state
 *   - You can change internals without breaking callers
 *   - Clear public API vs private implementation
 *
 * JS private fields: prefix with # (hard private — enforced by runtime)
 * vs _ convention (soft private — just a gentleman's agreement)
 *
 * ─────────────────────────────────────────────────────────────────
 * GENERAL EXAMPLE FIRST — BankAccount
 * Then: RabbitMQ implementation using the same concept
 * ─────────────────────────────────────────────────────────────────
 */

'use strict';

const SEP = (label) => console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);

// ═══════════════════════════════════════════════════════════════
// PART 1 — General Example: BankAccount
// ═══════════════════════════════════════════════════════════════

SEP('PART 1 — General Example: BankAccount');

class BankAccount {
  #balance;       // hard private — cannot be accessed outside the class at all
  #owner;
  #transactions;

  constructor(owner, initialBalance = 0) {
    this.#owner        = owner;
    this.#balance      = initialBalance;
    this.#transactions = [];
  }

  // Public API — the only way the outside world interacts with state
  deposit(amount) {
    if (amount <= 0) throw new Error('Deposit amount must be positive');
    this.#balance += amount;
    this.#record('deposit', amount);
  }

  withdraw(amount) {
    if (amount <= 0)             throw new Error('Withdrawal amount must be positive');
    if (amount > this.#balance)  throw new Error('Insufficient funds');
    this.#balance -= amount;
    this.#record('withdrawal', amount);
  }

  // Getter — read-only access to private state
  get balance() { return this.#balance; }
  get owner()   { return this.#owner; }

  // Private method — internal detail callers never need to know about
  #record(type, amount) {
    this.#transactions.push({ type, amount, ts: new Date().toISOString() });
  }

  statement() {
    console.log(`\n  Account: ${this.#owner}`);
    this.#transactions.forEach(t =>
      console.log(`    ${t.type.padEnd(12)} $${t.amount}`)
    );
    console.log(`  Balance: $${this.#balance}`);
  }
}

const account = new BankAccount('Alice', 1000);
account.deposit(500);
account.withdraw(200);
account.statement();

// This would throw — #balance is truly private
// console.log(account.#balance); // SyntaxError

console.log('\n  Trying to set balance directly:');
try {
  account.balance = 9999; // setter not defined — silently fails in non-strict or throws
} catch (e) {
  console.log(`  Blocked: ${e.message}`);
}
console.log(`  Balance unchanged: $${account.balance}`);


// ═══════════════════════════════════════════════════════════════
// PART 2 — RabbitMQ: RabbitMQConnection class
// ═══════════════════════════════════════════════════════════════
//
// Problem with the procedural approach (rabbitmq/01-basic-queue.js):
//   - Connection and channel are loose variables floating in the IIFE
//   - Any function can close or misuse the connection
//   - No single place to manage connection state or retries
//
// Solution: encapsulate connection lifecycle inside a class.
//   External code only calls connect(), createChannel(), close().
//   The raw amqplib connection is private — callers can't accidentally
//   close it or create unbounded channels.
//
// NOTE: This file demos the class structure with a mock so you can run it
//       without a live RabbitMQ broker. In real use, swap MockAmqplib for
//       require('amqplib') — the class interface stays identical.
// ═══════════════════════════════════════════════════════════════

SEP('PART 2 — RabbitMQ: RabbitMQConnection class');

// ── Mock amqplib so this runs without a broker ─────────────────
const MockAmqplib = {
  connect: async (url) => {
    console.log(`\n  [mock] connected to ${url}`);
    let closed = false;

    const conn = {
      createChannel: async () => {
        if (closed) throw new Error('Connection already closed');
        const ch = {
          assertQueue:  async (q, opts) => console.log(`  [mock] assertQueue("${q}", durable:${opts?.durable})`),
          sendToQueue:  (q, buf, opts)  => console.log(`  [mock] sendToQueue("${q}") msg="${buf.toString()}"`),
          consume:      async (q, fn)   => console.log(`  [mock] consume("${q}") handler registered`),
          close:        async ()        => console.log('  [mock] channel closed'),
        };
        return ch;
      },
      close: async () => {
        closed = true;
        console.log('  [mock] connection closed');
      },
    };
    return conn;
  },
};
// ───────────────────────────────────────────────────────────────

class RabbitMQConnection {
  #connection = null;   // private — external code never touches raw amqplib connection
  #channels   = [];     // track all open channels so we can clean them up
  #url;
  #isConnected = false;

  constructor(url = 'amqp://localhost') {
    this.#url = url;
  }

  async connect() {
    if (this.#isConnected) {
      console.log('  [RabbitMQ] already connected, reusing');
      return;
    }
    this.#connection  = await MockAmqplib.connect(this.#url);
    this.#isConnected = true;
    console.log('  [RabbitMQ] connection established');
  }

  async createChannel() {
    this.#assertConnected();
    const ch = await this.#connection.createChannel();
    this.#channels.push(ch);
    return ch;
  }

  async close() {
    this.#assertConnected();
    // Close all channels first, then the connection — correct teardown order
    for (const ch of this.#channels) {
      await ch.close();
    }
    this.#channels   = [];
    await this.#connection.close();
    this.#connection  = null;
    this.#isConnected = false;
  }

  // Getters — read-only window into private state
  get isConnected() { return this.#isConnected; }
  get channelCount() { return this.#channels.length; }

  // Private guard — reusable internal check
  #assertConnected() {
    if (!this.#isConnected) throw new Error('Not connected. Call connect() first.');
  }
}

// ── Demo ───────────────────────────────────────────────────────

(async () => {
  const mq = new RabbitMQConnection('amqp://localhost');

  console.log(`\n  isConnected before connect(): ${mq.isConnected}`);

  // Using without connecting should throw
  try {
    await mq.createChannel();
  } catch (e) {
    console.log(`  Blocked (correct): ${e.message}`);
  }

  await mq.connect();
  await mq.connect(); // calling twice — should reuse, not error

  const prodChannel = await mq.createChannel();
  const consChannel = await mq.createChannel();
  console.log(`\n  channelCount: ${mq.channelCount}`);

  await prodChannel.assertQueue('tasks', { durable: true });
  prodChannel.sendToQueue('tasks', Buffer.from('resize-image'));

  await mq.close();
  console.log(`\n  isConnected after close(): ${mq.isConnected}`);

  SEP('Key Takeaways');
  console.log(`
  1. #connection, #channels, #isConnected are private — callers cannot
     accidentally close the connection or bypass connect().

  2. Public API is minimal: connect(), createChannel(), close().
     Everything else is an internal detail.

  3. #assertConnected() is a private method — DRY guard, never exposed.

  4. Getters (isConnected, channelCount) give read-only visibility
     without allowing external mutation.

  Interview angle:
    "Encapsulation lets you enforce valid state transitions.
     A caller can't create a channel before connecting, or use a
     connection after it's been closed — the class makes that impossible."
  `);
})();
