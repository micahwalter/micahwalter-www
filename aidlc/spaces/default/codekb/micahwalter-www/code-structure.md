# Code Structure

## Organization

| Path | Holds | Scan |
|------|-------|------|
| `cli/` | The `blog` command | Deep |
| `scripts/` | CLI commands, build scripts, migrations, CI helpers | Partly deep |
| `lib/` | Site code; `content.ts` reads posts | `content.ts` deep |
| `content/posts/` | One folder per post | Names only |
| `app/`, `components/` | Pages and UI | Not deep |
| `infra/` | AWS templates and Lambdas | Not deep |

## File Classification

| File | Category |
|------|----------|
| `lib/content.ts` | Repository (reads posts) |
| `cli/index.js` | Handler (runs commands) |
| `scripts/create-post.js`, `scripts/lib/post-writer.js` | Service (write `index.md`) |
| `scripts/import-photos.js`, `scripts/tag-photos.js` | Service (photos in DynamoDB) |
| `scripts/email-send.js` | Service (reads `index.md`, sends an event) |
| `scripts/generate-*.js` | Service (build files) |

## Where `index.md` Is Named

- **Written**: `scripts/create-post.js:107`, `scripts/lib/post-writer.js:32` (used for WordPress migration).
- **Read**: `lib/content.ts:49`, `scripts/generate-posts-json.js:21`, `scripts/generate-rss.js:23`, `scripts/generate-sitemap.js:26`, `scripts/email-send.js:182`.
- **Read and updated**: `scripts/tag-photos.js:273`, for older markdown photos.

Several one-off scripts and the post ID workflow also use `index.md`. The README lines that differ are listed in `code-quality-assessment.md`.

## Code Patterns

- Site code is TypeScript. Scripts are CommonJS JavaScript.
- Each script finds `content/posts` from the current folder, so it must run from the project root.
