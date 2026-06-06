/**
 * 01 - Node.js Threading Model
 *
 * Node.js has ONE JavaScript thread (the main thread / event loop).
 * But it is NOT single-threaded under the hood:
 *
 *   ┌─────────────────────────────────────────────────────────┐
 *   │  Main Thread (V8 + Event Loop)                          │
 *   │  — runs all your JS                                     │
 *   │  — delegates I/O to libuv                               │
 *   │  — delegates CPU work to Worker threads                 │
 *   └──────────┬──────────────────────────┬───────────────────┘
 *              │                          │
 *   ┌──────────▼──────────┐   ┌───────────▼───────────────────┐
 *   │  libuv Thread Pool  │   │  Worker Threads (worker_threads│
 *   │  (default 4 threads)│   │  module)                      │
 *   │  — fs, dns, crypto  │   │  — full V8 isolate per worker │
 *   │  — zlib, etc.       │   │  — no shared memory by default│
 *   └─────────────────────┘   └───────────────────────────────┘
 *
 * Key rule: anything blocking on the main thread blocks EVERYTHING.
 */

'use strict';

const { Worker, isMainThread, workerData, parentPort } = require('worker_threads');
const fs   = require('fs');
const path = require('path');
const os   = require('os');

// ─── Helpers ─────────────────────────────────────────────────────────────────

const tid  = () => `[Thread: main  | t+${(Date.now() - START).toString().padStart(4)}ms]`;
const START = Date.now();

function separator(label) {
  console.log(`\n${'─'.repeat(60)}`);
  console.log(`  ${label}`);
  console.log('─'.repeat(60));
}

// ─── Section 1: Main thread is single-threaded ───────────────────────────────

separator('PART 1 — Main thread: single, synchronous JS execution');

console.log(tid(), 'Main thread PID:', process.pid);
console.log(tid(), 'CPU cores:', os.cpus().length, '| libuv pool threads (default):', process.env.UV_THREADPOOL_SIZE || 4);
console.log(tid(), 'isMainThread:', isMainThread);  // true here

// A tight synchronous loop blocks the event loop entirely.
// Nothing else (timers, I/O callbacks) can run until it finishes.
console.log(tid(), 'Starting 200ms busy-wait — event loop is FROZEN during this...');
const busyEnd = Date.now() + 200;
while (Date.now() < busyEnd) { /* spin */ }
console.log(tid(), 'Busy-wait done. The event loop resumes now.');

// ─── Section 2: I/O handed to libuv thread pool ──────────────────────────────

separator('PART 2 — I/O: fs.readFile delegated to libuv thread pool');

// Create a temp file to read (~1 MB)
const tmpFile = path.join(os.tmpdir(), 'node-libuv-demo.txt');
fs.writeFileSync(tmpFile, 'x'.repeat(1_000_000));

console.log(tid(), 'Calling fs.readFile — main thread is NOT blocked, returns immediately.');

fs.readFile(tmpFile, (err, data) => {
  // This callback runs on the main thread once libuv's pool thread finishes
  // reading. The main thread was free to do other work while waiting.
  if (err) throw err;
  console.log(tid(), `fs.readFile callback — libuv finished, got ${data.length} bytes.`);
  console.log(tid(), 'Callback runs on main thread; the pool thread is already back in the pool.');
  fs.unlinkSync(tmpFile);
});

// This log appears BEFORE the readFile callback, proving the main thread
// continued executing while libuv was doing the I/O on a pool thread.
console.log(tid(), 'Main thread kept running after fs.readFile call (non-blocking).');

// ─── Section 3: CPU work handed to a Worker thread ───────────────────────────

separator('PART 3 — CPU work: recursive Fibonacci in a Worker thread');

// fib(42) takes ~seconds if run on the main thread — it would freeze everything.
// We offload it to a Worker, which gets its own V8 isolate and OS thread.
const FIB_N = 42;

console.log(tid(), `Spawning Worker for fib(${FIB_N}) — main thread stays responsive.`);

const worker = new Worker(path.join(__dirname, 'fib-worker.js'), {
  workerData: { n: FIB_N },
});

worker.on('message', ({ result }) => {
  // Called on the main thread when the worker posts a message
  console.log(tid(), `Worker done: fib(${FIB_N}) = ${result}`);
  console.log(tid(), 'Main thread received result via message-passing (no shared state).');
});

worker.on('error', (err) => { throw err; });

// Prove the main thread is still alive while the worker grinds away
let heartbeat = 0;
const iv = setInterval(() => {
  heartbeat++;
  console.log(tid(), `Main thread heartbeat #${heartbeat} — event loop is alive while Worker computes.`);
}, 500);

// Stop the heartbeat after we receive the worker result (clean up)
worker.on('exit', () => clearInterval(iv));

// ─── Summary printed synchronously at startup ─────────────────────────────────

separator('SUMMARY (printed synchronously before any async callbacks fire)');
console.log(`
  Main thread  → runs your JS, never blocked by I/O, stays alive.
  libuv pool   → handles fs / dns / crypto off-thread; callback fires on main thread.
  Worker thread→ separate V8 + OS thread; communicate only via postMessage.
`);
