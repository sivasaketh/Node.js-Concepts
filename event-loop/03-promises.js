/**
 * 03 - Promises
 *
 * A Promise represents the eventual result of an async operation.
 * States: pending → fulfilled (resolved) | rejected
 *
 * Promises solve callback hell by allowing chaining with .then().
 * Errors propagate automatically down the chain to the nearest .catch().
 */

console.log('=== 03: Promises ===\n');

// --- Creating a Promise ---
function fetchUser(id) {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (id <= 0) return reject(new Error(`Invalid user id: ${id}`));
      resolve({ id, name: `User_${id}`, email: `user${id}@example.com` });
    }, 60);
  });
}

function fetchPosts(userId) {
  return new Promise(resolve => {
    setTimeout(() => {
      resolve([
        { id: 1, title: 'First Post', userId },
        { id: 2, title: 'Second Post', userId },
      ]);
    }, 60);
  });
}

// --- .then / .catch / .finally ---
console.log('-- then / catch / finally --');

fetchUser(1)
  .then(user => {
    console.log('Fetched:', user);
    return user.name.toUpperCase(); // return value becomes next .then's input
  })
  .then(name => console.log('Uppercase:', name))
  .catch(err => console.error('Error:', err.message))
  .finally(() => console.log('fetchUser(1) settled\n'));

fetchUser(-1)
  .then(user => console.log('Should not reach:', user))
  .catch(err => console.error('Caught rejection:', err.message))
  .finally(() => console.log('fetchUser(-1) settled\n'));

// --- Promise Chaining: user → posts (replaces nested callbacks) ---
console.log('-- Chaining --');

fetchUser(2)
  .then(user => {
    console.log('Got user:', user.name);
    return fetchPosts(user.id); // returning a Promise keeps the chain async
  })
  .then(posts => {
    console.log(`Got ${posts.length} posts:`);
    posts.forEach(p => console.log('  -', p.title));
  })
  .catch(err => console.error('Chain error:', err.message));

// --- Promisifying a callback-based API ---
console.log('\n-- Promisifying --');

const { promisify } = require('util');
const fs = require('fs');
const path = require('path');

const readFile = promisify(fs.readFile);
const writeFile = promisify(fs.writeFile);
const unlink = promisify(fs.unlink);

const tmpFile = path.join(__dirname, 'tmp-promise.txt');

writeFile(tmpFile, 'Written via promisified API')
  .then(() => readFile(tmpFile, 'utf8'))
  .then(data => console.log('Promisified read:', data))
  .then(() => unlink(tmpFile))
  .catch(err => console.error('File error:', err.message));
// --- Handling multiple independent promises ---
console.log('\n-- Promise.all (concurrent) --');

Promise.all([fetchUser(3), fetchUser(4), fetchUser(5)])
  .then(users => console.log('All users:', users.map(u => u.name)));
