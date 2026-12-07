![ThunderID React SDK](https://raw.githubusercontent.com/thunder-id/javascript-sdks/main/.github/assets/banners/react.png)

React SDK for ThunderID. Provides hooks and components for authentication in React single-page applications.

## Installation

```bash
npm install @thunderid/react
```

```bash
pnpm add @thunderid/react
```

```bash
yarn add @thunderid/react
```

## Quickstart

Follow the [React quickstart](https://thunderid.dev/docs/next/getting-started/connect-your-application/react/) to add
sign-in to an application. The
[quickstart sample](https://github.com/thunder-id/samples/tree/main/quickstarts/quickstart-react) is the finished
result.

## APIs

See the [React SDK API reference](https://thunderid.dev/docs/next/sdks-and-tools/react/overview/).

## Playground

The [React playground](https://github.com/thunder-id/javascript-sdks/tree/main/playgrounds/react) is a Vite app that
runs `@thunderid/react` from the source in this repository, with capability checks, a component explorer, and live hooks
and tokens. It is not published.

To run it against a ThunderID server, clone the repository and, from its root:

```bash
pnpm install
pnpm build
cp playgrounds/react/.env.example playgrounds/react/.env
pnpm --filter @thunderid/playground-react dev
```

Then open http://localhost:5173. The
[playground README](https://github.com/thunder-id/javascript-sdks/tree/main/playgrounds/react#readme) covers the
application to register and the variables to set in `.env`.

## Contributing

See the [Contributing Guide](https://thunderid.dev/community/overview) for the ways to contribute, and
[Contributing Code](https://thunderid.dev/community/contributing/contributing-code/prerequisites/) for the prerequisites
and the development setup.

## License

This project is licensed under the [Apache License 2.0](https://github.com/thunder-id/thunderid/blob/main/LICENSE).
