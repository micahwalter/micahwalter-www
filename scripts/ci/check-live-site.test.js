const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { checkLiveSite } = require('./check-live-site');

const JS = '/_next/static/chunks/app/posts/%5Bslug%5D/page-1.js';
const BUILD = {
  '/': '<html>home <script src="/_next/static/a.js"></script></html>',
  '/posts': '<html>posts</html>',
  '/photos': '<html>photos <script src="/_next/static/photos.js"></script></html>',
  '/emails': '<html>emails</html>',
  '/posts/newest': `<html>newest <script src="${JS}"></script></html>`,
  '/feed.xml': '<rss>new</rss>',
  '/sitemap.xml': '<urlset/>',
  '/posts.json': '[{"slug":"newest"}]',
  '/_next/static/a.js': 'a',
  '/_next/static/photos.js': 'p',
  [JS]: 'b',
};

// Serves BUILD, with any overrides, and checks it against the same build on disk.
async function check(overrides = {}, build = BUILD) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-site-'));
  for (const [url, body] of Object.entries(build)) {
    const name = url === '/' ? '/index.html' : path.extname(url) ? url : `${url}.html`;
    fs.mkdirSync(path.dirname(dir + name), { recursive: true });
    fs.writeFileSync(dir + name, body);
  }
  const live = { '/version.json': '{"commit":"new"}', ...build, ...overrides };
  const server = http.createServer((req, res) => {
    const page = live[req.url];
    const body = typeof page === 'function' ? page() : page;
    res.statusCode = body === undefined ? 404 : 200;
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}`;
    return await checkLiveSite({ url, commit: 'new', dir, timeoutMs: 200, intervalMs: 10 });
  } finally {
    server.closeAllConnections();
    server.close();
    fs.rmSync(dir, { recursive: true });
  }
}

test('passes when the live site matches the build', async () => {
  assert.deepEqual(await check(), { pages: 8, assets: 3 });
});

test('finds a newsletter issue when it is the newest post', async () => {
  const build = { ...BUILD, '/posts.json': '[{"slug":"march","type":"email"},{"slug":"newest","type":"blog"}]' };
  await assert.rejects(check({ '/emails/march': 'old' }, { ...build, '/emails/march': '<html>march</html>' }), /\/emails\/march: does not match/);
});

test('fails when a page has no scripts or styles', () =>
  assert.rejects(check({}, { ...BUILD, '/': '<html>home</html>', '/photos': '<html>photos</html>', '/posts/newest': '<html>newest</html>' }), /no scripts or styles/));

test('waits for the old version to be replaced', async () => {
  let calls = 0;
  await check({ '/version.json': () => JSON.stringify({ commit: ++calls < 3 ? 'old' : 'new' }) });
  assert.equal(calls, 3);
});

test('fails when the commit never goes live', () =>
  assert.rejects(check({ '/version.json': '{"commit":"old"}' }), /new is not live/));

test('waits for a cached page to be replaced', async () => {
  let calls = 0;
  await check({ '/feed.xml': () => (++calls < 3 ? '<rss>old</rss>' : BUILD['/feed.xml']) });
  assert.equal(calls, 3);
});

test('fails when a page stays on an old copy', () =>
  assert.rejects(check({ '/feed.xml': '<rss>old</rss>' }), /\/feed\.xml: does not match the new build/));

test('checks the scripts of every page, not just the first', () =>
  assert.rejects(check({ '/_next/static/photos.js': undefined }), /photos\.js: HTTP 404/));

test('keeps waiting for an asset as long as for a page', async () => {
  let calls = 0;
  await check({ '/_next/static/a.js': () => (++calls < 6 ? undefined : 'a') });
  assert.equal(calls, 6);
});

test('names the pages and assets that are missing', () =>
  assert.rejects(check({ '/photos': undefined, '/posts/newest': undefined, [JS]: undefined }), (err) => {
    assert.match(err.message, /\/photos: HTTP 404/);
    assert.match(err.message, /\/posts\/newest: HTTP 404/);
    assert.match(err.message, /page-1\.js: HTTP 404/);
    return true;
  }));
