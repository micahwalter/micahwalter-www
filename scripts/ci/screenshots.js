#!/usr/bin/env node
/**
 * Takes phone-size screenshots of the pages a change affects, and puts them in
 * one HTML file that opens on a phone.
 *
 *   git diff --name-only main | node scripts/ci/screenshots.js --dir out --output screenshots.html
 *
 * Needs a production build in --dir and playwright-core. Uses the installed
 * Chrome, or the browser at SCREENSHOT_BROWSER.
 */

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { parseArgs } = require('node:util');
const matter = require('gray-matter');

const PHONE = { width: 390, height: 844 };
const MAX_HEIGHT = 3000; // Long posts are cut off here
const MAX_PAGES = 12;
const PORT = 3000; // The photo API only answers www.micahwalter.com and localhost:3000

// Code behind every page, or this tool itself
const SHARED = /^(components|lib)\/|^scripts\/ci\/screenshots\.js$|^\.github\/workflows\/screenshots\.yml$|^app\/[^/]+$|^(tailwind|next|postcss)\.config\.|^package(-lock)?\.json$/;

// The built page for a URL, or null. Placeholder pages only work on the live site.
function builtPage(dir, url) {
  if (/\/(0|_placeholder)$/.test(url)) return null;
  const file = path.join(dir, url === '/' ? 'index.html' : `${url}.html`);
  return fs.existsSync(file) ? file : null;
}

// Fills in [slug]-style folders with the last page that was built there.
function exampleUrl(dir, segments) {
  let url = '';
  for (const [i, segment] of segments.entries()) {
    if (!segment.startsWith('[')) {
      url += `/${segment}`;
      continue;
    }
    const folder = path.join(dir, url);
    const names = fs.existsSync(folder) ? fs.readdirSync(folder) : [];
    const options = names
      .filter((n) => n.endsWith('.html'))
      .map((n) => n.slice(0, -5))
      .filter((n) => !segment.includes('year') || /^\d{4}$/.test(n))
      .filter((n) => i === segments.length - 1 || names.includes(n))
      .filter((n) => builtPage(dir, `${url}/${n}`))
      .sort();
    if (!options.length) return url || '/';
    url += `/${options.at(-1)}`;
  }
  return url || '/';
}

function pagesFor(files, { dir, root = '.' }) {
  const posts = JSON.parse(fs.readFileSync(path.join(dir, 'posts.json'), 'utf8'));
  const newest = `/posts/${posts.find((post) => !post.type || post.type === 'blog').slug}`;
  const urls = new Set();
  const notes = new Set();

  for (const file of files) {
    const parts = file.split('/');
    if (file.startsWith('content/posts/') && parts.length > 3) {
      const index = path.join(root, ...parts.slice(0, 3), 'index.md');
      if (!fs.existsSync(index)) {
        notes.add(`${parts[2]} was removed or moved.`);
        continue;
      }
      const { data } = matter(fs.readFileSync(index, 'utf8'));
      if (data.draft) {
        notes.add(`${parts[2]} is a draft, so it has no page yet.`);
      } else if (data.type === 'photo') {
        urls.add('/photos');
      } else {
        const slug = parts[2].replace(/^\d{4}-\d{2}-\d{2}-/, '');
        urls.add(`/${data.type === 'email' ? 'emails' : 'posts'}/${slug}`);
      }
    } else if (/^(content\/sketches|public\/sketch-files)\//.test(file)) {
      urls.add(`/sketches/${parts[2]}`);
    } else if (SHARED.test(file)) {
      for (const url of ['/', newest, '/posts', '/photos', '/newsletter']) urls.add(url);
    } else if (parts[0] === 'app') {
      const segments = parts.slice(1, -1);
      urls.add(segments[0] === 'posts' && segments.length > 1 ? newest : exampleUrl(dir, segments));
    }
  }

  const built = [...urls].filter((url) => {
    if (builtPage(dir, url)) return true;
    notes.add(`${url} is not in the build.`);
    return false;
  });
  if (built.length > MAX_PAGES) notes.add(`${built.length - MAX_PAGES} more changed pages are not shown.`);
  return { urls: built.slice(0, MAX_PAGES), notes: [...notes] };
}

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2',
};

function serve(dir) {
  const base = path.resolve(dir);
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const name = url === '/' ? '/index.html' : path.extname(url) ? url : `${url}.html`;
    const file = path.join(base, name);
    if (!file.startsWith(base + path.sep) || !fs.existsSync(file)) {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream');
    return fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}

async function shoot(context, url) {
  const page = await context.newPage();
  try {
    await page.goto(`http://localhost:${PORT}${url}`, { waitUntil: 'load', timeout: 30000 });
    // Scroll through so images that load late are there, then let the page settle.
    await page.evaluate(async (max) => {
      for (let y = 0; y < Math.min(document.body.scrollHeight, max); y += 600) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 100));
      }
      window.scrollTo(0, 0);
    }, MAX_HEIGHT);
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    const image = await page.screenshot({
      type: 'jpeg',
      quality: 70,
      fullPage: true,
      clip: { x: 0, y: 0, width: PHONE.width, height: Math.min(height, MAX_HEIGHT) },
    });
    return { url, image, notes: [wide && 'Wider than the screen', height > MAX_HEIGHT && 'Cut off'].filter(Boolean) };
  } catch (err) {
    return { url, notes: [`No screenshot: ${err.message.split('\n')[0]}`] };
  } finally {
    await page.close();
  }
}

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function report(shots, notes) {
  const sections = shots.map(
    ({ url, image, notes: own }) => `<h2>${escape(url)}</h2>
${own.map((n) => `<p>${escape(n)}</p>`).join('\n')}
${image ? `<img alt="" src="data:image/jpeg;base64,${image.toString('base64')}">` : ''}`
  );
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Screenshots</title>
<style>
body { font: 16px system-ui; margin: 0 auto; max-width: 420px; padding: 12px; background: #ddd; color: #191919 }
img { width: 100%; border: 1px solid #999 }
h2 { font-size: 18px; margin: 32px 0 8px; overflow-wrap: anywhere }
</style>
<h1>Screenshots</h1>
${notes.map((n) => `<p>${escape(n)}</p>`).join('\n')}
${sections.join('\n')}
</html>
`;
}

async function main() {
  const { values } = parseArgs({ options: { dir: { type: 'string' }, output: { type: 'string' } } });
  if (!values.dir || !values.output) throw new Error('Usage: screenshots.js --dir out --output file.html');

  const files = fs.readFileSync(0, 'utf8').split('\n').filter(Boolean);
  const { urls, notes } = pagesFor(files, { dir: values.dir });
  for (const note of notes) console.log(JSON.stringify(note));
  if (!urls.length) {
    console.log('No pages to show.');
    return;
  }

  const { chromium } = require('playwright-core');
  const server = await serve(values.dir);
  const browser = await chromium.launch(
    process.env.SCREENSHOT_BROWSER ? { executablePath: process.env.SCREENSHOT_BROWSER } : { channel: 'chrome' }
  );
  try {
    const context = await browser.newContext({
      viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
    });
    // Don't count these visits.
    await context.route('**://cdn.usefathom.com/**', (route) => route.abort());
    const shots = [];
    for (let i = 0; i < urls.length; i += 4) {
      shots.push(...(await Promise.all(urls.slice(i, i + 4).map((url) => shoot(context, url)))));
    }
    for (const { url, notes: own } of shots) console.log(JSON.stringify([url, ...own]));
    if (!shots.some((s) => s.image)) throw new Error('Every screenshot failed.');
    fs.writeFileSync(values.output, report(shots, notes));
  } finally {
    await browser.close();
    server.close();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { pagesFor, report };
