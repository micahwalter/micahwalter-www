# Developer Code Scan: micahwalter-www

Focused scan of how post files are named, created and read, and how the README describes them.

## Developer Code Scan Results

### Scan Coverage

- **Analyzed deeply**:
  - `README.md`
  - `lib/content.ts`
  - `cli/index.js`
  - `scripts/create-post.js`
  - `scripts/import-photos.js`
  - `scripts/tag-photos.js`
  - `scripts/email-send.js`
  - `scripts/lib/post-writer.js`
  - `scripts/generate-posts-json.js`
  - `scripts/generate-rss.js`
  - `scripts/generate-sitemap.js`
- **Skimmed only**:
  - Other files in `scripts/`, `lib/`, `components/` and `infra/photo-upload-lambdas/src/` (search matches for the file name only)
  - `content/` (file names and `type` values only)
  - `.github/workflows/`, `package.json`, `.gitignore`, `CLAUDE.md`, `docs/factory-log.md`
- **Left out**:
  - `node_modules/`, `.next/`, `out/`, `.optimized-images/`
  - AI-DLC's own install (`.claude/`, `aidlc/`)

### Packages Found

- `micahwalter-www` — npm package, private — TypeScript and JavaScript — the site and the `blog` CLI

### Build System

- **Type**: npm, Next.js static export
- **Config Files**: `package.json`
- **Build Dependencies**: `prebuild` runs `fetch-mastodon.js`, `generate-posts-json.js`, `generate-rss.js` and `generate-sitemap.js` before `next build`

### APIs Discovered

- CLI — `cli/index.js` — 13 commands, including `help`
- Module — `lib/content.ts` — post lookup and filter functions
- No HTTP endpoints in the deeply read files

### Frameworks & Libraries

Ranges as declared in `package.json`:

- `next` — ^15.1.6 — site framework
- `react` — ^19.0.0 — UI
- `gray-matter` — ^4.0.3 — frontmatter parsing
- `typescript` — ^5 — types

### File Name Findings

**Code uses `index.md` everywhere.** No file in `scripts/`, `lib/`, `cli/`, `infra/` or `.github/` names `index.mdx`. All tracked posts are `index.md`; there are no tracked `.mdx` files under `content/`.

Every README line with `index.mdx` (10 lines):

| Line | Post type | What the README says | Is `index.md` what the code uses? |
|------|-----------|----------------------|-----------------------------------|
| 175 | Blog | `blog post:new` creates it | Yes. Written at `scripts/create-post.js:107` |
| 183 | Blog | Create it by hand | Yes. Read at `lib/content.ts:49` |
| 251 | Blog | Content structure tree | Yes. Same reader |
| 254 | Blog | Content structure tree | Yes. Same reader |
| 297 | Photo | `photos:import` generates it | **No file is written.** The import saves to DynamoDB and stages only the image (`scripts/import-photos.js:88`, `:241-245`) |
| 344 | Photo | Photo structure tree | Only for older markdown photos. `index.md` is still the name read (`lib/content.ts:49`, `scripts/tag-photos.js:273`), but the import no longer creates it |
| 347 | Photo | Photo structure tree | Same as 344 |
| 418 | Photo | Edit the generated file after import | **No such file after an import.** Same cause as 297 |
| 556 | Blog | `git add` the post | Yes. Same file as 175 |
| 830 | Email | Create an email post | Yes. Read at `scripts/email-send.js:182` and `lib/content.ts:49` |

README line 454 already says `index.md`, in the web photo upload diagram.

### Test Coverage

- **Test Directories**: `scripts/`, `scripts/ci/`, `infra/cloudfront/`, `infra/photo-upload-lambdas/src/lib/` (from the `test` script)
- **Test Frameworks**: Node's built-in test runner
- **Coverage Config**: none seen in `package.json`

### Code Quality Indicators

- **Linting**: `npm run lint` is not configured (`CLAUDE.md`)
- **CI/CD**: `.github/workflows/checks.yml` builds the site and runs the tests on pull requests
- **Documentation**: detailed README, partly out of date (see below)

### Technical Debt Signals

- README photo sections describe markdown photo posts; photos now go to DynamoDB (`docs/factory-log.md:192-193` notes this too)
- README line 454 says the web upload commits `index.md`; a comment in `infra/photo-upload-lambdas/src/process.js:5` says it makes no GitHub commit
- `.gitignore:62` re-includes `index.mdx`. No ignore rule matches `index.md`, so it has no effect today
- `getAllPosts()` is repeated in `lib/content.ts` and three generator scripts, each with its own `index.md` path

## Handoff Summary

- **Intent-relevant finding**: the README is wrong on 10 lines: 175, 183, 251, 254, 297, 344, 347, 418, 556 and 830. `index.md` is the right name on all of them (`lib/content.ts:49`).
- **Risks / follow-up**:
  - After the rename, lines 297 and 418 will still describe a file the photo import does not create. Lines 344 and 347 will show a layout it no longer produces. Correcting that is more than a file name change, which the person ruled out.
  - "MDX" as a format name (for example lines 51, 162 and 555) is not a file name.
  - `.gitignore:62` also has the old name, but the request is only about the README.
