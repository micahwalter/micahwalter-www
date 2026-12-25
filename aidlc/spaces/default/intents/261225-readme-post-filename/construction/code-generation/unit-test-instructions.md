# Unit Test Instructions

No setup, mocks or test data are needed. Run both commands from the project root. They cover this change only and add no test file.

## Check 1: the wrong name is gone (FR1)

```bash
! grep -n 'index\.mdx' README.md
```

Passes when it prints nothing. Before the fix it lists 10 lines and fails.

## Check 2: nothing else changed (FR2)

```bash
git show 009e001:README.md | sed -e 's/index\.mdx        #/index.md         #/' -e 's/index\.mdx/index.md/g' | diff - README.md
```

This takes the README from before the work, makes only the planned change, and compares the result with the README now. It passes when it prints nothing. Before the fix it fails.

## Coverage

There is no coverage target, because no code changes.
