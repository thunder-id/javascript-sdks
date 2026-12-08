![ThunderID Nuxt SDK](https://raw.githubusercontent.com/thunder-id/javascript-sdks/main/.github/assets/banners/nuxt.png)

Nuxt SDK for ThunderID. Provides authentication for Nuxt 3 applications with support for SSR, server routes, and

## Installation

```bash
npm install @thunderid/nuxt
```

```bash
pnpm add @thunderid/nuxt
```

```bash
yarn add @thunderid/nuxt
```

## Quickstart

Follow the [Nuxt quickstart](https://thunderid.dev/docs/next/getting-started/connect-your-application/nuxt/) to add
sign-in to an application. The
[quickstart sample](https://github.com/thunder-id/samples/tree/main/quickstarts/quickstart-nuxt) is the finished result.

## APIs

See the [Nuxt SDK API reference](https://thunderid.dev/docs/next/sdks-and-tools/nuxt/overview/).

## Playground

The [Nuxt playground](https://github.com/thunder-id/javascript-sdks/tree/main/playgrounds/nuxt) is a Nuxt app that runs
`@thunderid/nuxt` from the source in this repository, with client and server capability checks, a component explorer,
live composables, and a Server page with the SSR context, the server session, and an API explorer for the module routes.
It is not published.

To run it against a ThunderID server, clone the repository and, from its root:

```bash
pnpm install
pnpm build
cp playgrounds/nuxt/.env.example playgrounds/nuxt/.env
pnpm --filter @thunderid/playground-nuxt dev
```

Then open http://localhost:3002. The
[playground README](https://github.com/thunder-id/javascript-sdks/tree/main/playgrounds/nuxt#readme) covers the
application to register and the variables to set in `.env`.

## Contributing

See the [Contributing Guide](https://thunderid.dev/community/overview) for the ways to contribute, and
[Contributing Code](https://thunderid.dev/community/contributing/contributing-code/prerequisites/) for the prerequisites
and the development setup.

## License

This project is licensed under the [Apache License 2.0](https://github.com/thunder-id/thunderid/blob/main/LICENSE).
