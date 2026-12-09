#!/usr/bin/env node
// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @thunderid/copyright-header */

// Opens or updates the release pull request for a branch. Used by .github/workflows/release.yml after every push.
// It takes the plan from release-plan.js, sets the new versions, writes the CHANGELOG entries with
// release-notes.js, commits them as the automation bot (signed off) on `release/<branch>`, force-pushes it to the
// bot's fork (RELEASE_FORK, found or created by .github/actions/bot-fork), and creates or edits the pull request from
// there. The organization's rules stop anyone updating or deleting a branch in this repository once it is pushed.
// Without RELEASE_FORK (a local run) the branch is pushed to origin. The body shows each SDK's current and next version, why it is released, and its
// notes. A major release is marked `⚠️ major` in the title for reviewers; release-pr-check.yml requires two
// approvals for it from the versions, not the title. With nothing to release it closes the open release pull
// request.
//
// Usage: RELEASE_BRANCH=main node scripts/release-pr.js [--dry-run]
// --dry-run commits locally and prints the pull request without pushing. It checks out `release/<branch>`, so run
// it in a clean clone.

import {execFileSync} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {planRelease} from './release-plan.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dryRun = process.argv.includes('--dry-run');
const branch = process.env.RELEASE_BRANCH ?? process.env.GITHUB_REF_NAME;
const repo = process.env.GITHUB_REPOSITORY ?? 'thunder-id/javascript-sdks';
const releaseBranch = `release/${branch}`;
const workDir = process.env.RUNNER_TEMP ?? join(root, 'node_modules', '.release');
const BOT_LOGIN = 'thunder-automation-bot';
// The bot's GitHub no-reply address, so its commits pass the DCO check.
const botName = process.env.RELEASE_GIT_USER_NAME ?? BOT_LOGIN;
const botEmail = process.env.RELEASE_GIT_USER_EMAIL ?? `272109929+${BOT_LOGIN}@users.noreply.github.com`;
const fork = process.env.RELEASE_FORK ?? null;
const headOwner = fork ? fork.split('/')[0] : repo.split('/')[0];
const pushTo = fork ? `https://github.com/${fork}.git` : 'origin';

if (!branch) {
  console.error('❌ Set RELEASE_BRANCH or GITHUB_REF_NAME to the branch being released.');
  process.exit(1);
}

const run = (cmd, args, options = {}) =>
  execFileSync(cmd, args, {cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options}).trim();
const git = (...args) => run('git', args);
const gh = (...args) => run('gh', args);

function openReleasePr() {
  const out = gh(
    'pr',
    'list',
    '--repo',
    repo,
    '--head',
    releaseBranch,
    '--base',
    branch,
    '--state',
    'open',
    '--json',
    'number,headRepositoryOwner',
  );
  return JSON.parse(out).find((pr) => pr.headRepositoryOwner?.login === headOwner)?.number ?? null;
}

function setVersion(dir, version) {
  const file = join(root, 'packages', dir, 'package.json');
  const text = readFileSync(file, 'utf8');
  const updated = text.replace(/("version":\s*")[^"]+(")/, `$1${version}$2`);
  if (updated === text) throw new Error(`Could not set the version in packages/${dir}/package.json.`);
  writeFileSync(file, updated);
}

const titleFor = (plan) => {
  const majors = plan.filter((entry) => entry.bump === 'major').length;
  return `[Release] [GitHub Action] [${branch}] Release ThunderID JavaScript SDKs${majors > 0 ? ' ⚠️ major' : ''}`;
};

function body(plan, notesDir) {
  const rows = plan.map(
    (entry) =>
      `| \`${entry.name}\` | ${entry.currentVersion} | **${entry.version}** | ${entry.bump} | ${entry.reason} |`,
  );
  const majors = plan.filter((entry) => entry.bump === 'major').map((entry) => `\`${entry.name}\``);
  const notes = plan.map((entry) => {
    const text = readFileSync(join(notesDir, `${entry.dir}.md`), 'utf8').trim();
    return `<details><summary><b>${entry.name}@${entry.version}</b></summary>\n\n${text}\n\n</details>`;
  });
  return [
    `Merging this pull request publishes the versions below from \`${branch}\`, tags them and creates their GitHub releases.`,
    "It is updated on every merge to the branch. Edit a pull request's labels and re-run the 🚀 Release workflow to change a bump.",
    '',
    ...(majors.length > 0
      ? [
          `> [!WARNING]`,
          `> This is a major release of ${majors.join(', ')}. It needs a second approval before it can be merged.`,
          '',
        ]
      : []),
    '| SDK | Current | Next | Bump | Why |',
    '|---|---|---|---|---|',
    ...rows,
    '',
    '## Release notes',
    '',
    ...notes,
    '',
  ].join('\n');
}

function closeStale() {
  const number = openReleasePr();
  if (number === null) return console.log('Nothing to release, and no release pull request is open.');
  console.log(`Nothing to release. Closing #${number}.`);
  if (dryRun) return;
  gh('pr', 'close', String(number), '--repo', repo, '--comment', 'Nothing left to release.');
  if (fork) git('push', pushTo, '--delete', releaseBranch);
}

const plan = planRelease({branch, repo});
if (plan.length === 0) {
  closeStale();
  process.exit(0);
}

mkdirSync(workDir, {recursive: true});
const releaseFile = join(workDir, 'release.json');
const notesDir = join(workDir, 'notes');
writeFileSync(releaseFile, JSON.stringify(plan, null, 2));

git('checkout', '-B', releaseBranch);
for (const entry of plan) setVersion(entry.dir, entry.version);
execFileSync('node', [join('scripts', 'release-notes.js'), releaseFile, notesDir], {
  cwd: root,
  env: {...process.env, GITHUB_REPOSITORY: repo, GITHUB_REF_NAME: branch},
  stdio: 'inherit',
});

const files = plan.flatMap((entry) => [`packages/${entry.dir}/package.json`, `packages/${entry.dir}/CHANGELOG.md`]);
git('add', ...files);
const summary = plan.map((entry) => `- ${entry.name}@${entry.version} (${entry.reason})`).join('\n');
run('git', [
  '-c',
  `user.name=${botName}`,
  '-c',
  `user.email=${botEmail}`,
  'commit',
  '-m',
  titleFor(plan).replace(' ⚠️ major', ''),
  '-m',
  summary,
  '-m',
  `Signed-off-by: ${botName} <${botEmail}>`,
]);

const title = titleFor(plan);
const prBody = body(plan, notesDir);
writeFileSync(join(workDir, 'release-pr.md'), prBody);

if (dryRun) {
  console.log(`\n--dry-run: committed to ${releaseBranch} locally. Pull request "${title}":\n\n${prBody}`);
  process.exit(0);
}

git('push', '--force', pushTo, `HEAD:refs/heads/${releaseBranch}`);
const number = openReleasePr();
const bodyFile = join(workDir, 'release-pr.md');
if (number === null) {
  gh(
    'pr',
    'create',
    '--repo',
    repo,
    '--base',
    branch,
    '--head',
    `${headOwner}:${releaseBranch}`,
    '--title',
    title,
    '--body-file',
    bodyFile,
    '--label',
    'skip-changelog',
  );
  console.log(`Opened the release pull request for ${branch}.`);
} else {
  gh('pr', 'edit', String(number), '--repo', repo, '--title', title, '--body-file', bodyFile);
  console.log(`Updated #${number}.`);
}
