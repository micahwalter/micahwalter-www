const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { classify, labelPullRequest, summarize } = require('./lane-label');

const file = (filename, extra = {}) => ({ filename, status: 'modified', changes: 1, patch: '+x', ...extra });
const laneOf = (...files) => classify(files).lane;

test('green: internal docs only', () => {
  assert.equal(laneOf(file('docs/factory-log.md'), file('README.md'), file('aidlc-docs/audit.md')), 'green');
});

test('yellow: site, posts, dependencies and anything unrecognised', () => {
  for (const f of ['app/page.tsx', 'components/Header.tsx', 'content/posts/2026-01-01-x/index.md',
    'package.json', 'package-lock.json', 'something-new.txt', 'docs.md']) {
    assert.equal(laneOf(file(f)), 'yellow', f);
  }
});

test('red: everything on the "never without you" list', () => {
  for (const f of ['infra/tickets.yml', 'infra/photo-upload-lambdas/README.md', '.github/workflows/checks.yml',
    '.github/copilot-instructions.md', 'CLAUDE.md', 'app/CLAUDE.md', '.claude/settings.json', 'AGENTS.md',
    'scripts/ci/lane-label.js', 'scripts/email-send.js', 'cli/index.js', 'app/newsletter/SubscribeForm.tsx',
    'app/upload/UploadForm.tsx', 'lib/photos-api.ts', 'components/PhotoStaticMap.tsx']) {
    assert.equal(laneOf(file(f)), 'red', f);
  }
});

test('the strictest file wins', () => {
  assert.equal(laneOf(file('docs/a.md'), file('app/page.tsx')), 'yellow');
  assert.equal(laneOf(file('docs/a.md'), file('app/page.tsx'), file('infra/infra.yml')), 'red');
});

test('moving a file out of a red folder is still red', () => {
  assert.equal(laneOf(file('docs/old.yml', { status: 'renamed', previous_filename: 'infra/old.yml' })), 'red');
});

test('moving code into docs is not green', () => {
  assert.equal(laneOf(file('docs/a.tsx', { status: 'renamed', previous_filename: 'app/a.tsx' })), 'yellow');
});

test('deleting content is red, deleting a component is not', () => {
  assert.equal(laneOf(file('content/posts/x/index.md', { status: 'removed' })), 'red');
  assert.equal(laneOf(file('components/Old.tsx', { status: 'removed' })), 'yellow');
});

test('sensitive code in an ordinary file is red', () => {
  assert.equal(laneOf(file('components/New.tsx', { patch: '@@\n+const lat = photo.latitude;' })), 'red');
  assert.equal(laneOf(file('components/New.tsx', { patch: '@@\n-if (unsubscribed) return;\n+\n' })), 'red');
});

test('sensitive words are ignored when unchanged or in a post', () => {
  assert.equal(laneOf(file('components/New.tsx', { patch: '@@ latitude\n latitude\n+x' })), 'yellow');
  assert.equal(laneOf(file('content/posts/x/index.md', { patch: '+my newsletter subscribers' })), 'yellow');
});

test('code whose diff GitHub leaves out is red, but images are not', () => {
  assert.equal(laneOf(file('app/big.tsx', { patch: undefined, changes: 9000 })), 'red');
  assert.equal(laneOf(file('public/a.png', { patch: undefined, changes: 0 })), 'yellow');
});

test('an incomplete file list is red and an empty one is not green', () => {
  assert.equal(classify([file('docs/a.md')], 2).lane, 'red');
  assert.equal(classify([]).lane, 'yellow');
});

test('file names cannot break out of the summary', () => {
  const text = summarize(classify([file('app/a`\n::error::hi.tsx')]));
  assert.ok(!text.includes('\n::error'));
  assert.equal(text.split('`').length, 3);
});

test('red: agent conventions and the photo migration script', () => {
  assert.equal(laneOf(file('aidlc-docs/workflow-conventions.md')), 'red');
  assert.equal(laneOf(file('aidlc/spaces/default/memory/project.md')), 'red');
  assert.equal(laneOf(file('scripts/migrate-photos.js')), 'red');
});

test('code inside docs folders is not green, and is checked for sensitive changes', () => {
  assert.equal(laneOf(file('docs/helper.js')), 'yellow');
  assert.equal(laneOf(file('docs/helper.js', { patch: '+const passcode = input;' })), 'red');
  assert.equal(laneOf(file('docs/diagram.png', { patch: undefined, changes: 0 })), 'green');
});

test('scripts inside HTML pages are checked', () => {
  assert.equal(laneOf(file('public/sketch-files/a/sketch.html', { patch: '+show(photo.latitude)' })), 'red');
});

test('new code that sends email or deletes files is red', () => {
  for (const patch of ["+  Source: 'newsletter.campaigns',", "+  DetailType: 'NewsletterSendRequested',",
    '+await ses.send(new SendEmailCommand(input));', '+client.SendBulkTemplatedEmail(ctx, in)',
    "+fs.rmSync('content/posts', { recursive: true });", '+await fs.promises.unlink(path);', '+rm -rf content']) {
    assert.equal(laneOf(file('scripts/new.js', { patch })), 'red', patch);
  }
  assert.equal(laneOf(file('scripts/new.js', { patch: '+const form = platform(x);' })), 'yellow');
});

test('moving a post where the site no longer loads it is red', () => {
  const from = 'content/posts/2026-01-01-x/index.md';
  const move = (to) => laneOf(file(to, { status: 'renamed', previous_filename: from }));
  assert.equal(move('docs/archive.md'), 'red');
  assert.equal(move('content/posts/2026-01-01-x/archive.md'), 'red');
  assert.equal(move('content/posts/2026-01-02-x/index.md'), 'yellow');
});

async function withGitHub({ labels, files }, run) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      const path = decodeURIComponent(url.pathname.replace('/repos/o/r', ''));
      if (req.method !== 'GET') calls.push([req.method, path, body && JSON.parse(body)]);
      let out = {};
      if (path === '/pulls/1') out = { changed_files: files.length, labels: labels.map((name) => ({ name })) };
      if (path === '/pulls/1/files') {
        const page = Number(url.searchParams.get('page'));
        out = files.slice((page - 1) * 100, page * 100);
      }
      if (path === '/labels') res.statusCode = 422; // Already exists
      res.end(JSON.stringify(out));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await run({ repo: 'o/r', pr: '1', token: 't', apiUrl: `http://127.0.0.1:${server.address().port}` }, calls);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

test('replaces an old lane label and leaves other labels alone', () =>
  withGitHub({ labels: ['bug', 'lane: green'], files: [file('infra/infra.yml')] }, async (opts, calls) => {
    await labelPullRequest(opts);
    assert.deepEqual(calls.slice(1), [
      ['POST', '/issues/1/labels', { labels: ['lane: red'] }],
      ['DELETE', '/issues/1/labels/lane: green', ''],
    ]);
  }));

test('changes nothing when the label is already right, or in a dry run', () =>
  withGitHub({ labels: ['lane: yellow'], files: [file('app/page.tsx')] }, async (opts, calls) => {
    await labelPullRequest(opts);
    await labelPullRequest({ ...opts, dryRun: true });
    assert.deepEqual(calls, []);
  }));

test('reads every page of files', () => {
  const files = Array.from({ length: 150 }, (_, i) => file(`docs/${i}.md`));
  files.push(file('infra/infra.yml'));
  return withGitHub({ labels: [], files }, async (opts) => {
    assert.equal((await labelPullRequest(opts)).lane, 'red');
  });
});

test('red: scripts that publish to production or handle photo metadata, and the lane rules', () => {
  for (const f of ['scripts/publish-static-html-routing-function.js', 'scripts/optimize-images.js', 'docs/software-factory.md']) {
    assert.equal(laneOf(file(f)), 'red', f);
  }
});

test('red: GPS helpers, kept photo metadata and data deletion in any code file', () => {
  for (const line of ['extractGps(buffer)', 'sharp(a).withMetadata()', 'image.keepExif()', 'new DeleteCommand({})',
    'new DeleteItemCommand({})', '{ DeleteRequest: { Key } }', 's3.deleteObject({})']) {
    assert.equal(laneOf(file('scripts/new.js', { patch: `@@\n+${line}` })), 'red', line);
  }
});

test('turning published content into a draft is red, other draft edits are not', () => {
  const lane = (patch, extra) => laneOf(file('content/sketches/x/index.md', { patch, ...extra }));
  assert.equal(lane('@@\n-draft: false\n+draft: true'), 'red');
  assert.equal(lane('@@\n title: x\n+draft: true'), 'red');
  assert.equal(lane('@@\n-draft: true\n+draft: false'), 'yellow');
  assert.equal(lane('@@\n draft: true\n+more'), 'yellow');
  assert.equal(lane('@@\n+draft: true', { status: 'added' }), 'yellow');
  assert.equal(lane(undefined, { changes: 9000 }), 'red');
});

test('moving a sketch or gallery where the site stops loading it is red', () => {
  const lane = (from, to) => laneOf(file(to, { status: 'renamed', previous_filename: from }));
  assert.equal(lane('content/sketches/a/index.md', 'content/sketches/a/archive.md'), 'red');
  assert.equal(lane('content/galleries/a/index.md', 'content/posts/a/index.md'), 'red');
  assert.equal(lane('content/sketches/a/index.md', 'content/sketches/b/index.md'), 'yellow');
});

test('unclear draft changes are red', () => {
  const lane = (patch) => laneOf(file('content/posts/x/index.md', { patch }));
  for (const patch of ['-draft: null\n+draft: true', '-draft: 0\n+draft: true', '-draft:\n+draft: true', '-draft: False\n+draft: true',
    '+"draft": true', "+'draft' : true", '+draft : yes']) {
    assert.equal(lane(`@@\n${patch}`), 'red', patch);
  }
  // The old value can't be read from the diff alone: this post was published, and only its text said draft.
  assert.equal(lane('@@\n-draft: false\n+draft: true\n@@\n-draft: true'), 'red');
  assert.equal(lane('@@\n+draft: False\n+excerpt: x'), 'yellow');
  assert.equal(lane('@@\n+drafting: true'), 'yellow');
});
