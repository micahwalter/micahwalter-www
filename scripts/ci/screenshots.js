#!/usr/bin/env node
/**
 * Takes phone-size screenshots of the pages a change affects. Puts them in one
 * HTML file that opens on a phone, and in a folder of images for the comment.
 *
 *   git diff --name-only main | node scripts/ci/screenshots.js --dir out --output screenshots.html --images images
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
const MAIN_PAGES_ABOVE = 6; // Code used on more pages than this shows the main pages instead

// Affects every page, or is this tool itself
const SHARED = /^scripts\/ci\/screenshots\.js$|^\.github\/workflows\/screenshots\.yml$|^app\/[^/]+$|^(tailwind|next|postcss)\.config\.|^package(-lock)?\.json$/;

// Pages that load their content from the photo API. The site serves one built
// file for all of them, as the CloudFront function in infra/infra.yml does.
const API_PAGES = { photos: '0', exposures: '0', galleries: '_placeholder' };
const isApiExample = (url) => Object.entries(API_PAGES).some(([name, file]) => url === `/${name}/${file}`);

// The built page for a URL, or null
function builtPage(dir, url) {
  const [, name, rest] = url.match(/^\/([^/]+)\/([^/]+)$/) || [];
  if (rest && API_PAGES[name]) url = `/${name}/${API_PAGES[name]}`;
  else if (rest === '_placeholder') return null;
  const file = path.join(dir, url === '/' ? 'index.html' : `${url}.html`);
  return fs.existsSync(file) ? file : null;
}

function sourceFiles(root) {
  return ['app', 'components', 'lib'].flatMap((folder) =>
    fs.existsSync(path.join(root, folder))
      ? fs.readdirSync(path.join(root, folder), { recursive: true })
          .filter((name) => /\.tsx?$/.test(name))
          .map((name) => `${folder}/${name}`)
      : []
  );
}

// Every page.tsx and layout.tsx that uses a file, directly or through other files
function routesUsing(file, root) {
  const sources = sourceFiles(root);
  const known = new Set(sources);
  const usedBy = new Map();
  for (const source of sources) {
    const text = fs.readFileSync(path.join(root, source), 'utf8');
    for (const [, name] of text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      if (!/^(@\/|\.)/.test(name)) continue;
      const base = name.startsWith('@/') ? name.slice(2) : path.posix.join(path.posix.dirname(source), name);
      const target = [base, `${base}.tsx`, `${base}.ts`, `${base}/index.tsx`, `${base}/index.ts`].find((f) => known.has(f));
      if (target) usedBy.set(target, [...(usedBy.get(target) || []), source]);
    }
  }
  const found = new Set([file]);
  for (const f of found) for (const user of usedBy.get(f) || []) found.add(user);
  return [...found].filter((f) => /^app\/(.*\/)?(page|layout)\.tsx$/.test(f));
}

// Fills in [slug]-style folders with the last page that was built there.
function exampleUrl(dir, segments) {
  if (segments.length === 2 && segments[1].startsWith('[') && API_PAGES[segments[0]]) {
    return `/${segments[0]}/${API_PAGES[segments[0]]}`;
  }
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
  const main = ['/', newest, '/posts', '/photos', '/newsletter'];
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
    } else if (file === 'app/not-found.tsx') {
      urls.add('/404');
    } else if (file === 'public/mastodon.json') {
      urls.add('/micro');
    } else if (SHARED.test(file)) {
      for (const url of main) urls.add(url);
    } else if (/^(app|components|lib)\/.*\.tsx?$/.test(file)) {
      const routes = routesUsing(file, root);
      if (!routes.length) notes.add(`${file} is not used on any page.`);
      const everywhere = routes.includes('app/layout.tsx') || routes.length > MAIN_PAGES_ABOVE;
      const found = routes.map((route) => {
        const segments = route.split('/').slice(1, -1);
        return segments[0] === 'posts' && segments.length > 1 ? newest : exampleUrl(dir, segments);
      });
      for (const url of everywhere ? main : found) urls.add(url);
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
    const file = path.extname(url) ? path.join(base, url) : builtPage(base, url);
    if (!file || !file.startsWith(base + path.sep) || !fs.existsSync(file)) {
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
    if (isApiExample(url)) {
      // Use the first one its list page links to.
      const list = path.posix.dirname(url);
      await page.goto(`http://localhost:${PORT}${list}`, { waitUntil: 'load', timeout: 30000 });
      const link = page.locator(`main a[href^="${list}/"]`).first();
      url = await link.getAttribute('href', { timeout: 15000 });
    }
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
    const top = await page.screenshot({ type: 'jpeg', quality: 70 }); // Just the first screen
    const image = await page.screenshot({
      type: 'jpeg',
      quality: 70,
      fullPage: true,
      clip: { x: 0, y: 0, width: PHONE.width, height: Math.min(height, MAX_HEIGHT) },
    });
    return { url, top, image, notes: [wide && 'Wider than the screen', height > MAX_HEIGHT && 'Longer than shown'].filter(Boolean) };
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

// Numbered images, and a manifest.json that says which page each one shows
function saveImages(folder, shots, notes) {
  fs.mkdirSync(folder, { recursive: true });
  const pages = shots.map(({ url, top, image, notes: own }, i) => {
    const file = image ? String(i + 1).padStart(2, '0') : null;
    if (file) {
      fs.writeFileSync(path.join(folder, `${file}.jpg`), top);
      fs.writeFileSync(path.join(folder, `${file}-full.jpg`), image);
    }
    return { url, file, notes: own };
  });
  fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify({ pages, notes }));
}

async function main() {
  const { values } = parseArgs({ options: { dir: { type: 'string' }, output: { type: 'string' }, images: { type: 'string' } } });
  if (!values.dir || !values.output) throw new Error('Usage: screenshots.js --dir out --output file.html [--images folder]');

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
    if (values.images) saveImages(values.images, shots, notes);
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

module.exports = { builtPage, pagesFor, report, saveImages };
