# Test Results

Run on 2026-12-25 with Node 22.24.0, on the README fix described in `code-summary`.

## Results

| Command | Exit code | Result |
|---|---|---|
| `npm run build` | 0 | Passed, site written to `out/` |
| `npm test` | 0 | 89 tests: 89 passed, 0 failed, 0 skipped |
| Check 1 in `unit-test-instructions` (wrong name is gone) | 0 | Passed, no output |
| Check 2 in `unit-test-instructions` (nothing else changed) | 0 | Passed, no output |

## Failures

None.

## Coverage

Not measured. The `code-generation-plan` sets no coverage target, because no code changed.

## Not run

- The Go tests, because no Go code changed.
- Integration, performance and security tests, because the minimal test level doesn't include them.
