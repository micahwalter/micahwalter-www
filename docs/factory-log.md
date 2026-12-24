# Factory log

What was done, why, and what we learned. Newest first. The plan is in
[software-factory.md](software-factory.md).

## 2026-12-24: Step 1, checks

**Built**

- `checks.yml` runs on every pull request: site build, Node tests, Go vet and tests, workflow lint and
  CloudFormation lint. One result, **Checks passed**, sums them up, so checks can be added later without
  touching repo settings.
- Each deploy now publishes its commit at `/version.json`, waits for it to go live, then checks seven
  key pages.
- Deploys run one at a time, so an older build can't overwrite a newer one.
- `npm test` runs all the Node tests. There was no test command before.
- Cursor's rules and `AGENTS.md` are gone. What was still useful moved to `CLAUDE.md`.

**Found and fixed along the way**

- **A failed build could still go on to deploy.** The deploy piped its build into `tee`, which hid the
  build's failure. It now stops.
- The post ID workflow put a branch name straight into a shell command, which could let a crafted name
  run code. It now passes it safely.
- `CLAUDE.md` said posts are named `index.mdx`. The site only reads `index.md`.

**How it was tested**

- Build, 41 Node tests, and both Go modules pass in a clean copy.
- Deliberate mistakes were caught: a type error, an invalid AWS resource and a broken workflow.
- The live-site check passed against a real build served locally. Its tests cover a late deploy, a deploy
  that never arrives, and missing or broken pages.
- Not tested until merge: the live-site check in production, and starting checks from the post ID workflow.

**Decisions**

- A failed live check reports the problem but doesn't roll back. Reverting the pull request is the way
  back for now. Step 5 adds a rollback job.
- CloudFormation warnings don't fail the checks, only errors do. There are warnings today.
- Claude can commit and push to its own `claude/` branches without asking. Opening a pull request and
  merging still need approval. Cloud sessions lose unpushed work, and asking each time is slow by phone.

**Noticed, not changed**

- The photo Lambdas use Node.js 20, which AWS deprecated on 2026-04-30. Updates to those functions will be
  blocked from 2027-08-31, according to cfn-lint.
- Changing only `package-lock.json` doesn't trigger a deploy. Step 4's dependency updates need that fixed.
- `README.md` still says `index.mdx`, and the photo upload section of `CLAUDE.md` still describes
  committing posts to GitHub. Photos now go to DynamoDB.
- `.aidlc-rule-details/` is unused until step 3 replaces it.
