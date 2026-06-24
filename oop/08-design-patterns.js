/**
 * 08 - Design Patterns
 *
 * Design patterns are reusable solutions to recurring design problems.
 * They're not code you copy — they're vocabulary for communicating design
 * decisions and a mental toolkit for recognising problems you've seen before.
 *
 * Patterns covered (all mapped to RabbitMQ):
 *
 *   Creational  — HOW objects are created
 *     Singleton  — one shared instance app-wide (connection pool)
 *     Factory    — centralise and abstract object creation (ExchangeFactory)
 *
 *   Behavioural — HOW objects communicate
 *     Observer   — notify many subscribers of one event (fanout exchange)
 *     Strategy   — swap algorithms at runtime (retry strategies)
 *
 * Each section: General example → RabbitMQ application → Interview angle
 */

'use strict';

const SEP  = (label) => console.log(`\n${'═'.repeat(60)}\n  ${label}\n${'═'.repeat(60)}`);
const SSEP = (label) => console.log(`\n${'─'.repeat(55)}\n  ${label}\n${'─'.repeat(55)}`);
const delay = ms => new Promise(r => setTimeout(r, ms));

// ═══════════════════════════════════════════════════════════════
// PATTERN 1 — Singleton
//
// Guarantees exactly one instance of a class exists app-wide.
// All callers share that single instance.
//
// When to use:
//   - Shared, expensive resources: DB connections, broker connections
//   - App-wide config/registry that must be consistent everywhere
//
// When NOT to use:
//   - It makes testing hard (global state is hard to reset between tests)
//   - Use dependency injection (file 07-D) where you can — inject the
//     single instance rather than having classes reach for it globally
// ═══════════════════════════════════════════════════════════════

SEP('PATTERN 1 — Singleton');

SSEP('General example: AppConfig');

class AppConfig {
  static #instance = null;    // the one and only instance

  #settings;

  // Private-by-convention constructor guard
  constructor() {
    if (AppConfig.#instance) {
      throw new Error('Use AppConfig.getInstance() — do not call new directly');
    }
    this.#settings = { env: 'production', logLevel: 'info', maxRetries: 3 };
    console.log('  [AppConfig] created (this should appear exactly once)');
  }

  static getInstance() {
    if (!AppConfig.#instance) {
      AppConfig.#instance = new AppConfig();
    }
    return AppConfig.#instance;
  }

  get(key)        { return this.#settings[key]; }
  set(key, value) { this.#settings[key] = value; }
}

const cfg1 = AppConfig.getInstance();
const cfg2 = AppConfig.getInstance();   // same instance, no new creation
const cfg3 = AppConfig.getInstance();

console.log(`\n  cfg1 === cfg2: ${cfg1 === cfg2}`);   // true
console.log(`  cfg2 === cfg3: ${cfg2 === cfg3}`);   // true
console.log('  (constructor ran exactly once regardless of how many callers)');

cfg1.set('logLevel', 'debug');
console.log(`  cfg2.get('logLevel'): ${cfg2.get('logLevel')}`);  // 'debug' — same object

try {
  new AppConfig();   // should throw
} catch (e) {
  console.log(`  Direct new blocked: ${e.message}`);
}

SSEP('RabbitMQ: ConnectionPool singleton');

// Problem without Singleton:
//   ServiceA calls amqp.connect() → connection #1
//   ServiceB calls amqp.connect() → connection #2
//   ServiceC calls amqp.connect() → connection #3
//   100 services = 100 connections = broker overload
//
// With Singleton: every service calls ConnectionPool.getInstance()
// and shares the same one underlying connection.

class ConnectionPool {
  static #instance = null;

  #connection  = null;
  #channels    = [];
  #url;
  #connectCount = 0;  // track how many times connect() was actually called

  constructor(url) {
    if (ConnectionPool.#instance) {
      throw new Error('Use ConnectionPool.getInstance()');
    }
    this.#url = url;
  }

  static getInstance(url = 'amqp://localhost') {
    if (!ConnectionPool.#instance) {
      ConnectionPool.#instance = new ConnectionPool(url);
    }
    return ConnectionPool.#instance;
  }

  // In real code: this.#connection = await amqp.connect(this.#url)
  async connect() {
    if (this.#connection) return;  // already connected — no-op
    this.#connectCount++;
    this.#connection = { url: this.#url, id: `conn_${Date.now()}` }; // mock
    console.log(`  [ConnectionPool] connected to ${this.#url} (connection #${this.#connectCount})`);
  }

  async createChannel() {
    if (!this.#connection) throw new Error('Call connect() first');
    const ch = { id: `ch_${this.#channels.length + 1}` };
    this.#channels.push(ch);
    console.log(`  [ConnectionPool] channel created: ${ch.id} (total: ${this.#channels.length})`);
    return ch;
  }

  get channelCount()  { return this.#channels.length; }
  get connectionUrl() { return this.#url; }

  // Reset for testing — only expose in test environments
  static _reset() { ConnectionPool.#instance = null; }
}

// Three different "services" all sharing the same connection
console.log('\n  Three services, one shared connection:');
const pool1 = ConnectionPool.getInstance();
const pool2 = ConnectionPool.getInstance();
const pool3 = ConnectionPool.getInstance();

await pool1.connect();
await pool2.connect();   // no-op — already connected
await pool3.connect();   // no-op — already connected

console.log(`\n  pool1 === pool2: ${pool1 === pool2}`);
console.log(`  Actual broker connections made: 1 (not 3)`);

const ch1 = await pool1.createChannel();  // publisher
const ch2 = await pool2.createChannel();  // consumer A
const ch3 = await pool3.createChannel();  // consumer B
console.log(`  Total channels on shared connection: ${pool1.channelCount}`);

console.log(`
  Interview angle:
    "RabbitMQ best practice is one connection per process, multiple
     channels per connection. Singleton enforces that — no matter how
     many services call getInstance(), they all share the one connection
     and create channels on top of it. The alternative (each service
     calling amqp.connect()) would exhaust broker file descriptors fast."
`);


// ═══════════════════════════════════════════════════════════════
// PATTERN 2 — Factory
//
// Centralises and abstracts object creation.
// Callers say WHAT they want, not HOW to build it.
//
// When to use:
//   - The exact type to create is determined at runtime (config, env)
//   - Creation logic is complex and you don't want it scattered everywhere
//   - You want to swap implementations without changing calling code
// ═══════════════════════════════════════════════════════════════

SEP('PATTERN 2 — Factory');

SSEP('General example: ShapeFactory');

class Circle    { area() { return `Circle area`; } }
class Rectangle { area() { return `Rectangle area`; } }
class Triangle  { area() { return `Triangle area`; } }

class ShapeFactory {
  static #registry = new Map([
    ['circle',    () => new Circle()],
    ['rectangle', () => new Rectangle()],
    ['triangle',  () => new Triangle()],
  ]);

  static create(type) {
    const builder = ShapeFactory.#registry.get(type.toLowerCase());
    if (!builder) throw new Error(`Unknown shape: "${type}"`);
    return builder();
  }

  static register(type, builder) {   // open for extension (OCP tie-in)
    ShapeFactory.#registry.set(type, builder);
  }
}

['circle', 'rectangle', 'triangle'].forEach(type => {
  const shape = ShapeFactory.create(type);
  console.log(`  ShapeFactory.create("${type}") → ${shape.constructor.name} → ${shape.area()}`);
});

SSEP('RabbitMQ: ExchangeFactory');

// Problem without Factory:
//   Every caller does:
//     if (config.type === 'direct')  ex = new DirectExchange(name);
//     if (config.type === 'fanout')  ex = new FanoutExchange(name);
//     if (config.type === 'topic')   ex = new TopicExchange(name);
//   Same branching duplicated everywhere.
//   Config comes from env/YAML — why should callers know class names?

class DirectExchange {
  constructor(name) { this.name = name; this.type = 'direct'; }
  publish(msg, key) { console.log(`  [Direct]  key="${key}" msg="${msg}"`); }
  declare()         { console.log(`  [Direct]  exchange "${this.name}" declared`); }
}
class FanoutExchange {
  constructor(name) { this.name = name; this.type = 'fanout'; }
  publish(msg)      { console.log(`  [Fanout]  broadcast msg="${msg}"`); }
  declare()         { console.log(`  [Fanout]  exchange "${this.name}" declared`); }
}
class TopicExchange {
  constructor(name) { this.name = name; this.type = 'topic'; }
  publish(msg, key) { console.log(`  [Topic]   key="${key}" msg="${msg}"`); }
  declare()         { console.log(`  [Topic]   exchange "${this.name}" declared`); }
}
class HeadersExchange {
  constructor(name) { this.name = name; this.type = 'headers'; }
  publish(msg)      { console.log(`  [Headers] broadcast msg="${msg}"`); }
  declare()         { console.log(`  [Headers] exchange "${this.name}" declared`); }
}

class ExchangeFactory {
  static #builders = new Map([
    ['direct',  name => new DirectExchange(name)],
    ['fanout',  name => new FanoutExchange(name)],
    ['topic',   name => new TopicExchange(name)],
    ['headers', name => new HeadersExchange(name)],
  ]);

  // Typical real-world usage: config comes from env vars or YAML
  static create({ name, type }) {
    const builder = ExchangeFactory.#builders.get(type);
    if (!builder) throw new Error(`Unknown exchange type: "${type}"`);
    const exchange = builder(name);
    console.log(`  [ExchangeFactory] created ${exchange.constructor.name}("${name}")`);
    return exchange;
  }

  // Open for extension — new exchange types without modifying ExchangeFactory (OCP)
  static register(type, builder) {
    ExchangeFactory.#builders.set(type, builder);
  }

  static supportedTypes() {
    return [...ExchangeFactory.#builders.keys()];
  }
}

// Config-driven — could come from env vars or a config file
const exchangeConfigs = [
  { name: 'logs_direct',   type: 'direct'  },
  { name: 'user_events',   type: 'fanout'  },
  { name: 'app_events',    type: 'topic'   },
];

console.log('\n  Creating exchanges from config (no new DirectExchange() in caller):');
const exchanges = exchangeConfigs.map(cfg => ExchangeFactory.create(cfg));

console.log('\n  Using them — caller only knows the shared interface:');
exchanges[0].publish('DB error',     'error');
exchanges[1].publish('user.signup');
exchanges[2].publish('payment ok',   'payment.success');

// Extending without modifying ExchangeFactory
ExchangeFactory.register('custom', name => ({ name, type: 'custom', publish: m => console.log(`  [Custom] msg="${m}"`), declare: () => {} }));
const custom = ExchangeFactory.create({ name: 'my_exchange', type: 'custom' });
custom.publish('hello from custom type');

console.log(`\n  Supported types: ${ExchangeFactory.supportedTypes().join(', ')}`);

console.log(`
  Interview angle:
    "ExchangeFactory decouples the caller from the concrete class name.
     When exchange config comes from a YAML file or env var, the caller
     doesn't need a switch statement — it just passes the config to the
     factory. Adding HeadersExchange is a one-liner in the factory; zero
     changes to any caller."
`);


// ═══════════════════════════════════════════════════════════════
// PATTERN 3 — Observer  (aka Publish-Subscribe)
//
// One subject notifies many observers when its state changes.
// Observers register interest; the subject knows nothing about
// what they do with the notification.
//
// RabbitMQ fanout exchange IS the Observer pattern at the broker level.
// Node's EventEmitter IS the Observer pattern at the process level.
// ═══════════════════════════════════════════════════════════════

SEP('PATTERN 3 — Observer');

SSEP('General example: EventBus (Observer in-process)');

class EventBus {
  #listeners = new Map();   // eventName → Set of handlers

  on(event, handler) {
    if (!this.#listeners.has(event)) this.#listeners.set(event, new Set());
    this.#listeners.get(event).add(handler);
    return () => this.off(event, handler);   // returns unsubscribe fn
  }

  off(event, handler) {
    this.#listeners.get(event)?.delete(handler);
  }

  emit(event, data) {
    const handlers = this.#listeners.get(event);
    if (!handlers?.size) return;
    handlers.forEach(h => h(data));
  }

  listenerCount(event) { return this.#listeners.get(event)?.size ?? 0; }
}

const bus = new EventBus();

// Multiple observers on the same event — they're all independent
const unsubEmail = bus.on('user.registered', ({ userId }) =>
  console.log(`  [EmailService]    send welcome to user ${userId}`)
);
bus.on('user.registered', ({ userId }) =>
  console.log(`  [AuditService]    log registration for user ${userId}`)
);
bus.on('user.registered', ({ userId }) =>
  console.log(`  [AnalyticsService] track signup event for ${userId}`)
);

console.log(`\n  Observers registered: ${bus.listenerCount('user.registered')}`);
console.log('  Emitting user.registered:');
bus.emit('user.registered', { userId: 'u_001', name: 'Alice' });

// Unsubscribe one observer
unsubEmail();
console.log(`\n  After unsubscribing EmailService (${bus.listenerCount('user.registered')} remain):`);
bus.emit('user.registered', { userId: 'u_002', name: 'Bob' });

SSEP('RabbitMQ: FanoutExchange as distributed Observer');

// The fanout exchange IS Observer at the broker level.
// Subject   = exchange.publish()
// Observers = queues bound to the exchange (and their consumers)
//
// The key difference from in-process EventBus:
//   - Observers can be separate processes / services
//   - Queue acts as a buffer — observer can be offline and catch up
//   - Broker handles fan-out — publisher doesn't hold observer references

class ObservableFanoutExchange {
  #name;
  #subscribers = new Map();   // queueName → handler fn

  constructor(name) { this.#name = name; }

  // Observer registers interest — equivalent to EventBus.on()
  subscribe(queueName, handler) {
    this.#subscribers.set(queueName, handler);
    console.log(`  [${this.#name}] "${queueName}" subscribed (total: ${this.#subscribers.size})`);

    // Returns unsubscribe function — same pattern as EventBus
    return () => {
      this.#subscribers.delete(queueName);
      console.log(`  [${this.#name}] "${queueName}" unsubscribed`);
    };
  }

  // Subject notifies all observers — equivalent to EventBus.emit()
  publish(event) {
    console.log(`\n  [${this.#name}] publishing → ${this.#subscribers.size} subscriber(s):`);
    this.#subscribers.forEach((handler, queue) => {
      handler({ queue, event });
    });
  }

  get subscriberCount() { return this.#subscribers.size; }
}

const orderExchange = new ObservableFanoutExchange('order.events');

console.log('\n  Subscribing three services to order.events:');
const unsubInventory = orderExchange.subscribe('inventory.queue',   ({ event }) =>
  console.log(`    [InventoryService]  reserve stock for order ${event.orderId}`)
);
orderExchange.subscribe('billing.queue',      ({ event }) =>
  console.log(`    [BillingService]    charge card for order ${event.orderId}`)
);
orderExchange.subscribe('notification.queue', ({ event }) =>
  console.log(`    [NotificationSvc]   email customer ${event.userId}`)
);

orderExchange.publish({ orderId: 'ord_1', userId: 'u_001', total: 99.99 });

// One service goes offline
unsubInventory();
console.log(`\n  After InventoryService unsubscribes (${orderExchange.subscriberCount} remain):`);
orderExchange.publish({ orderId: 'ord_2', userId: 'u_002', total: 49.99 });

console.log(`
  Interview angle:
    "Fanout exchange is the Observer pattern distributed across processes.
     The publisher doesn't hold references to subscribers — the broker does.
     This means you can add a new service (e.g., FraudDetection) by binding
     its queue to the exchange, zero changes to the publisher. Compare to
     in-process EventBus where you call bus.on() — same concept, different scope."
`);


// ═══════════════════════════════════════════════════════════════
// PATTERN 4 — Strategy
//
// Define a family of algorithms, encapsulate each one, make them
// interchangeable. The algorithm varies independently from the
// context that uses it.
//
// We saw this briefly in file 05 (RetryPolicy). Here we make the
// pattern explicit and show runtime strategy switching.
//
// When to use:
//   - Multiple variants of an algorithm (retry, sorting, pricing)
//   - You want to select the algorithm at runtime (based on config / env)
//   - You want to test algorithms independently
// ═══════════════════════════════════════════════════════════════

SEP('PATTERN 4 — Strategy');

SSEP('General example: SortStrategy');

class BubbleSortStrategy {
  sort(arr) {
    const a = [...arr];
    for (let i = 0; i < a.length; i++)
      for (let j = 0; j < a.length - i - 1; j++)
        if (a[j] > a[j + 1]) [a[j], a[j + 1]] = [a[j + 1], a[j]];
    return a;
  }
  get name() { return 'BubbleSort'; }
}

class QuickSortStrategy {
  sort(arr) {
    if (arr.length <= 1) return arr;
    const pivot = arr[Math.floor(arr.length / 2)];
    return [
      ...this.sort(arr.filter(x => x < pivot)),
      ...arr.filter(x => x === pivot),
      ...this.sort(arr.filter(x => x > pivot)),
    ];
  }
  get name() { return 'QuickSort'; }
}

class Sorter {
  #strategy;
  constructor(strategy) { this.#strategy = strategy; }

  setStrategy(strategy) { this.#strategy = strategy; }  // swap at runtime

  sort(data) {
    const result = this.#strategy.sort(data);
    console.log(`  [${this.#strategy.name}] [${data}] → [${result}]`);
    return result;
  }
}

const sorter = new Sorter(new BubbleSortStrategy());
sorter.sort([5, 3, 8, 1, 9, 2]);

sorter.setStrategy(new QuickSortStrategy());  // swap — context unchanged
sorter.sort([5, 3, 8, 1, 9, 2]);

SSEP('RabbitMQ: RetryStrategy');

// The MessageDispatcher uses a retry strategy.
// Strategy is chosen based on message priority / queue type.
// The dispatcher never changes when the strategy changes.

class RetryStrategy {
  shouldRetry(attempt) { throw new Error(`${this.constructor.name} must implement shouldRetry()`); }
  delayFor(attempt)    { throw new Error(`${this.constructor.name} must implement delayFor()`); }
  get name()           { return this.constructor.name; }
}

class NoRetryStrategy extends RetryStrategy {
  shouldRetry()  { return false; }
  delayFor()     { return 0; }
}

class LinearRetryStrategy extends RetryStrategy {
  #maxRetries; #delayMs;
  constructor(maxRetries = 3, delayMs = 100) {
    super();
    this.#maxRetries = maxRetries;
    this.#delayMs    = delayMs;
  }
  shouldRetry(attempt) { return attempt < this.#maxRetries; }
  delayFor()           { return this.#delayMs; }  // constant delay
}

class ExponentialRetryStrategy extends RetryStrategy {
  #maxRetries; #baseMs;
  constructor(maxRetries = 4, baseMs = 50) {
    super();
    this.#maxRetries = maxRetries;
    this.#baseMs     = baseMs;
  }
  shouldRetry(attempt) { return attempt < this.#maxRetries; }
  delayFor(attempt)    { return this.#baseMs * (2 ** attempt); }  // 50, 100, 200, 400...
}

// Context — uses whatever strategy is injected, never branches on strategy type
class MessageDispatcher {
  #strategy;
  #stats = { sent: 0, retried: 0, failed: 0 };

  constructor(strategy) { this.#strategy = strategy; }

  setStrategy(strategy) {
    console.log(`  [Dispatcher] strategy switched to ${strategy.name}`);
    this.#strategy = strategy;
  }

  async dispatch(message, processor) {
    let attempt = 0;
    while (true) {
      try {
        await processor(message);
        this.#stats.sent++;
        console.log(`  [Dispatcher:${this.#strategy.name}] ✓ sent "${message}" (attempt ${attempt + 1})`);
        return;
      } catch (err) {
        if (this.#strategy.shouldRetry(attempt)) {
          const wait = this.#strategy.delayFor(attempt);
          this.#stats.retried++;
          console.log(`  [Dispatcher:${this.#strategy.name}] retry ${attempt + 1} in ${wait}ms — ${err.message}`);
          await delay(wait);
          attempt++;
        } else {
          this.#stats.failed++;
          console.log(`  [Dispatcher:${this.#strategy.name}] ✗ gave up after ${attempt + 1} attempt(s) — ${err.message}`);
          return;
        }
      }
    }
  }

  get stats() { return { ...this.#stats }; }
}

// Simulated flaky processor — fails first 2 attempts
const makeFlaky = (failUntilAttempt) => {
  let calls = 0;
  return async (msg) => {
    calls++;
    if (calls <= failUntilAttempt) throw new Error('transient error');
  };
};

console.log('\n  Strategy 1 — NoRetry (critical path: fail fast):');
const dispatcher = new MessageDispatcher(new NoRetryStrategy());
await dispatcher.dispatch('payment.process', makeFlaky(1));

console.log('\n  Strategy 2 — LinearRetry (standard jobs):');
dispatcher.setStrategy(new LinearRetryStrategy(3, 20));
await dispatcher.dispatch('order.confirm', makeFlaky(2));

console.log('\n  Strategy 3 — ExponentialRetry (flaky external API):');
dispatcher.setStrategy(new ExponentialRetryStrategy(4, 10));
await dispatcher.dispatch('email.send', makeFlaky(2));

console.log(`\n  Final stats: ${JSON.stringify(dispatcher.stats)}`);

console.log(`
  Interview angle:
    "Strategy lets you vary the retry algorithm independently of the
     dispatcher. In production we use ExponentialRetry for external APIs
     (SES, Stripe) and NoRetry for synchronous payment paths where we'd
     rather fail fast and let the caller retry. Switching is one line —
     setStrategy() — zero changes to MessageDispatcher.
     This is the same class from file 05's composition, now named
     and explained as the pattern it actually is."
`);


// ═══════════════════════════════════════════════════════════════
// Full series summary
// ═══════════════════════════════════════════════════════════════

SEP('Complete Series Summary');
console.log(`
  ┌─────────────────────────────────────────────────────────────┐
  │  File  │  Concept              │  RabbitMQ anchor            │
  ├─────────────────────────────────────────────────────────────┤
  │  01    │  Classes/Encapsulation│  RabbitMQConnection class   │
  │  02    │  Inheritance          │  Exchange → Direct/Fanout/  │
  │        │                       │  Topic hierarchy            │
  │  03    │  Polymorphism         │  Publisher.send() works for │
  │        │                       │  any Exchange subtype       │
  │  04    │  Abstraction          │  MessageProcessor template  │
  │        │                       │  method hides pipeline      │
  │  05    │  Composition          │  Worker = RetryPolicy +     │
  │        │                       │  DLQHandler + Logger via DI │
  │  06    │  Prototype Chain      │  Exchange chain under class │
  │        │                       │  sugar                      │
  │  07    │  SOLID (5 principles) │  SRP/OCP/LSP/ISP/DIP all   │
  │        │                       │  demonstrated with examples │
  │  08    │  Design Patterns      │  Singleton (pool), Factory  │
  │        │                       │  (exchange), Observer       │
  │        │                       │  (fanout), Strategy (retry) │
  └─────────────────────────────────────────────────────────────┘

  How the patterns connect to SOLID (from file 07):
    Singleton  → enforces SRP (one class owns the connection)
    Factory    → enables OCP (add types without modifying factory callers)
    Observer   → enables OCP (add subscribers without touching publisher)
    Strategy   → enables OCP + DIP (swap algorithms via abstraction)

  The interview sequence when asked "how do you design X?":
    1. Identify responsibilities → SRP
    2. Find variation points → Strategy or Factory
    3. Find shared resources → Singleton or connection pool
    4. Find fan-out needs → Observer
    5. Wire it together → DIP (inject, don't create inside)
`);
