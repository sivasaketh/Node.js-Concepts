/**
 * 04 - Abstraction
 *
 * Abstraction = hiding HOW something works, exposing only WHAT it does.
 * Callers interact with a simple interface; the complexity lives inside.
 *
 * The main tool: the Template Method Pattern.
 *   The base class defines the ALGORITHM SKELETON (the what & order).
 *   Subclasses fill in the STEPS (the how).
 *   Callers only ever call the top-level method — never the steps.
 *
 * Abstraction vs the concepts already covered:
 *   Encapsulation (01) — hides STATE        (#private fields)
 *   Polymorphism  (03) — same call, different runtime behaviour
 *   Abstraction   (04) — hides COMPLEXITY   (the caller sees process(),
 *                         not validate → execute → retry → log)
 *
 * JS has no 'abstract' keyword. Two patterns to enforce it:
 *   1. throw in base method  (runtime enforcement)
 *   2. JSDoc @abstract       (convention, caught by IDEs / TS)
 *
 * ─────────────────────────────────────────────────────────────────
 * GENERAL EXAMPLE FIRST — Report generator (Template Method)
 * Then: RabbitMQ — abstract MessageProcessor + concrete subclasses
 * ─────────────────────────────────────────────────────────────────
 */

'use strict';

const SEP = (label) => console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);

// ═══════════════════════════════════════════════════════════════
// PART 1 — General Example: Report generator
// ═══════════════════════════════════════════════════════════════

SEP('PART 1 — General Example: Report generator');

class Report {
  // Template method — the fixed algorithm skeleton.
  // Callers call this and only this. The steps are hidden.
  generate(data) {
    const lines = [];
    lines.push(this.#renderHeader());         // fixed step
    lines.push(this.renderBody(data));        // abstract — subclass fills this
    lines.push(this.#renderFooter());         // fixed step
    return lines.join('\n');
  }

  // Private — callers never know these exist
  #renderHeader() { return `[${this.constructor.name}] ── START ──`; }
  #renderFooter() { return `[${this.constructor.name}] ── END ──\n`; }

  // Abstract step — subclasses MUST implement
  renderBody(data) {
    throw new Error(`${this.constructor.name} must implement renderBody()`);
  }
}

class CSVReport extends Report {
  renderBody(data) {
    const headers = Object.keys(data[0]).join(',');
    const rows    = data.map(row => Object.values(row).join(','));
    return [headers, ...rows].join('\n');
  }
}

class HTMLReport extends Report {
  renderBody(data) {
    const headers = Object.keys(data[0]).map(h => `<th>${h}</th>`).join('');
    const rows    = data.map(row =>
      `<tr>${Object.values(row).map(v => `<td>${v}</td>`).join('')}</tr>`
    );
    return `<table>\n  <tr>${headers}</tr>\n${rows.join('\n')}\n</table>`;
  }
}

const salesData = [
  { product: 'Widget A', units: 120, revenue: 2400 },
  { product: 'Widget B', units: 85,  revenue: 1700 },
];

// Caller only calls generate() — never knows about renderBody, header, footer
console.log('\n  CSV:');
console.log(new CSVReport().generate(salesData));

console.log('  HTML:');
console.log(new HTMLReport().generate(salesData));


// ═══════════════════════════════════════════════════════════════
// PART 2 — RabbitMQ: abstract MessageProcessor
//
// Problem with procedural approach (rabbitmq/02-work-queues.js):
//   - The consume callback has everything mixed together:
//     parsing, validation, business logic, ack/nack, error handling
//   - Adding a new job type means copy-pasting the whole structure
//   - Retry logic (from 06-dead-letter-queue.js) is repeated per job
//
// Solution: MessageProcessor base class owns the pipeline skeleton.
//   Subclasses only implement validate() and execute() — the
//   business-specific parts. Retry, ack/nack, logging are abstracted away.
//
// Pipeline (the template method):
//   process(msg)
//     ├── parse(msg)          ← fixed, in base class
//     ├── validate(payload)   ← abstract, subclass fills in
//     ├── execute(payload)    ← abstract, subclass fills in
//     ├── onSuccess()         ← hook with default, subclass can override
//     └── onError()           ← hook with default, subclass can override
// ═══════════════════════════════════════════════════════════════

SEP('PART 2 — RabbitMQ: abstract MessageProcessor');

// ── Mock channel ───────────────────────────────────────────────
function makeMockMsg(payload) {
  return {
    content:    Buffer.from(JSON.stringify(payload)),
    properties: { headers: {} },
    _acked:     false,
    _nacked:    false,
  };
}
const mockChannel = {
  ack:  (msg)        => { msg._acked  = true; },
  nack: (msg, _, r)  => { msg._nacked = true; msg._requeue = r; },
};
// ───────────────────────────────────────────────────────────────

// ── Abstract base class ────────────────────────────────────────

class MessageProcessor {
  #maxRetries;

  constructor(maxRetries = 3) {
    this.#maxRetries = maxRetries;

    // Prevent instantiating the abstract class directly
    if (new.target === MessageProcessor) {
      throw new Error('MessageProcessor is abstract — instantiate a subclass');
    }
  }

  // ── Template method — THE public API. Callers call this and only this.
  async process(msg, channel) {
    let payload;
    try {
      payload = this.#parse(msg);                  // fixed step — always runs
      await this.validate(payload);                // abstract — subclass defines rules
      await this.execute(payload);                 // abstract — subclass defines work
      channel.ack(msg);
      this.onSuccess(payload);                     // hook — has a default
    } catch (err) {
      const retries = this.#retryCount(msg);
      if (retries < this.#maxRetries) {
        channel.nack(msg, false, true);            // requeue for retry
        console.log(`  [${this.name}] retry ${retries + 1}/${this.#maxRetries}: ${err.message}`);
      } else {
        channel.nack(msg, false, false);           // dead-letter — no more retries
        this.onError(err, payload);                // hook — has a default
      }
    }
  }

  // Abstract steps — subclasses must implement these
  async validate(payload) {
    throw new Error(`${this.constructor.name} must implement validate()`);
  }

  async execute(payload) {
    throw new Error(`${this.constructor.name} must implement execute()`);
  }

  // Hooks — subclasses MAY override these (but don't have to)
  onSuccess(payload) {
    console.log(`  [${this.name}] ✓ processed: ${JSON.stringify(payload)}`);
  }

  onError(err, payload) {
    console.log(`  [${this.name}] ✗ dead-lettered: ${err.message}`);
  }

  // Convenience — subclasses can use this.name in logs
  get name() { return this.constructor.name; }

  // Private helpers — completely hidden from subclasses and callers
  #parse(msg) {
    return JSON.parse(msg.content.toString());
  }

  #retryCount(msg) {
    const xDeath = msg.properties.headers?.['x-death'] ?? [];
    return xDeath.reduce((sum, d) => sum + (d.count ?? 0), 0);
  }
}

// ── Concrete processor: Email ──────────────────────────────────

class EmailProcessor extends MessageProcessor {
  async validate(payload) {
    if (!payload.to)      throw new Error('Missing recipient email');
    if (!payload.subject) throw new Error('Missing subject');
    if (!payload.body)    throw new Error('Missing body');
  }

  async execute(payload) {
    // In production: call an email API (SendGrid, SES, etc.)
    console.log(`  [EmailProcessor] sending email to ${payload.to}: "${payload.subject}"`);
    await delay(50);
  }

  // Override the success hook — email needs a specific audit log format
  onSuccess(payload) {
    console.log(`  [EmailProcessor] ✓ email delivered to ${payload.to}`);
  }
}

// ── Concrete processor: Image ──────────────────────────────────

class ImageProcessor extends MessageProcessor {
  #allowedFormats = ['jpg', 'png', 'webp'];

  async validate(payload) {
    if (!payload.url)    throw new Error('Missing image URL');
    if (!payload.format) throw new Error('Missing target format');
    if (!this.#allowedFormats.includes(payload.format)) {
      throw new Error(`Unsupported format: ${payload.format}. Use: ${this.#allowedFormats.join(', ')}`);
    }
  }

  async execute(payload) {
    console.log(`  [ImageProcessor] resizing ${payload.url} → ${payload.format}`);
    await delay(80);
  }
}

// ── Concrete processor: Report ─────────────────────────────────

class ReportProcessor extends MessageProcessor {
  async validate(payload) {
    if (!payload.reportType) throw new Error('Missing reportType');
    if (!payload.dateRange)  throw new Error('Missing dateRange');
  }

  async execute(payload) {
    console.log(`  [ReportProcessor] generating ${payload.reportType} report (${payload.dateRange})`);
    await delay(120);
  }
}

// ── WorkerConsumer — accepts ANY MessageProcessor ──────────────
// Like Publisher in file 03, this knows nothing about the concrete type.

class WorkerConsumer {
  #processor;

  constructor(processor) {
    if (!(processor instanceof MessageProcessor)) {
      throw new Error('WorkerConsumer requires a MessageProcessor instance');
    }
    this.#processor = processor;
  }

  async consume(messages, channel) {
    console.log(`\n  [WorkerConsumer] processing ${messages.length} message(s) via ${this.#processor.name}:`);
    for (const msg of messages) {
      await this.#processor.process(msg, channel);
    }
  }
}

// ── Demo ───────────────────────────────────────────────────────

function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

(async () => {

  // Guard: cannot instantiate abstract class directly
  console.log('\n  Guard — instantiating abstract class:');
  try {
    new MessageProcessor();
  } catch (e) {
    console.log(`  Blocked (correct): ${e.message}`);
  }

  // Email processor
  const emailWorker = new WorkerConsumer(new EmailProcessor());
  await emailWorker.consume([
    makeMockMsg({ to: 'alice@example.com', subject: 'Welcome!', body: 'Hello Alice' }),
    makeMockMsg({ to: '',                  subject: 'Oops',     body: 'bad msg'    }), // missing `to`
    makeMockMsg({ to: 'bob@example.com',   subject: 'Invoice',  body: 'See attach' }),
  ], mockChannel);

  // Image processor
  const imageWorker = new WorkerConsumer(new ImageProcessor());
  await imageWorker.consume([
    makeMockMsg({ url: 's3://bucket/photo.jpg', format: 'webp' }),
    makeMockMsg({ url: 's3://bucket/doc.pdf',   format: 'bmp'  }), // unsupported format
  ], mockChannel);

  // Report processor
  const reportWorker = new WorkerConsumer(new ReportProcessor());
  await reportWorker.consume([
    makeMockMsg({ reportType: 'sales',   dateRange: 'Q1-2026' }),
    makeMockMsg({ reportType: 'revenue', dateRange: 'Q2-2026' }),
  ], mockChannel);

  SEP('Key Takeaways');
  console.log(`
  1. Template Method Pattern: process() is the public API.
     validate() and execute() are abstract steps — callers never call them.
     The pipeline order (parse → validate → execute → ack/nack) is fixed
     in the base class and cannot be accidentally broken by a subclass.

  2. Abstraction vs Encapsulation:
     Encapsulation (file 01) hides STATE — #retryCount, #parse are private.
     Abstraction   (file 04) hides COMPLEXITY — callers see process(msg),
     not the retry logic, ack/nack decisions, or error handling pipeline.

  3. Hooks (onSuccess, onError) have defaults but CAN be overridden.
     EmailProcessor overrides onSuccess for its audit log format.
     ReportProcessor uses the default — it doesn't need to override.

  4. new.target guard prevents the abstract class from being instantiated
     directly — the JS equivalent of an abstract class declaration.

  5. WorkerConsumer is unchanged for all three processor types —
     abstraction + polymorphism working together.

  Interview angle:
    "The consumer callback in a work queue tends to grow into an
     unmaintainable blob — parsing, validation, business logic, retries,
     and ack/nack all mixed together. MessageProcessor separates the
     invariant pipeline (owned by the base class) from the variant
     business logic (owned by each subclass). Adding a new job type
     means writing one class, not touching the consumer."
  `);
})();
