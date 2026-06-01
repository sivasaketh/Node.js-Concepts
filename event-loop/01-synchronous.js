/**
 * 01 - Synchronous Execution & The Call Stack
 *
 * Synchronous code runs in a single-threaded call stack.
 * Each function call is pushed onto the stack and popped when it returns.
 * Nothing else can run until the current stack is empty.
 */

console.log('=== 01: Synchronous Execution & The Call Stack ===\n');

// --- Stack frames: each function call is a frame pushed onto the stack ---
function multiply(a, b) {
  return a * b;
}

function square(n) {
  return multiply(n, n); // multiply is pushed, then popped
}

function printSquare(n) {
  const result = square(n); // square is pushed, then popped
  console.log(`${n}² = ${result}`);
}

printSquare(4); // printSquare → square → multiply (then unwinds)
printSquare(7);

// --- Blocking the event loop ---
// Long synchronous operations block ALL other code, including I/O callbacks.
// This is why heavy computation should be offloaded (Worker Threads, child processes).
console.log('\n-- Simulating a blocking operation --');

function blockingSum(limit) {
  let sum = 0;
  for (let i = 0; i < limit; i++) sum += i;
  return sum;
}

console.log('Before block');
const result = blockingSum(100_000_000); // ~50-100ms, blocks the thread
console.log('After block — sum:', result);
console.log('Any I/O callbacks queued during the block ran AFTER this line\n');

// --- Synchronous error propagation ---
function riskyOp(value) {
  if (value < 0) throw new Error(`Negative value: ${value}`);
  return Math.sqrt(value);
}

function compute(value) {
  return riskyOp(value); // error propagates up the call stack
}

try {
  console.log('sqrt(16):', compute(16));
  console.log('sqrt(-1):', compute(-1)); // throws
} catch (err) {
  console.error('Caught synchronous error:', err.message);
}
