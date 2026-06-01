/**
 * 05 - Event Loop Execution Order
 *
 * Understanding the exact order in which Node.js processes queued callbacks
 * is essential for debugging subtle timing bugs.
 *
 * Execution order within a single loop iteration:
 *
 *   1. Call Stack (synchronous code)
 *   2. process.nextTick queue  ← runs before ALL other async callbacks
 *   3. Promise microtask queue ← runs after nextTick, before I/O
 *   4. Timers (setTimeout / setInterval with expired delay)
 *   5. Pending I/O callbacks
 *   6. setImmediate (check phase)
 *
 * Note: setTimeout(fn, 0) vs setImmediate() ordering in the MAIN module is
 * non-deterministic. Inside an I/O callback, setImmediate ALWAYS runs first.
 */

console.log('=== 05: Event Loop Execution Order ===\n');

// ─── Demo 1: Core ordering ────────────────────────────────────────────────
console.log('-- Demo 1: Core order --\n');

console.log('[Sync]        1 — start');

setTimeout(() => console.log('[Macrotask]   6 — setTimeout(0)'), 0);

setImmediate(() => console.log('[Macrotask]   5 — setImmediate'));

Promise.resolve()
  .then(() => console.log('[Microtask]   3 — Promise.then'))
  .then(() => console.log('[Microtask]   4 — Promise.then (chained)'));

process.nextTick(() => console.log('[nextTick]    2 — process.nextTick'));

console.log('[Sync]        1 — end');

// Expected output (setTimeout/setImmediate order may vary in the main module):
// [Sync]        1 — start
// [Sync]        1 — end
// [nextTick]    2 — process.nextTick
// [Microtask]   3 — Promise.then
// [Microtask]   4 — Promise.then (chained)
// [Macrotask]   5 — setImmediate        ← these two may swap outside I/O
// [Macrotask]   6 — setTimeout(0)

// ─── Demo 2: Inside an I/O callback — setImmediate ALWAYS before setTimeout ──
console.log('\n-- Demo 2: Inside I/O callback --\n');
const fs = require('fs');

fs.readFile(__filename, () => {
  // Inside an I/O callback, the order is deterministic
  setTimeout(() => console.log('[I/O] setTimeout — runs AFTER setImmediate'), 0);
  setImmediate(() => console.log('[I/O] setImmediate — always runs FIRST in I/O'));
});

// ─── Demo 3: process.nextTick vs Promises ────────────────────────────────
console.log('\n-- Demo 3: nextTick vs Promises (run after current sync block) --\n');

setTimeout(() => {
  console.log('[Timer] setTimeout fires');

  process.nextTick(() => console.log('[Timer] nextTick — runs before promise in same tick'));

  Promise.resolve().then(() => console.log('[Timer] Promise.then — runs after nextTick'));

  console.log('[Timer] synchronous in setTimeout callback');
}, 10);

// ─── Demo 4: nextTick starvation ─────────────────────────────────────────
// process.nextTick callbacks that reschedule themselves block I/O indefinitely.
// This is a real footgun — don't do this in production.
console.log('\n-- Demo 4: nextTick starvation (3 ticks only) --\n');

let tickCount = 0;
function recursiveTick() {
  if (tickCount >= 3) {
    console.log('Stopped after 3 ticks — in production, infinite nextTick starves I/O\n');
    return;
  }
  process.nextTick(() => {
    console.log(`nextTick iteration ${++tickCount}`);
    recursiveTick();
  });
}
recursiveTick();
