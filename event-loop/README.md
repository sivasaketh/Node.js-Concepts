# Event Loop & Async

A practical walkthrough of how Node.js handles asynchronous code — from raw callbacks to modern async/await — and exactly how the event loop schedules everything.

---

## What is the Event Loop?

Node.js is single-threaded. The **event loop** is the mechanism that lets it handle thousands of concurrent operations without blocking. It works by offloading I/O work to the OS (via libuv), and then picking up completed callbacks when the call stack is empty.

```
   ┌─────────────────────────────┐
   │         Call Stack          │  ← your synchronous code runs here
   └─────────────┬───────────────┘
                 │ empty?
   ┌─────────────▼───────────────┐
   │      process.nextTick       │  ← drained first, every time
   │      Promise microtasks     │  ← drained second
   └─────────────┬───────────────┘
                 │
   ┌─────────────▼───────────────┐
   │   Event Loop Phases (libuv) │
   │  timers → I/O → check(setImmediate) → close
   └─────────────────────────────┘
```

---

## Files

| File | Concept |
|------|---------|
| `01-synchronous.js` | Call stack, blocking operations, synchronous error propagation |
| `02-callbacks.js` | Error-first callbacks, callback hell, and how to flatten it |
| `03-promises.js` | Creating Promises, `.then`/`.catch`/`.finally`, chaining, `promisify` |
| `04-async-await.js` | `async`/`await`, sequential vs parallel, try/catch error handling |
| `05-execution-order.js` | Exact event loop ordering: nextTick → microtasks → timers → setImmediate |
| `06-promise-combinators.js` | `Promise.all`, `race`, `allSettled`, `any` with practical use cases |

---

## Running the Demos

```bash
node event-loop/01-synchronous.js
node event-loop/02-callbacks.js
node event-loop/03-promises.js
node event-loop/04-async-await.js
node event-loop/05-execution-order.js
node event-loop/06-promise-combinators.js
```

No dependencies — all examples use Node.js built-ins only.

---

## 01 — Synchronous Execution & The Call Stack

Every JavaScript engine has a single call stack. When a function is called, a frame is pushed; when it returns, the frame is popped.

```js
function multiply(a, b) { return a * b; }
function square(n)       { return multiply(n, n); }
function printSquare(n)  { console.log(square(n)); }

printSquare(4);
// Call stack at peak: printSquare → square → multiply
```

**Key rule:** Nothing else can run while the call stack is occupied. A long synchronous loop blocks all I/O callbacks for its entire duration.

---

## 02 — The Callback Pattern

Node.js established the **error-first callback** convention:

```js
fs.readFile('file.txt', 'utf8', (err, data) => {
  if (err) return handleError(err); // check error first
  use(data);
});
```

**Callback Hell** emerges when async operations need to be sequenced:

```js
// Deeply nested, hard to read, impossible to reuse error handling
step('A', (err, a) => {
  step('B', (err, b) => {
    step('C', (err, c) => { /* ... */ });
  });
});
```

**Solution without Promises:** name your callbacks and reference them as variables — this flattens the indentation without changing the semantics.

---

## 03 — Promises

A `Promise` represents a value that may not be available yet. It transitions from `pending` to either `fulfilled` or `rejected` exactly once.

```js
function fetchUser(id) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (id <= 0) reject(new Error('Invalid id'));
      else resolve({ id, name: `User_${id}` });
    }, 60);
  });
}

fetchUser(1)
  .then(user => user.name.toUpperCase())
  .then(name => console.log(name))
  .catch(err => console.error(err.message))
  .finally(() => console.log('done'));
```

**Chaining** replaces nested callbacks — each `.then` receives the return value of the previous one. Returning a new Promise inside `.then` waits for it before continuing.

---

## 04 — Async / Await

`async`/`await` is syntactic sugar over Promises. An `async` function always returns a Promise; `await` suspends that function (not the thread) until the awaited Promise settles.

**Sequential** (total time ≈ sum of delays):
```js
const users = await fetchData('users'); // 80ms
const posts = await fetchData('posts'); // 80ms — starts AFTER users
// ~160ms total
```

**Parallel** (total time ≈ max delay):
```js
const [users, posts] = await Promise.all([
  fetchData('users'), // both fire at the same time
  fetchData('posts'),
]);
// ~80ms total
```

**Error handling:**
```js
try {
  const data = await fetchData('fail');
} catch (err) {
  console.error(err.message); // works exactly like synchronous try/catch
}
```

---

## 05 — Event Loop Execution Order

This is the most important file for debugging subtle async bugs.

```js
console.log('1 sync start');

setTimeout(() => console.log('6 setTimeout'), 0);
setImmediate(() => console.log('5 setImmediate'));

Promise.resolve()
  .then(() => console.log('3 Promise.then'))
  .then(() => console.log('4 Promise.then chained'));

process.nextTick(() => console.log('2 process.nextTick'));

console.log('1 sync end');
```

**Expected output:**
```
1 sync start
1 sync end
2 process.nextTick       ← nextTick queue: runs before all other async
3 Promise.then           ← microtask queue: runs before I/O / timers
4 Promise.then chained
5 setImmediate           ← these two may swap in the main module...
6 setTimeout             ← ...but inside an I/O callback, setImmediate is always first
```

**Critical rules:**
- `process.nextTick` runs before **everything** else, even other microtasks.
- Recursive `process.nextTick` calls **starve I/O** — use `setImmediate` for recursion instead.
- `setTimeout(fn, 0)` vs `setImmediate` ordering is non-deterministic at the top level; inside I/O callbacks `setImmediate` always wins.

---

## 06 — Promise Combinators

| Combinator | Resolves when | Rejects when |
|------------|---------------|--------------|
| `Promise.all(arr)` | **all** fulfill | any one rejects |
| `Promise.race(arr)` | first to settle | first to settle (if reject) |
| `Promise.allSettled(arr)` | all settle | never |
| `Promise.any(arr)` | first to **fulfill** | all reject (`AggregateError`) |

**Common use cases:**

```js
// Fetch multiple resources concurrently, fail if any fails
const [user, posts] = await Promise.all([getUser(id), getPosts(id)]);

// Implement a timeout
const result = await Promise.race([fetchData(), timeout(3000)]);

// Send notifications in bulk, collect successes and failures
const outcomes = await Promise.allSettled(users.map(u => notify(u)));

// Try primary, fall back to replica
const data = await Promise.any([primary(), replica()]);
```

---

## Key Takeaways

1. **The call stack must be empty** before any async callback can run.
2. **Microtasks (nextTick, Promise.then) always run before macrotasks** (setTimeout, setImmediate, I/O).
3. **`await` doesn't block the thread** — it suspends the current async function and returns control to the event loop.
4. **Prefer `Promise.all` over sequential `await`** when requests are independent.
5. **`process.nextTick` can starve I/O** — use `setImmediate` for recursive async patterns.
