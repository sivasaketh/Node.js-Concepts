/**
 * 02 - The Callback Pattern
 *
 * A callback is a function passed as an argument to another function,
 * to be called once some work is done.
 *
 * Node.js uses the "error-first" convention:
 *   callback(error, result)
 *   - first argument is the error (or null if there was none)
 *   - second argument is the result
 */

const fs = require('fs');

console.log('=== 02: The Callback Pattern ===\n');

// ─── 1. What a callback is ───────────────────────────────────────────────
// The simplest possible example: pass a function, call it later.
console.log('-- 1. Basic callback --');

function greet(name, callback) {
  callback('Hello, ' + name + '!');
}

greet('Alice', (message) => {
  console.log(message); // Hello, Alice!
});

// ─── 2. Async callback with setTimeout ───────────────────────────────────
// setTimeout is async — the callback runs after the current stack finishes.
console.log('\n-- 2. Async callback --');

console.log('Before setTimeout');

setTimeout(() => {
  console.log('Inside setTimeout callback'); // runs after synchronous code
}, 100);

console.log('After setTimeout'); // prints BEFORE the callback above

// ─── 3. Error-first convention ────────────────────────────────────────────
// By convention, the first argument is always the error.
// Check it before using the result.
console.log('\n-- 3. Error-first convention --');

function readUsername(id, callback) {
  const users = { 1: 'Alice', 2: 'Bob' };
  const name = users[id];

  if (!name) {
    callback(new Error(`User ${id} not found`)); // error case
    return;
  }

  callback(null, name); // success case: error is null
}

readUsername(1, (err, name) => {
  if (err) return console.error('Error:', err.message);
  console.log('Found user:', name); // Found user: Alice
});

readUsername(99, (err, name) => {
  if (err) return console.error('Error:', err.message); // Error: User 99 not found
  console.log('Found user:', name);
});

// ─── 4. Real async callback: fs.readFile ─────────────────────────────────
// Node.js built-in functions follow the same error-first convention.
console.log('\n-- 4. Real async callback (fs.readFile) --');

fs.readFile(__filename, 'utf8', (err, data) => {
  if (err) return console.error('Read failed:', err.message);
  const lines = data.split('\n').length;
  console.log(`This file has ${lines} lines`);
});

// ─── 5. Callback Hell ─────────────────────────────────────────────────────
// When you chain async operations, each must nest inside the previous callback.
// This creates the "pyramid of doom".
console.log('\n-- 5. Callback Hell --');

function fetchOrder(callback) {
  setTimeout(() => callback(null, { id: 42 }), 60);
}

function fetchUser(orderId, callback) {
  setTimeout(() => callback(null, { name: 'Alice' }), 60);
}

function fetchAddress(userName, callback) {
  setTimeout(() => callback(null, { city: 'New York' }), 60);
}

// Hard to read, hard to maintain, error handling gets messy
fetchOrder((err, order) => {
  fetchUser(order.id, (err, user) => {
    fetchAddress(user.name, (err, address) => {
      console.log(`Order #${order.id} → ${user.name} → ${address.city}`);
    });
  });
});

// ─── 6. Solution: Named functions ─────────────────────────────────────────
// Extract each callback into a named function — same logic, flat structure.
console.log('\n-- 6. Named functions (flat alternative) --');

function onAddress(err, order, user, address) {
  console.log(`Order #${order.id} → ${user.name} → ${address.city}`);
}

function onUser(err, order, user) {
  fetchAddress(user.name, (err, address) => onAddress(err, order, user, address));
}

function onOrder(err, order) {
  fetchUser(order.id, (err, user) => onUser(err, order, user));
}

fetchOrder(onOrder);
