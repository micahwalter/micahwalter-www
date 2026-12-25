# Component Inventory

Components in the scanned area. File name details are in `code-structure.md`.

## README

- **Files**: `README.md`
- **Responsibility**: project guide for people
- **Depends on**: nothing. No code or test reads its text; `scripts/ci/lane-label.js` only checks its path.

## Blog CLI

- **Files**: `cli/index.js`
- **Responsibility**: runs the script behind each `blog` command
- **Depends on**: the scripts in `scripts/`

## Content Library

- **Files**: `lib/content.ts`
- **Responsibility**: reads, sorts and filters posts for the site
- **Depends on**: `gray-matter`, `content/posts`

## Post Creator

- **Files**: `scripts/create-post.js`, `scripts/lib/post-writer.js`
- **Responsibility**: writes new post files
- **Depends on**: `scripts/lib/allocate-post-id.js` for the post ID (`create-post.js` only)

## Photo Importer

- **Files**: `scripts/import-photos.js`, `scripts/tag-photos.js`
- **Responsibility**: saves photos to DynamoDB and tags them
- **Depends on**: AWS SDK, `sharp`, `exifreader`, `scripts/lib/allocate-post-id.js`

## Email Sender

- **Files**: `scripts/email-send.js`
- **Responsibility**: checks and renders an email post, then sends the event that starts delivery
- **Depends on**: `gray-matter`, `unified` and its plugins, `turndown`, the AWS CLI

## Static File Generators

- **Files**: `scripts/generate-posts-json.js`, `scripts/generate-rss.js`, `scripts/generate-sitemap.js`
- **Responsibility**: write the search index, feed and sitemap to `public/`
- **Depends on**: `gray-matter`, `content/`
