#!/usr/bin/env node

/**
 * Confirms that a deploy is live and that key pages match the build.
 *
 *   node scripts/ci/check-live-site.js --url https://www.micahwalter.com --commit <sha> --dir out
 *
 * Waits for /version.json to report the commit (CloudFront can take a few
 * minutes to clear), then compares key pages and the newest post with the files
 * in --dir, and checks that their scripts, styles and fonts load. Exits non-zero
 * on any failure.
 */

const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const PAGES = ['/', '/posts', '/photos', '/emails', '/feed.xml', '/sitemap.xml', '/posts.json'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function get(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  return { status: res.status, body: await res.text() };
}

async function waitForCommit(baseUrl, commit, { timeoutMs, intervalMs }) {
  const deadline = Date.now() + timeoutMs;
  let last;
  for (;;) {
    try {
      const { status, body } = await get(`${baseUrl}/version.json`);
      if (status === 200 && JSON.parse(body).commit === commit) return;
      last = `HTTP ${status}: ${body.slice(0, 100)}`;
    } catch (err) {
      last = err.message;
    }
    if (Date.now() + intervalMs > deadline) {
      throw new Error(`Commit ${commit} is not live. Last response: ${last}`);
    }
    await sleep(intervalMs);
  }
}

// The file in the build that a URL is served from.
function builtFile(dir, path) {
  const name = path === '/' ? '/index.html' : /\.[a-z]+$/.test(path) ? path : `${path}.html`;
  return readFileSync(join(dir, name), 'utf8');
}

// Retries until the live page is the same as the built one. Old copies of files
// that are cached for a long time (feed.xml, sitemap.xml) can outlive version.json.
async function checkPage(baseUrl, path, built, { deadline, intervalMs }) {
  for (;;) {
    let problem;
    try {
      const { status, body } = await get(baseUrl + path);
      if (status === 200 && body === built) return null;
      problem = status === 200 ? 'does not match the new build' : `HTTP ${status}`;
    } catch (err) {
      problem = err.message;
    }
    if (Date.now() + intervalMs > deadline) return `${path}: ${problem}`;
    await sleep(intervalMs);
  }
}

// Every script, stylesheet and font the page needs to work.
function assetsIn(html) {
  return [...new Set(html.match(/\/_next\/static\/[^"'\\\s)?]+\.(?:js|css|woff2)/g) || [])];
}

async function checkAsset(baseUrl, path, { deadline, intervalMs }) {
  for (;;) {
    let problem;
    try {
      const { status } = await get(baseUrl + path);
      if (status === 200) return null;
      problem = `HTTP ${status}`;
    } catch (err) {
      problem = err.message;
    }
    if (Date.now() + intervalMs > deadline) return `${path}: ${problem}`;
    await sleep(intervalMs);
  }
}

async function checkLiveSite({ url, commit, dir, timeoutMs = 300000, intervalMs = 10000 }) {
  const baseUrl = url.replace(/\/$/, '');
  // Read the build first, so a broken one fails straight away.
  const latest = JSON.parse(builtFile(dir, '/posts.json')).find((post) => post.type !== 'photo');
  const latestPath = `/${latest.type === 'email' ? 'emails' : 'posts'}/${latest.slug}`;
  const pages = [...PAGES, latestPath].map((path) => [path, builtFile(dir, path)]);
  for (const [path, built] of pages) {
    if (!built.trim()) throw new Error(`${path} is empty in the build`);
  }
  const assets = assetsIn(pages.filter(([path]) => !/\.[a-z]+$/.test(path)).map(([, built]) => built).join('\n'));
  if (!assets.length) throw new Error('The build has no scripts or styles');

  await waitForCommit(baseUrl, commit, { timeoutMs, intervalMs });
  const deadline = Date.now() + timeoutMs;
  const failures = (
    await Promise.all([
      ...pages.map(([path, built]) => checkPage(baseUrl, path, built, { deadline, intervalMs })),
      ...assets.map((path) => checkAsset(baseUrl, path, { deadline, intervalMs })),
    ])
  ).filter(Boolean);
  if (failures.length > 0) {
    throw new Error(`Live site check failed:\n  ${failures.join('\n  ')}`);
  }
  return { pages: pages.length, assets: assets.length };
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

if (require.main === module) {
  const url = arg('url');
  const commit = arg('commit');
  const dir = arg('dir');
  if (!url || !commit || !dir) {
    console.error('Usage: check-live-site.js --url <base url> --commit <sha> --dir <build folder>');
    process.exit(2);
  }
  checkLiveSite({ url, commit, dir }).then(
    ({ pages, assets }) => console.log(`${commit} is live. ${pages} pages match the build and ${assets} assets load.`),
    (err) => {
      console.error(err.message);
      process.exit(1);
    }
  );
}

module.exports = { assetsIn, checkLiveSite, PAGES };
