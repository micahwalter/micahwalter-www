# A small factory for micahwalter.com

**Status:** steps 1 and 2 are done, step 3 is on trial, and step 4 has started. Finished work is recorded in
the [factory log](factory-log.md).

| Step | Status |
|---|---|
| 1. Checks | Done. Live since 2026-12-24, and **Checks passed** is required on `main` |
| 2. Cover the scary parts | Done: newsletter tests, alarm emails (from the `aws` repo), lane labels, phone-size screenshots and a stricter live-site check |
| 3. AI-DLC v2 pilot | v2.12.0 is installed and tried on a small fix. Next: run #10 through it in a new session |
| 4. Scheduled upkeep | Built. The dependency update runs on Mondays and the health check every morning. Next: a month of both being worth reading |
| 5. Operations by request | Rollback is built, but hasn't been run yet. Newsletter test sends were already on the upload page, and it now adds tags and places to older photos too |
| 6. Automatic merges | Not started, to be earned |

## The idea

You describe work from your phone. Claude Code shapes it, builds it and keeps the site running.
GitHub Actions checks and deploys it. Copilot reviews it. You make the decisions that need you.

Claude Code replaces Cursor completely. [AI-DLC v2](aidlc-v2-migration.md) becomes the method for
larger work, one part of the factory.

## Where things stood

This is the starting point, before step 1.

The last stretch is already automated: merging to `main` builds and deploys the site and the Lambdas.
Everything that would let you trust that without watching is missing.

| Finding | Why it matters |
|---|---|
| **Nothing checks a pull request.** No build or test runs before merge. | A merge goes straight to production, so production is the first test. |
| 32 Lambda tests exist and pass, but no workflow runs them | They protect nothing today |
| The Go code has no tests, including the code that emails every subscriber | It's the hardest mistake to take back |
| `infra-deploy` failed on 5 of its 7 runs, though the latest 2 passed | Infrastructure problems show up only after merge |
| Nothing checks the site after a deploy | You find out by looking |
| `main` requires a pull request, but no checks and no approvals | An agent acting as you could merge its own work |
| `npm audit` reports 28 vulnerable packages, 2 of them critical (build tools included). One critical is Next.js itself. | A static site limits the exposure, but this is upkeep nobody is doing |
| The Claude GitHub App isn't connected | Auto-fix and GitHub-triggered tasks need it |

## The line

| Station | Who runs it | Today |
|---|---|---|
| **Intake** | You, by phone, as a chat or a GitHub issue | Works |
| **Shape** | Claude Code. AI-DLC v2 for larger work, a short plan for small work | Working. v2 has only done one small fix |
| **Build** | Claude Code cloud session, on its own branch | Works |
| **Verify** | GitHub Actions: build, tests, workflow and CloudFormation checks | Working |
| **Review** | Claude checks its own work, then one Lite Copilot review; Claude answers and fixes | Working |
| **Ship** | You merge; GitHub Actions deploys, then checks the live site | Working |
| **Operate** | Scheduled Claude tasks, plus fixed AWS jobs in GitHub Actions | Alarm emails, morning health check, weekly package updates |
| **Improve** | Monthly: what got reverted, what waited, which rule to tighten | Missing |

Copilot is a useful second opinion because it's a different system from the one writing the code. It
already reads `CLAUDE.md`, so both work from one set of rules.

## Three lanes

A check labels each pull request by the files it touches. The strictest lane wins.

| Lane | Covers | Who merges |
|---|---|---|
| **Green** | Patch-level dependency updates, internal docs | You at first; automatic once earned |
| **Yellow** | Pages, components, scripts, blog posts | You, after seeing screenshots |
| **Red** | See below | You, after a plain-language walkthrough |

**Never without you:**

- `infra/`, `.github/`, and anything touching permissions or secrets
- newsletter sends
- photo location and subscriber data
- deleting data
- the factory's own rules: `CLAUDE.md`, `.claude/`, Copilot instructions, this file

Posts stay yellow because they're published in your voice.

`lane-label.yml` adds the label, using the rules in `scripts/ci/lane-label.js`. Its run summary says which
files decided the lane. It uses the rules on `main`, so changing them in
a pull request doesn't change that pull request's lane. Pull requests from forks aren't labelled, so read
those with care.
Dependency updates are yellow for now; step 4 will teach it to recognise patch-level ones.

**Earning automatic merges:** after 20 green pull requests in a row with no revert or follow-up fix.
One revert sends that kind of change back to you.

## Guardrails

- **Agents don't get AWS access.** Cloud sessions have none today, and that's a good boundary. AWS
  work runs as fixed jobs in GitHub Actions, using the deploy role that only `main` can assume.
- **Issues are untrusted.** The repo is public, so anyone can write instructions into an issue or
  comment. Unattended tasks only pick up issues that you opened and labelled `ready`.
- **Logs are public.** Operations jobs report counts and statuses, never subscriber details.
- **Two attempts, then stop.** If checks still fail after two fixes, Claude stops and asks you.
- **GitHub can't tell you from Claude.** Claude's pull requests carry your account, so a required
  approval doesn't prove that you approved. For red-lane deploys, the stronger option is an approval
  step on the deploy itself. The deploy role must be changed first, because that step changes the
  identity GitHub presents to AWS. We'd also need to confirm that a session can't approve it.

## Build order

Each step is useful by itself, and we can stop after any of them.

1. **Checks.** Build and test every pull request. Check the live site after deploys. Remove Cursor's
   files and move what's worth keeping into `CLAUDE.md`. Turn on Copilot review.
   *Done when a broken change can't be merged.*
2. **Cover the scary parts.** Tests for newsletter sending: no duplicates, no unsubscribed readers, test
   sends stay test sends. Add lane labels and phone-size screenshots.
   *Done when you can judge a pull request from your phone.*
3. **AI-DLC v2 pilot.** Install it, then run one real issue through it. #10 (featured post) is a good
   size. *Done when you'd choose to use it again.*
4. **Scheduled upkeep.** Start with two tasks: a weekly dependency update, and a morning health check
   that stays quiet unless something is wrong. The update's steps are in
   `.claude/skills/update-dependencies/`. The health check is a GitHub Actions job, not a Claude task: cloud
   sessions can't reach the live site, and a healthy day costs nothing. *Done after a month in which both were worth reading.*
5. **Operations by request.** Things you can do by phone: roll back the site from the repo's Actions page
   (cloud sessions aren't allowed to start it). Under **Edit** on the upload page, send a test Exposure, or add tags and
   a place to an older photo. *Done when you no longer need a laptop for routine work.*

   To roll back the site: Actions, **Deploy to AWS**, **Run workflow**, then paste the full ID of an earlier
   commit on `main`. The next merge deploys `main` again, so revert whatever broke it as well. To undo a
   rollback, run it again with the commit left empty.
6. **Automatic merges** for the green lane, once earned.

AI-DLC v2 comes third on purpose. It adds process around the work, but it can't make up for having no
checks. Its approvals also need a live reply from you, so scheduled tasks won't use it.

### A detail for step 1

`allocate-post-ids.yml` commits to a post's branch using GitHub's built-in token, and those commits
don't start other workflows. If checks become required, new posts would get stuck waiting. So that
workflow now starts the checks itself. The first new post after merging will be its first real test.

## What you'd need to do

These are settings I can't change from a session. All of them are for step 1.

1. Install the Claude GitHub App on this repo, from <https://claude.ai/connect-github>.
2. Turn on automatic Copilot review in your GitHub settings, at the Lite level, with "Review new pushes" off.
3. In the same ruleset, require the status check named **Checks passed**.

## How we'll know it works

Counting pull requests says little. Each month, look at:

- time a finished change waits for you
- rounds of checks per change (target: two or fewer)
- changes reverted or needing a follow-up fix
- scheduled-task results you ignored; if you ignore most of them, delete the task

Rough baseline: the 59 most recently merged pull requests had a median of 3 minutes from open to
merge. That doesn't show how much you reviewed in Cursor beforehand, and there were no build or test
results to wait for.

## Left out for now

- **Copilot's coding agent.** Two builders means two sets of habits. Copilot reviews; Claude builds.
- **Fully unattended feature work.** Deciding what to build stays with you.
- **Live preview sites (#68).** Screenshots come first. Previews need AWS access for unmerged code,
  which deserves its own design.
- **Claude's managed Code Review.** It needs a Team or Enterprise plan.

## Not yet confirmed

- Whether repository hooks run in scheduled tasks
- Whether starting checks from the post ID workflow satisfies the required check
- What Copilot review costs at the Lite level. December's 21 reviews, mostly at Max, used about $66 of credits

## Sources

- This repo's workflows, rulesets, run history and pull requests, read 2026-12-24
- [Small Factories](https://www.micahwalter.com/posts/small-factories), for the principles
- Claude Code docs: [scheduled tasks](https://code.claude.com/docs/en/routines),
  [cloud sessions and auto-fix](https://code.claude.com/docs/en/claude-code-on-the-web),
  [code review](https://code.claude.com/docs/en/code-review)
- GitHub docs source: [Copilot code review](https://github.com/github/docs/blob/main/content/copilot/how-tos/copilot-on-github/use-copilot-agents/copilot-code-review.md),
  [configuring it](https://github.com/github/docs/blob/main/content/copilot/how-tos/copilot-on-github/set-up-copilot/configure-code-review.md)
