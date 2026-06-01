/**
 * 06 - Promise Combinators
 *
 * ES2015–2021 added four combinators for orchestrating multiple Promises.
 *
 *   Promise.all()        — wait for ALL to fulfill; reject on first failure
 *   Promise.race()       — settle as soon as ONE settles (fulfill OR reject)
 *   Promise.allSettled() — wait for ALL to settle; never rejects
 *   Promise.any()        — fulfill on first success; reject only if ALL fail
 */

console.log('=== 06: Promise Combinators ===\n');

function task(name, delay, fail = false) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (fail) reject(new Error(`${name} failed`));
      else resolve(name);
    }, delay);
  });
}

// ─── Promise.all ──────────────────────────────────────────────────────────
// Use when ALL results are needed and any single failure should abort.
async function demoAll() {
  console.log('-- Promise.all --');

  // All succeed
  const results = await Promise.all([
    task('users',    80),
    task('posts',   120),
    task('comments', 40),
  ]);
  console.log('All fulfilled:', results);

  // One fails → entire Promise.all rejects immediately
  try {
    await Promise.all([
      task('A', 100),
      task('B',  50, true), // fails at 50ms
      task('C', 200),       // never awaited
    ]);
  } catch (err) {
    console.error('Promise.all rejected:', err.message);
  }
}

// ─── Promise.race ─────────────────────────────────────────────────────────
// Use for timeouts or "fastest source wins" patterns.
async function demoRace() {
  console.log('\n-- Promise.race --');

  const winner = await Promise.race([
    task('slow',   300),
    task('fast',    50),
    task('medium', 150),
  ]);
  console.log('First to settle:', winner);

  // Timeout pattern: reject if an operation takes too long
  function withTimeout(promise, ms) {
    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms)
    );
    return Promise.race([promise, timeout]);
  }

  try {
    const result = await withTimeout(task('slow-op', 200), 100);
    console.log('Result:', result);
  } catch (err) {
    console.error('Timeout:', err.message);
  }
}

// ─── Promise.allSettled ───────────────────────────────────────────────────
// Use when you need ALL results regardless of individual failures
// (e.g., sending notifications to a list of users).
async function demoAllSettled() {
  console.log('\n-- Promise.allSettled --');

  const results = await Promise.allSettled([
    task('service-A',  80),
    task('service-B',  50, true),
    task('service-C', 120),
    task('service-D',  30, true),
  ]);

  const fulfilled = results.filter(r => r.status === 'fulfilled');
  const rejected  = results.filter(r => r.status === 'rejected');

  console.log(`Fulfilled (${fulfilled.length}):`, fulfilled.map(r => r.value));
  console.log(`Rejected  (${rejected.length}):`,  rejected.map(r => r.reason.message));
}

// ─── Promise.any ──────────────────────────────────────────────────────────
// Use when you need the first SUCCESS (unlike .race which stops on any settle).
// Rejects with AggregateError only if every promise rejects.
async function demoAny() {
  console.log('\n-- Promise.any --');

  // First success wins, even if earlier promises failed
  const result = await Promise.any([
    task('primary',   200, true), // fails at 200ms
    task('fallback',  100),       // succeeds at 100ms — wins
    task('tertiary',  300),
  ]);
  console.log('First success:', result);

  // All fail → AggregateError
  try {
    await Promise.any([
      task('X', 50, true),
      task('Y', 80, true),
    ]);
  } catch (err) {
    console.error('All failed (AggregateError):', err.errors.map(e => e.message));
  }
}

// ─── Comparison summary ───────────────────────────────────────────────────
function compareSummary() {
  console.log('\n-- Combinator Comparison --');
  console.log('┌────────────────────┬──────────────────────┬────────────────────────────┐');
  console.log('│ Combinator         │ Resolves when        │ Rejects when               │');
  console.log('├────────────────────┼──────────────────────┼────────────────────────────┤');
  console.log('│ Promise.all()      │ all fulfill          │ any one rejects            │');
  console.log('│ Promise.race()     │ first to settle      │ first to settle (if reject)│');
  console.log('│ Promise.allSettled │ all settle           │ never                      │');
  console.log('│ Promise.any()      │ first to fulfill     │ all reject (AggregateError)│');
  console.log('└────────────────────┴──────────────────────┴────────────────────────────┘');
}

(async () => {
  await demoAll();
  await demoRace();
  await demoAllSettled();
  await demoAny();
  compareSummary();
})();
