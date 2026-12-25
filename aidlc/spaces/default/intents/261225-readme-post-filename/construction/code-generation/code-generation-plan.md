# Code Generation Plan

## Summary

- Builds: the right post file name, `index.md`, in the README
- Touches: `README.md` only, on 10 lines
- Tests: 2 command checks on the README, plus the existing build and tests; no new test file

## Steps

- [x] Step 1: Run the checks in `unit-test-instructions.md` on the unchanged README and confirm that both fail. (FR1, FR2)
- [x] Step 2: In `README.md`, change `index.mdx` to `index.md` on lines 175, 183, 251, 254, 297, 344, 347, 418, 556 and 830. On line 344, add one space before the comment so it stays lined up. (FR1, FR2)
- [x] Step 3: Run the two checks again and confirm that both pass. (FR1, FR2)

The existing build and tests (NFR1) run in the next stage, Build and Test.

## Why no test file

The request is to fix only the file name, so a permanent test would add something nobody asked for. The two commands show the mistake before the fix and its absence after.

## Left alone

- The rest of the outdated photo text in the README
- `.gitignore` line 62

## Undo

Revert the commit. Nothing reads the README when the site is built.

## Testing Contract

```json
{
  "version": 1,
  "methodology": "test-after",
  "source": "org",
  "ordering": "implement each applicable testable layer, then write and run that layer's tests.",
  "scope": "bugfix",
  "test_strategy": "minimal",
  "project_type": "brownfield",
  "applicable_notes": [
    {
      "layer": "org",
      "text": "We treat tests as a first-class deliverable in every Bolt. The specific\nmethodology (TDD, BDD, ATDD, or classic test-after) is affirmed at\npractices-discovery and recorded in `team.md` under this heading with explicit\n`Methodology` and `Ordering` fields; Code Generation resolves those fields\nindependently from coverage, tooling, and scope notes.\n\nWhen no posture has been affirmed, our default per scope is:\n- **Methodology**: test-after\n- **Ordering**: implement each applicable testable layer, then write and run\n  that layer's tests.\n- `mvp`, `enterprise`, `feature`, `infra` add an 80% line-coverage\n  floor and CI execution before merge.\n- `bugfix`, `security-patch` add a targeted regression for the specific\n  bug/vulnerability and require the existing suite to remain green.\n- `express` uses the Minimal strategy: requirement-driven unit tests (one per\n  requirement, with a happy-path floor per component); existing tests remain\n  green.\n- `poc`, `refactor`, `workshop`, `classic` add no extra new-test floor and require the\n  existing suite to remain green.\n\nThe active `Test Strategy` still applies in every scope and determines test\nvolume/types. Scope floors are additive; they never reduce or replace the\nselected strategy.\n\nBuild and Test verifies defined coverage floors and affirmed quality targets;\nthey may not be weakened to make a step pass.\n\nAffirm a stricter posture in `team.md` if the team commits to one."
    },
    {
      "layer": "project",
      "text": "- `npm run build` is the main check, and `npm test` runs the Node tests.\n- For Go code, run `go vet ./... && go test ./...` in the Lambda folder.\n- `npm run lint` is not configured and opens an interactive setup, so don't run it."
    }
  ],
  "obligations": {
    "strategy": "minimal",
    "strategy_volume": [
      "One verifiable test per requirement at the narrowest effective level.",
      "At least one happy-path unit test per component.",
      "Unit tests are the default; a bugfix/security scope floor may require an integration or E2E regression when that is the narrowest level that reproduces the defect."
    ],
    "scope_floor": [
      "Include a targeted regression for the bug or vulnerability.",
      "Keep the existing test suite green."
    ],
    "combination_rule": "Apply every selected-strategy obligation and every scope-floor obligation; neither replaces the other, and a targeted scope regression may add the narrowest necessary test type beyond the strategy default."
  },
  "plan_profile": {
    "methodology": "test-after",
    "runner_step": "Verify the existing test runner/configuration and record the exact unit-scoped command.",
    "runner_ready_before_first_test": true,
    "testable_layers": [
      "Data model / database behavior",
      "Repository / data access",
      "Business logic",
      "API / endpoint",
      "Frontend behavior"
    ],
    "steps": [
      "Project structure and production configuration skeleton.",
      "Verify the existing test runner/configuration and record the exact unit-scoped command.",
      "Data model / database behavior - implement.",
      "Data model / database behavior - write and run its tests after implementation.",
      "Repository / data access - implement.",
      "Repository / data access - write and run its tests after implementation.",
      "Business logic - implement.",
      "Business logic - write and run its tests after implementation.",
      "API / endpoint - implement.",
      "API / endpoint - write and run its tests after implementation.",
      "Frontend behavior - implement.",
      "Frontend behavior - write and run its tests after implementation.",
      "Environment/build configuration.",
      "Documentation and traceability."
    ]
  },
  "input_sha256": "sha256:24f33484af679460095e6004667d3c523160f3c4ae6272203a6bd74d105c0e35",
  "contract_sha256": "sha256:cbb5924f954ec2389ea5d9414ebd682bd827b8cb7f72c8b3c4f44c5a1cd7d967"
}
```
