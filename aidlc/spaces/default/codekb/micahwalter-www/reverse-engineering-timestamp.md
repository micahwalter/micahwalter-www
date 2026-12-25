# Reverse Engineering Timestamp

## Run Record

- Date: 2026-12-25
- Commit: 009e001bd3c3bf3747ba28a0e509797a0204322e

## Scope of Analysis

```yaml
scope_version: 1
kind: partial
intent: readme-post-filename
fingerprint: 3133e1814abfc7ca757913203da8863062517778
analyzed:
  paths:
    - README.md
    - lib/content.ts
    - cli/index.js
    - scripts/create-post.js
    - scripts/import-photos.js
    - scripts/tag-photos.js
    - scripts/email-send.js
    - scripts/lib/post-writer.js
    - scripts/generate-posts-json.js
    - scripts/generate-rss.js
    - scripts/generate-sitemap.js
  components:
    - README
    - Blog CLI
    - Content Library
    - Post Creator
    - Photo Importer
    - Email Sender
    - Static File Generators
shallow:
  paths:
    - scripts/
    - lib/
    - components/
    - content/
    - infra/photo-upload-lambdas/src/
    - .github/workflows/
    - package.json
    - .gitignore
    - CLAUDE.md
    - docs/factory-log.md
```
