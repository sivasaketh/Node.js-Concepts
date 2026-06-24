/**
 * 07 - SOLID Principles
 *
 * Five design principles that make OOP code maintainable, extensible,
 * and testable. Each principle solves a specific category of rot.
 *
 *   S — Single Responsibility  one class, one reason to change
 *   O — Open / Closed          open for extension, closed for modification
 *   L — Liskov Substitution    subclasses must honour the parent's contract
 *   I — Interface Segregation  don't force clients to depend on unused methods
 *   D — Dependency Inversion   depend on abstractions, not concretions
 *
 * Structure of each section:
 *   BAD  — the violation (what you'd write without the principle)
 *   GOOD — the fix
 *   WHY  — why it matters for interviews
 *
 * All examples use RabbitMQ concepts from the previous files.
 */

'use strict';

const SEP  = (label) => console.log(`\n${'═'.repeat(60)}\n  ${label}\n${'═'.repeat(60)}`);
const SSEP = (label) => console.log(`\n${'─'.repeat(55)}\n  ${label}\n${'─'.repeat(55)}`);

// ═══════════════════════════════════════════════════════════════
// S — Single Responsibility Principle
//
// "A class should have ONE reason to change."
// If a class changes when the retry strategy changes AND when the
// log format changes AND when the email API changes — it has three
// reasons to change and should be three classes.
// ═══════════════════════════════════════════════════════════════

SEP('S — Single Responsibility Principle');

SSEP('BAD — OrderWorker does everything');

class OrderWorker_BAD {
  async process(msgBuffer) {
    // Reason 1 to change: parsing format changes (JSON → Protobuf)
    const payload = JSON.parse(msgBuffer.toString());

    // Reason 2 to change: validation rules change
    if (!payload.orderId || !payload.userId) throw new Error('Invalid payload');

    // Reason 3 to change: DB query changes
    console.log(`  [BAD] querying DB for order ${payload.orderId}`);

    // Reason 4 to change: email provider changes (SendGrid → SES)
    console.log(`  [BAD] sending confirmation email to user ${payload.userId}`);

    // Reason 5 to change: log format changes
    console.log(`  [BAD] writing audit log for ${payload.orderId}`);

    // Reason 6 to change: retry strategy changes
    console.log(`  [BAD] retry logic here too`);
  }
}
// Consequence: any small change in any concern requires touching this class,
// risking regressions in all the other concerns.

SSEP('GOOD — each class has one reason to change');

class MessageParser {
  parse(msgBuffer) { return JSON.parse(msgBuffer.toString()); }
}

class OrderValidator {
  validate(payload) {
    if (!payload.orderId) throw new Error('Missing orderId');
    if (!payload.userId)  throw new Error('Missing userId');
  }
}

class OrderRepository {
  async find(orderId) {
    console.log(`  [OrderRepository] querying DB for order ${orderId}`);
    return { orderId, status: 'confirmed' };
  }
}

class EmailNotifier {
  async send(userId, message) {
    console.log(`  [EmailNotifier] emailing user ${userId}: "${message}"`);
  }
}

class AuditLogger {
  log(event, payload) {
    console.log(`  [AuditLogger] event="${event}" orderId=${payload.orderId}`);
  }
}

// Orchestrator — its ONLY job is to wire the pieces together
class OrderWorker_GOOD {
  #parser; #validator; #repo; #notifier; #logger;

  constructor({ parser, validator, repo, notifier, logger }) {
    this.#parser    = parser;
    this.#validator = validator;
    this.#repo      = repo;
    this.#notifier  = notifier;
    this.#logger    = logger;
  }

  async process(msgBuffer) {
    const payload = this.#parser.parse(msgBuffer);
    this.#validator.validate(payload);
    const order = await this.#repo.find(payload.orderId);
    await this.#notifier.send(payload.userId, `Order ${order.orderId} confirmed`);
    this.#logger.log('order.processed', payload);
  }
}

// Demo
console.log('\n  BAD version:');
await new OrderWorker_BAD().process(
  Buffer.from(JSON.stringify({ orderId: 'ord_1', userId: 'u_1' }))
);

console.log('\n  GOOD version:');
const goodWorker = new OrderWorker_GOOD({
  parser:    new MessageParser(),
  validator: new OrderValidator(),
  repo:      new OrderRepository(),
  notifier:  new EmailNotifier(),
  logger:    new AuditLogger(),
});
await goodWorker.process(Buffer.from(JSON.stringify({ orderId: 'ord_2', userId: 'u_2' })));

console.log(`
  Interview angle:
    "Each class now has exactly one reason to change.
     Switching from SendGrid to SES only touches EmailNotifier.
     Changing JSON to Protobuf only touches MessageParser.
     Zero risk of breaking the retry logic when you change the email API."
`);


// ═══════════════════════════════════════════════════════════════
// O — Open / Closed Principle
//
// "Open for extension, closed for modification."
// You should be able to add new behaviour without editing existing code.
// Existing code = already tested, already in production = don't touch.
// ═══════════════════════════════════════════════════════════════

SEP('O — Open / Closed Principle');

SSEP('BAD — adding a new processor type requires modifying existing code');

class MessageRouter_BAD {
  route(msg) {
    // Every new message type = edit this switch = risk of regression
    switch (msg.type) {
      case 'email': console.log(`  [BAD] routing to email handler`); break;
      case 'image': console.log(`  [BAD] routing to image handler`); break;
      case 'report': console.log(`  [BAD] routing to report handler`); break;
      // Adding 'invoice' means editing this switch block ← violation
      default: throw new Error(`Unknown type: ${msg.type}`);
    }
  }
}

SSEP('GOOD — new processor registered without touching MessageRouter');

class MessageRouter_GOOD {
  #handlers = new Map();

  register(type, handler) {
    this.#handlers.set(type, handler);
    return this;   // fluent API for chaining
  }

  route(msg) {
    const handler = this.#handlers.get(msg.type);
    if (!handler) throw new Error(`No handler registered for type: ${msg.type}`);
    handler(msg);
  }
}

// Extending — zero modification to MessageRouter_GOOD
const router = new MessageRouter_GOOD()
  .register('email',   m => console.log(`  [Router] email   → sending to ${m.to}`))
  .register('image',   m => console.log(`  [Router] image   → resizing ${m.url}`))
  .register('report',  m => console.log(`  [Router] report  → generating ${m.reportType}`))
  .register('invoice', m => console.log(`  [Router] invoice → NEW type, zero changes to Router`));

console.log('\n  BAD:');
new MessageRouter_BAD().route({ type: 'email' });

console.log('\n  GOOD — all 4 types including new "invoice":');
router.route({ type: 'email',   to: 'alice@example.com' });
router.route({ type: 'image',   url: 's3://photo.jpg' });
router.route({ type: 'report',  reportType: 'sales' });
router.route({ type: 'invoice', invoiceId: 'inv_99' });  // new type, router unchanged

console.log(`
  Interview angle:
    "The handler map is open for extension — register() adds behaviour.
     MessageRouter itself is closed for modification — it never changes.
     Adding 'invoice' support didn't touch a single line of existing code."
`);


// ═══════════════════════════════════════════════════════════════
// L — Liskov Substitution Principle
//
// "Subclasses must be substitutable for their parent without
//  altering the correctness of the program."
//
// Simple test: if you replace a Parent with a Child anywhere in
// your code, nothing should break or behave unexpectedly.
// ═══════════════════════════════════════════════════════════════

SEP('L — Liskov Substitution Principle');

SSEP('BAD — ReadOnlyExchange breaks the Exchange contract');

class Exchange_L {
  constructor(name) { this.name = name; }
  async publish(msg, key) {
    console.log(`  [Exchange_L] publishing "${msg}" key="${key}"`);
  }
}

class ReadOnlyExchange_BAD extends Exchange_L {
  // Violation: narrows the contract — parent says publish() works,
  // child throws instead. Any code using Exchange_L as the type breaks.
  async publish() {
    throw new Error('This exchange is read-only — publish is not allowed');
  }
}

// Consumer that works with any Exchange_L
async function sendNotification(exchange, message) {
  await exchange.publish(message, 'info'); // expects this to always work
}

console.log('\n  BAD — ReadOnlyExchange breaks a caller expecting Exchange:');
try {
  await sendNotification(new ReadOnlyExchange_BAD('ro-exchange'), 'Hello');
} catch (e) {
  console.log(`  Caller broke: ${e.message}`);
}

SSEP('GOOD — subclasses honour the contract, use composition for different behaviour');

// All exchange subclasses honour publish() — they never throw for valid input.
// If you need "read only" behaviour, it's a different abstraction, not a subclass.

class DirectExchange_L extends Exchange_L {
  async publish(msg, key) {
    if (!key) throw new Error('key required');          // narrows input — acceptable
    console.log(`  [Direct] key="${key}" msg="${msg}"`);
  }
}

class FanoutExchange_L extends Exchange_L {
  async publish(msg) {                                  // ignores key — acceptable
    console.log(`  [Fanout] broadcast msg="${msg}"`);
  }
}

// Both are substitutable — sendNotification works with any of them
console.log('\n  GOOD — all subclasses are substitutable:');
const exchanges_L = [
  new Exchange_L('base'),
  new DirectExchange_L('logs'),
  new FanoutExchange_L('events'),
];
for (const ex of exchanges_L) {
  await sendNotification(ex, 'Hello');
}

console.log(`
  Interview angle:
    "LSP is violated when a subclass restricts the parent's contract —
     throwing where the parent wouldn't, or accepting a narrower input.
     The test: can I swap any subclass into code written against the
     parent type without changing a single line of that calling code?
     If not, the hierarchy is broken — often the fix is composition
     rather than inheritance."
`);


// ═══════════════════════════════════════════════════════════════
// I — Interface Segregation Principle
//
// "No client should be forced to depend on methods it does not use."
// Fat interfaces create unnecessary coupling — a consumer that only
// reads is forced to implement publish(), which makes no sense.
// ═══════════════════════════════════════════════════════════════

SEP('I — Interface Segregation Principle');

SSEP('BAD — fat broker interface forces consumers to implement publish()');

// In JS we simulate interfaces with base classes that throw on unimplemented methods
class MessageBroker_FAT {
  publish(msg, key)  { throw new Error('Not implemented'); }
  consume(queue, fn) { throw new Error('Not implemented'); }
  purgeQueue(queue)  { throw new Error('Not implemented'); }
  deleteQueue(queue) { throw new Error('Not implemented'); }
  getQueueInfo(q)    { throw new Error('Not implemented'); }
}

// A read-only analytics consumer — it only needs consume()
// but is forced to carry publish(), purgeQueue(), deleteQueue(), getQueueInfo()
class AnalyticsConsumer_BAD extends MessageBroker_FAT {
  consume(queue, fn) { console.log(`  [Analytics] consuming from ${queue}`); }
  // publish(), purgeQueue(), deleteQueue(), getQueueInfo() are dead weight
  // If MessageBroker_FAT changes any of those signatures, AnalyticsConsumer_BAD
  // is forced to update even though it never uses them.
}

SSEP('GOOD — small focused interfaces, clients depend only on what they use');

// Narrow interfaces — each client picks exactly what it needs
class IPublisher {
  publish(msg, key) { throw new Error(`${this.constructor.name} must implement publish()`); }
}

class IConsumer {
  consume(queue, fn) { throw new Error(`${this.constructor.name} must implement consume()`); }
}

class IQueueAdmin {
  purgeQueue(queue)  { throw new Error(`${this.constructor.name} must implement purgeQueue()`); }
  deleteQueue(queue) { throw new Error(`${this.constructor.name} must implement deleteQueue()`); }
}

// A client that only publishes — depends only on IPublisher
class EventPublisher extends IPublisher {
  publish(msg, key) {
    console.log(`  [EventPublisher] key="${key}" msg="${msg}"`);
  }
}

// A client that only consumes — depends only on IConsumer
class AnalyticsConsumer_GOOD extends IConsumer {
  consume(queue, fn) {
    console.log(`  [AnalyticsConsumer] listening on "${queue}"`);
  }
}

// A client that needs both — composes two interfaces
class FullBrokerClient extends IPublisher {
  #consumer;
  constructor() {
    super();
    this.#consumer = new AnalyticsConsumer_GOOD();
  }
  publish(msg, key) { console.log(`  [FullBroker] publishing key="${key}"`); }
  consume(queue, fn) { this.#consumer.consume(queue, fn); }
}

console.log('\n  GOOD — each client depends only on what it uses:');
const publisher = new EventPublisher();
publisher.publish('user.registered', 'events');

const analyticsConsumer = new AnalyticsConsumer_GOOD();
analyticsConsumer.consume('analytics.queue', () => {});

const fullClient = new FullBrokerClient();
fullClient.publish('order.placed', 'orders');
fullClient.consume('orders.queue', () => {});

console.log(`
  Interview angle:
    "AnalyticsConsumer only reads — making it implement publish() is
     nonsensical and means it recompiles (or re-tests) whenever the
     publish signature changes, even though it never calls it.
     Splitting into IPublisher and IConsumer means each client
     depends only on the methods it actually uses."
`);


// ═══════════════════════════════════════════════════════════════
// D — Dependency Inversion Principle
//
// "High-level modules should not depend on low-level modules.
//  Both should depend on abstractions."
//
// Concretely: don't create dependencies inside a class (new X(), require('y')).
// Inject them from outside. This makes classes testable and swappable.
// ═══════════════════════════════════════════════════════════════

SEP('D — Dependency Inversion Principle');

SSEP('BAD — NotificationService creates its own broker connection');

class NotificationService_BAD {
  constructor() {
    // Hardcoded concretion — tightly coupled to amqplib AND to 'amqp://localhost'
    // To test this class you MUST have a real RabbitMQ broker running.
    // To switch to Kafka you rewrite this class.
    // this.conn = await amqp.connect('amqp://localhost');  ← would run if amqplib present
    console.log('  [BAD] NotificationService creating its own amqp connection internally');
  }

  async sendNotification(userId, event) {
    // Uses this.conn directly — no way to inject a test double
    console.log(`  [BAD] publishing to hardcoded broker: userId=${userId} event=${event}`);
  }
}

SSEP('GOOD — NotificationService depends on an abstraction, injected from outside');

// The abstraction — what NotificationService needs, nothing more
class IEventPublisher {
  async publish(routingKey, payload) {
    throw new Error(`${this.constructor.name} must implement publish()`);
  }
}

// Production implementation — uses real RabbitMQ
class RabbitMQPublisher extends IEventPublisher {
  #exchangeName;
  constructor(exchangeName) {
    super();
    this.#exchangeName = exchangeName;
  }
  async publish(routingKey, payload) {
    // In real code: this.channel.publish(this.#exchangeName, routingKey, ...)
    console.log(`  [RabbitMQPublisher] exchange="${this.#exchangeName}" key="${routingKey}" payload=${JSON.stringify(payload)}`);
  }
}

// Test / stub implementation — no broker needed
class InMemoryPublisher extends IEventPublisher {
  #published = [];
  async publish(routingKey, payload) {
    this.#published.push({ routingKey, payload });
    console.log(`  [InMemoryPublisher] captured key="${routingKey}"`);
  }
  get published() { return [...this.#published]; }
}

// High-level module — depends on IEventPublisher abstraction only
class NotificationService_GOOD {
  #publisher;

  constructor(publisher) {  // abstraction injected — no 'new amqp.connect()' inside
    if (!(publisher instanceof IEventPublisher)) {
      throw new Error('NotificationService requires an IEventPublisher');
    }
    this.#publisher = publisher;
  }

  async sendWelcome(userId) {
    await this.#publisher.publish('user.welcome', { userId, ts: Date.now() });
    console.log(`  [NotificationService] welcome sent for ${userId}`);
  }

  async sendOrderConfirm(userId, orderId) {
    await this.#publisher.publish('order.confirmed', { userId, orderId });
    console.log(`  [NotificationService] order confirm sent for ${orderId}`);
  }
}

console.log('\n  BAD:');
new NotificationService_BAD();

console.log('\n  GOOD — production (RabbitMQ publisher injected):');
const prodService = new NotificationService_GOOD(new RabbitMQPublisher('notifications'));
await prodService.sendWelcome('u_001');
await prodService.sendOrderConfirm('u_001', 'ord_42');

console.log('\n  GOOD — test (InMemory publisher injected, no broker needed):');
const testPublisher = new InMemoryPublisher();
const testService   = new NotificationService_GOOD(testPublisher);
await testService.sendWelcome('u_test');
await testService.sendOrderConfirm('u_test', 'ord_test');
console.log(`  Messages captured in test: ${testPublisher.published.length}`);
console.log(`  Routes: ${testPublisher.published.map(p => p.routingKey).join(', ')}`);

console.log(`
  Interview angle:
    "NotificationService_BAD is impossible to unit-test without a live
     broker — it hardcodes 'new amqp.connect()'. With DIP, we inject
     an IEventPublisher. In production we inject RabbitMQPublisher.
     In tests we inject InMemoryPublisher — fast, deterministic,
     no broker. The high-level business logic never changes; only
     the injected concretion does."
`);

SEP('SOLID Summary');
console.log(`
  S — Single Responsibility
      OrderWorker_BAD had 6 reasons to change.
      Split into: MessageParser, OrderValidator, OrderRepository,
      EmailNotifier, AuditLogger — each with exactly one.

  O — Open / Closed
      MessageRouter_BAD's switch grew with every new message type.
      MessageRouter_GOOD's handler Map is extended via register() —
      existing code never touched.

  L — Liskov Substitution
      ReadOnlyExchange_BAD broke any caller expecting publish() to work.
      All real exchange subclasses honour the Exchange contract —
      Direct/Fanout/Topic can all substitute for Exchange anywhere.

  I — Interface Segregation
      MessageBroker_FAT forced AnalyticsConsumer to carry publish(),
      purgeQueue(), deleteQueue() it never uses.
      Split into IPublisher + IConsumer — each client depends only
      on the methods it actually calls.

  D — Dependency Inversion
      NotificationService_BAD hardcoded amqp.connect() — untestable.
      NotificationService_GOOD accepts IEventPublisher — swap
      RabbitMQPublisher for InMemoryPublisher in tests, zero code change.

  How they connect:
    SRP  makes classes small enough to inject (D) and extend (O).
    OCP  often uses polymorphism (from file 03) to avoid modification.
    LSP  is what makes polymorphism safe to rely on.
    ISP  keeps injected abstractions (D) lean — no dead methods.
    DIP  ties it together — depend on the small interfaces (I),
         not on the big concrete classes (violating S).
`);
