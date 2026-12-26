#!/usr/bin/env node
/**
 * Morning check of the live site, its APIs, deploys and waiting pull requests.
 * Opens one issue when something needs attention, and closes it once it's fixed.
 *
 *   node scripts/ci/health-check.js --repo owner/name [--test] [--dry-run]
 *
 * --test reports a made-up problem, to check that the notification arrives.
 */

const { appendFileSync } = require('node:fs');
const tls = require('node:tls');
const { parseArgs } = require('node:util');
const { assetsIn } = require('./check-live-site');

const SITE = 'https://www.micahwalter.com';
const APEX = 'https://micahwalter.com';
const API = 'https://api.micahwalter.com';
const LABEL = 'health check';
const BOT = 'github-actions[bot]';
const CERTIFICATE_DAYS = 14;
const WAITING_DAYS = 2;
const DAY = 24 * 60 * 60 * 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Runs a check up to three times, so one dropped connection isn't reported.
async function attempt(key, label, check, delayMs) {
  let message;
  for (let i = 0; i < 3; i++) {
    if (i) await sleep(delayMs);
    try {
      await check();
      return [];
    } catch (err) {
      message = err.cause?.code || err.message;
    }
  }
  return [{ key, text: `${label}: ${message}` }];
}

async function get(url, options) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000), ...options });
  return { status: res.status, location: res.headers.get('location'), body: await res.text() };
}

async function getOk(url) {
  const { status, body } = await get(url);
  if (status !== 200) throw new Error(`HTTP ${status}`);
  return body;
}

function certificateDays(host) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port: 443, servername: host, timeout: 15000 }, () => {
      resolve((Date.parse(socket.getPeerCertificate().valid_to) - Date.now()) / DAY);
      socket.end();
    });
    socket.on('error', reject);
    socket.on('timeout', () => socket.destroy(new Error('timed out')));
  });
}

async function checkSite({ site = SITE, apex = APEX, api = API, delayMs = 10000, certificate = certificateDays }) {
  const page = (path, contains) => async () => {
    const html = await getOk(site + path);
    if (!html.includes(contains)) throw new Error('the page looks wrong');
    const assets = assetsIn(html);
    if (!assets.length) throw new Error('the page has no scripts or styles');
    await Promise.all(assets.map((asset) => getOk(site + asset).catch((err) => {
      throw new Error(`${asset} failed (${err.message})`);
    })));
  };
  const results = await Promise.all([
    ...['/', '/posts', '/photos', '/newsletter'].map((path) =>
      attempt(`page ${path}`, `The page \`${path}\` isn't working`, page(path, '</html>'), delayMs)),
    attempt('newest post', "The newest post isn't working", async () => {
      const newest = JSON.parse(await getOk(`${site}/posts.json`)).find((post) => post.type !== 'photo');
      await page(`/${newest.type === 'email' ? 'emails' : 'posts'}/${newest.slug}`, '</html>')();
    }, delayMs),
    attempt('feed', "The RSS feed isn't working", async () => {
      if (!(await getOk(`${site}/feed.xml`)).includes('<item>')) throw new Error('it has no posts');
    }, delayMs),
    attempt('apex', "The address without `www` doesn't redirect", async () => {
      const { status, location } = await get(apex, { redirect: 'manual' });
      if (status !== 301) throw new Error(`HTTP ${status}`);
      if (new URL(location, apex).origin !== new URL(site).origin) throw new Error('it goes to another address');
    }, delayMs),
    attempt('photo api', "The photo API isn't working", async () => {
      const { items } = JSON.parse(await getOk(`${api}/photos/?limit=1`));
      if (!items?.length) throw new Error('it returned no photos');
    }, delayMs),
    attempt('newsletter api', "The newsletter API isn't answering, so sign-ups may fail", () =>
      getOk(`${api}/newsletter/health`), delayMs),
    ...[site, apex, api].map((url) => new URL(url).hostname).map((host) =>
      attempt(`certificate ${host}`, `The security certificate for ${host}`, async () => {
        const days = await certificate(host);
        if (days < CERTIFICATE_DAYS) throw new Error(`expires within ${CERTIFICATE_DAYS} days`);
      }, delayMs)),
  ]);
  return results.flat();
}

function github({ repo, token, apiUrl = 'https://api.github.com' }) {
  return async (method, path, body, okStatuses = []) => {
    const res = await fetch(`${apiUrl}/repos/${repo}${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok && !okStatuses.includes(res.status)) {
      throw new Error(`${method} ${path} returned ${res.status}`);
    }
    return res.json().catch(() => null);
  };
}

// Workflows on main whose latest run failed, whatever day that was.
async function checkWorkflows(gh) {
  const { workflows } = await gh('GET', '/actions/workflows?per_page=100');
  const active = workflows.filter((w) => w.state === 'active' && w.path.startsWith('.github/workflows/'));
  const problems = await Promise.all(active.map(async ({ id, name, path }) => {
    if (path.endsWith('/health-check.yml')) return [];
    const { workflow_runs: runs } = await gh('GET', `/actions/workflows/${id}/runs?branch=main&status=completed&per_page=10`);
    const latest = runs.find((run) => run.event !== 'pull_request' && !['cancelled', 'skipped'].includes(run.conclusion));
    if (!latest || ['success', 'neutral'].includes(latest.conclusion)) return [];
    return [{ key: `workflow ${path}`, text: `"${name}" failed on ${latest.created_at.slice(0, 10)}: ${latest.html_url}` }];
  }));
  return problems.flat();
}

// The live site should be the version that was last deployed.
async function checkVersion(gh, { site = SITE, delayMs = 10000 }) {
  return attempt('version', "The live site isn't the version that was last deployed", async () => {
    const { workflow_runs: runs } = await gh('GET', '/actions/workflows/deploy.yml/runs?branch=main&per_page=20');
    // A deploy that's running, or that failed part-way, may have changed the site already.
    if (runs[0]?.conclusion !== 'success') return;
    const { commit } = JSON.parse(await getOk(`${site}/version.json`));
    if (commit !== runs[0].head_sha) {
      throw new Error(`it has ${String(commit).slice(0, 7)}, expected ${runs[0].head_sha.slice(0, 7)}`);
    }
  }, delayMs);
}

async function checkPullRequests(gh, { now = Date.now() }) {
  const pulls = await gh('GET', '/pulls?state=open&per_page=100');
  const owner = (pull) => pull.head.repo?.full_name === pull.base.repo.full_name;
  return pulls
    .filter((pull) => !pull.draft && owner(pull) && now - Date.parse(pull.updated_at) > WAITING_DAYS * DAY)
    // Only the number, because anyone can choose a title.
    .map((pull) => ({ key: `pull ${pull.number}`, text: `Pull request #${pull.number} has been waiting for more than ${WAITING_DAYS} days` }));
}

const MARKER = /<!-- health-check (\[.*\]) -->/;

function issueBody(problems) {
  return [
    ...problems.map(({ text }) => `- ${text}`),
    '',
    'To fix it, ask Claude Code to look at this issue. It closes by itself once everything passes.',
    '',
    `<!-- health-check ${JSON.stringify(problems.map(({ key }) => key)).replace(/--/g, '')} -->`,
  ].join('\n');
}

// One open issue at a time. It only notifies when there's a new problem or all is well again.
async function report(gh, problems, { owner }) {
  const issues = await gh('GET', `/issues?state=open&labels=${encodeURIComponent(LABEL)}&creator=${encodeURIComponent(BOT)}&per_page=10`);
  const issue = issues.find((i) => !i.pull_request);
  if (!problems.length) {
    if (!issue) return 'All well';
    await gh('POST', `/issues/${issue.number}/comments`, { body: 'Everything passes again.' });
    await gh('PATCH', `/issues/${issue.number}`, { state: 'closed', state_reason: 'completed' });
    return `Closed #${issue.number}`;
  }
  const title = problems.length === 1 ? 'Health check: 1 problem' : `Health check: ${problems.length} problems`;
  const body = issueBody(problems);
  if (!issue) {
    // 422 means the label already exists.
    await gh('POST', '/labels', { name: LABEL, color: 'd93f0b', description: 'Opened by the morning health check' }, [422]);
    const created = await gh('POST', '/issues', { title, body, labels: [LABEL], assignees: [owner] });
    return `Opened #${created.number}`;
  }
  const known = JSON.parse(MARKER.exec(issue.body || '')?.[1] || '[]');
  const added = problems.filter(({ key }) => !known.includes(key));
  await gh('PATCH', `/issues/${issue.number}`, { title, body });
  if (added.length) {
    await gh('POST', `/issues/${issue.number}/comments`, { body: ['New since the last check:', '', ...added.map(({ text }) => `- ${text}`)].join('\n') });
  }
  return `Updated #${issue.number}`;
}

async function main() {
  const { values } = parseArgs({
    options: { repo: { type: 'string' }, test: { type: 'boolean' }, 'dry-run': { type: 'boolean' } },
  });
  if (!/^[\w.-]+\/[\w.-]+$/.test(values.repo || '')) {
    throw new Error('Usage: health-check.js --repo owner/name [--test] [--dry-run]');
  }
  const gh = github({ repo: values.repo, token: process.env.GH_TOKEN });
  const problems = (
    await Promise.all([checkSite({}), checkVersion(gh, {}), checkWorkflows(gh), checkPullRequests(gh, {})])
  ).flat();
  if (values.test) problems.push({ key: 'test', text: 'This is a test. Nothing is wrong.' });
  const lines = problems.length ? problems.map(({ text }) => `- ${text}`) : ['Everything passes.'];
  if (!values['dry-run']) lines.push('', await report(gh, problems, { owner: values.repo.split('/')[0] }));
  console.log(lines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { checkSite, checkVersion, checkWorkflows, checkPullRequests, github, report };
