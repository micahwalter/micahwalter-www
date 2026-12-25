# Requirement Coverage

**Tool verdict: fail**, with one uncovered requirement, NFR1.

| ID | Covered by a file | Owner | Target file |
|---|---|---|---|
| FR1 | Yes | code-generation | `README.md` |
| FR2 | Yes | code-generation | `README.md` |
| NFR1 | No | build-and-test | None |

## Finding: NFR1

NFR1 says the site still builds and the existing tests still pass. The tool counts a requirement as covered only when a changed file builds it, and no file can do that here. The code step left NFR1 for this step to check.

`npm run build` and `npm test` both succeeded, so NFR1 is met. The evidence is in `test-results.md`. No work is missing.

Sources: `code-generation-plan`, `unit-test-instructions` and `code-summary`.
