![ThunderID Browser SDK](https://raw.githubusercontent.com/thunder-id/javascript-sdks/main/.github/assets/banners/browser.png)

Browser runtime SDK for ThunderID. Provides authentication and session management for single-page applications running

## Installation

```bash
npm install @thunderid/browser
```

```bash
pnpm add @thunderid/browser
```

```bash
yarn add @thunderid/browser
```

## Quickstart

Follow the [Browser quickstart](https://thunderid.dev/docs/next/getting-started/connect-your-application/browser/) to
add sign-in to an application. The
[quickstart sample](https://github.com/thunder-id/samples/tree/main/quickstarts/quickstart-browser) is the finished
result.

## APIs

See the [Browser SDK API reference](https://thunderid.dev/docs/next/sdks-and-tools/browser/overview/).

## Playground

The [Browser playground](https://github.com/thunder-id/javascript-sdks/tree/main/playgrounds/browser) is a
framework-free TypeScript and Vite app that runs `@thunderid/browser` from the source in this repository, with
capability checks against `ThunderIDBrowserClient` with a live `on()` hook log, an explorer for the UI helpers, and
tokens. It is not published.

To run it against a ThunderID server, clone the repository and, from its root:

```bash
pnpm install
pnpm build
cp playgrounds/browser/.env.example playgrounds/browser/.env
pnpm --filter @thunderid/playground-browser dev
```

Then open http://localhost:5175. The
[playground README](https://github.com/thunder-id/javascript-sdks/tree/main/playgrounds/browser#readme) covers the
application to register and the variables to set in `.env`.

## Contributing

See the [Contributing Guide](https://thunderid.dev/community/overview) for the ways to contribute, and
[Contributing Code](https://thunderid.dev/community/contributing/contributing-code/prerequisites/) for the prerequisites
and the development setup.

## License

This project is licensed under the [Apache License 2.0](https://github.com/thunder-id/thunderid/blob/main/LICENSE).
