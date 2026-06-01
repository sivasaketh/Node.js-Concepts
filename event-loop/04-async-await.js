/**
 * 04 - Async/Await
 *
 * async/await is syntactic sugar over Promises. An async function always
 * returns a Promise. `await` pauses execution of the async function until
 * the awaited Promise settles — without blocking the event loop.
 *
 * Benefits over .then() chains: reads like synchronous code, easier
 * try/catch error handling, simpler conditional async logic.
 */

console.log('=== 04: Async / Await ===\n');

function fetchData(resource, ms = 80) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (resource === 'fail') return reject(new Error(`"${resource}" not found`));
      resolve({ resource, data: `[data from ${resource}]` });
    }, ms);
  });
}

// --- Sequential vs Parallel ---
// Sequential awaits each in turn: total time = sum of all delays.
async function sequential() {
  const start = Date.now();
  const users = await fetchData('users', 80);
  const posts = await fetchData('posts', 80);   // starts AFTER users finishes
  const tags  = await fetchData('tags',  80);   // starts AFTER posts finishes
  console.log(`Sequential (~${Date.now() - start}ms):`, users.data, posts.data, tags.data);
}

// Parallel with Promise.all: all requests fire at once, total = max delay.
async function parallel() {
  const start = Date.now();
  const [users, posts, tags] = await Promise.all([
    fetchData('users', 80),
    fetchData('posts', 80),
    fetchData('tags',  80),
  ]);
  console.log(`Parallel   (~${Date.now() - start}ms):`, users.data, posts.data, tags.data);
}

// --- Error handling ---
async function withErrorHandling() {
  // try/catch works exactly like synchronous error handling
  try {
    const result = await fetchData('fail');
    console.log('Never reached:', result);
  } catch (err) {
    console.error('Caught with try/catch:', err.message);
  }

  // Unhandled: attaching .catch() to the async function's returned Promise
  fetchData('fail').catch(err => console.error('Caught with .catch():', err.message));
}

// --- Async with conditional logic (much cleaner than .then chains) ---
async function loadUserDashboard(userId) {
  const user = await fetchData(`user:${userId}`);

  let posts, isAdmin;
  if (userId === 1) {
    // Only fetch admin data when needed
    [posts, isAdmin] = await Promise.all([
      fetchData(`posts:${userId}`),
      fetchData(`admin-check:${userId}`),
    ]);
  } else {
    posts = await fetchData(`posts:${userId}`);
    isAdmin = { data: false };
  }

  return { user: user.data, posts: posts.data, isAdmin: isAdmin.data };
}

// --- Top-level async execution ---
(async () => {
  console.log('-- Sequential vs Parallel --');
  await sequential();
  await parallel();

  console.log('\n-- Error Handling --');
  await withErrorHandling();

  console.log('\n-- Conditional Async Logic --');
  const dashboard = await loadUserDashboard(1);
  console.log('Dashboard for user 1:', dashboard);

  const dashboard2 = await loadUserDashboard(2);
  console.log('Dashboard for user 2:', dashboard2);
})();
