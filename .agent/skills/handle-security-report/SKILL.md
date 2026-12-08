---
name: handle-security-report
description: Take a vulnerability in the ThunderID JavaScript SDKs from report to published security advisory, without disclosing it early. Use when a private vulnerability report arrives, when you find a vulnerability yourself, or when asked to fix one or write, file or publish a security advisory.
---

# Handle a Security Report

A vulnerability stays private until the fix is released and the advisory is published. Every step
below serves that.

## Ground rules

- **Nothing public until publication.** No issues, public pull requests, commit messages, code
  comments, test names or chat messages that describe the vulnerability. A closed pull request still
  shows its diff, and a fork branch is public.
- **The advisory lives where the code lives.** Report and fix vulnerabilities in this SDK in
  [thunder-id/javascript-sdks](https://github.com/thunder-id/javascript-sdks/security/advisories). Vulnerabilities in the
  ThunderID server or its other components belong in
  [thunder-id/thunderid](https://github.com/thunder-id/thunderid/security/advisories).
- **Never paste exploit steps into anything that will be published.**
- **Keep to the policy's deadlines.** `SECURITY.md` promises an acknowledgement within two business
  days and caps the embargo at 90 days. If the fix will not be released before the embargo ends, raise
  it with the security team (the ThunderID Core Maintainers) before the deadline; they decide the next
  step with the reporter.

## 1. Get the advisory into the repository

Check [the advisory list](https://github.com/thunder-id/javascript-sdks/security/advisories) first, so the
same vulnerability is not filed twice. Submit once and wait for the page to load: a second click files
a duplicate.

| Your access | What to do | Result |
|---|---|---|
| Admin or security manager | **New draft security advisory** | A draft only you and collaborators see |
| Anyone else | **Report a vulnerability** | A report in **triage**. An admin must choose **Accept and open as draft** before a CVE can be requested or the advisory published |

Both need private vulnerability reporting enabled on the repository (Settings → Code security).

When a report arrives, acknowledge the reporter in the advisory within two business days, and note the
date the 90-day embargo ends.

## 2. Confirm and assess

1. Reproduce on the latest release, using only local or test environments.
2. Find the affected range. `npm view @thunderid/<package> versions --json` lists every published version. Use `git log -S '<vulnerable code>'` on the default branch
   to find when the code arrived. Release tags look like `<package>/vX.Y.Z` (for example `nextjs/v1.31.0`); earlier releases are tagged `sdk/<package>/vX.Y.Z` (for example `sdk/nextjs/v1.28.1`).
3. A fix in a lower package (`@thunderid/javascript`, `@thunderid/browser`, `@thunderid/node`) reaches users only through the framework packages that depend on it, so list every published package that ships the vulnerable code.
4. Check whether the sibling SDKs share the flaw. If one does, start its private report now, and
   coordinate the fixes and the disclosure, so no advisory publishes the mechanism while a sibling is
   still unpatched.
5. Score it with a CVSS 3.1 vector and pick the matching CWE IDs.

## 3. Fix in private

1. In the draft advisory, choose **Collaborate on a patch in private**. This creates a temporary
   private fork; write the fix and its tests there.
2. Keep commit messages and code comments neutral: describe what the code now does, not what was
   exploitable.
3. Add a negative test that fails on the vulnerable code.
4. Plan the merge and the release together. Once the fix merges, its diff is public, but users
   cannot install it until the release is published. Merge only when the release is ready to run,
   start it straight after, and keep the gap to hours, not days. If the release fails after the merge,
   fixing it comes before any other work.

## 4. Verify the release

Confirm the published release contains the fix. Download what was published and check the built code, not the source: `npm pack @thunderid/<package>@<version>` in a scratch directory, unpack it, and search `package/dist` for the fixed code.

## 5. Write the advisory

**One advisory per vulnerability.** Two bugs fixed in one release still get two advisories.

**Title:** `<package(s)> <weakness> through <mechanism>`. For example:
`@thunderid/nextjs authentication bypass through OAuth callback parameters on protected routes`.

**Affected products:** ecosystem **npm**, one row per affected package, using
each affected `@thunderid/*` package (for example `@thunderid/nextjs`). Affected versions run from the first vulnerable release found in step 2 to the last
one (`>= A.B.C, <= X.Y.Z`); use the upper bound alone only when every earlier release is affected, and
a separate row for each separate affected range. Patched versions are the fixing release.

**Severity:** the CVSS 3.1 vector from step 2. **Weaknesses:** the CWE IDs.

**Description**, in this order:

- **Summary:** what is wrong and what an attacker gains, in two or three sentences.
- **Details:** the mechanism and the affected code paths.
- **Impact:** who is affected and what they can lose.
- **Patches:** the fixed versions and what changed in behaviour.
- **Workarounds:** what users can do before upgrading, or "None through configuration. Upgrade."
- **Recommended actions:** upgrade, plus anything users must do afterwards, such as rotating a secret
  that may already have leaked.
- **References:** the fixing pull request, once it is public.

A report's **Proof of concept** field is private while in triage. Trim it to setup and result before
publishing.

## 6. Publish

1. Request a CVE from the advisory.
2. Publish once the release is out. Dependabot then alerts users on affected versions.
3. Tell known integrators directly about any action beyond upgrading, such as rotating secrets.
4. Publish any sibling SDK advisories coordinated in step 2 at the same time.
