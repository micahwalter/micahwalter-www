# Code Quality Assessment

## Documentation Quality

The README is detailed but gives the wrong post file name. It says `index.mdx` on 10 lines; the code uses `index.md` (see `code-structure.md`).

| README lines | Post type | With the name changed to `index.md` |
|--------------|-----------|--------------------------------------|
| 175, 183, 251, 254, 556 | Blog | Correct |
| 830 | Email | Correct |
| 344, 347 | Photo | Right name, but the import no longer creates this layout |
| 297, 418 | Photo | Right name, but the import creates no such file |

The photo sections are out of date beyond the file name, because photos moved to DynamoDB. README line 454 has the same problem and already says `index.md`.

## Test Coverage

`npm test` runs Node tests for some scripts, CI helpers, CloudFront functions and photo Lambda code. No coverage tool is set up in `package.json`. No test reads the README's text. Tests were not run in this scan.

## Linting

`npm run lint` is not configured, according to `CLAUDE.md`.

## CI/CD

`.github/workflows/checks.yml` builds the site and runs the Node and Go tests on every pull request. Merging to `main` deploys.

## Technical Debt

- Four copies of `getAllPosts()`: `lib/content.ts` and the three generators.
- A post saved as `index.mdx` is skipped without a warning, so following the README by hand gives a post that never appears.
- `.gitignore:62` still names `index.mdx`. It has no effect today, because nothing ignores `index.md`.
