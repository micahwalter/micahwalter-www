const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { checkLiveSite, PAGES } = require('./check-live-site');

const fast = { commit: 'new', timeoutMs: 200, intervalMs: 10 };

async function withSite(overrides, run) {
  const pages = { '/version.json': '{"commit":"new"}', ...Object.fromEntries(PAGES), ...overrides };
  const server = http.createServer((req, res) => {
    const page = pages[req.url];
    const body = typeof page === 'function' ? page() : page;
    res.statusCode = body === undefined ? 404 : 200;
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

test('passes when the commit is live and pages respond', () =>
  withSite({}, (url) => checkLiveSite({ url, ...fast })));

test('waits for the old version to be replaced', () => {
  let calls = 0;
  const version = () => JSON.stringify({ commit: ++calls < 3 ? 'old' : 'new' });
  return withSite({ '/version.json': version }, async (url) => {
    await checkLiveSite({ url, ...fast });
    assert.equal(calls, 3);
  });
});

test('fails when the commit never goes live', () =>
  withSite({ '/version.json': '{"commit":"old"}' }, (url) =>
    assert.rejects(checkLiveSite({ url, ...fast }), /new is not live/)));

test('names the pages that are missing or broken', () =>
  withSite({ '/photos': undefined, '/posts': 'oops' }, (url) =>
    assert.rejects(checkLiveSite({ url, ...fast }), (err) => {
      assert.match(err.message, /\/photos: HTTP 404/);
      assert.match(err.message, /\/posts: missing <\/html>/);
      return true;
    })));
