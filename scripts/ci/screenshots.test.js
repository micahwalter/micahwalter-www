const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { builtPage, pagesFor, report, saveImages } = require('./screenshots');

let root;
const write = (name, body = '') => {
  fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
  fs.writeFileSync(path.join(root, name), body);
};
const pages = (...files) => pagesFor(files, { dir: path.join(root, 'out'), root });
const SITE = ['/', '/posts/newest', '/posts', '/photos', '/newsletter'];

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'screenshots-'));
  write('out/posts.json', '[{"slug":"march","type":"email"},{"slug":"newest","type":"blog"}]');
  for (const p of ['index', 'posts', 'photos', 'newsletter', 'exposures', '2025', '2026', 'about', 'posts/newest',
    'posts/hello', 'emails/march', 'sketches/wave', 'topics/ai', 'topics/aws', '2026/04', '2026/12',
    'exposures/0', 'photos/0', 'galleries/_placeholder', 'tags/_placeholder', 'tags', '404', 'micro']) write(`out/${p}.html`);
  const source = (name, ...imports) => write(name, imports.map((i) => `import {\n  X,\n} from "${i}";`).join('\n'));
  source('app/layout.tsx', '@/components/Header');
  source('app/page.tsx', '@/components/Card');
  source('app/posts/page.tsx', '@/components/Card');
  source('app/photos/page.tsx', '@/components/Card');
  source('app/about/page.tsx', '@/components/Card');
  source('app/exposures/page.tsx', '@/components/Intro', '@/components/Card');
  source('app/exposures/[n]/page.tsx', '@/components/Intro', '@/components/Card');
  source('app/galleries/[slug]/page.tsx', '@/components/Gallery');
  source('app/topics/[category]/page.tsx', '@/components/Card');
  source('app/newsletter/page.tsx', './SubscribeForm');
  source('components/Header.tsx', './Menu');
  source('components/Gallery.tsx', './Viewer');
  for (const n of ['Menu', 'Card', 'Intro', 'Viewer', 'Unused']) source(`components/${n}.tsx`);
  source('app/newsletter/SubscribeForm.tsx');
  write('content/posts/2026-01-01-hello/index.md', '---\ntitle: Hi\n---\n');
  write('content/posts/2026-01-02-march/index.md', '---\ntype: email\n---\n');
  write('content/posts/2026-01-03-later/index.md', '---\ndraft: true\n---\n');
});
after(() => fs.rmSync(root, { recursive: true }));

test('a post, an email and a sketch each show their own page', () => {
  assert.deepEqual(pages('content/posts/2026-01-01-hello/index.md').urls, ['/posts/hello']);
  assert.deepEqual(pages('content/posts/2026-01-01-hello/cover.jpg').urls, ['/posts/hello']);
  assert.deepEqual(pages('content/posts/2026-01-02-march/index.md').urls, ['/emails/march']);
  assert.deepEqual(pages('public/sketch-files/wave/sketch.html').urls, ['/sketches/wave']);
});

test('drafts and removed posts are explained instead', () => {
  const { urls, notes } = pages('content/posts/2026-01-03-later/index.md', 'content/posts/2026-01-09-gone/index.md');
  assert.deepEqual(urls, []);
  assert.match(notes[0], /draft/);
  assert.match(notes[1], /removed/);
});

test('a route shows its page, and a dynamic route shows an example', () => {
  assert.deepEqual(pages('app/newsletter/SubscribeForm.tsx').urls, ['/newsletter']);
  assert.deepEqual(pages('app/topics/[category]/page.tsx').urls, ['/topics/aws']);
  assert.deepEqual(pages('app/posts/[slug]/page.tsx').urls, ['/posts/newest']);
  assert.deepEqual(pages('app/[year]/page.tsx').urls, ['/2026']);
  assert.deepEqual(pages('app/[year]/[month]/page.tsx').urls, ['/2026/12']);
  assert.deepEqual(pages('app/tags/[tag]/page.tsx').urls, ['/tags']);
});

test('pages that only work through the API are shown too', () => {
  assert.deepEqual(pages('app/exposures/[n]/page.tsx').urls, ['/exposures/0']);
  assert.deepEqual(pages('components/Viewer.tsx').urls, ['/galleries/_placeholder']);
  const dir = path.join(root, 'out');
  assert.equal(builtPage(dir, '/photos/1234'), path.join(dir, 'photos/0.html'));
  assert.equal(builtPage(dir, '/galleries/spain'), path.join(dir, 'galleries/_placeholder.html'));
  assert.equal(builtPage(dir, '/posts/nope'), null);
});

test('a component shows the pages that use it', () => {
  assert.deepEqual(pages('components/Intro.tsx').urls.sort(), ['/exposures', '/exposures/0']);
  const unused = pages('components/Unused.tsx');
  assert.deepEqual(unused.urls, []);
  assert.match(unused.notes[0], /not used/);
});

test('shared code shows the main pages', () => {
  for (const f of ['components/Header.tsx', 'components/Menu.tsx', 'components/Card.tsx', 'app/globals.css', 'tailwind.config.ts', 'package-lock.json']) {
    assert.deepEqual(pages(f).urls, SITE, f);
  }
});

test('changing the screenshot tool shows the main pages, so it gets tried out', () => {
  assert.deepEqual(pages('scripts/ci/screenshots.js').urls, SITE);
  assert.deepEqual(pages('.github/workflows/screenshots.yml').urls, SITE);
});

test('the 404 and Mastodon pages are shown when they change', () => {
  assert.deepEqual(pages('app/not-found.tsx').urls, ['/404']);
  assert.deepEqual(pages('public/mastodon.json').urls, ['/micro']);
});

test('images are numbered, and the manifest says which page each one shows', () => {
  const folder = path.join(root, 'images');
  const shots = [{ url: '/', top: 'top', image: 'full', notes: [] }, { url: '/x', notes: ['No screenshot: slow'] }];
  saveImages(folder, shots, ['later is a draft']);
  assert.deepEqual(fs.readdirSync(folder).sort(), ['01-full.jpg', '01.jpg', 'manifest.json']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8')), {
    pages: [{ url: '/', file: '01', notes: [] }, { url: '/x', file: null, notes: ['No screenshot: slow'] }],
    notes: ['later is a draft'],
  });
});

test('changes that affect no page show nothing', () => {
  assert.deepEqual(pages('docs/a.md', 'infra/infra.yml', 'scripts/x.js'), { urls: [], notes: [] });
});

test('text in the report is escaped', () => {
  assert.ok(!report([{ url: '/<script>', notes: ['<b>'] }], ['<i>']).match(/<script>|<b>|<i>/));
});
