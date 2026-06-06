/**
 * fib-worker.js — runs inside a Worker thread
 *
 * Receives `n` via workerData and posts the result back.
 * This file must not be required directly from the main thread.
 */

const { workerData, parentPort } = require('worker_threads');

function fib(n) {
  if (n <= 1) return n;
  return fib(n - 1) + fib(n - 2);
}

const result = fib(workerData.n);
parentPort.postMessage({ result });
