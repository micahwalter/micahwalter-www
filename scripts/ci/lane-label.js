#!/usr/bin/env node
/**
 * Labels a pull request with its lane: green, yellow or red. The strictest file
 * wins, and anything unrecognised is yellow. The lanes are explained in
 * docs/software-factory.md.
 *
 *   node scripts/ci/lane-label.js --repo owner/name --pr 123 [--dry-run]
 */

const { appendFileSync } = require('node:fs');
const { parseArgs } = require('node:util');

const LANES = {
  green: { color: '0e8a16', description: 'Internal docs. Quick look, then merge' },
  yellow: { color: 'fbca04', description: 'Site, scripts or posts. Look at the result before merging' },
  red: { color: 'b60205', description: 'Sensitive. Get a plain-language walkthrough before merging' },
};
const ORDER = Object.keys(LANES);
const MAX_LISTED_FILES = 3000; // GitHub lists no more than this for one pull request

const RED_PATHS = [
  [/^infra\//, 'infrastructure'],
  [/^\.github\//, 'GitHub workflows and settings'],
  [/^scripts\/(ci\/|publish-)/, 'checks and deploy scripts'],
  [/(^|\/)(CLAUDE|AGENTS)(\.local)?\.md$|(^|\/)\.claude\/|^\.mcp\.json$|^\.aidlc-rule-details\/|^aidlc-docs\/workflow-conventions\.md$|^docs\/software-factory\.md$/, 'rules for agents'],
  [/^(scripts\/email-send|cli\/)/, 'newsletter sending'],
  [/^app\/newsletter\//, 'subscriber data'],
  [/^app\/upload\/|^lib\/photos-api\.|^components\/(PhotoStaticMap|ApiPhotoDetail|ExifDisplay)\.|^scripts\/(import-photos|migrate-photos|update-photo-exif|optimize-images)\./, 'photo location'],
  [/^scripts\/lib\/(tickets-credentials|allocate-post-id)\./, 'credentials'],
  [/^scripts\/cleanup-/, 'deletes data'],
];

// Catches sensitive code in files the list above doesn't know about.
const CODE = /\.(c|m)?(j|t)sx?$|\.(sh|go|py|json|ya?ml|html?)$/;
const RED_CHANGES = [
  [/latitude|longitude|gps|withMetadata|keep(Exif|Metadata)/i, 'photo location'],
  [/subscriber|unsubscribe/i, 'subscriber data'],
  [/newsletter\.campaigns|NewsletterSendRequested|Send(Bulk|Templated|Raw)?(Templated)?Email/, 'newsletter sending'],
  [/passcode|credential|secret/i, 'credentials'],
  [/delete(Object|Item|Command|Request)|s3 rm\b|--delete\b|\b(rm|rmdir|unlink)(Sync)?\(|\brm -/i, 'deletes data'],
];

const GREEN_PATHS = [/^(docs|aidlc-docs)\/.*\.(md|txt|png|jpe?g|gif|webp)$/, /^README\.md$/];
const PAGE = /^content\/(posts|sketches|galleries)\/[^/]+\/index\.md$/;
const pageType = (path) => PAGE.exec(path || '')?.[1];

function classifyFile(file) {
  const paths = [file.filename, file.previous_filename].filter(Boolean);
  for (const [pattern, reason] of RED_PATHS) {
    if (paths.some((p) => pattern.test(p))) return { lane: 'red', reason };
  }
  if (file.status === 'removed' && file.filename.startsWith('content/')) {
    return { lane: 'red', reason: 'deletes content' };
  }
  // The site only loads pages from these paths, so moving one elsewhere unpublishes it.
  const oldType = pageType(file.previous_filename);
  if (oldType && oldType !== pageType(file.filename)) {
    return { lane: 'red', reason: 'unpublishes a page' };
  }
  if (pageType(file.filename) && file.status !== 'added') {
    if (!file.patch && file.changes > 0) return { lane: 'red', reason: 'change too large to check' };
    // Only a plain "draft: false" is sure to stay published, and only a plain "draft: true" was sure to be hidden.
    const mayHide = /^\+[ \t]*["']?draft["']?[ \t]*:(?![ \t]*false[ \t]*$)/im.test(file.patch || '');
    const wasHidden = /^-draft:[ \t]*true[ \t]*$/m.test(file.patch || '');
    if (mayHide && !wasHidden) return { lane: 'red', reason: 'unpublishes a page' };
  }
  if (paths.every((p) => GREEN_PATHS.some((g) => g.test(p)))) {
    return { lane: 'green', reason: 'internal docs' };
  }
  const isCode = paths.some((p) => CODE.test(p)) && file.filename !== 'package-lock.json';
  if (isCode && !file.patch && file.changes > 0) {
    return { lane: 'red', reason: 'change too large to check' };
  }
  if (isCode) {
    const changed = (file.patch || '').split('\n').filter((l) => /^[+-]/.test(l)).join('\n');
    for (const [pattern, reason] of RED_CHANGES) {
      if (pattern.test(changed)) return { lane: 'red', reason };
    }
  }
  return { lane: 'yellow', reason: 'site, scripts or posts' };
}

function classify(files, totalFiles = files.length) {
  if (files.length < totalFiles) {
    return { lane: 'red', files: [{ filename: '(some files)', lane: 'red', reason: 'too many files to check' }] };
  }
  const results = files.map((f) => ({ filename: f.filename, ...classifyFile(f) }));
  const top = Math.max(0, ...results.map((r) => ORDER.indexOf(r.lane)));
  // An empty pull request has nothing to judge, so don't call it green.
  const lane = results.length ? ORDER[top] : 'yellow';
  return { lane, files: results.filter((r) => r.lane === lane) };
}

async function labelPullRequest({ repo, pr, token, apiUrl = 'https://api.github.com', dryRun = false }) {
  async function api(method, path, body, okStatuses = []) {
    const res = await fetch(`${apiUrl}/repos/${repo}${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body && JSON.stringify(body),
    });
    if (!res.ok && !okStatuses.includes(res.status)) {
      throw new Error(`${method} ${path} returned ${res.status}`);
    }
    return res.json().catch(() => null);
  }

  const pull = await api('GET', `/pulls/${pr}`);
  const files = [];
  for (let page = 1; files.length < Math.min(pull.changed_files, MAX_LISTED_FILES); page++) {
    const batch = await api('GET', `/pulls/${pr}/files?per_page=100&page=${page}`);
    if (!batch.length) break;
    files.push(...batch);
  }
  const result = classify(files, pull.changed_files);
  if (dryRun) return result;

  const wanted = `lane: ${result.lane}`;
  const current = pull.labels.map((l) => l.name);
  // Add the new label first, so a failure never leaves the pull request without one.
  if (!current.includes(wanted)) {
    // 422 means the label already exists.
    await api('POST', '/labels', { name: wanted, ...LANES[result.lane] }, [422]);
    await api('POST', `/issues/${pr}/labels`, { labels: [wanted] });
  }
  for (const name of current) {
    if (name !== wanted && ORDER.some((lane) => name === `lane: ${lane}`)) {
      await api('DELETE', `/issues/${pr}/labels/${encodeURIComponent(name)}`, undefined, [404]);
    }
  }
  return result;
}

function summarize({ lane, files }) {
  const shown = files.slice(0, 20);
  // File names come from the pull request, so quote them and drop backticks.
  const lines = shown.map((f) => `- \`${JSON.stringify(f.filename).replace(/`/g, "'")}\`: ${f.reason}`);
  if (files.length > shown.length) lines.push(`- and ${files.length - shown.length} more`);
  return [`**Lane: ${lane}.** ${LANES[lane].description}.`, '', 'Because of:', '', ...lines, ''].join('\n');
}

async function main() {
  const { values } = parseArgs({
    options: { repo: { type: 'string' }, pr: { type: 'string' }, 'dry-run': { type: 'boolean' } },
  });
  if (!values.repo || !/^\d+$/.test(values.pr || '')) {
    throw new Error('Usage: lane-label.js --repo owner/name --pr 123 [--dry-run]');
  }
  const result = await labelPullRequest({
    repo: values.repo,
    pr: values.pr,
    token: process.env.GH_TOKEN,
    dryRun: values['dry-run'],
  });
  const summary = summarize(result);
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { classify, labelPullRequest, summarize };
