# API Documentation

Covers the scanned area only. The newsletter, photo and ticket HTTP APIs under `infra/` were not scanned.

## Command Line

`blog <command>`, defined in `cli/index.js`. Commands that touch post files:

| Command | Effect on `content/posts` |
|---------|---------------------------|
| `post:new [title]` | Creates a folder with `index.md` |
| `photos:import <dir>` | Copies images in; writes no `index.md` |
| `photos:tag <id>`, `--all` or `<folder>` | The folder form reads `index.md`, and updates it only when DynamoDB has no matching photo |
| `email:send <slug>` | Reads `index.md` |
| `build:static` | Reads every `index.md` |

## Internal API

`lib/content.ts` exports the `Post` type and these functions:

- **All posts**: `getAllPosts`, `getSortedPosts`, `getPaginatedPosts`
- **One post**: `getPostBySlug`, `getFeaturedPhoto`
- **By type**: `getBlogPosts`, `getPhotos`, `getEmailPosts`
- **By topic or date**: `getPostsByCategory`, `getPostsByTag`, `getPostsByYear`, `getPostsByYearMonth`
- **Lists**: `getAllCategories`, `getAllTags`, `getAllYears`, `getAllYearMonths`

## Post File Contract

- Path: `content/posts/YYYY-MM-DD-slug/index.md`
- Format: YAML frontmatter, then markdown
- `type` is `blog` (default), `photo` or `email`

## External Calls

- `email:send` sends a `NewsletterSendRequested` event to EventBridge through the AWS CLI.
- `photos:import` and `photos:tag` use DynamoDB. Tagging also uses S3 and Bedrock.
