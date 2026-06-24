/**
 * 02 - Inheritance
 *
 * Inheritance = a class (child) derives state and behaviour from another
 * class (parent), then specializes or extends it.
 *
 * Key mechanics:
 *   extends   — declares the parent class
 *   super()   — MUST be called in the child constructor before using `this`
 *   override  — redefine a parent method in the child (JS uses the child's version)
 *   super.method() — call the parent's version of an overridden method
 *
 * When to use inheritance (and when NOT to):
 *   USE   — when there is a true "is-a" relationship (Dog IS-A Animal)
 *   AVOID — when you just want to reuse code ("has-a" is composition, see file 05)
 *
 * ─────────────────────────────────────────────────────────────────
 * GENERAL EXAMPLE FIRST — Animal hierarchy
 * Then: RabbitMQ Exchange hierarchy
 * ─────────────────────────────────────────────────────────────────
 */

'use strict';

const SEP = (label) => console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);

// ═══════════════════════════════════════════════════════════════
// PART 1 — General Example: Animal → Dog, Cat
// ═══════════════════════════════════════════════════════════════

SEP('PART 1 — General Example: Animal hierarchy');

class Animal {
  constructor(name, sound) {
    this.name  = name;
    this.sound = sound;
  }

  speak() {
    console.log(`  ${this.name} says: ${this.sound}`);
  }

  describe() {
    console.log(`  ${this.name} is an animal`);
  }
}

class Dog extends Animal {
  #tricks;

  constructor(name) {
    super(name, 'Woof'); // must call super() before accessing this
    this.#tricks = [];
  }

  learn(trick) {
    this.#tricks.push(trick);
  }

  // Override — replaces Animal.describe() for Dog instances
  describe() {
    super.describe();   // call parent's version first, then extend it
    console.log(`  ${this.name} knows ${this.#tricks.length} trick(s): ${this.#tricks.join(', ') || 'none'}`);
  }
}

class Cat extends Animal {
  constructor(name) {
    super(name, 'Meow');
  }

  // Override — Cat's speak is different from the generic Animal speak
  speak() {
    console.log(`  ${this.name} says: ${this.sound}... and then ignores you`);
  }
}

const dog = new Dog('Rex');
dog.learn('sit');
dog.learn('roll over');
dog.speak();      // inherited from Animal — not overridden
dog.describe();   // overridden — calls super.describe() then adds tricks

console.log();

const cat = new Cat('Whiskers');
cat.speak();      // overridden — Cat-specific behavior
cat.describe();   // inherited from Animal — not overridden

console.log();
console.log(`  dog instanceof Dog:    ${dog instanceof Dog}`);
console.log(`  dog instanceof Animal: ${dog instanceof Animal}`); // true — inheritance chain
console.log(`  cat instanceof Dog:    ${cat instanceof Dog}`);    // false


// ═══════════════════════════════════════════════════════════════
// PART 2 — RabbitMQ: Exchange hierarchy
//
// Problem with the procedural approach (rabbitmq/03, 04, 05):
//   - Each exchange file duplicates: connect logic, assertExchange,
//     purgeQueue, channel management, teardown
//   - Changing how we log or connect means editing 3 files
//
// Solution: Base Exchange class holds everything common.
//   Each subclass only overrides what is different — the publish() logic.
//
//   Exchange (base)
//     ├── DirectExchange  — routes by exact routing key
//     ├── FanoutExchange  — broadcasts to ALL bound queues, ignores key
//     └── TopicExchange   — routes by wildcard pattern matching
//
// One amqplib connection is created once and passed into each exchange.
// Each exchange creates its own channel from that shared connection.
//
// "Is-a" check: DirectExchange IS-A Exchange ✓ — inheritance is correct here.
// ═══════════════════════════════════════════════════════════════

SEP('PART 2 — RabbitMQ: Exchange hierarchy');

const amqplib = require('amqplib');

// ── Base class — shared setup, teardown, channel management ────

class Exchange {
  #channel;
  #connection;

  // connection: an already-open amqplib connection passed in from outside
  constructor(connection, name, type, options = {}) {
    this.#connection = connection;
    this.name        = name;
    this.type        = type;   // 'direct' | 'fanout' | 'topic'
    this.options     = { durable: true, ...options };
    this.#channel    = null;
  }

  // Common setup — creates a channel and declares the exchange on the broker
  async declare() {
    this.#channel = await this.#connection.createChannel();
    await this.#channel.assertExchange(this.name, this.type, this.options);
    console.log(`  [${this.constructor.name}] "${this.name}" declared`);
  }

  // Subclasses access the channel through this getter
  get channel() {
    if (!this.#channel) throw new Error('Call declare() before using the exchange');
    return this.#channel;
  }

  // Template method — subclasses MUST override this
  // JS has no abstract keyword — throwing enforces the contract at runtime
  async publish(message, routingKey) {
    throw new Error(`${this.constructor.name} must implement publish()`);
  }

  async close() {
    if (this.#channel) {
      await this.#channel.close();
      this.#channel = null;
      console.log(`  [${this.constructor.name}] channel closed`);
    }
  }
}

// ── DirectExchange — routes by exact key match ─────────────────

class DirectExchange extends Exchange {
  constructor(connection, name) {
    super(connection, name, 'direct');
  }

  async bind(queue, routingKey) {
    await this.channel.assertQueue(queue, { durable: true });
    await this.channel.bindQueue(queue, this.name, routingKey);
    console.log(`  [DirectExchange] bound "${queue}" ← key:"${routingKey}"`);
  }

  async publish(message, routingKey) {
    if (!routingKey) throw new Error('DirectExchange requires a routingKey');
    this.channel.publish(this.name, routingKey, Buffer.from(message));
    console.log(`  [DirectExchange] sent → key:"${routingKey}" msg:"${message}"`);
  }
}

// ── FanoutExchange — broadcasts to all bound queues ────────────

class FanoutExchange extends Exchange {
  constructor(connection, name) {
    super(connection, name, 'fanout');
  }

  async subscribe(queue) {
    await this.channel.assertQueue(queue, { durable: true });
    await this.channel.bindQueue(queue, this.name, '');  // fanout ignores routing key
    console.log(`  [FanoutExchange] subscribed queue:"${queue}"`);
  }

  async publish(message) {
    // fanout broadcasts to all bound queues — routing key is always ''
    this.channel.publish(this.name, '', Buffer.from(message));
    console.log(`  [FanoutExchange] broadcast msg:"${message}"`);
  }
}

// ── TopicExchange — routes by wildcard pattern ─────────────────

class TopicExchange extends Exchange {
  constructor(connection, name) {
    super(connection, name, 'topic');
  }

  async bind(queue, pattern) {
    // pattern uses * (one word) and # (zero or more words)
    await this.channel.assertQueue(queue, { durable: true });
    await this.channel.bindQueue(queue, this.name, pattern);
    console.log(`  [TopicExchange] bound "${queue}" ← pattern:"${pattern}"`);
  }

  async publish(message, routingKey) {
    if (!routingKey) throw new Error('TopicExchange requires a routing key');
    this.channel.publish(this.name, routingKey, Buffer.from(message));
    console.log(`  [TopicExchange] sent → key:"${routingKey}" msg:"${message}"`);
  }
}

// ── Demo ───────────────────────────────────────────────────────

(async () => {
  // One connection shared across all three exchanges
  const connection = await amqplib.connect('amqp://localhost');
  console.log('  [amqplib] connection established');

  try {
    // Direct Exchange
    console.log('\n--- DirectExchange ---');
    const direct = new DirectExchange(connection, 'logs_direct');
    await direct.declare();
    await direct.bind('log.error', 'error');
    await direct.bind('log.info', 'info');
    await direct.publish('DB connection failed', 'error');
    await direct.publish('Server started', 'info');
    await direct.close();

    // Fanout Exchange
    console.log('\n--- FanoutExchange ---');
    const fanout = new FanoutExchange(connection, 'user_events');
    await fanout.declare();
    await fanout.subscribe('notify.email');
    await fanout.subscribe('notify.sms');
    await fanout.subscribe('notify.push');
    await fanout.publish(JSON.stringify({ type: 'user.registered', userId: 'u001' }));
    await fanout.close();

    // Topic Exchange
    console.log('\n--- TopicExchange ---');
    const topic = new TopicExchange(connection, 'app_events');
    await topic.declare();
    await topic.bind('payment.events', 'payment.*');
    await topic.bind('alert.failures', '*.failure');
    await topic.bind('order.events',   'order.#');
    await topic.publish('payment ok',          'payment.success');
    await topic.publish('payment failed',      'payment.failure');
    await topic.publish('order shipped india', 'order.india.shipped');
    await topic.close();

    // instanceof still works through the chain
    console.log('\n--- instanceof checks ---');
    console.log(`  direct instanceof DirectExchange: ${direct instanceof DirectExchange}`);
    console.log(`  direct instanceof Exchange:       ${direct instanceof Exchange}`);
    console.log(`  fanout instanceof DirectExchange: ${fanout instanceof DirectExchange}`);

  } finally {
    await connection.close();
    console.log('\n  [amqplib] connection closed');
  }

  SEP('Key Takeaways');
  console.log(`
  1. Base class (Exchange) holds shared state and common setup.
     Subclasses only implement what's different — publish().

  2. One amqplib connection is created outside and passed in.
     Each exchange creates its own channel from that shared connection.

  3. super(connection, name, type) passes args up the chain —
     avoids repeating connection/channel handling in each subclass.

  4. Enforced override: publish() throws in the base class.
     JS has no 'abstract' keyword — this is the idiomatic substitute.

  5. instanceof walks the prototype chain — a DirectExchange IS-A
     Exchange, so both checks return true.

  Interview angle:
    "The three exchange types share declare/teardown/channel management
     but differ only in routing logic. Inheritance eliminates that
     duplication while keeping each type's publish() self-contained.
     The key question I ask before using inheritance: is this truly
     an 'is-a' relationship, or am I just reusing code? If the latter,
     composition (file 05) is the better choice."
  `);
})();
