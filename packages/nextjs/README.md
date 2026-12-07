![ThunderID Next.js SDK](https://raw.githubusercontent.com/thunder-id/javascript-sdks/main/.github/assets/banners/nextjs.png)

Next.js SDK for ThunderID. Provides authentication for Next.js applications with support for server components, server

## Installation

```bash
npm install @thunderid/nextjs
```

```bash
pnpm add @thunderid/nextjs
```

```bash
yarn add @thunderid/nextjs
```

## Quickstart

Follow the [Next.js quickstart](https://thunderid.dev/docs/next/getting-started/connect-your-application/nextjs/) to add
sign-in to an application. The
[quickstart sample](https://github.com/thunder-id/samples/tree/main/quickstarts/quickstart-nextjs) is the finished
result.

## APIs

See the [Next.js SDK API reference](https://thunderid.dev/docs/next/sdks-and-tools/nextjs/overview/).

## Playground

The [Next.js playground](https://github.com/thunder-id/javascript-sdks/tree/main/playgrounds/nextjs) is a Next.js App
Router app that runs `@thunderid/nextjs` from the source in this repository, with client and server capability checks, a
component explorer, a Server page with an API explorer for the proxy and route handlers, and tokens. It is not
published.

To run it against a ThunderID server, clone the repository and, from its root:

```bash
pnpm install
pnpm build
cp playgrounds/nextjs/.env.example playgrounds/nextjs/.env
pnpm --filter @thunderid/playground-nextjs dev
```

Then open http://localhost:3001. The
[playground README](https://github.com/thunder-id/javascript-sdks/tree/main/playgrounds/nextjs#readme) covers the
application to register and the variables to set in `.env`.

## Contributing

See the [Contributing Guide](https://thunderid.dev/community/overview) for the ways to contribute, and
[Contributing Code](https://thunderid.dev/community/contributing/contributing-code/prerequisites/) for the prerequisites
and the development setup.

## License

This project is licensed under the [Apache License 2.0](https://github.com/thunder-id/thunderid/blob/main/LICENSE).
