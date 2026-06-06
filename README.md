# Node.js Concepts

Practical, runnable implementations of core Node.js concepts. Each folder is self-contained with working code and a dedicated README explaining the concept in depth.

## Prerequisites

- Node.js v18+ (no external dependencies — all examples use built-in modules)

## Concepts

| Folder | What you'll learn |
|--------|-------------------|
| [`event-loop/`](./event-loop/README.md) | Call stack, callbacks, Promises, async/await, event loop execution order, Promise combinators |
| [`threading/`](./threading/README.md) | Main thread vs libuv thread pool vs Worker threads, CPU vs I/O concurrency |

## How to Run

```bash
# Run any individual demo file
node event-loop/01-synchronous.js
node event-loop/05-execution-order.js

# Or navigate into a folder and run from there
cd event-loop
node 04-async-await.js
```

## Structure

```
Node.js-Concepts/
├── event-loop/
│   ├── 01-synchronous.js        ← call stack & blocking
│   ├── 02-callbacks.js          ← error-first callbacks, callback hell
│   ├── 03-promises.js           ← Promise API, chaining, promisify
│   ├── 04-async-await.js        ← async/await, sequential vs parallel
│   ├── 05-execution-order.js    ← nextTick → microtasks → timers → setImmediate
│   ├── 06-promise-combinators.js← all, race, allSettled, any
│   └── README.md
├── threading/
│   ├── 01-threading-model.js    ← main thread, libuv pool, Worker threads
│   ├── fib-worker.js            ← worker script for CPU-bound fib(42)
│   └── README.md
└── README.md
```
