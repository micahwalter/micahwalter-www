# Code Summary

## Files changed

- `README.md`: `index.mdx` became `index.md` on lines 175, 183, 251, 254, 297, 344, 347, 418, 556 and 830. Line 344 also has one more space, so its comment stays lined up.

## Decisions

- Only the file name changed, as the request asked. The outdated photo text stays.
- No test file was added. The approved plan uses two commands instead.

## Tests

| Check | Before | After |
|---|---|---|
| 1. The wrong name is gone (FR1) | Failed, listed 10 lines | Passed |
| 2. Nothing else changed (FR2) | Failed, 10 lines differed | Passed |

Not run in this stage: `npm run build` and `npm test` (NFR1). They run in Build and Test.

## Deviations from the plan

None.
