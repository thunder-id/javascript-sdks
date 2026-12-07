![ThunderID Vue SDK](https://raw.githubusercontent.com/thunder-id/javascript-sdks/main/.github/assets/banners/vue.png)

Vue SDK for ThunderID. Provides composables and components for authentication in Vue 3 single-page applications.

## Installation

```bash
npm install @thunderid/vue
```

```bash
pnpm add @thunderid/vue
```

```bash
yarn add @thunderid/vue
```

## Quickstart

Follow the [Vue quickstart](https://thunderid.dev/docs/next/getting-started/connect-your-application/vue/) to add
sign-in to an application. The
[quickstart sample](https://github.com/thunder-id/samples/tree/main/quickstarts/quickstart-vue) is the finished result.

## APIs

See the [Vue SDK API reference](https://thunderid.dev/docs/next/sdks-and-tools/vue/overview/).

## Playground

The [Vue playground](https://github.com/thunder-id/javascript-sdks/tree/main/playgrounds/vue) is a Vite and Vue 3 app
that runs `@thunderid/vue` from the source in this repository, with capability checks, a component explorer, and live
composables and tokens. It is not published.

To run it against a ThunderID server, clone the repository and, from its root:

```bash
pnpm install
pnpm build
cp playgrounds/vue/.env.example playgrounds/vue/.env
pnpm --filter @thunderid/playground-vue dev
```

Then open http://localhost:5174. The
[playground README](https://github.com/thunder-id/javascript-sdks/tree/main/playgrounds/vue#readme) covers the
application to register and the variables to set in `.env`.

## Contributing

See the [Contributing Guide](https://thunderid.dev/community/overview) for the ways to contribute, and
[Contributing Code](https://thunderid.dev/community/contributing/contributing-code/prerequisites/) for the prerequisites
and the development setup.

## License

This project is licensed under the [Apache License 2.0](https://github.com/thunder-id/thunderid/blob/main/LICENSE).
