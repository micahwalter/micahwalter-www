# Build Instructions

These cover the change planned in `code-generation-plan` and described in `code-summary`: a file name fix in `README.md`.

## Install

```bash
npm ci
(cd infra/photo-upload-lambdas && npm install --no-package-lock)
```

The second command is needed before the first `npm test`.

## Environment

None needed. The build works offline, with no AWS credentials and no `.env.local`. Optional settings such as the analytics ID can stay unset.

## Build

```bash
npm run build
```

It creates the search index, RSS feed and sitemap, then writes the site to `out/`.

## Verify

- The command exits with code 0.
- `out/index.html` exists.

## Tests

```bash
npm test
```

The two README checks are in `unit-test-instructions`.

## Troubleshooting

- The build may rewrite `public/mastodon.json`. Don't commit that change.
- Post images live in S3, so they look broken locally.
- Don't run `npm run lint`. It is not configured and opens an interactive setup.
