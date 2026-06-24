/**
 * 06 - Prototype Chain
 *
 * JavaScript's OOP is prototype-based, not class-based.
 * The 'class' keyword introduced in ES6 is pure syntactic sugar —
 * under the hood, JS still uses prototype chains for everything.
 *
 * Understanding this is what separates JS seniors from juniors in interviews.
 *
 * Core mental model:
 *   Every object has an internal [[Prototype]] link (accessible via __proto__
 *   or Object.getPrototypeOf). When you access a property that doesn't exist
 *   on the object itself, JS walks up the chain until it finds it or hits null.
 *
 *   instance → ClassName.prototype → ParentClass.prototype → Object.prototype → null
 *
 * Why it matters:
 *   - Methods live on the prototype, NOT copied to each instance (memory efficient)
 *   - 'extends' just sets up the prototype chain
 *   - 'super()' is a prototype chain walk
 *   - Understanding this lets you debug unexpected behaviour and answer
 *     "how does JS OOP actually work?" in interviews
 *
 * ─────────────────────────────────────────────────────────────────
 * GENERAL EXAMPLE FIRST — Animal chain, class vs raw prototype
 * Then: RabbitMQ — inspecting Exchange chain, memory layout
 * ─────────────────────────────────────────────────────────────────
 */

'use strict';

const SEP   = (label) => console.log(`\n${'─'.repeat(60)}\n  ${label}\n${'─'.repeat(60)}`);
const ARROW = (a, b)  => console.log(`  ${String(a).padEnd(42)} → ${b}`);

// ═══════════════════════════════════════════════════════════════
// PART 1A — The class syntax and what JS actually builds
// ═══════════════════════════════════════════════════════════════

SEP('PART 1A — class syntax vs raw prototype (same result)');

// ── ES6 class version ──────────────────────────────────────────
class Animal {
  constructor(name) { this.name = name; }
  speak() { return `${this.name} makes a sound`; }
}

class Dog extends Animal {
  constructor(name) { super(name); }
  fetch(item) { return `${this.name} fetches ${item}`; }
}

// ── Equivalent raw prototype version (what JS actually creates) ─
function AnimalFn(name) { this.name = name; }
AnimalFn.prototype.speak = function() { return `${this.name} makes a sound`; };

function DogFn(name) { AnimalFn.call(this, name); }          // super(name)
DogFn.prototype = Object.create(AnimalFn.prototype);         // extends Animal
DogFn.prototype.constructor = DogFn;                         // fix constructor ref
DogFn.prototype.fetch = function(item) { return `${this.name} fetches ${item}`; };

// Both produce identical behaviour
const d1 = new Dog('Rex');
const d2 = new DogFn('Rex');

console.log('\n  class version:');
console.log(`  d1.speak()  → "${d1.speak()}"`);
console.log(`  d1.fetch()  → "${d1.fetch('ball')}"`);

console.log('\n  raw prototype version:');
console.log(`  d2.speak()  → "${d2.speak()}"`);
console.log(`  d2.fetch()  → "${d2.fetch('ball')}"`);

console.log('\n  Are they structurally the same?');
console.log(`  Object.getPrototypeOf(d1) === Dog.prototype     → ${Object.getPrototypeOf(d1) === Dog.prototype}`);
console.log(`  Object.getPrototypeOf(d2) === DogFn.prototype   → ${Object.getPrototypeOf(d2) === DogFn.prototype}`);


// ═══════════════════════════════════════════════════════════════
// PART 1B — Walking the prototype chain
// ═══════════════════════════════════════════════════════════════

SEP('PART 1B — Walking the chain step by step');

// Property lookup order for d1.speak():
//   1. d1 itself           — has { name: 'Rex' }  — no speak()
//   2. Dog.prototype       — has fetch()           — no speak()
//   3. Animal.prototype    — has speak()           ← FOUND HERE
//   4. Object.prototype    — has toString() etc.
//   5. null                — end of chain

function walkChain(obj, label) {
  console.log(`\n  Chain for ${label}:`);
  let current = obj;
  let depth   = 0;
  while (current !== null) {
    const ownKeys = Object.getOwnPropertyNames(current)
      .filter(k => k !== '__proto__')
      .join(', ');
    const tag = depth === 0
      ? `  instance`
      : `  [[Prototype]] ${'→ '.repeat(depth)}`;
    console.log(`  ${tag.padEnd(30)} ${current.constructor?.name ?? 'Object'}.prototype  owns: [${ownKeys}]`);
    current = Object.getPrototypeOf(current);
    depth++;
    if (depth > 5) break; // guard against infinite loop
  }
}

walkChain(d1, 'Dog instance (d1)');

console.log('\n  Key observations:');
console.log(`  "name" is own property of d1:      ${d1.hasOwnProperty('name')}`);
console.log(`  "speak" is own property of d1:     ${d1.hasOwnProperty('speak')}`);
console.log(`  "speak" lives on Animal.prototype: ${'speak' in Animal.prototype}`);
console.log(`  Dog.prototype.__proto__ is Animal.prototype: ${Object.getPrototypeOf(Dog.prototype) === Animal.prototype}`);


// ═══════════════════════════════════════════════════════════════
// PART 1C — Memory efficiency: methods on prototype, not instances
// ═══════════════════════════════════════════════════════════════

SEP('PART 1C — Memory efficiency');

// All 3 Dog instances share ONE speak() function on Animal.prototype
const dogs = [new Dog('A'), new Dog('B'), new Dog('C')];

console.log('\n  All instances share the same method reference:');
console.log(`  dogs[0].speak === dogs[1].speak  → ${dogs[0].speak === dogs[1].speak}`);
console.log(`  dogs[1].speak === dogs[2].speak  → ${dogs[1].speak === dogs[2].speak}`);
console.log('\n  Each instance only stores its own data (name):');
dogs.forEach(d => {
  console.log(`  Own properties of ${d.name}: [${Object.keys(d).join(', ')}]`);
});
console.log('\n  With 1000 Dog instances, speak() exists exactly once in memory.');


// ═══════════════════════════════════════════════════════════════
// PART 2 — RabbitMQ: Exchange chain under the hood
// ═══════════════════════════════════════════════════════════════

SEP('PART 2 — RabbitMQ: Exchange prototype chain');

// Rebuilding the Exchange hierarchy from file 02
// to inspect how the chain is actually structured.

class Exchange {
  constructor(name, type) {
    this.name = name;   // own property on each instance
    this.type = type;   // own property on each instance
  }
  declare()            { return `[Exchange] declaring ${this.name} (${this.type})`; }
  publish(msg, key)    { throw new Error(`${this.constructor.name} must implement publish()`); }
  toString()           { return `${this.constructor.name}(${this.name})`; }
}

class DirectExchange extends Exchange {
  constructor(name) { super(name, 'direct'); }
  publish(msg, key) { return `[Direct] key="${key}" msg="${msg}"`; }
}

class FanoutExchange extends Exchange {
  constructor(name) { super(name, 'fanout'); }
  publish(msg)      { return `[Fanout] broadcast msg="${msg}"`; }
}

class TopicExchange extends Exchange {
  constructor(name) { super(name, 'topic'); }
  publish(msg, key) { return `[Topic] key="${key}" msg="${msg}"`; }
}

const direct = new DirectExchange('logs_direct');
const fanout = new FanoutExchange('user_events');

// ── 1. Chain structure ─────────────────────────────────────────
console.log('\n  Chain: DirectExchange instance → Exchange → Object → null');
ARROW('Object.getPrototypeOf(direct)',         Object.getPrototypeOf(direct)?.constructor?.name);
ARROW('Object.getPrototypeOf(DirectExchange.prototype)', Object.getPrototypeOf(DirectExchange.prototype)?.constructor?.name);
ARROW('Object.getPrototypeOf(Exchange.prototype)',       Object.getPrototypeOf(Exchange.prototype)?.constructor?.name);
ARROW('Object.getPrototypeOf(Object.prototype)',         Object.getPrototypeOf(Object.prototype));

// ── 2. Where methods actually live ────────────────────────────
// 'in'             searches the FULL chain (own + inherited)
// hasOwnProperty() searches ONLY the object itself (no chain)
console.log('\n  Where does each method live?');
ARROW('"publish" in DirectExchange.prototype',              'publish' in DirectExchange.prototype);                    // true — 'in' finds it (own)
ARROW('"declare" in DirectExchange.prototype',              'declare' in DirectExchange.prototype);                    // true — 'in' finds it via chain (inherited from Exchange.prototype)
ARROW('DirectExchange.prototype.hasOwnProperty("declare")', DirectExchange.prototype.hasOwnProperty('declare'));      // false — not an OWN property of DirectExchange.prototype
ARROW('Exchange.prototype.hasOwnProperty("declare")',       Exchange.prototype.hasOwnProperty('declare'));            // true — declare LIVES here
ARROW('direct.hasOwnProperty("publish")',                   direct.hasOwnProperty('publish'));                        // false — publish is on prototype, not instance
ARROW('direct.hasOwnProperty("name")',                      direct.hasOwnProperty('name'));                           // true — name IS own data on instance

// ── 3. Method lookup in action ─────────────────────────────────
console.log('\n  Method lookup demo:');
// direct.publish("msg", "error")
//   1. direct itself            — no publish (only name, type)
//   2. DirectExchange.prototype — has publish ← FOUND (overridden)
//
// direct.declare()
//   1. direct itself            — no declare
//   2. DirectExchange.prototype — no declare
//   3. Exchange.prototype       — has declare ← FOUND (inherited)
console.log(`  direct.publish("msg","error")  → "${direct.publish('msg', 'error')}"`);
console.log(`  direct.declare()               → "${direct.declare()}"`);
console.log(`  fanout.publish("hello")        → "${fanout.publish('hello')}"`);

// ── 4. instanceof explained ────────────────────────────────────
console.log('\n  instanceof walks the chain:');
// instanceof checks if Constructor.prototype exists anywhere in obj's chain
ARROW('direct instanceof DirectExchange', direct instanceof DirectExchange);  // DirectExchange.prototype in chain
ARROW('direct instanceof Exchange',       direct instanceof Exchange);         // Exchange.prototype in chain
ARROW('direct instanceof FanoutExchange', direct instanceof FanoutExchange);  // FanoutExchange.prototype NOT in chain
ARROW('direct instanceof Object',         direct instanceof Object);           // Object.prototype always in chain

// ── 5. Prototype chain is live — mutations affect all instances ─
console.log('\n  The chain is live — adding to prototype affects all instances:');
const d1ex = new DirectExchange('ex1');
const d2ex = new DirectExchange('ex2');

// Adding a method to Exchange.prototype AFTER instances are created
Exchange.prototype.ping = function() { return `pong from ${this.name}`; };

console.log(`  d1ex.ping()  → "${d1ex.ping()}"`);  // works on existing instance
console.log(`  d2ex.ping()  → "${d2ex.ping()}"`);  // works on existing instance
console.log('  (both instances immediately see the new method — no copy made)');

// Clean up so we don't pollute
delete Exchange.prototype.ping;

// ── 6. Object.create — manual prototype wiring ─────────────────
console.log('\n  Object.create() — create an object with a specific prototype:');
// This is what 'extends' does under the hood
const exchangeInstance = Object.create(Exchange.prototype);
exchangeInstance.name = 'manual';
exchangeInstance.type = 'manual';
console.log(`  exchangeInstance.declare() → "${exchangeInstance.declare()}"`);
console.log(`  exchangeInstance instanceof Exchange → ${exchangeInstance instanceof Exchange}`);

SEP('Key Takeaways');
console.log(`
  1. 'class' is sugar. JS remains prototype-based.
     Every class body compiles to a constructor function + .prototype object.

  2. The lookup chain: instance → SubClass.prototype → BaseClass.prototype
     → Object.prototype → null.
     First match wins — this is how method overriding works.

  3. Methods live on .prototype, not on instances.
     1000 DirectExchange instances share ONE publish() in memory.
     Only data (name, type) is copied to each instance.

  4. 'extends' sets SubClass.prototype = Object.create(Parent.prototype).
     'super()' calls the parent constructor with the child's 'this'.

  5. instanceof walks the chain looking for Constructor.prototype.
     That's why 'direct instanceof Exchange' is true — Exchange.prototype
     is in the chain even though direct is a DirectExchange.

  6. The chain is live: adding to a prototype after instances exist
     immediately affects ALL existing instances — no re-creation needed.

  7. hasOwnProperty() vs 'in':
     hasOwnProperty → only the object itself (not the chain)
     'in'           → entire chain (own + inherited)

  Interview angle:
    "When someone asks 'how does class inheritance work in JS?'
     the correct answer is: it doesn't — JS has no class-based
     inheritance. 'class' compiles to prototype chains. Two objects
     share a method because they share a prototype, not because
     they each received a copy of it. This is why mutating a
     prototype affects all instances immediately."
`);
