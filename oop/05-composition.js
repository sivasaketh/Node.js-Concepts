/**
 * 05 - Composition over Inheritance
 *
 * Composition = building objects by combining small, focused pieces
 * rather than by extending a parent class.
 *
 * The core question before reaching for inheritance:
 *   IS-A  → use inheritance  (Dog IS-A Animal — makes sense)
 *   HAS-A → use composition  (Worker HAS-A RetryPolicy — not "is a" retry policy)
 *
 * The inheritance trap (the Gorilla-Banana problem):
 *   You want a banana. You get the gorilla holding it and the whole jungle.
 *   When you extend a class you inherit everything — even things you don't need.
 *   Deep chains become fragile: changing the base class breaks all children.
 *
 * Two composition tools in JS:
 *   1. Object.assign / spread — mixin plain behaviour objects into a class
 *   2. Dependency injection  — pass collaborating objects into the constructor
 *
 * ─────────────────────────────────────────────────────────────────
 * GENERAL EXAMPLE FIRST — Robot abilities via mixins
 * Then: RabbitMQ — Worker composed of RetryPolicy + DLQHandler + Logger
 * ─────────────────────────────────────────────────────────────────
 */

'use strict';

const SEP = (label) => console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);

// ═══════════════════════════════════════════════════════════════
// PART 1 — General Example: Robot abilities via mixins
// ═══════════════════════════════════════════════════════════════

SEP('PART 1 — General Example: Robot abilities via mixins');

// The inheritance problem:
//
//   class FlyingRobot   extends Robot { fly() {} }
//   class SwimmingRobot extends Robot { swim() {} }
//
//   What about a robot that can BOTH fly AND swim?
//   JS has single inheritance — you can't extend two classes.
//   FlyingSwimmingRobot extends ??? — stuck.
//
// Composition solution: abilities are plain objects (mixins).
// Mix in exactly what you need.

const Flyable = {
  fly()  { console.log(`  ${this.name} is flying at ${this.speed}km/h`); },
  land() { console.log(`  ${this.name} has landed`); },
};

const Swimmable = {
  swim()  { console.log(`  ${this.name} is swimming at ${this.speed / 2}km/h`); },
  surface() { console.log(`  ${this.name} has surfaced`); },
};

const Shootable = {
  shoot(target) { console.log(`  ${this.name} fires at ${target}`); },
};

// compose() — merges abilities onto a class prototype cleanly
function compose(BaseClass, ...mixins) {
  mixins.forEach(mixin => Object.assign(BaseClass.prototype, mixin));
  return BaseClass;
}

class Robot {
  constructor(name, speed) {
    this.name  = name;
    this.speed = speed;
  }
  describe() { console.log(`  Robot: ${this.name}  speed: ${this.speed}km/h`); }
}

// AerialDrone: can fly and shoot — no swimming needed
class AerialDrone extends Robot {}
compose(AerialDrone, Flyable, Shootable);

// AquaBot: can swim only
class AquaBot extends Robot {}
compose(AquaBot, Swimmable);

// MultiBot: can do everything — just mix all three in
class MultiBot extends Robot {}
compose(MultiBot, Flyable, Swimmable, Shootable);

console.log('\n  AerialDrone:');
const drone = new AerialDrone('Eagle-1', 200);
drone.describe();
drone.fly();
drone.shoot('Target-A');
// drone.swim() — doesn't exist, not mixed in ✓

console.log('\n  AquaBot:');
const aqua = new AquaBot('Shark-1', 60);
aqua.describe();
aqua.swim();

console.log('\n  MultiBot:');
const multi = new MultiBot('Atlas-1', 150);
multi.fly();
multi.swim();
multi.shoot('Target-B');
multi.land();


// ═══════════════════════════════════════════════════════════════
// PART 2 — RabbitMQ: Worker via dependency injection
//
// The inheritance trap in this context:
//
//   class Worker extends MessageProcessor { }           ← ok so far
//   class RetryableWorker extends Worker { }            ← inherits everything
//   class LoggingRetryableWorker extends RetryableWorker { } ← too deep
//   class MeteredLoggingRetryableWorker extends ... { } ← now you can't change
//                                                          RetryPolicy without
//                                                          touching the whole chain
//
// The composition approach:
//   Worker HAS-A RetryPolicy  (not "is a" retry policy)
//   Worker HAS-A DLQHandler   (not "is a" dead letter handler)
//   Worker HAS-A Logger       (not "is a" logger)
//   Worker HAS-A MetricsCollector
//
//   Each piece is independent, testable, and swappable.
//   Swap ExponentialRetry for LinearRetry without touching Worker.
//   Swap ConsoleLogger for RemoteLogger without touching Worker.
// ═══════════════════════════════════════════════════════════════

SEP('PART 2 — RabbitMQ: Worker via dependency injection');

// ── Piece 1: RetryPolicy ───────────────────────────────────────
// Encapsulates ONLY the retry decision and backoff calculation.

class RetryPolicy {
  #maxRetries;
  #baseDelayMs;

  constructor({ maxRetries = 3, baseDelayMs = 100 } = {}) {
    this.#maxRetries  = maxRetries;
    this.#baseDelayMs = baseDelayMs;
  }

  shouldRetry(attempt) {
    return attempt < this.#maxRetries;
  }

  // Exponential backoff: 100ms, 200ms, 400ms...
  delayFor(attempt) {
    return this.#baseDelayMs * (2 ** attempt);
  }

  get maxRetries() { return this.#maxRetries; }
}

class NoRetryPolicy {
  shouldRetry()  { return false; }
  delayFor()     { return 0; }
  get maxRetries() { return 0; }
}

// ── Piece 2: DLQHandler ───────────────────────────────────────
// Encapsulates ONLY what happens when a message is permanently failed.

class DLQHandler {
  #deadLettered = [];

  handle(payload, err) {
    const record = { payload, reason: err.message, ts: new Date().toISOString() };
    this.#deadLettered.push(record);
    console.log(`  [DLQHandler] ☠  dead-lettered: ${JSON.stringify(payload)} — ${err.message}`);
  }

  get count()   { return this.#deadLettered.length; }
  get records() { return [...this.#deadLettered]; }
}

class AlertingDLQHandler extends DLQHandler {
  handle(payload, err) {
    super.handle(payload, err);
    // In production: POST to PagerDuty / Slack / etc.
    console.log(`  [AlertingDLQHandler] 🚨 alert sent for: ${err.message}`);
  }
}

// ── Piece 3: Logger ────────────────────────────────────────────
// Encapsulates ONLY logging. Fully swappable.

class ConsoleLogger {
  info(msg)  { console.log(`  [LOG:info]  ${msg}`); }
  warn(msg)  { console.log(`  [LOG:warn]  ${msg}`); }
  error(msg) { console.log(`  [LOG:error] ${msg}`); }
}

class SilentLogger {
  info()  {}
  warn()  {}
  error() {}
}

// ── Piece 4: MetricsCollector ──────────────────────────────────
// Encapsulates ONLY counters. No processing logic.

class MetricsCollector {
  #counters = { processed: 0, failed: 0, retried: 0, deadLettered: 0 };

  increment(key) { this.#counters[key] = (this.#counters[key] ?? 0) + 1; }

  summary() {
    return Object.entries(this.#counters)
      .map(([k, v]) => `${k}=${v}`)
      .join('  ');
  }
}

// ── The Worker — composes all pieces via constructor injection ──

class Worker {
  // Each collaborator is injected — not inherited, not created internally.
  // This means they're swappable, mockable, and testable independently.
  #processor;
  #retryPolicy;
  #dlqHandler;
  #logger;
  #metrics;

  constructor(processor, { retryPolicy, dlqHandler, logger, metrics } = {}) {
    this.#processor   = processor;
    this.#retryPolicy = retryPolicy  ?? new RetryPolicy();
    this.#dlqHandler  = dlqHandler   ?? new DLQHandler();
    this.#logger      = logger       ?? new ConsoleLogger();
    this.#metrics     = metrics      ?? new MetricsCollector();
  }

  async process(msg) {
    const payload = JSON.parse(msg.toString());
    let attempt   = 0;

    while (true) {
      try {
        await this.#processor(payload);             // the actual business logic
        this.#metrics.increment('processed');
        this.#logger.info(`processed: ${JSON.stringify(payload)}`);
        return;
      } catch (err) {
        if (this.#retryPolicy.shouldRetry(attempt)) {
          this.#metrics.increment('retried');
          const delay = this.#retryPolicy.delayFor(attempt);
          this.#logger.warn(`attempt ${attempt + 1} failed — retrying in ${delay}ms: ${err.message}`);
          await new Promise(r => setTimeout(r, delay));
          attempt++;
        } else {
          this.#metrics.increment('deadLettered');
          this.#dlqHandler.handle(payload, err);
          this.#logger.error(`dead-lettered after ${attempt + 1} attempt(s): ${err.message}`);
          return;
        }
      }
    }
  }

  get metrics() { return this.#metrics; }
}

// ── Demo ───────────────────────────────────────────────────────

function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

(async () => {

  // ── Setup: two processor functions (plain functions, not classes)
  let emailAttempts = 0;
  const emailProcessor = async (payload) => {
    emailAttempts++;
    if (emailAttempts < 3) throw new Error('SMTP timeout');
    console.log(`  [emailProcessor] sent to ${payload.to}`);
  };

  const imageProcessor = async (payload) => {
    if (!['jpg', 'png', 'webp'].includes(payload.format)) {
      throw new Error(`Unsupported format: ${payload.format}`);
    }
    console.log(`  [imageProcessor] resized ${payload.url} → ${payload.format}`);
  };

  // ── Worker 1: standard retry + alerting DLQ + console logger
  console.log('\n  ── Worker 1: Email (retries up to 3, alerting DLQ) ──');
  const metrics1 = new MetricsCollector();
  const emailWorker = new Worker(emailProcessor, {
    retryPolicy: new RetryPolicy({ maxRetries: 3, baseDelayMs: 20 }),
    dlqHandler:  new AlertingDLQHandler(),
    logger:      new ConsoleLogger(),
    metrics:     metrics1,
  });

  const emails = [
    Buffer.from(JSON.stringify({ to: 'alice@example.com', subject: 'Hi' })),
    Buffer.from(JSON.stringify({ to: 'bob@example.com',   subject: 'Hey' })),
  ];
  for (const msg of emails) await emailWorker.process(msg);
  console.log(`\n  Email metrics: ${metrics1.summary()}`);

  // ── Worker 2: no retries + silent logger (e.g., low-priority jobs)
  console.log('\n  ── Worker 2: Image (no retry, silent logger) ──');
  const metrics2   = new MetricsCollector();
  const imageWorker = new Worker(imageProcessor, {
    retryPolicy: new NoRetryPolicy(),
    dlqHandler:  new DLQHandler(),
    logger:      new SilentLogger(),      // silent — swap without touching Worker
    metrics:     metrics2,
  });

  const images = [
    Buffer.from(JSON.stringify({ url: 's3://img.jpg', format: 'webp' })),
    Buffer.from(JSON.stringify({ url: 's3://doc.pdf', format: 'bmp'  })), // will fail
  ];
  for (const msg of images) await imageWorker.process(msg);
  console.log(`  Image metrics:  ${metrics2.summary()}`);

  SEP('Key Takeaways');
  console.log(`
  1. HAS-A not IS-A:
     Worker HAS-A RetryPolicy. It is not "a kind of retry policy".
     When the answer is HAS-A, composition is the right tool.

  2. Each piece does exactly one thing:
     RetryPolicy  — should I retry? how long to wait?
     DLQHandler   — what to do when retries are exhausted?
     Logger       — how to log?
     MetricsCollector — how to count?
     Worker       — orchestrates them. Owns none of their logic.

  3. Swappability without changing Worker:
     AlertingDLQHandler → DLQHandler: swap without touching Worker.
     SilentLogger → ConsoleLogger: same.
     NoRetryPolicy → ExponentialRetry: same.
     This is the Open/Closed Principle (preview of file 07).

  4. Mixins (Part 1) vs dependency injection (Part 2):
     Mixins add behaviour to a class at definition time (static).
     Injection provides collaborators at construction time (dynamic).
     Use mixins for stateless abilities; injection for stateful services.

  5. Testability: each piece can be unit-tested in isolation.
     In a test, pass a SilentLogger and a NoRetryPolicy to keep
     tests fast and noise-free — without changing Worker at all.

  Interview angle:
    "In the first version, Worker extended MessageProcessor which had
     retry and logging baked in — changing the retry strategy meant
     touching the base class and risking regressions in every subclass.
     Composition makes each concern independently replaceable.
     I reach for inheritance only when the IS-A test is unambiguous."
  `);
})();
