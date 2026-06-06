# Threading Model

A practical demonstration of how Node.js manages concurrency across three distinct execution contexts: the main thread, libuv's thread pool, and Worker threads.

---

## The Big Picture

"Node.js is single-threaded" is only half the story. The JavaScript runtime has one thread, but the process runs many:

```
┌─────────────────────────────────────────────────────────┐
│  Main Thread (V8 + Event Loop)                          │
│  — runs all your JS                                     │
│  — delegates I/O to libuv                               │
│  — delegates CPU work to Worker threads                 │
└──────────┬──────────────────────────┬───────────────────┘
           │                          │
┌──────────▼──────────┐   ┌───────────▼───────────────────┐
│  libuv Thread Pool  │   │  Worker Threads               │
│  (default 4 threads)│   │  (worker_threads module)      │
│  — fs, dns, crypto  │   │  — full V8 isolate per worker │
│  — zlib, pipes      │   │  — no shared memory by default│
└─────────────────────┘   └───────────────────────────────┘
```

**Key rule:** anything that blocks the main thread blocks everything — timers, I/O callbacks, incoming requests.

---

## Files

| File | Role |
|------|------|
| `01-threading-model.js` | Entry point — all three demos in sequence |
| `fib-worker.js` | Worker script spawned for the CPU-intensive task |

---

## Running the Demo

```bash
node threading/01-threading-model.js
```

---

## 01 — Main Thread: Single-Threaded JS

The main thread runs your JavaScript synchronously. A busy-wait loop proves the event loop is completely frozen while it executes — no timers or callbacks can fire.

```js
const busyEnd = Date.now() + 200;
while (Date.now() < busyEnd) { /* spin */ }
// Nothing else ran during those 200ms
```

**Why this matters:** any CPU-bound work (sorting a huge array, parsing a large JSON) on the main thread delays every other operation in your server.

---

## 02 — I/O: Handed to libuv's Thread Pool

`fs.readFile`, `dns.lookup`, `crypto.pbkdf2`, and similar APIs are **not** implemented in JS. They hand the work to libuv, which runs it on one of its pool threads. When the OS call completes, libuv posts the result and the callback fires on the main thread.

```
Main thread        libuv pool thread
──────────         ─────────────────
fs.readFile() ───► OS read syscall
[continues JS]     [blocks in kernel]
                   [read done]
callback() ◄────── [post result]
```

```js
fs.readFile(bigFile, (err, data) => {
  // runs on main thread — libuv pool thread is already free again
  console.log(`got ${data.length} bytes`);
});

console.log('this prints BEFORE the callback above');
```

**Pool size:** controlled by `UV_THREADPOOL_SIZE` (default 4, max 1024). Relevant if you saturate the pool with concurrent `crypto` or `fs` calls.

---

## 03 — CPU Work: Offloaded to a Worker Thread

`worker_threads` gives each Worker its own V8 isolate and OS thread. The main thread spawns a worker and communicates with it exclusively via `postMessage` — no shared heap by default.

```
Main thread               Worker thread
───────────               ─────────────
new Worker('fib.js') ───► fib(42) starts running
[event loop ticks]        [grinding through 267M calls]
[heartbeats fire]         [still grinding...]
message callback ◄──────── parentPort.postMessage(result)
```

```js
// fib-worker.js
const { workerData, parentPort } = require('worker_threads');
function fib(n) { return n <= 1 ? n : fib(n-1) + fib(n-2); }
parentPort.postMessage({ result: fib(workerData.n) });

// main thread
const worker = new Worker('./fib-worker.js', { workerData: { n: 42 } });
worker.on('message', ({ result }) => console.log('fib(42) =', result));
// main thread is free to handle requests, timers, I/O while worker runs
```

**When to use Workers:** only for genuinely CPU-bound tasks (image processing, cryptography, compression). For I/O, libuv's pool is the right tool — Workers add overhead (separate heap, serialization cost on `postMessage`).

---

## libuv Pool vs Worker Threads

| | libuv Thread Pool | Worker Threads |
|---|---|---|
| **What it handles** | I/O (fs, dns, crypto, zlib) | Your JS code |
| **Who manages it** | libuv / Node.js internals | You |
| **Memory model** | No JS heap — OS-level only | Separate V8 heap per worker |
| **Communication** | Callback on main thread | `postMessage` / `MessageChannel` |
| **Shared memory** | N/A | `SharedArrayBuffer` + `Atomics` (opt-in) |
| **Right tool for** | Waiting on the OS | CPU-bound JS computation |

---

## Key Takeaways

1. **Main thread = your JS.** Keep it free — even 100ms of blocking degrades all concurrent users.
2. **I/O is free.** `fs`, `dns`, `crypto` go to libuv's pool automatically; you don't write threading code.
3. **CPU work needs a Worker.** A tight loop or heavy computation belongs in `worker_threads`, not the main thread.
4. **Workers communicate via messages.** There is no implicit shared state — pass data through `postMessage`, or opt into `SharedArrayBuffer` explicitly.
5. **`UV_THREADPOOL_SIZE`** is the knob for libuv I/O concurrency, not for your JS Workers.
