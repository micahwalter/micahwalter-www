#!/usr/bin/env node

/**
 * Confirms that a deploy is live and that key pages respond.
 *
 *   node scripts/ci/check-live-site.js --url https://www.micahwalter.com --commit <sha>
 *
 * Waits for /version.json to report the commit (CloudFront can take a few
 * minutes to clear), then checks each page. Exits non-zero on any failure.
 */

const PAGES = [
  ['/', '</html>'],
  ['/posts', '</html>'],
  ['/photos', '</html>'],
  ['/emails', '</html>'],
  ['/feed.xml', '<rss'],
  ['/sitemap.xml', '<urlset'],
  ['/posts.json', '['],
];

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

async function checkPage(baseUrl, path, expected, { attempts = 3, intervalMs }) {
  let problem;
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await sleep(intervalMs);
    try {
      const { status, body } = await get(baseUrl + path);
      if (status === 200 && body.includes(expected)) return null;
      problem = status === 200 ? `missing ${expected}` : `HTTP ${status}`;
    } catch (err) {
      problem = err.message;
    }
  }
  return `${path}: ${problem}`;
}

async function checkLiveSite({ url, commit, timeoutMs = 300000, intervalMs = 10000 }) {
  const baseUrl = url.replace(/\/$/, '');
  await waitForCommit(baseUrl, commit, { timeoutMs, intervalMs });
  const results = await Promise.all(
    PAGES.map(([path, expected]) => checkPage(baseUrl, path, expected, { intervalMs }))
  );
  const failures = results.filter(Boolean);
  if (failures.length > 0) {
    throw new Error(`Live site check failed:\n  ${failures.join('\n  ')}`);
  }
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

if (require.main === module) {
  const url = arg('url');
  const commit = arg('commit');
  if (!url || !commit) {
    console.error('Usage: check-live-site.js --url <base url> --commit <sha>');
    process.exit(2);
  }
  checkLiveSite({ url, commit }).then(
    () => console.log(`${commit} is live and ${PAGES.length} pages responded.`),
    (err) => {
      console.error(err.message);
      process.exit(1);
    }
  );
}

module.exports = { checkLiveSite, PAGES };
