# Requirements

## Intent analysis

The README tells authors to name post files `index.mdx`. The code only reads `index.md`, so a post made by following the README would never appear on the site. The README should give the right name.

Sources: the request, and the scan notes `business-overview.md`, `architecture.md` and `code-structure.md` in `aidlc/spaces/default/codekb/micahwalter-www/`.

## Functional requirements

- **FR1**: Every `index.mdx` in `README.md` becomes `index.md`. There are 10, on lines 175, 183, 251, 254, 297, 344, 347, 418, 556 and 830.
  - Pass: `README.md` has no `index.mdx`, and those 10 lines say `index.md`.
  - Source: "The README says posts are index.mdx files, but they are index.md."
- **FR2**: Nothing else in the README changes, except one space added on line 344 to keep its comment lined up with the line below.
  - Pass: the diff shows exactly those 10 lines, and each differs only in the file name (plus that space on line 344).
  - Source: "Fix only the file name."

## Non-functional requirements

- **NFR1**: The site still builds and the existing tests still pass.
  - Pass: `npm run build` and `npm test` both succeed.
  - Source: Testing Posture in `aidlc/spaces/default/memory/project.md`.

## Constraints

- No pull request. Source: the request.
- The work is pushed only to `claude/aidlc-v2-trial`. Source: the session's branch rules.

## Assumptions

- The photo lines (297, 344, 347, 418) are included, because the request covers the README's file name everywhere. `index.md` was the name used for markdown photo posts.

## Out of scope

- The rest of the photo text. It is out of date, because `blog photos:import` now saves photos to DynamoDB and creates no post file.
- "MDX" as the name of the format, for example on line 51.
- `.gitignore` line 62, which also names `index.mdx`. It has no effect today.

## Open questions

None.
