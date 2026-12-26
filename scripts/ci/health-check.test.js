const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { checkSite, checkVersion, checkWorkflows, checkPullRequests, github, report } = require('./health-check');

const PAGE = '<html><script src="/_next/static/a.js"></script></html>';
const LIVE = {
  '/': PAGE,
  '/posts': PAGE,
  '/photos': PAGE,
  '/newsletter': PAGE,
  '/posts/newest': PAGE,
  '/_next/static/a.js': 'a',
  '/posts.json': '[{"slug":"pic","type":"photo"},{"slug":"newest"}]',
  '/feed.xml': '<rss><item></item></rss>',
  '/photos/?limit=1': '{"items":[{"id":1}]}',
  '/newsletter/health': '{"status":"ok"}',
  '/version.json': '{"commit":"abc"}',
};

async function serve(handler, run) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    return await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

// Serves LIVE with any overrides. A function is called for each request.
function withSite(overrides, run) {
  const live = { ...LIVE, ...overrides };
  return serve((req, res) => {
    if (req.url === '/lookalike') return res.writeHead(301, { location: `http://${req.headers.host}.example/` }).end();
    if (req.url === '/apex') return res.writeHead(301, { location: `http://${req.headers.host}/` }).end();
    const page = typeof live[req.url] === 'function' ? live[req.url]() : live[req.url];
    res.statusCode = page === undefined ? 404 : 200;
    res.end(page);
  }, run);
}

const siteProblems = (overrides = {}, options = {}) =>
  withSite(overrides, async (url) => {
    const found = await checkSite({ site: url, apex: `${url}/apex`, api: url, delayMs: 1, certificate: async () => 60, ...options });
    return found.map(({ key }) => key);
  });

test('a healthy site has no problems', async () => assert.deepEqual(await siteProblems(), []));

test('one failed request is not reported, but a lasting failure is', async () => {
  let calls = 0;
  assert.deepEqual(await siteProblems({ '/feed.xml': () => (calls++ ? LIVE['/feed.xml'] : undefined) }), []);
  assert.deepEqual(await siteProblems({ '/feed.xml': undefined }), ['feed']);
});

test('finds each kind of site problem', async () => {
  assert.deepEqual(await siteProblems({ '/photos': undefined }), ['page /photos']);
  assert.deepEqual(await siteProblems({ '/posts/newest': undefined }), ['newest post']);
  assert.deepEqual(await siteProblems({ '/photos/?limit=1': '{"items":[]}' }), ['photo api']);
  assert.deepEqual(await siteProblems({ '/newsletter/health': undefined }), ['newsletter api']);
  assert.ok((await siteProblems({ '/_next/static/a.js': undefined })).includes('page /'));
  assert.deepEqual(await siteProblems({}, { certificate: async () => 3 }), Array(3).fill('certificate 127.0.0.1'));
  for (const path of ['/', '/lookalike']) {
    assert.deepEqual(await withSite({}, async (url) =>
      (await checkSite({ site: url, apex: url + path, api: url, delayMs: 1, certificate: async () => 60 })).map((p) => p.key)), ['apex'], path);
  }
});

test('an unreachable site is reported, not a crash', async () => {
  const problems = await checkSite({ site: 'http://127.0.0.1:1', apex: 'http://127.0.0.1:1', api: 'http://127.0.0.1:1', delayMs: 1, certificate: async () => 60 });
  assert.equal(problems.length, 9);
});

const run = (conclusion, extra) => ({ conclusion, event: 'push', head_sha: 'abc', created_at: '2026-01-02T00:00:00Z', html_url: 'u', ...extra });

test('the live version must match the last deploy, unless one is running or failed', async () => {
  const version = (runs) => withSite({}, async (site) =>
    (await checkVersion(async () => ({ workflow_runs: runs }), { site, delayMs: 1 })).length);
  assert.equal(await version([run('success')]), 0);
  assert.equal(await version([run('success', { head_sha: 'def' })]), 1);
  assert.equal(await version([run(null, { head_sha: 'def' })]), 0);
  assert.equal(await version([run('failure', { head_sha: 'def' })]), 0);
  assert.equal(await version([]), 0);
});

test("reports a workflow only if its latest run on main failed", async () => {
  const workflows = async (runs, extra) => (await checkWorkflows(async (method, path) =>
    path.startsWith('/actions/workflows?') ? { workflows: [{ id: 1, name: 'Deploy', path: '.github/workflows/deploy.yml', state: 'active', ...extra }] } : { workflow_runs: runs })).length;
  assert.equal(await workflows([run('failure'), run('success')]), 1);
  assert.equal(await workflows([run('timed_out')]), 1);
  assert.equal(await workflows([run('success'), run('failure')]), 0);
  assert.equal(await workflows([run('cancelled'), run('failure')]), 1);
  assert.equal(await workflows([run('failure', { event: 'pull_request' }), run('success')]), 0);
  assert.equal(await workflows([run('failure')], { state: 'disabled_manually' }), 0);
  assert.equal(await workflows([run('failure')], { path: '.github/workflows/health-check.yml' }), 0);
  assert.equal(await workflows([]), 0);
});

test('only finished pull requests from this repo that have waited are reported, without their title', async () => {
  const now = Date.parse('2026-01-10T00:00:00Z');
  const pull = (extra) => ({ number: 5, title: '@someone', draft: false, updated_at: '2026-01-01T00:00:00Z', head: { repo: { full_name: 'o/r' } }, base: { repo: { full_name: 'o/r' } }, ...extra });
  const waiting = async (p) => checkPullRequests(async () => [p], { now });
  const [problem] = await waiting(pull());
  assert.equal(problem.key, 'pull 5');
  assert.ok(!problem.text.includes('@someone'));
  assert.equal((await waiting(pull({ draft: true }))).length, 0);
  assert.equal((await waiting(pull({ updated_at: '2026-01-09T00:00:00Z' }))).length, 0);
  assert.equal((await waiting(pull({ head: { repo: { full_name: 'x/r' } } }))).length, 0);
  assert.equal((await waiting(pull({ head: { repo: null } }))).length, 0);
});

// Runs report() against a pretend GitHub with these open issues, and lists what it wrote.
async function reported(problems, issues = []) {
  const calls = [];
  await serve((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const path = req.url.replace('/repos/o/r', '');
      if (req.method !== 'GET') assert.equal(req.headers['content-type'], 'application/json');
      if (req.method !== 'GET') calls.push([`${req.method} ${path}`, JSON.parse(body)]);
      if (path === '/labels') res.statusCode = 422; // Already exists
      res.end(JSON.stringify(req.method === 'GET' ? issues : { number: 7 }));
    });
  }, (apiUrl) => report(github({ repo: 'o/r', token: 't', apiUrl }), problems, { owner: 'o' }));
  return calls;
}

const A = { key: 'a', text: 'A is broken' };
const B = { key: 'b', text: 'B is broken' };
const steps = (calls) => calls.map(([call]) => call);

test('says nothing when all is well', async () => assert.deepEqual(await reported([]), []));

test('opens one issue, assigned to the owner', async () => {
  const calls = await reported([A]);
  assert.deepEqual(steps(calls), ['POST /labels', 'POST /issues']);
  assert.deepEqual(calls[1][1].assignees, ['o']);
  assert.match(calls[1][1].body, /A is broken/);
});

test('comments only about new problems, and closes the issue once fixed', async () => {
  const issue = { number: 3, body: (await reported([A]))[1][1].body };
  assert.deepEqual(steps(await reported([A], [issue])), ['PATCH /issues/3']);
  const both = await reported([A, B], [issue]);
  assert.deepEqual(steps(both), ['PATCH /issues/3', 'POST /issues/3/comments']);
  assert.match(both[1][1].body, /B is broken/);
  assert.doesNotMatch(both[1][1].body, /A is broken/);
  const fixed = await reported([], [issue]);
  assert.deepEqual(steps(fixed), ['POST /issues/3/comments', 'PATCH /issues/3']);
  assert.equal(fixed[1][1].state, 'closed');
});

test('a GitHub error fails the check instead of looking healthy', () =>
  serve((req, res) => res.writeHead(500).end(), (apiUrl) =>
    assert.rejects(report(github({ repo: 'o/r', apiUrl }), [], { owner: 'o' }), /returned 500/)));
