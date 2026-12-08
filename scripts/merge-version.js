#!/usr/bin/env node
// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @thunderid/copyright-header */

// A git merge driver for an SDK's package.json, used by .github/workflows/sync-next.yml when it merges main into
// next. Both branches release, so both change the version: main to 1.35.0, next to 2.0.0-next.3. This merges the
// rest of the file as git would, and keeps the higher of the two versions, so next never goes back to a version
// below one it has already released, and takes main's when main has moved past it (1.31.2 over 1.31.2-next.0).
//
// Usage (set up by sync-next.yml, with `packages/*/package.json merge=release-version` in .gitattributes):
//   git config merge.release-version.driver "node scripts/merge-version.js %O %A %B"
// Writes the result to %A and exits non-zero, leaving conflict markers, if anything other than the version
// conflicts.

import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import {compareVersions} from './release-plan.js';

const VERSION = /^(\s*"version"\s*:\s*")([^"]+)(")/m;

const [base, ours, theirs] = process.argv.slice(2);
const read = (file) => readFileSync(file, 'utf8');
const versionOf = (text) => VERSION.exec(text)?.[2] ?? null;
const withVersion = (text, version) => text.replace(VERSION, (_, before, _old, after) => `${before}${version}${after}`);

const ourVersion = versionOf(read(ours));
const theirVersion = versionOf(read(theirs));

let status = 0;
if (ourVersion && theirVersion) {
  // Give all three the same version, so only the other changes are merged.
  writeFileSync(base, withVersion(read(base), ourVersion));
  writeFileSync(theirs, withVersion(read(theirs), ourVersion));
}
try {
  execFileSync('git', ['merge-file', '-L', 'next', '-L', 'base', '-L', 'main', ours, base, theirs], {stdio: 'inherit'});
} catch (error) {
  status = typeof error.status === 'number' && error.status > 0 ? 1 : 2;
}
if (ourVersion && theirVersion) {
  const higher = compareVersions(ourVersion, theirVersion) >= 0 ? ourVersion : theirVersion;
  writeFileSync(ours, withVersion(read(ours), higher));
}
process.exit(status);
