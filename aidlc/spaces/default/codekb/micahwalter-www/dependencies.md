# Dependencies

## External Dependencies

Library versions are in `technology-stack.md`, and which component uses each is in `component-inventory.md`.

Services used by the scanned scripts:

- **DynamoDB**: photo records
- **S3 and Bedrock**: photo tagging
- **EventBridge**: starts newsletter sends
- **Ticket server**: post IDs, through `scripts/lib/allocate-post-id.js`

## Internal Dependencies

- `cli/index.js` runs files in `scripts/` as separate processes.
- `scripts/create-post.js` and `scripts/import-photos.js` load `scripts/lib/allocate-post-id.js`.
- `package.json` `prebuild` runs the three generators, after `fetch-mastodon.js`.
- The generators do not import `lib/content.ts`. Each has its own copy of the post reading code.

The shared link between writers and readers is the file path `content/posts/<folder>/index.md`.

## Concerns

No circular imports among the files read deeply. Dependency versions were not checked for security problems.
