/**
 * 03 - Polymorphism
 *
 * Polymorphism = "many forms". The same method name behaves differently
 * depending on which object it's called on. The caller doesn't need to
 * know the concrete type — it just calls the method.
 *
 * Two forms in JS:
 *   Runtime polymorphism  — method override in subclasses (what we use here)
 *   Duck typing           — JS-specific: if it has the method, it works,
 *                           regardless of the class hierarchy
 *
 * The power: you can write code that works against a base type (Exchange),
 * and it automatically works for every subclass — present and future.
 * Adding a new exchange type requires zero changes to the calling code.
 *
 * ─────────────────────────────────────────────────────────────────
 * GENERAL EXAMPLE FIRST — Shape hierarchy
 * Then: RabbitMQ — Publisher that works with any Exchange type
 * ─────────────────────────────────────────────────────────────────
 */

'use strict';

const SEP = (label) => console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);

// ═══════════════════════════════════════════════════════════════
// PART 1 — General Example: Shape hierarchy
// ═══════════════════════════════════════════════════════════════

SEP('PART 1 — General Example: Shape.area()');

class Shape {
  constructor(name) { this.name = name; }

  area()      { throw new Error(`${this.constructor.name} must implement area()`); }
  perimeter() { throw new Error(`${this.constructor.name} must implement perimeter()`); }

  describe() {
    // This method is written once in the base class.
    // It calls area() and perimeter() — but WHICH area() runs is decided
    // at runtime based on the actual object. This is polymorphism.
    console.log(`  ${this.name.padEnd(12)} area=${this.area().toFixed(2).padStart(7)}  perimeter=${this.perimeter().toFixed(2).padStart(7)}`);
  }
}

class Circle extends Shape {
  constructor(radius) { super('Circle'); this.radius = radius; }
  area()      { return Math.PI * this.radius ** 2; }
  perimeter() { return 2 * Math.PI * this.radius; }
}

class Rectangle extends Shape {
  constructor(w, h) { super('Rectangle'); this.w = w; this.h = h; }
  area()      { return this.w * this.h; }
  perimeter() { return 2 * (this.w + this.h); }
}

class Triangle extends Shape {
  constructor(a, b, c) {
    super('Triangle');
    this.a = a; this.b = b; this.c = c;
  }
  area() {
    const s = (this.a + this.b + this.c) / 2;
    return Math.sqrt(s * (s - this.a) * (s - this.b) * (s - this.c));
  }
  perimeter() { return this.a + this.b + this.c; }
}

// This function knows NOTHING about Circle, Rectangle, or Triangle.
// It works for any Shape — past, present, and future subclasses.
function printSheetSummary(shapes) {
  console.log('\n  Shape summary:');
  shapes.forEach(s => s.describe());  // polymorphic call — runtime picks the right area()

  const total = shapes.reduce((sum, s) => sum + s.area(), 0);
  console.log(`\n  Total area: ${total.toFixed(2)}`);
}

const shapes = [
  new Circle(5),
  new Rectangle(4, 6),
  new Triangle(3, 4, 5),
];

printSheetSummary(shapes);

// Duck typing — JS doesn't care about the class hierarchy,
// only that the method exists
const customShape = {
  name: 'Hexagon',
  area:      () => 93.53,
  perimeter: () => 36,
  describe() { console.log(`  ${this.name.padEnd(12)} area=${this.area().toFixed(2).padStart(7)}  perimeter=${this.perimeter().toFixed(2).padStart(7)}`); }
};
shapes.push(customShape);
console.log('\n  After adding a plain object (duck typing):');
printSheetSummary(shapes);


// ═══════════════════════════════════════════════════════════════
// PART 2 — RabbitMQ: polymorphic Publisher
//
// In files 02, each Exchange subclass has its own publish() logic.
// Now we write a Publisher class that accepts ANY Exchange type
// and calls publish() — without an if/switch on exchange type.
//
// Procedural equivalent (what you'd write without polymorphism):
//
//   if (exchange.type === 'direct')  publishDirect(exchange, msg, key);
//   else if (exchange.type === 'fanout') publishFanout(exchange, msg);
//   else if (exchange.type === 'topic')  publishTopic(exchange, msg, key);
//
// Every new exchange type means editing this block.
// With polymorphism: Publisher calls exchange.publish() and is done.
// A new exchange type is added with zero changes to Publisher.
// ═══════════════════════════════════════════════════════════════

SEP('PART 2 — RabbitMQ: polymorphic Publisher');

// ── Minimal Exchange hierarchy (self-contained, no broker needed) ──

class Exchange {
  constructor(name, type) {
    this.name = name;
    this.type = type;
  }

  async declare() {
    console.log(`  [${this.constructor.name}] declared — name="${this.name}" type="${this.type}"`);
  }

  // Subclasses override this — the polymorphic method
  async publish(message, routingKey) {
    throw new Error(`${this.constructor.name} must implement publish()`);
  }
}

class DirectExchange extends Exchange {
  constructor(name) { super(name, 'direct'); }

  async publish(message, routingKey) {
    if (!routingKey) throw new Error('DirectExchange: routingKey required');
    console.log(`  [Direct]  → key="${routingKey}"  msg="${message}"`);
  }
}

class FanoutExchange extends Exchange {
  constructor(name) { super(name, 'fanout'); }

  async publish(message, routingKey) {
    // routingKey accepted but intentionally ignored — fanout broadcasts
    console.log(`  [Fanout]  → broadcast  msg="${message}"  (routingKey ignored)`);
  }
}

class TopicExchange extends Exchange {
  constructor(name) { super(name, 'topic'); }

  async publish(message, routingKey) {
    if (!routingKey) throw new Error('TopicExchange: routingKey required');
    const parts = routingKey.split('.');
    console.log(`  [Topic]   → key="${routingKey}"  (${parts.length} segment${parts.length > 1 ? 's' : ''})  msg="${message}"`);
  }
}

// ── HeadersExchange — NEW type added with zero changes to Publisher ──
// This is the payoff: Publisher doesn't need to know this exists.

class HeadersExchange extends Exchange {
  constructor(name) { super(name, 'headers'); }

  async publish(message, routingKey, headers = {}) {
    console.log(`  [Headers] → headers=${JSON.stringify(headers)}  msg="${message}"`);
  }
}

// ── Publisher — works with ANY Exchange, knows nothing about subtypes ──

class Publisher {
  #exchange;

  constructor(exchange) {
    // Type guard at boundary — only check the interface, not the subtype
    if (typeof exchange.publish !== 'function') {
      throw new Error('Publisher requires an object with a publish() method');
    }
    this.#exchange = exchange;
  }

  async send(message, routingKey) {
    // This single line handles Direct, Fanout, Topic, Headers — and any future type.
    // No if/switch. No exchange.type checks. Pure polymorphism.
    await this.#exchange.publish(message, routingKey);
  }

  async sendBatch(messages) {
    console.log(`\n  [Publisher] sending batch of ${messages.length} messages via ${this.#exchange.constructor.name}:`);
    for (const { message, routingKey } of messages) {
      await this.send(message, routingKey);
    }
  }
}

// ── Demo ───────────────────────────────────────────────────────

(async () => {
  const exchanges = [
    new DirectExchange('logs_direct'),
    new FanoutExchange('user_events'),
    new TopicExchange('app_events'),
    new HeadersExchange('content_router'),  // new type — Publisher handles it automatically
  ];

  // Declare all exchanges — same call, polymorphic behaviour
  console.log('\n  Declaring all exchanges:');
  for (const ex of exchanges) {
    await ex.declare();
  }

  // Batch of messages per exchange type
  const batches = [
    {
      exchange: new DirectExchange('logs_direct'),
      messages: [
        { message: 'DB timeout',       routingKey: 'error' },
        { message: 'Server started',   routingKey: 'info'  },
      ],
    },
    {
      exchange: new FanoutExchange('user_events'),
      messages: [
        { message: 'user.registered',  routingKey: '' },
        { message: 'order.placed',     routingKey: '' },
      ],
    },
    {
      exchange: new TopicExchange('app_events'),
      messages: [
        { message: 'payment ok',       routingKey: 'payment.success'      },
        { message: 'order shipped',    routingKey: 'order.india.shipped'  },
      ],
    },
    {
      exchange: new HeadersExchange('content_router'),
      messages: [
        { message: 'PDF report',       routingKey: '' },
      ],
    },
  ];

  // Publisher doesn't care which exchange type it's given —
  // same code path for all four.
  for (const { exchange, messages } of batches) {
    const publisher = new Publisher(exchange);
    await publisher.sendBatch(messages);
  }

  SEP('Key Takeaways');
  console.log(`
  1. Polymorphism = one interface (publish), many implementations.
     Publisher.send() calls exchange.publish() — runtime picks the right one.

  2. No if/switch on exchange type anywhere in Publisher.
     Adding HeadersExchange required zero changes to Publisher — this is
     the Open/Closed Principle (preview of SOLID file 07).

  3. The "enforced override" pattern (throw in base class) makes
     polymorphism safe — you can't forget to implement publish().

  4. Duck typing: Publisher only checks that publish() exists, not
     that the object extends Exchange. In JS this is often enough.

  5. Batch processing (sendBatch) works identically across all types —
     the loop doesn't branch on type, it just calls send().

  Interview angle:
    "Without polymorphism, adding a new exchange type means finding
     every if/switch in the codebase and adding a branch. With
     polymorphism, you add one class. The calling code is frozen —
     it never needs to change as the system grows."
  `);
})();
