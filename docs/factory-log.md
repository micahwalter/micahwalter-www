# Factory log

What was done, why, and what we learned. Newest first. The plan is in
[software-factory.md](software-factory.md).

## 2026-12-29: Step 5, tags and places for older photos

**Built**

- An **Add tags and place** button in the photo editor on the upload page, for photos that were never processed or
  where processing failed. It keeps existing tags. It asks first, because a place becomes public and the editor
  can't remove one.
- It uses the page's passcode, so it needs no GitHub job or new GitHub permission. The photo API gets one new route
  and permission to send events to the photo event bus.

**Decided against**

- A GitHub job for newsletter test sends. The upload page already has **Send test Exposure**, which only emails the
  owner. The Exposure on Sunday, December 27 also went out normally, the first since the sending code changed.

**Learned**

- Look for an existing way to do something before planning a new one.

**Known limit:** like the test send, the new route only exists in the main region, not the backup one.

## 2026-12-26: Step 5, rollback

**Built**

- The site deploy can now put an earlier version back. It rebuilds that commit, publishes it and runs the usual
  live-site check. It only accepts commits that were once the latest version of `main`, so unreviewed code can't
  be deployed this way. It needs no new AWS permissions.

**Learned**

- Cloud sessions aren't allowed to start Actions jobs, so the user starts these from the Actions page.
- After a rollback, the morning health check reports that the live site isn't the last deployed version. That's a
  useful reminder that the site is still rolled back.

**Not tested until used:** a real rollback. The commit checks were run against real and made-up commits.

## 2026-12-26: Photo locations rounded in the API

- Photos processed before #155 still had locations finer than about 1 km in the public API, because the planned
  reprocessing never happened. The API now rounds every location it returns (#170), and a check of the live API
  found none finer than intended.

## 2026-12-26: Step 4, morning health check

**Built**

- `health-check.yml` runs every morning, around 6 AM in New York. It checks:
  - the main pages, the newest post, their scripts and styles, and the RSS feed
  - the photo and newsletter APIs, the redirect to `www`, and the security certificates
  - that the live site is the version last deployed, and that no workflow's latest run on `main` failed
  - pull requests that have waited more than two days (not drafts, and not from forks)
- When something is wrong, it opens one issue assigned to the owner. It comments when a new problem appears, and
  closes the issue once everything passes. On a good day it says nothing.

**Decisions**

- It's a GitHub Actions job, not a scheduled Claude task as first planned. Cloud sessions can't reach the live
  site, the checks need no judgement, and it uses no Claude credits. Claude comes in when there's an issue to fix.
- It has no AWS access and no secrets. Its token can write issues and read the rest.
- Each check gets three tries, so one dropped connection isn't reported.

**Known limits**

- It doesn't sign up for the newsletter or upload a photo. It only checks that those APIs answer.
- GitHub can start scheduled jobs late, and stops them after 60 days without activity in the repo.

## 2026-12-26: Step 4, dependency updates

**Built**

- An `/update-dependencies` skill with the steps for a weekly update: stay within the allowed version ranges, skip
  releases less than 7 days old, compare the built site before and after, and open one pull request.
- The first run took `npm audit` from 28 findings to 5, with no criticals left. All 358 pages have the same text and markup
  as before.
- A change to `package-lock.json` alone now deploys the site. Before, such an update would have been merged but
  never published.

**Decisions**

- It's scheduled for Mondays at 6:44 AM New York time as a Claude task. A test run worked, but had nothing to update, so
  opening the pull request is still untested.
- The weekly run may open its one pull request without asking. It's told never to merge.
- Major versions and Lambda packages are left out. Lambda changes deploy newsletter, ticket or photo code.

**Known limits**

- Still open: `sharp` needs a version outside the allowed range. It only processes our own photos, but the photo upload
  Lambda uses it too, so it needs its own change. The rest are `postcss` inside Next.js, and `katex` inside
  `mermaid`. Both only handle content we write.

## 2026-12-25: Copilot reviews cut back

- December's 21 Copilot reviews used about $66 of the $70 in monthly credits. It reviewed every push, and chose the most
  expensive level for 14 of them.
- Now it reviews each pull request once, at the Lite level. The rules are in `CLAUDE.md`.

## 2026-12-25: Step 3, AI-DLC v2 installed

**Built**

- AI-DLC v2.12.0 for Claude Code, committed to the repo so every new session has it.
- Project rules that put the Working Agreement ahead of v2's defaults: pull requests only, no deployment
  stages, nothing private in its records.
- v1's rules are removed. Its records stay in `aidlc-docs/` as an archive.

**Known limits**

- v2's hooks run on every message and tool call in every session here, about 0.1 to 0.2 seconds each.
- Its settings let Claude edit project files, search the web and start subagents without asking.
- v2 saves requests and replies to approvals word for word, and they're public here. They stay in the git history
  after a merge.
- Not yet tried: resuming work in a second session, and a bigger piece of work such as #10.

**First run**

- `/aidlc-bugfix` corrected the post file name in `README.md`. All five approvals worked with buttons, but it was
  a lot of process for a 10-line fix, so small fixes don't need v2.

## 2026-12-24: Step 2, screenshots inside the comment

**Built**

- The screenshots now show inside the pull request comment. Tapping one opens a longer
  version, up to about three and a half screens. The link to all of
  them on one page stays.
- The custom 404 page and the Mastodon page are photographed when they change.

**Decisions**

- GitHub can't upload images to a comment from a workflow, so they're kept on a `pr-screenshots` branch, in a
  folder per pull request. The branch only ever has one commit, so old images don't pile up. S3 was the other
  option, but it would give pull request workflows access to AWS.
- A pull request's images are deleted when it closes. A daily run catches any that were missed, because GitHub
  starts no workflow when a pull request with merge conflicts closes.
- The job that writes the comment now also has `contents: write`, for that branch. It runs none of the pull
  request's scripts or site code, and only accepts JPEG files with the expected names.

## 2026-12-24: Step 2, screenshots and live-site check

**Built**

- Pull requests that change pages get a comment linking to phone-size screenshots of those pages. They're one
  web page that opens in the browser, kept for 14 days.
- After a deploy, the live-site check compares key pages and the newest post with the build, and checks
  that their scripts, styles and fonts load. Before, an old cached page could pass.

**Decisions**

- The job that builds and photographs a pull request can't write anything or see secrets. A separate job,
  which runs none of that code, posts the comment.
- Screenshots don't block merging. A changed component shows the pages that use it. If that's
  more than six, or it's in the site layout, the main pages are shown instead.

**Known limits**

- Drafts have no page in a production build, so they get no screenshot.
- Images added to a post but not yet uploaded to S3 look broken.
- Opening the screenshots needs a GitHub sign-in.
- Single photo, exposure and gallery pages show the first one in their list, and need the photo API to be up.
- The new live-site check has not run against the live site yet.

## 2026-12-24: Step 2, lane labels

**Built**

- Every pull request gets a `lane: green`, `lane: yellow` or `lane: red` label, based on the files it changes.

**Decisions**

- The strictest file wins. Anything the rules don't recognise is yellow, never green.
- The rules also look inside code changes for photo coordinates, subscribers, email sending,
  credentials and deletions.
  That catches sensitive code in new files, at the cost of the odd label that's too strict.
- Deleting anything under `content/` is red, and so is turning a published page into a draft or
  moving it to where the site won't load it.
- It runs on `pull_request`. The first version used `pull_request_target`, which GitHub has blocked in
  public repos since December 2, 2026, so it would never have run.
- The label is advice. It doesn't block merging, and automatic merges (step 6) shouldn't trust it alone,
  because anyone who can edit labels can change it.

**Known limits**

- It starts working on the first pull request after it merges.
- Pull requests from forks aren't labelled, because their token can't write.
- A pull request with merge conflicts keeps its old label until the conflict is fixed, because GitHub doesn't
  run the workflow. It can't be merged until then either.
- A pull request that edits `lane-label.yml` itself could change its own label. Only people with push
  access can do that, and they could edit the label by hand anyway.
- A place name shown with a photo isn't treated as sensitive. Only coordinates and the main photo
  location files are.

## 2026-12-24: Step 2, alarm emails

**After merging:** deployed to both regions from the `aws` repo, and both email subscriptions are confirmed.

**Built**

- An email when any CloudWatch alarm goes off, in both regions. It lives in the `micahwalter/aws` repo as the
  `org-alarm-alerts` StackSet, deployed by GitHub Actions there.

**Decisions**

- One rule per region watches every alarm, instead of adding an email action to each of the 20. New alarms
  are covered automatically, and the newsletter, photo and ticket stacks don't change.
- It was first merged here as `infra/alerts.yml`, to be set up by hand. It moved because it covers the whole
  AWS account, and the `aws` repo can already deploy it without new permissions.
- It emails when an alarm goes off, not when it recovers. Auto-scaling alarms are left out because they're
  expected to go off.

**Learned**

- Infrastructure should be CloudFormation deployed from GitHub Actions, not set up by hand. Anything
  account-wide belongs in the `aws` repo.

**Known limits**

- No real alert has been seen yet. The test is in `docs/alarm-alerts.md` in the `aws` repo.
- Alarms that were already on at deploy time don't send an email. Check the console once.

## 2026-12-24: Step 2, newsletter sending

**After merging:** the site and newsletter deploys both succeeded.

**Built**

- 15 Go tests for the Lambda that sends the newsletter, and 15 Node tests for `blog email:send`. They use
  the real AWS clients against fake servers, so they can't send anything.
- They cover three promises: nobody gets an issue twice, unsubscribed readers get nothing, and a test send
  reaches only the test address.

**Found and fixed along the way** (each shown by a failing test first)

- **A mistyped test send went to every subscriber.** `--test` with no address, `--test=me@example.com` and
  `--tset me@example.com` were all treated as full sends. The command now refuses anything it doesn't
  understand. The `blog` launcher also no longer passes arguments through a shell, which could drop `--test`.
- **The same issue could be sent twice**: if two sends overlapped, if saving the record failed, or if SES
  failed after accepting the batch. The Lambda now claims each reader before sending.
- **Some readers were marked as sent when SES had refused them**, for example when throttled. They're now
  marked as failed, so running the send again reaches them.

- **Copilot's first review found four real gaps** in the first version of these fixes: two where AWS saves a
  record but its reply gets lost, one where an unsaved result wasn't reported, and one where an unfamiliar SES
  status counted as a failure. All four are fixed, with tests.

**Decisions**

- When we can't tell whether an email went out, we don't resend it. That affects up to 50 readers per
  uncertain batch, and AWS tries a send three times, so usually no more than 150. Readers the send never
  got to have no record, so running it again reaches them. A person has to check the uncertain ones, which
  is better than emailing them twice.

**Known limits**

- Don't deploy newsletter code while an issue is going out. The old and new versions could overlap.
- If a reader's result is uncertain and they unsubscribe before the retry, that result is no longer
  reported. It needs no action, because they mustn't be emailed again.
- Someone who unsubscribes in the moments between the subscriber list being read and the email going out
  can still get that issue.
- Readers marked as failed aren't retried automatically. Run the send again to reach them.

**Noticed, not changed**

- **None of the CloudWatch alarms notify anyone.** They change colour in the AWS console and nothing more.
  That includes the alarm for an incomplete newsletter send. Fixed by the alarm emails above, once deployed.

## 2026-12-24: Step 1, checks

**After merging:** the first deploy took about a minute, and its live-site check passed. That check ran within
a second of clearing the CDN cache, so it may have seen old copies of some pages. Step 2 should tighten it.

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
