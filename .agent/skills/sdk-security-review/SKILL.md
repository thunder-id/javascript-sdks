---
name: sdk-security-review
description: Review the changes since the last release of the ThunderID JavaScript SDKs for security problems before releasing. Use before cutting a release, when asked for a security review of a branch or pull request, or after a large change to sign-in, tokens, storage, networking or admin components.
---

# SDK Security Review

A focused review of what changed, small enough to run before every release.

## 1. Scope

1. Packages are released independently, each with its own tag (for example `nextjs/v1.31.0`; earlier releases are
   tagged `sdk/nextjs/v1.28.1`). For each package in scope, find its last release tag:
   `node --input-type=module -e "import {tagsOf} from './scripts/release-plan.js'; console.log(tagsOf('<package>', {merged: true})[0]?.tag)"`,
   which reads both forms and only the tags in the checked-out branch's history, so on a maintenance branch such as
   `react/1.33.x` it finds that branch's release, not main's.
2. Diff each package against its own tag: `git diff --stat <tag>..HEAD -- packages/<package>`.
   A single tag as the baseline for every package misses changes to packages released earlier.
   For a pull request, use its diff instead.
3. Read in full every changed file that handles sign-in, callbacks, tokens, sessions, storage,
   networking, URLs, logging, server-driven rendering or admin actions. Skim the rest for those
   concerns.

## 2. Check

Check the diff against the **Security rules** section of `AGENTS.md`, then against the items below.

- **Public endpoints:** Server actions (`'use server'`), Nuxt/Nitro routes, Express middleware and BFF handlers take only the data the operation needs. No URL, endpoint, secret, header map, request config, session ID or user ID from the caller, and no caller object passed through to a lower layer.
- **Tokens:** No session, user or authorisation decision from a JWT that has only been decoded (`decodeJwtToken`). Signature, `iss`, `aud` and `exp` are verified first.
- **Authentication bypasses:** Any check that skips authentication rests on an exact path plus a verified `state`, not on query parameters or cookies any visitor can obtain.
- **Credential destinations:** Access tokens, Flow Secrets, client secrets and session handles go only to the configured origin or an explicit allowlist. Per-call `url` overrides are checked before a credential is attached. Credentialed requests do not follow redirects.
- **Server-supplied URLs:** Any URL from the server, a flow response, the query string or storage gets an `http:`/`https:` check before navigation, `window.open` or an `href`.
- **Path and query building:** IDs and path segments equal to `.` or `..` are rejected; values are encoded; filters escape quotes and backslashes.
- **Browser messaging and storage:** `message` listeners check `event.origin` and `event.source`; no tokens, secrets or ID tokens in web storage beyond the configured mode, and they are cleared on sign-out.
- **Rendering:** No `dangerouslySetInnerHTML`, `v-html` or `innerHTML` without the sanitiser; no theme or flow values interpolated into CSS without validation; no unsafe deep merge or dotted-path `set` with untrusted keys.
- **Cookies and sessions:** Session IDs from a cryptographic random source and regenerated at sign-in; cookies HttpOnly, Secure and SameSite; no published or constant secrets outside tests.
- **Admin components:** Mutations act on the record that is loaded and shown; drafts, confirmations and mutation results reset when the record changes or the user signs out.
- **Tests:** Every new or changed endpoint has a test that calls it as an attacker would (extra arguments, forged fields, missing or foreign cookies) and asserts the input is ignored or refused.

## 3. Report

For each finding give: severity (critical, high, medium, low, info), `file:line`, what is wrong, a
concrete scenario (who the attacker is, what they control, what they gain), confidence, and the fix.
Also list what you checked and found sound, and what you did not read.

**If a finding is exploitable in a released version, stop.** Do not open an issue or a public pull
request, and do not mention it in a commit message or comment. Switch to the `handle-security-report`
skill.
