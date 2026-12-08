![ThunderID Express SDK](https://raw.githubusercontent.com/thunder-id/javascript-sdks/main/.github/assets/banners/express.png)

Express.js SDK for ThunderID. Provides authentication middleware for Express applications.

## Installation

```bash
npm install @thunderid/express
```

```bash
pnpm add @thunderid/express
```

```bash
yarn add @thunderid/express
```

## Quickstart

Follow the [Express quickstart](https://thunderid.dev/docs/next/getting-started/connect-your-application/express/) to
add sign-in to an application. The
[quickstart sample](https://github.com/thunder-id/samples/tree/main/quickstarts/quickstart-express) is the finished
result.

## APIs

See the [Express SDK API reference](https://thunderid.dev/docs/next/sdks-and-tools/express/overview/).

## Playground

The [Express playground](https://github.com/thunder-id/javascript-sdks/tree/main/playgrounds/express) is an Express
server that runs `@thunderid/express` from the source in this repository, with an API explorer for the
`@thunderid/express` handlers and protected routes that shows an SDK trace. It is not published.

To run it against a ThunderID server, clone the repository and, from its root:

```bash
pnpm install
pnpm build
cp playgrounds/express/.env.example playgrounds/express/.env
pnpm --filter @thunderid/playground-express dev
```

Then open http://localhost:3000. The
[playground README](https://github.com/thunder-id/javascript-sdks/tree/main/playgrounds/express#readme) covers the
application to register and the variables to set in `.env`.

## Contributing

See the [Contributing Guide](https://thunderid.dev/community/overview) for the ways to contribute, and
[Contributing Code](https://thunderid.dev/community/contributing/contributing-code/prerequisites/) for the prerequisites
and the development setup.

## License

This project is licensed under the [Apache License 2.0](https://github.com/thunder-id/thunderid/blob/main/LICENSE).
