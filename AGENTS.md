# ThunderID JavaScript SDKs — Agent Instructions

## Project overview

pnpm + Turborepo monorepo of TypeScript SDKs under `packages/`: a framework-agnostic core
(`@thunderid/javascript`), a browser layer (`@thunderid/browser`), a server layer (`@thunderid/node`), and
framework SDKs built on top of those (`react`, `vue`, `nuxt`, `nextjs`, `express`, `react-router`,
`tanstack-router`). The per-framework quickstarts and integration samples live in
[thunder-id/samples](https://github.com/thunder-id/samples) and depend on the published packages; the E2E
suite fetches the quickstarts into `tests/e2e/.samples` and wires them to this workspace's builds
(`tests/e2e/scripts/prepare-samples.ts`).

## SDK development specification

Every change to this SDK goes through the ThunderID SDK development specification. It is
maintained in the product repository and governs all four SDK repositories, so it is linked
here rather than copied.

- [SDK development specification](https://github.com/thunder-id/thunderid/blob/main/docs-internals/sdk-development/spec.md):
  the contract this SDK implements. Layering, operational modes, configuration keys, client
  surface, error model, security floor, platform packaging, testing, and the cross-SDK parity
  rules.
- [SDK threat model](https://github.com/thunder-id/thunderid/blob/main/docs-internals/sdk-development/threat-model.md):
  the security posture the specification's floor comes from.
- [`sdk-development` skill](https://github.com/thunder-id/thunderid/blob/main/.agent/skills/sdk-development/SKILL.md):
  loads both documents and drives the work, from locating the SDK checkouts through validation
  to raising the linked pull requests.

Read the specification before adding or changing an operation, configuration key, error, or UI
component. A capability that lands here usually needs to land in the sibling SDKs too, and the
pull request has to answer that question either way, by linking the sibling pull requests or
by saying why they are not needed.

## Skills

- [Fix npm Vulnerability](.agent/skills/fix-npm-vulnerability/SKILL.md) — Resolve a pnpm/npm security advisory.
  Use when `pnpm audit` or Dependabot surfaces a security advisory. Tries to update the head dependency first;
  falls back to a scoped override with a tracking GitHub issue.
- [Prune npm Overrides](.agent/skills/prune-npm-overrides/SKILL.md) — Audit the pnpm overrides this repo
  already carries and remove the ones upstream has since fixed. Use when asked to check, clean up, or prune
  the overrides in `pnpm-workspace.yaml`, or when an override's tracking issue comes up for review.
- [Handle a Security Report](.agent/skills/handle-security-report/SKILL.md) — Take a vulnerability from report
  to published advisory without disclosing it early: where to file, fixing in a private fork, the advisory's
  title and fields, and publishing. Use when a vulnerability report arrives, when you find one, or when
  writing a security advisory.
- [SDK Security Review](.agent/skills/sdk-security-review/SKILL.md) — Review the changes since the last release
  for security problems. Use before cutting a release or when asked for a security review of a branch or
  pull request.
- [Repo Banner](https://github.com/thunder-id/thunderid/blob/main/.agent/skills/repo-banner/SKILL.md) — Create or update the README banner of this repo or of one of its packages.
  The banners are listed in [.github/banners.json](.github/banners.json) and rendered to
  `.github/assets/banners/` from the design every ThunderID repository shares. The design and the renderer
  are the skill in `thunder-id/thunderid`; install it with `npx skills add thunder-id/thunderid --skill repo-banner`.
  Use when a banner needs new copy or a new logo, or a new package needs one. Never edit a PNG by hand.

## READMEs

Keep each package README minimal, with these sections in this order and nothing else: the banner, a one-sentence
description, Installation, Quickstart (only when the docs have one), APIs (a link to the API reference in the docs),
Contributing and License. Guides, configuration and API details belong in the docs at
[thunderid.dev](https://thunderid.dev), not in a README.

## Build & test

```bash
pnpm install

pnpm build          # turbo run build across all packages
pnpm test           # turbo run test
pnpm lint           # turbo run lint (@thunderid/eslint-plugin)
pnpm typecheck      # turbo run typecheck
pnpm format:check

# Scope to a single package:
pnpm --filter @thunderid/<pkg> run build
pnpm --filter @thunderid/<pkg> run test
```

## Package hierarchy — check before adding a util

`@thunderid/javascript` is the framework-agnostic core (auth flows, token management, i18n, `VendorConstants`,
shared utils). Every other package depends on it, directly or transitively:

- `@thunderid/browser` → `@thunderid/javascript` + DOM/browser APIs (storage, session sync, WebAuthn).
- `@thunderid/node` → `@thunderid/javascript` + server-side session/cookie handling.
- `@thunderid/react`, `@thunderid/vue` → `@thunderid/browser`.
- `@thunderid/nextjs` → `@thunderid/node` + `@thunderid/react`.
- `@thunderid/nuxt` → `@thunderid/node` + `@thunderid/vue`.
- `@thunderid/express` → `@thunderid/node`.
- `@thunderid/react-router`, `@thunderid/tanstack-router` → `@thunderid/react`.
- `@thunderid/devtools` → `@thunderid/browser`. The development-only configuration panel. It is framework-free; its
  `/react`, `/vue`, `/nextjs` and `/nuxt` entries are the components that mount it for each of those SDKs. Next.js and
  Nuxt keep their configuration on the server, so there the panel changes `preferences` only.

**Before adding a helper/util/constant to a framework package, check whether it belongs lower in this
hierarchy instead.** If the same logic would be needed by more than one framework package (or you're about to
copy-paste one), it almost certainly belongs in `@thunderid/javascript` — or `@thunderid/browser`/
`@thunderid/node` if it needs DOM/server APIs — and should be re-exported from there, not duplicated. Every
package's `src/index.ts` re-exports its dependency's exports (`export * from '@thunderid/javascript'`, etc.),
so check there before assuming a helper isn't already available.

## Vendor naming rules

The SDK is white-labelable: a consuming app can override the brand/vendor namespace via the `vendor` config
field, so storage keys, cookie names, CSS class prefixes, state keys, etc. shouldn't be pinned to one brand.

- Do not hardcode the literal `thunderid`/`ThunderID`/`THUNDERID` (any casing) when building a runtime
  key/name that a consumer's `vendor` override should control — storage keys, cookie/session names, CSS
  class prefixes, `useState`/composable keys, log tags, DOM `id`/`data-*` attributes, and the like.
- It's fine for the **entry point** — the main client class, provider component, or a file whose purpose IS
  to represent the SDK itself (e.g. `ThunderIDClient`, `ThunderIDProvider`, `ThunderIDBrowserClient`) — to
  carry the name. That's a fixed identity, not a per-tenant value. Don't flag those.
- Avoiding the vendor name entirely is the best outcome, when the brand prefix isn't actually load-bearing.
- When a brand-scoped namespace is genuinely required, resolve it through `getVendorPrefix(vendor)` (defined
  in `@thunderid/javascript`, re-exported via `@thunderid/browser`/`@thunderid/node`) instead of hardcoding a
  literal or repeating an inline `vendor ?? 'thunderid'` fallback. That default belongs in one place.

## Adding or changing a component

The [SDK development specification](https://github.com/thunder-id/thunderid/blob/main/docs-internals/sdk-development/spec.md) (UI) is the contract. In practice, every component:

1. **Lives in its functional group:** `auth/` (sign-in, sign-up, recovery, invites, callback, with `buttons/`, `flow/` and `guards/` inside), `account/` (the signed-in user's own data), `management/` (users, groups, roles, agents, applications), or `common/` (shared across groups, such as the language switcher and branding). Primitives and the data layer keep their own folders.
2. **Ships a styled variant and a `Base` variant.** `Base` takes its data and callbacks as parameters, with no SDK state, so an app can drive it itself (e.g. `BaseUserList`).
3. **Accepts a custom render on both variants.** Passing it replaces the built-in UI, while the component keeps its data loading, state and actions. The mechanism is the platform's own:
   - React and Next.js: a `children` function, the same pattern as `SignIn`.
   - Vue and Nuxt: the default scoped slot.
   It receives everything needed to draw the component: rows, columns, paging (`limit`, `offset`, `totalResults`, page change) and selection for a list; values, setters, submit and validity for a form; the record and the actions the app has allowed for a details, members, assignments or permissions view; plus loading and error state. Behaviour the specification requires still holds under a custom render: data-changing actions are off unless the app turns them on, a delete asks for confirmation, and server errors appear as translated messages.
4. **Takes every string from the translation bundle**, in every shipped locale.
5. **Tags elements rendered from a server-described flow step** with `thunderid-field-<id>` and `thunderid-action-<ref>`.
6. **Has tests** for the built-in UI and for a custom render (Vitest and Testing Library).
7. **Has a playground story,** including a **Custom rendering** variant drawn with the platform's own UI toolkit, and a capability check if it calls the server.

A component that changes here usually needs the same change in the sibling SDKs. See the parity rules in the specification.

## Samples

The quickstarts and integration samples live in [thunder-id/samples](https://github.com/thunder-id/samples), and every sample uses the latest release of this SDK: each sample depends on its `@thunderid/*` packages as `"latest"`, and its committed `package-lock.json` records the release it resolved. Do not pin a sample to an older release. The samples keep no compatibility with earlier releases either, so there are no fallback settings, aliased variables or notes for older versions. npm keeps a locked version that already satisfies `"latest"`, so a sample stays on the release its lockfile records until the lockfile is refreshed. A release that changes what a sample relies on therefore breaks the sample when the samples move to it, and for anyone who installs the sample without its lockfile. Before raising a pull request, check every sample that uses this SDK:

- **A sample stops compiling or behaving the same** (a renamed type or package, a changed signature, a moved default): raise a samples pull request that changes the sample for the release that carries this change, without keeping the old behaviour working beside it. Keep it as a draft until that release is out. Then move the samples to the release, as the samples repository's [SDK versions](https://github.com/thunder-id/samples/blob/main/AGENTS.md#sdk-versions) rules describe, and mark it ready.
- **The change adds something a sample exists to show** (a self-service capability for `self-service/myaccount-react`, a management component or operation for `management/admin-react`, a new sign-in option for the quickstarts): update that sample in the same samples pull request, so it demonstrates the new capability rather than working around its absence.
- Link the samples pull request from this pull request's **Related PRs**, or say why no sample is affected.

## Pull request labels

Every pull request carries one label that says what kind of change it is. The `🔎 PR Check / 🏷️ Check PR Labels` check fails without one, and the release notes and each package's CHANGELOG.md are grouped by it (see `.github/release.yml`). Pick the label from what someone using the SDKs would notice:

| Label | Use it for | Release notes section |
|---|---|---|
| `Type/New Feature` | Something that wasn't there before: an operation, component, hook, configuration key or option | 🚀 Features |
| `Type/Improvement` | Something that exists, made better: behaviour, performance, error messages, accessibility, a dependency bump users notice | ✨ Improvements |
| `Type/Bug` | A fix for behaviour that was wrong | 🐛 Bug Fixes |
| `skip-changelog` | A change users never see: CI and release tooling, tests, the playgrounds, agent instructions, and docs that live only in this repository | Left out |

- When a pull request is a breaking change, also add `breaking change`, and fill in the pull request's Breaking Changes section. It is listed under ⚠️ Breaking Changes.
- The label also sets the version bump. After a merge, the release workflow opens or updates the release pull request (`[Release] [GitHub Action] [<branch>] Release ThunderID JavaScript SDKs`), from the automation bot's fork, with the next version of each changed SDK: `breaking change` is a major, `Type/New Feature` a minor, `Type/Bug` and `Type/Improvement` a patch, and `skip-changelog` releases nothing. Merging the release pull request publishes it. Never change a version or a `CHANGELOG.md` by hand; the `🔎 Release Check` fails if you do. A new SDK is added at version `0.0.0`, which is never published; the release pull request gives it its first version. A change to a runtime dependency's version in the `pnpm-workspace.yaml` catalog releases the SDKs that use it, under the label of the pull request that changed it.
- Work for the next major (anything that only works with the next ThunderID major, or breaks the SDKs) goes to the `next` branch: open the pull request against `next`. `next` is `main` plus that work. Every push to `main` updates a `Sync main into next` pull request; merge it with a merge commit, not a squash. Releases from `next` are prereleases (`2.0.0-next.0`, `-next.1`) under the `@next` dist-tag. For the major itself, create the `1.x` maintenance branch from `main`, then merge `next` into `main`, and the release pull request on `main` publishes the stable versions.
- To fix an older release, create a maintenance branch with the 🌿 Create Maintenance Branch workflow: `1.x` for every SDK, or `react/1.33.x` for one SDK's minor. Fix it on `main` and add the `backport <branch>` label (for example `backport 1.x`), which opens the same change against that branch once merged (for a pull request already merged, add the label and run the 🍒 Backport workflow by hand with its number), or open the fix against the branch directly if it only applies there. The branch gets its own release pull request, which takes only the bumps the branch allows (patches and minors on `1.x`, patches on `react/1.33.x`).
- When a change mixes kinds, pick the label that matters most to someone upgrading.
- Add the label when raising the pull request (`gh pr create --label "Type/Bug"`), or later with `gh pr edit <number> --add-label "Type/Bug"`.
- If the check ran before the label was added, re-running it fails again, because it replays the original event. Remove and re-add the label to start a fresh run.

## Code style

- TypeScript, ESLint via `@thunderid/eslint-plugin`, Prettier.
- Every source file carries a copyright header (`@thunderid/copyright-header` ESLint rule).
- Prefer editing or re-exporting an existing util over duplicating a helper across packages (see hierarchy
  above).

## Security rules

The [SDK threat model](https://github.com/thunder-id/thunderid/blob/main/docs-internals/sdk-development/threat-model.md)
sets the security floor. These rules apply it to code in this repository.

Server actions (`'use server'`), Nuxt/Nitro routes, Express middleware and BFF handlers are public endpoints.
Anyone can call them with any arguments, whatever their TypeScript signature says.

- Take only the data the operation needs from the caller: a flow payload, an ID, form values. Never take a
  URL, endpoint, base URL, secret, header map, fetch or request config, session ID or user ID from the
  caller. Resolve them from the server configuration or the sealed session cookie.
- Don't pass caller objects through to a lower layer (`client.signIn(payload, request)`, `{...body}`). Pick
  the fields the operation needs explicitly.
- Never create a session, set a user, or make an authorisation decision from a JWT that has only been
  decoded. Verify its signature, `iss`, `aud` and `exp` against the JWKS first. `decodeJwtToken` is for
  display only.
- A check that skips authentication (a callback pass-through, a public path) must rest on something a
  caller can't supply: an exact path match plus a verified `state`. Query parameters, and cookies any
  visitor can obtain, don't count.
- Credentials (access token, Flow Secret, client secret, session handle) go only to the configured base
  URL's origin or an explicit allowlist. Check any per-call `url` override against it before attaching a
  credential. Requests that carry credentials don't follow redirects.
- A security-relevant configuration option is enforced in code and covered by a test. If it isn't, remove
  it rather than leave it documented.
- Any URL that comes from the server, a flow response, the query string or storage gets an `http:`/`https:`
  check before it is navigated to, opened with `window.open` or rendered as an `href`.
- Every server action, route and middleware has a test that calls it as an attacker would (extra arguments,
  forged fields, missing or foreign cookies) and asserts the input is ignored or refused.

## File layout

```
packages/
  javascript/       Framework-agnostic core SDK
  browser/          Browser/DOM layer (storage, WebAuthn, session sync)
  node/             Server-side layer (cookies, sessions)
  react/            React components + hooks
  vue/              Vue components + composables
  nextjs/           Next.js SDK (client + server)
  nuxt/             Nuxt module
  express/          Express middleware
  react-router/     React Router integration
  tanstack-router/  TanStack Router integration
  devtools/         Development-only configuration panel (framework-free, with an entry per framework SDK)
playgrounds/        Playground apps that exercise the SDKs from source (not published)
tests/e2e/          Playwright suite driving the quickstarts against a real ThunderID server
```

Inside a package, code is grouped by function, not by kind:

- Components (`react`, `vue`, `nextjs`, `nuxt`): `auth/` (sign-in, sign-up, recovery, invites, callback, plus
  `buttons/`, `flow/` for the flow renderers and `guards/` for `SignedIn`/`SignedOut`/`Loading`), `account/` (the
  signed-in user's own components), `management/` (management UI), `common/` (`Attribution`, `LanguageSwitcher`) and
  `primitives/`.
- Data layer (`javascript/src/api`, `react/src/{api,hooks}`, `vue/src/{api,composables}`, `nextjs/src/server/actions`):
  `auth/` for auth flows, `account/` for the `/users/me` endpoints, `management/` for the management APIs. Generic
  helpers stay at the root of their folder.
