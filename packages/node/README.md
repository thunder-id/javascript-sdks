![ThunderID Node.js SDK](https://raw.githubusercontent.com/thunder-id/javascript-sdks/main/.github/assets/banners/node.png)

Node.js runtime SDK for ThunderID. Provides authentication and session management for server-side Node.js applications.

## Installation

```bash
npm install @thunderid/node
```

```bash
pnpm add @thunderid/node
```

```bash
yarn add @thunderid/node
```

## Quickstart

Follow the [Node.js quickstart](https://thunderid.dev/docs/next/getting-started/connect-your-application/node/) to add
sign-in to an application. The
[quickstart sample](https://github.com/thunder-id/samples/tree/main/quickstarts/quickstart-node) is the finished result.

## APIs

See the [Node.js SDK API reference](https://thunderid.dev/docs/next/sdks-and-tools/node/overview/).

## Playground

The [Node.js playground](https://github.com/thunder-id/javascript-sdks/tree/main/playgrounds/node) is a plain
`node:http` server that runs `@thunderid/node` from the source in this repository, with an operations explorer for every
`ThunderIDNodeClient` method that shows the HTTP requests and an SDK trace. It is not published.

To run it against a ThunderID server, clone the repository and, from its root:

```bash
pnpm install
pnpm build
cp playgrounds/node/.env.example playgrounds/node/.env
pnpm --filter @thunderid/playground-node dev
```

Then open http://localhost:3003. The
[playground README](https://github.com/thunder-id/javascript-sdks/tree/main/playgrounds/node#readme) covers the
application to register and the variables to set in `.env`.

## Contributing

See the [Contributing Guide](https://thunderid.dev/community/overview) for the ways to contribute, and
[Contributing Code](https://thunderid.dev/community/contributing/contributing-code/prerequisites/) for the prerequisites
and the development setup.

## License

This project is licensed under the [Apache License 2.0](https://github.com/thunder-id/thunderid/blob/main/LICENSE).
