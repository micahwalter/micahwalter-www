# Migrating to AI-DLC v2: current state and plan

**Status:** v2.12.0 is installed, as described in PR 1 below. A first small run worked (see [First run](#first-run)).
Resuming work in a second session hasn't been tried.
**Note:** the "current state" below was recorded before Cursor's files and `AGENTS.md` were removed in step 1.
**Context:** this is step 3 of [the software factory proposal](software-factory.md). Pull request checks come first.
**Researched:** 2026-12-24, against AI-DLC **v2.12.0** (tag commit `a278ff75`, latest stable).

## Summary

**Recommendation: migrate, by committing v2's copy-channel files for Claude Code, after a small pilot.**
v2 fits cloud work better than v1 does: its runtime and its records are both committed, so a fresh
container can pick up where the last one stopped. I tested this in throwaway clones in this sandbox.

Four findings shape the plan:

1. **AI-DLC is not active in Claude Code today.** v1 is wired only through
   `.cursor/rules/ai-dlc-workflow.mdc`. `CLAUDE.md` never mentions it, so Claude Code sessions here
   run without any AI-DLC process.
2. **Don't use v2's automatic v1 import.** It moves all of `aidlc-docs/` into one in-progress item
   that the v2 engine then refuses to run. Renaming one file avoids this (see [Existing records](#existing-records)).
3. **The standard installer fails in this sandbox.** The network policy blocks the hosts it needs to
   verify release signatures. The copy channel doesn't need the installer.
4. **v2 depends on Claude Code hooks.** Without them its engine stops. Use single-repository cloud
   sessions, not Project threads or multi-repository sessions.

### Decisions for you

Decided:

- **v2's records can be public.** Agreed on 2026-12-25, on the basis that anything typed to v2 is treated like a
  public GitHub comment.
- **Claude Code only.** Cursor is no longer used here.
- **Claude can commit and push to its own branches without asking.** Opening a pull request and merging
  still need approval.

| # | Decision | Recommendation |
|---|---|---|
| 1 | How is v2 installed? | Copy channel, committed to the repo. Cost: 393 files, about 16 MB (4 MB compressed). |
| 2 | What happens to v1 records? | Keep `aidlc-docs/` in place as a read-only archive and rename its state file. |

## Current state (v1)

| Item | State |
|---|---|
| Rules | `.aidlc-rule-details/` plus `.cursor/rules/ai-dlc-workflow.mdc`. The text matches upstream v1.0.0/v1.0.1; only the Cursor frontmatter differs, so there are no local edits to carry over. |
| Records | `aidlc-docs/`: 228 files, 1.5 MB, last changed 2026-09-19. One shared state file and one 2,036-line `audit.md` cover every engagement. |
| Local conventions | `aidlc-docs/workflow-conventions.md`: GitHub Issues is the backlog, plus the post-ID allocation rules. |
| Publish gate | `AGENTS.md` and `.cursor/rules/git-review-before-publish.mdc`: no commit, push or PR without approval. |
| Inbound links | Published posts link to 6 files under `aidlc-docs/` on `main`. Moving the folder would break them. |

**The state file is stale.** It says photo map privacy is in progress with draft PR #155 open, but
#155 merged on 2026-09-19. One follow-up is still unchecked: the production coordinate backfill
(`aidlc-docs/construction/photo-map-privacy/backfill-notes.md`). I couldn't tell whether it was run.
Until it is, older photos may still expose more precise coordinates, so check this whether or not you migrate.

## What changes in v2

| | v1 (here) | v2.12.0 |
|---|---|---|
| Form | Markdown rules the model is asked to follow | TypeScript engine, hooks, agents and skills; the engine picks the next step |
| Start | Automatic for development requests | `/aidlc <description>` or `/aidlc <profile>` |
| Shape | 3 phases | 5 phases, 33 stages, 11 workflow profiles |
| Records | One `aidlc-docs/` for everything | One folder per piece of work: `aidlc/spaces/default/intents/<date>-<name>/` |
| Audit | One `audit.md` | One file per clone, which avoids merge conflicts |
| Approvals | Requested by the rules | Enforced: an approval needs a recorded human reply |
| Team rules | Edited into the rules | `aidlc/spaces/default/memory/team.md` and `project.md` |

Closest matches for this repo's work: `bugfix` for defects, `express` for small changes, `infra` for
CloudFormation, and `classic` for the v1-style process. `classic` is the default.

## Working from the cloud sandbox

### What I tested

The hooks and engine were driven directly with simulated events. **I did not run a full `/aidlc`
conversation**, so that is what the pilot is for.

| Test | Result |
|---|---|
| Standard installer | **Failed**: `release provenance verification failed`. Blocked: `tuf-repo-cdn.sigstore.dev`, `tuf-repo.github.com`. |
| Copy-channel archive | SHA-256 passed. For Claude Code, every shipped file matches what I built from the v2.12.0 tag. |
| Set up for Claude Code | Worked. Adds `.claude/`, `aidlc/` and `.gitattributes`, and appends a block to `.gitignore`. |
| `doctor` after setup | 0 problems, 3 expected warnings |
| Bun, which the copy channel needs | 1.4.5 is preinstalled; the minimum is 1.4.4 |
| `npm run build` with v2 committed | Passed |
| Start work, commit, resume from a fresh clone | Worked. v2 found the work and asked whether to continue it. |
| Engine with no hooks running | Stopped, and said hooks are off |
| Hook overhead | About 0.1-0.2 seconds per hook call |

### Constraints

- **Session type.** Claude Code's docs say repository hooks don't run in Project threads or in
  sessions with several repositories. v2 won't work there. This also applies if you add a second
  repository to a running session.
- **Containers are temporary.** Files that exist only in a reclaimed container are lost. Commit and
  push at each approval. Parallel builds use local worktrees, so prefer one unit at a time.
- **The old publish gate worked against this (now changed).** "Never commit without approval" means that an idle
  session can lose work. Claude Code also has a hook here that prompts for uncommitted work.
- **Each session is a new clone.** v2 doesn't commit which item is selected, so expect one
  "carry on with this?" question. Each session also adds its own audit file.
- **Permission prompts.** Repository allow rules don't apply in Anthropic-hosted sessions. Expect
  more prompts unless you use auto mode.
- **No AWS access.** `bugfix`, `express`, `infra` and others include deployment stages. Skip those
  and keep deploying through GitHub Actions when you merge.
- **Lint is not configured** (see `AGENTS.md`), so v2's lint check has nothing useful to run. Use
  `npm run build` and the existing Lambda tests.

### Install options

| Option | For | Against |
|---|---|---|
| **Copy channel, committed (recommended)** | Works in every fresh clone with no setup script or network change | About 16 MB in the repo, large upgrade diffs, relies on the image's Bun version |
| Native installer in a setup script | Less code in the repo; can be pinned with `.aidlc-version` | Needs the two blocked hosts allowed, a setup script, and `--allow-root`. If setup fails, hooks fail. |

The installer skips signature checking if it can't find a suitable GitHub CLI. I did not use that
workaround, and don't recommend it. If you want full signature verification, allow the two hosts in
the environment's network settings. More hosts may turn out to be needed; I only saw these two blocked.

## Existing records

v2 looks for `aidlc-docs/aidlc-state.md`. If it exists, v2 refuses to start new work until it has
imported the folder. I tested three routes:

| Route | Result |
|---|---|
| Automatic import | All 228 files move into one in-progress item named `default`. The engine then rejects it: `State Version field is missing`. It also breaks the 6 blog links. |
| Move the folder to `docs/aidlc-v1/` | v2 starts cleanly, but the 6 blog links break |
| **Rename only the state file (recommended)** | v2 starts cleanly and every link keeps working |

Don't convert old engagements to v2's format. They are finished, and v2 can still read them as reference.
Let v2 write a new code description the first time it needs one; the v1 version may be out of date.

## Migration plan

### PR 1: install v2 and retire v1

1. Close out v1: confirm the photo backfill, then correct the state file.
2. Rename the state file:
   `git mv aidlc-docs/aidlc-state.md aidlc-docs/aidlc-state-v1-final.md`
   Add a short `aidlc-docs/README.md` saying the folder is an archive.
3. Install v2 from the repo root:

   ```bash
   v=2.12.0; tmp="$(mktemp -d)"
   base="https://github.com/awslabs/aidlc-workflows/releases/download/v$v"
   (cd "$tmp" &&
     curl -fsSLO "$base/aidlc-copy-runtime-$v.tar.gz" &&
     curl -fsSLO "$base/aidlc-copy-runtime-$v.tar.gz.sha256" &&
     sha256sum -c "aidlc-copy-runtime-$v.tar.gz.sha256" &&
     tar -xzf "aidlc-copy-runtime-$v.tar.gz") &&
   cp -R "$tmp/runtime/claude/." . &&
   bun .claude/tools/aidlc.ts config --from "$tmp/runtime" --harness claude --yes &&
   bun .claude/tools/aidlc.ts doctor
   ```

   The checksum catches a damaged download. It does not prove who published it. The `cp` is safe
   today because the repo has no `.claude/`; check again if that changes.
4. Remove `.aidlc-rule-details/`. Nothing loads it now that `.cursor/` is gone.
5. Put the rules worth keeping from `workflow-conventions.md` in `CLAUDE.md`: GitHub Issues is the
   backlog, post IDs come from the PR workflow, deployment happens on merge. Leave the original file,
   because a post links to it.
6. Check that v2's own commit steps fit the Working Agreement in `CLAUDE.md`.

Merging this should not deploy the site: none of these paths trigger a deploy workflow.

### Pilot: one small issue

Start a **new** single-repository cloud session after PR 1 merges, so the hooks load. Run
`/aidlc --doctor`, then a small `/aidlc bugfix` or `/aidlc express` task. It passes if:

- approvals are recorded from the web app, including replies made with the question buttons
- a second new session resumes the work from the pushed branch
- v2's stop hook and the cloud environment's commit reminder don't loop
- the committed audit files contain nothing you wouldn't publish
- the process feels proportionate to the change

### First run

On 2026-12-25, `/aidlc-bugfix` fixed the post file name in `README.md` on a trial branch.

- It took about 19 minutes, including waiting for answers. Five approvals were given with buttons, and work
  carried on after each.
- It skipped the deployment stages, opened no pull request and edited none of v2's own files.
- A 10-line fix added about 2,800 lines of records, part of them a one-time scan of the repo. Use v2 for bigger
  work and ask Claude directly for small fixes.

### Afterwards

- **If it works:** run `/aidlc-practices-discovery` to fill in `team.md`.
- **If it doesn't:** revert PR 1. v1 and its state file come back unchanged.
- **Upgrades:** v2 releases often (2.11.0 to 2.12.0 took about two months). Upgrade on purpose, in
  its own PR, using the steps above without the `cp` line.

### Keeping our changes through upgrades

Tested by upgrading 2.11.5 to 2.12.0 with changes in place:

| Change | Result |
|---|---|
| Rules in `aidlc/spaces/default/memory/` | Kept |
| Our own settings in `.claude/settings.json` | Kept |
| Our own skill in `.claude/skills/` | Kept |
| An edit to a file AI-DLC ships | Upgrade refused and nothing changed, until the edit was removed |
| A hand-written profile in `.claude/scopes/` | Kept, but `doctor` failed. Use an AI-DLC plugin for this. |

A plugin surviving an upgrade is documented upstream but not tested here. `org.md` is never refreshed, so compare
it with the new release's copy when upgrading.

## Risks

| Risk | Mitigation |
|---|---|
| Private details published in audit files | v2 masks text shaped like keys and tokens, but keeps your other words and records your git name. Review `aidlc/` in each PR. |
| Too much process for a personal blog | Use `express` or `bugfix`. Skip `/aidlc` for posts and small edits; v2 only starts when asked. |
| A future cloud image ships an older Bun | `doctor` checks the setup; a setup script can install Bun if needed |
| Upstream changes quickly | Stay on a stable release and avoid previews |

## Sources

- AI-DLC v2.12.0: [README](https://github.com/awslabs/aidlc-workflows/blob/v2.12.0/README.md),
  [install and lifecycle](https://github.com/awslabs/aidlc-workflows/blob/v2.12.0/docs/guide/18-install-and-lifecycle.md),
  [workflow profiles](https://github.com/awslabs/aidlc-workflows/blob/v2.12.0/docs/guide/workflow-profiles.md),
  [spaces and intents](https://github.com/awslabs/aidlc-workflows/blob/v2.12.0/docs/guide/03-spaces-and-intents.md),
  [state and audit](https://github.com/awslabs/aidlc-workflows/blob/v2.12.0/docs/guide/10-state-and-audit.md)
- The automatic import: `migrateFlatLayout` in
  [`core/tools/aidlc-lib.ts`](https://github.com/awslabs/aidlc-workflows/blob/v2.12.0/core/tools/aidlc-lib.ts).
  I found no v1-to-v2 guide in the upstream docs.
- Claude Code: [cloud environments](https://code.claude.com/docs/en/cloud-environments),
  [Claude Code in the cloud](https://code.claude.com/docs/en/claude-code-on-the-web)
- Not read: an AWS Builder Center article titled "AI-DLC workflow v1→v2"
  ([link](https://builder.aws.com/content/3HQgsojfwGT7m4UTYZHV2jMPcDU/ai-dlc-workflow-v1v2)). The
  sandbox blocks that site, so it's worth a look before you decide.
