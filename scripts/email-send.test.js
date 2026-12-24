const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// A stand-in for the AWS CLI records the event instead of sending it.
let dir;
let log;

before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'email-send-'));
  log = path.join(dir, 'event.json');
  const post = path.join(dir, 'content/posts/2020-01-01-issue');
  fs.mkdirSync(post, { recursive: true });
  fs.writeFileSync(
    path.join(post, 'index.md'),
    '---\ntype: email\nid: 7\ntitle: Issue\npublishedAt: "2020-01-01"\n---\nHello\n'
  );
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(
    path.join(bin, 'aws'),
    `#!/bin/sh\nprintf '%s' "$4" > '${log}'\necho '{"FailedEntryCount":0}'\n`,
    { mode: 0o755 }
  );
});

after(() => fs.rmSync(dir, { recursive: true, force: true }));

const run = (...args) => exec(path.join(__dirname, 'email-send.js'), args);
const runBlog = (...args) => exec(path.join(__dirname, '../cli/index.js'), ['email:send', ...args]);

function exec(script, args) {
  fs.rmSync(log, { force: true });
  const { status } = spawnSync(process.execPath, [script, ...args], {
    cwd: dir,
    env: { ...process.env, PATH: `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}` },
  });
  const event = fs.existsSync(log)
    ? JSON.parse(JSON.parse(fs.readFileSync(log, 'utf8'))[0].Detail)
    : null;
  return { status, event };
}

test('a full send has no test address', () => {
  const { status, event } = run('issue');
  assert.equal(status, 0);
  assert.equal(event.emailId, 7);
  assert.equal('testEmail' in event, false);
});

for (const args of [['issue', '--test', 'me@example.com'], ['--test=me@example.com', 'issue']]) {
  test(`test send keeps its address: ${args.join(' ')}`, () => {
    assert.equal(run(...args).event?.testEmail, 'me@example.com');
  });
}

for (const args of [
  ['issue', '--test'],
  ['issue', '--test', ''],
  ['issue', '--test', 'not-an-address'],
  ['issue', '--test', '--profile', 'www'],
  ['issue', '--tset', 'me@example.com'],
  ['issue', '-test', 'me@example.com'],
  ['issue', 'me@example.com'],
  ['issue', '--dryrun'],
]) {
  test(`sends nothing for: ${args.join(' ')}`, () => {
    const { status, event } = run(...args);
    assert.notEqual(status, 0);
    assert.equal(event, null);
  });
}

test('the blog command passes a test address through', () => {
  assert.equal(runBlog('issue', '--test', 'me@example.com').event?.testEmail, 'me@example.com');
});

// A shell would end the command at the ";" and drop --test.
for (const args of [['issue;', '--test', 'me@example.com'], ['issue', '--test', '']]) {
  test(`the blog command sends nothing for: ${args.join(' ')}`, () => {
    const { status, event } = runBlog(...args);
    assert.notEqual(status, 0);
    assert.equal(event, null);
  });
}

test('a dry run sends nothing', () => {
  const { status, event } = run('issue', '--dry-run');
  assert.equal(status, 0);
  assert.equal(event, null);
});
