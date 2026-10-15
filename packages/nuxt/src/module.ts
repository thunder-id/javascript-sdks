// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  addComponent,
  addImports,
  addPlugin,
  addRouteMiddleware,
  addServerHandler,
  addServerPlugin,
  createResolver,
  defineNuxtModule,
  extendViteConfig,
} from '@nuxt/kit';
import type {Nuxt} from '@nuxt/schema';
import {VendorConstants} from '@thunderid/node';
import {createDefu} from 'defu';
import {MANAGEMENT_COMPONENTS, MANAGEMENT_COMPOSABLES} from './runtime/constants/ManagementAutoImports';
import NuxtAPIRoutes from './runtime/constants/NuxtAPIRoutes';
import type {ThunderIDNuxtConfig, ThunderIDSessionPayload, ThunderIDSSRData} from './runtime/types';
import getEnabledResourcePickers from './runtime/utils/getEnabledResourcePickers';

type ViteUserConfig = Parameters<Parameters<typeof extendViteConfig>[0]>[0];

const PACKAGE_NAME = '@thunderid/nuxt';

// `defu` concatenates arrays, which would add the default scopes to the scopes the application lists. A list given at a
// higher layer replaces the one below it instead.
const defu: ReturnType<typeof createDefu> = createDefu(
  (object: Record<string, unknown>, key: string | number | symbol, value: unknown): boolean => {
    if (Array.isArray(value)) {
      object[key as string] = value;
      return true;
    }
    return false;
  },
);

interface ServerRoute {
  handler: string;
  method?: 'delete' | 'get' | 'patch' | 'post' | 'put';
  route: string;
}

export default defineNuxtModule<ThunderIDNuxtConfig>({
  defaults: {},
  meta: {
    configKey: 'thunderid',
    name: PACKAGE_NAME,
  },
  setup(userOptions: ThunderIDNuxtConfig, nuxt: Nuxt) {
    const {resolve} = createResolver(import.meta.url);

    // Merge config: env vars (highest) -> nuxt.config.ts userOptions -> hard defaults (lowest)
    const publicConfig: ThunderIDNuxtConfig = defu(
      // Layer 1: environment variables — only win when actually set
      {
        afterSignInUrl: process.env.NUXT_PUBLIC_THUNDERID_AFTER_SIGN_IN_URL,
        afterSignOutUrl: process.env.NUXT_PUBLIC_THUNDERID_AFTER_SIGN_OUT_URL,
        applicationId: process.env.NUXT_PUBLIC_THUNDERID_APPLICATION_ID,
        baseUrl: process.env.NUXT_PUBLIC_THUNDERID_BASE_URL,
        clientId: process.env.NUXT_PUBLIC_THUNDERID_CLIENT_ID,
        signInUrl: process.env.NUXT_PUBLIC_THUNDERID_SIGN_IN_URL,
        signUpUrl: process.env.NUXT_PUBLIC_THUNDERID_SIGN_UP_URL,
        vendor: process.env.NUXT_PUBLIC_THUNDERID_VENDOR,
      },
      // Layer 2: nuxt.config.ts options
      userOptions,
      // Layer 3: hard defaults
      {
        afterSignInUrl: '/',
        afterSignOutUrl: '/',
        // An empty string keeps the key in the built runtime config, so NUXT_PUBLIC_THUNDERID_BASE_URL can still set it
        // at runtime when nuxt.config has none.
        baseUrl: '',
        scopes: ['openid', 'profile'],
        vendor: VendorConstants.VENDOR_PREFIX,
      },
    );

    const privateConfig: {
      backchannelLogout: NonNullable<ThunderIDNuxtConfig['backchannelLogout']>;
      clientSecret: string;
      flowSecret: string;
      sessionSecret: string;
      storage: ThunderIDNuxtConfig['storage'];
    } = {
      backchannelLogout: userOptions.backchannelLogout ?? {},
      clientSecret: process.env.THUNDERID_CLIENT_SECRET || userOptions.clientSecret || '',
      flowSecret: process.env.THUNDERID_FLOW_SECRET || userOptions.flowSecret || '',
      sessionSecret: process.env.THUNDERID_SESSION_SECRET || userOptions.sessionSecret || '',
      storage: process.env.THUNDERID_STORAGE || userOptions.storage || '',
    };

    // Config validation deliberately does not happen here. `setup()` runs during
    // `nuxt module-build prepare` (SDK build) and during the consumer's build —
    // neither is the right moment to complain about unset runtime env vars.
    // Missing/invalid config is reported where it matters:
    //  - Server: runtime/server/plugins/thunderid-ssr.ts (refuses to initialize)
    //  - Client: runtime/plugins/thunderid.ts (dev-time browser console warning)

    const {options} = nuxt;

    // Security: ensure secrets are never in public runtime config
    options.runtimeConfig.thunderid = defu(
      (options.runtimeConfig.thunderid as Record<string, unknown>) || {},
      privateConfig,
    ) as typeof privateConfig;

    options.runtimeConfig.public.thunderid = defu(
      (options.runtimeConfig.public.thunderid as Record<string, unknown>) || {},
      {
        afterSignInUrl: publicConfig.afterSignInUrl,
        afterSignOutUrl: publicConfig.afterSignOutUrl,
        applicationId: publicConfig.applicationId,
        baseUrl: publicConfig.baseUrl,
        clientId: publicConfig.clientId,
        endpoints: publicConfig.endpoints,
        management: userOptions.management === true,
        platform: publicConfig.platform,
        preferences: publicConfig.preferences,
        scopes: publicConfig.scopes,
        signInUrl: publicConfig.signInUrl,
        signUpUrl: publicConfig.signUpUrl,
        tokenRequest: publicConfig.tokenRequest,
        vendor: publicConfig.vendor,
      },
    ) as {
      afterSignInUrl: string;
      afterSignOutUrl: string;
      applicationId?: string;
      baseUrl: string;
      clientId: string;
      endpoints?: ThunderIDNuxtConfig['endpoints'];
      management: boolean;
      platform?: ThunderIDNuxtConfig['platform'];
      preferences: ThunderIDNuxtConfig['preferences'];
      scopes: string | string[];
      signInUrl?: string;
      signUpUrl?: string;
      tokenRequest?: ThunderIDNuxtConfig['tokenRequest'];
      vendor: string;
    };

    // Ensure clientSecret never leaks to public config
    const publicThunderID: Record<string, unknown> = options.runtimeConfig.public.thunderid as Record<string, unknown>;
    // Storage is server-only: it lives in the private runtime config.
    delete publicThunderID?.storage;
    if (publicThunderID?.clientSecret) {
      delete publicThunderID.clientSecret;
      // eslint-disable-next-line no-console
      console.error(
        `[${PACKAGE_NAME}] SECURITY: clientSecret found in public config. Removed. Use THUNDERID_CLIENT_SECRET env var.`,
      );
    }
    if (publicThunderID?.sessionSecret) {
      delete publicThunderID.sessionSecret;
      // eslint-disable-next-line no-console
      console.error(
        `[${PACKAGE_NAME}] SECURITY: sessionSecret found in public config. Removed. Use THUNDERID_SESSION_SECRET env var.`,
      );
    }
    if (publicThunderID?.flowSecret) {
      delete publicThunderID.flowSecret;
      // eslint-disable-next-line no-console
      console.error(
        `[${PACKAGE_NAME}] SECURITY: flowSecret found in public config. Removed. Use THUNDERID_FLOW_SECRET env var.`,
      );
    }

    // Register server API routes
    const serverRoutes: ServerRoute[] = [
      // ── Auth flow ──────────────────────────────────────────────────────
      {handler: resolve('./runtime/server/routes/auth/session/signin.get'), route: NuxtAPIRoutes.SIGN_IN},
      {
        handler: resolve('./runtime/server/routes/auth/session/signin.post'),
        method: 'post' as const,
        route: NuxtAPIRoutes.SIGN_IN,
      },
      {
        handler: resolve('./runtime/server/routes/auth/session/signup.post'),
        method: 'post' as const,
        route: NuxtAPIRoutes.SIGN_UP,
      },
      {handler: resolve('./runtime/server/routes/auth/session/callback.get'), route: NuxtAPIRoutes.CALLBACK},
      {
        handler: resolve('./runtime/server/routes/auth/session/callback.post'),
        method: 'post' as const,
        route: NuxtAPIRoutes.CALLBACK,
      },
      {
        handler: resolve('./runtime/server/routes/auth/session/signout.post'),
        method: 'post' as const,
        route: NuxtAPIRoutes.SIGN_OUT,
      },
      {
        handler: resolve('./runtime/server/routes/auth/session/switch.post'),
        method: 'post' as const,
        route: NuxtAPIRoutes.SWITCH,
      },
      // ── Session / token ───────────────────────────────────────────────
      {handler: resolve('./runtime/server/routes/auth/session/session.get'), route: NuxtAPIRoutes.SESSION},
      {handler: resolve('./runtime/server/routes/auth/session/token.get'), route: NuxtAPIRoutes.TOKEN},
      // ── BFF contract endpoints for `backend`-mode apps ──────────────────
      {handler: resolve('./runtime/server/routes/auth/session/bff'), route: NuxtAPIRoutes.CHECK_SESSION},
      {handler: resolve('./runtime/server/routes/auth/session/bff'), route: NuxtAPIRoutes.REFRESH},
      {handler: resolve('./runtime/server/routes/auth/session/bff'), route: `${NuxtAPIRoutes.PROXY}/**`},
      {handler: resolve('./runtime/server/routes/auth/session/meta.get'), route: NuxtAPIRoutes.META},
      // ── User ──────────────────────────────────────────────────────────
      {handler: resolve('./runtime/server/routes/auth/user/user.get'), route: NuxtAPIRoutes.USER},
      {handler: resolve('./runtime/server/routes/auth/user/profile.get'), route: NuxtAPIRoutes.USER_PROFILE},
      {
        handler: resolve('./runtime/server/routes/auth/user/profile.patch'),
        method: 'patch' as const,
        route: NuxtAPIRoutes.USER_PROFILE,
      },
      {
        handler: resolve('./runtime/server/routes/auth/user/credentials.patch'),
        method: 'patch' as const,
        route: NuxtAPIRoutes.USER_CREDENTIALS,
      },
      {
        handler: resolve('./runtime/server/routes/auth/user/sessions/sessions.get'),
        method: 'get' as const,
        route: NuxtAPIRoutes.USER_SESSIONS,
      },
      {
        handler: resolve('./runtime/server/routes/auth/user/sessions/sessions.delete'),
        method: 'delete' as const,
        route: NuxtAPIRoutes.USER_SESSIONS,
      },
      {
        handler: resolve('./runtime/server/routes/auth/user/sessions/session.delete'),
        method: 'delete' as const,
        route: `${NuxtAPIRoutes.USER_SESSIONS}/:id`,
      },
      {
        handler: resolve('./runtime/server/routes/auth/user/self-flow.post'),
        method: 'post' as const,
        route: NuxtAPIRoutes.USER_SELF_FLOW,
      },
      {
        handler: resolve('./runtime/server/routes/auth/user/organization-units.get'),
        route: NuxtAPIRoutes.USER_ORGANIZATION_UNITS,
      },
      {
        handler: resolve('./runtime/server/routes/auth/user/agents/agents.get'),
        method: 'get' as const,
        route: NuxtAPIRoutes.USER_AGENTS,
      },
      {
        handler: resolve('./runtime/server/routes/auth/user/agents/agents-suspend.post'),
        method: 'post' as const,
        route: `${NuxtAPIRoutes.USER_AGENTS}/suspend`,
      },
      {
        handler: resolve('./runtime/server/routes/auth/user/agents/agent.get'),
        method: 'get' as const,
        route: `${NuxtAPIRoutes.USER_AGENTS}/:id`,
      },
      {
        handler: resolve('./runtime/server/routes/auth/user/agents/agent.put'),
        method: 'put' as const,
        route: `${NuxtAPIRoutes.USER_AGENTS}/:id`,
      },
      {
        handler: resolve('./runtime/server/routes/auth/user/agents/agent.delete'),
        method: 'delete' as const,
        route: `${NuxtAPIRoutes.USER_AGENTS}/:id`,
      },
      {
        handler: resolve('./runtime/server/routes/auth/user/agents/agent-suspend.post'),
        method: 'post' as const,
        route: `${NuxtAPIRoutes.USER_AGENTS}/:id/suspend`,
      },
      {
        handler: resolve('./runtime/server/routes/auth/user/agents/agent-unsuspend.post'),
        method: 'post' as const,
        route: `${NuxtAPIRoutes.USER_AGENTS}/:id/unsuspend`,
      },
    ];

    // Opt-in: the route accepts unauthenticated requests, so it is served only when asked for.
    if (options.runtimeConfig.thunderid.backchannelLogout?.enabled) {
      serverRoutes.push({
        handler: resolve('./runtime/server/routes/auth/session/backchannel-logout.post'),
        method: 'post' as const,
        route: options.runtimeConfig.thunderid.backchannelLogout.path ?? NuxtAPIRoutes.BACKCHANNEL_LOGOUT,
      });
    }

    serverRoutes.forEach((sr: ServerRoute): void => {
      addServerHandler({handler: sr.handler, method: 'method' in sr ? sr.method : undefined, route: sr.route});
    });

    // Register server plugin for SSR auth state + rich SSR data fetching
    addServerPlugin(resolve('./runtime/server/plugins/thunderid-ssr'));

    // Register client plugin
    addPlugin(resolve('./runtime/plugins/thunderid'));

    // Register named route middleware for page protection
    addRouteMiddleware({
      name: 'auth',
      path: resolve('./runtime/middleware/auth'),
    });

    // Auto-import composables and utilities
    addImports([
      // Core auth composable (Nuxt-specific wrapper around @thunderid/vue)
      {from: resolve('./runtime/composables/useThunderID'), name: 'useThunderID'},
      // Composables from @thunderid/vue — auto-imported directly, no local wrappers
      {from: '@thunderid/vue', name: 'useUser'},
      {from: '@thunderid/vue', name: 'useFlow'},
      {from: '@thunderid/vue', name: 'useFlowMeta'},
      {from: '@thunderid/vue', name: 'useTheme'},
      // useI18n aliased to `useThunderIDI18n` to avoid collision with @nuxtjs/i18n
      {as: 'useThunderIDI18n', from: '@thunderid/vue', name: 'useI18n'},
      // Middleware factory
      {from: resolve('./runtime/middleware/defineThunderIDMiddleware'), name: 'defineThunderIDMiddleware'},
    ]);

    // Register the Nuxt-specific root component that mounts the full Vue
    // provider tree (I18nProvider, ThemeProvider, etc.).
    // Users wrap their `app.vue` with `<ThunderIDRoot>` — matching the way
    // Next.js users wrap their app with `<ThunderIDServerProvider>`.
    addComponent({
      filePath: resolve('./runtime/components/ThunderIDRoot'),
      name: 'ThunderIDRoot',
    });

    // Register Nuxt-specific component containers under their bare names —
    // matching the unprefixed names @thunderid/react and @thunderid/vue already
    // export (`SignInButton`, `SignIn`, `UserProfile`, etc.).
    //
    // Each container lives at `./runtime/components/<Name>.ts` and:
    //   1. Imports the corresponding BaseXxx from @thunderid/vue (not the Vue container).
    //   2. Wires composables through `#imports` (Nuxt auto-import layer).
    //   3. Uses `navigateTo` from `#app` for all navigation — SSR-safe, no window.location.
    //
    // NOTE: Composables (useUser, useTheme, useFlow, useI18n) remain direct
    // re-exports from @thunderid/vue via addImports above — only the components
    // need Nuxt wrappers.

    // ── Control flow ────────────────────────────────────────────────────────
    addComponent({filePath: resolve('./runtime/components/auth/guards/SignedIn'), name: 'SignedIn'});
    addComponent({filePath: resolve('./runtime/components/auth/guards/SignedOut'), name: 'SignedOut'});
    addComponent({filePath: resolve('./runtime/components/auth/guards/Loading'), name: 'Loading'});

    // ── Action buttons ───────────────────────────────────────────────────────
    addComponent({filePath: resolve('./runtime/components/auth/buttons/SignInButton'), name: 'SignInButton'});
    addComponent({filePath: resolve('./runtime/components/auth/buttons/SignOutButton'), name: 'SignOutButton'});
    addComponent({filePath: resolve('./runtime/components/auth/buttons/SignUpButton'), name: 'SignUpButton'});

    // ── Embedded auth flows ──────────────────────────────────────────────────
    addComponent({filePath: resolve('./runtime/components/auth/SignIn'), name: 'SignIn'});
    addComponent({filePath: resolve('./runtime/components/auth/SignUp'), name: 'SignUp'});
    addComponent({filePath: resolve('./runtime/components/auth/DeviceGrant'), name: 'DeviceGrant'});

    // ── User ─────────────────────────────────────────────────────────────────
    addComponent({filePath: resolve('./runtime/components/account/User'), name: 'User'});
    addComponent({filePath: resolve('./runtime/components/account/UserProfile'), name: 'UserProfile'});
    addComponent({filePath: resolve('./runtime/components/account/UserDropdown'), name: 'UserDropdown'});
    addComponent({filePath: resolve('./runtime/components/account/ChangeCredential'), name: 'ChangeCredential'});
    addComponent({
      filePath: resolve('./runtime/components/account/OrganizationUnitSwitcher'),
      name: 'OrganizationUnitSwitcher',
    });
    addComponent({
      export: 'BaseOrganizationUnitSwitcher',
      filePath: '@thunderid/vue',
      name: 'BaseOrganizationUnitSwitcher',
    });
    addComponent({filePath: resolve('./runtime/components/account/VerifyAttribute'), name: 'VerifyAttribute'});
    addComponent({filePath: resolve('./runtime/components/account/PersonalAgentList'), name: 'PersonalAgentList'});
    addComponent({export: 'BasePersonalAgentList', filePath: '@thunderid/vue', name: 'BasePersonalAgentList'});
    addComponent({
      filePath: resolve('./runtime/components/account/PersonalAgentDetails'),
      name: 'PersonalAgentDetails',
    });
    addComponent({export: 'BasePersonalAgentDetails', filePath: '@thunderid/vue', name: 'BasePersonalAgentDetails'});
    addComponent({filePath: resolve('./runtime/components/account/ActiveSessions'), name: 'ActiveSessions'});
    addComponent({export: 'BaseActiveSessions', filePath: '@thunderid/vue', name: 'BaseActiveSessions'});

    // ── Management pickers ──────────────────────────────────────────────────
    // Opt-in: each picker's route lists a management resource with the signed-in user's session, so the route and its
    // component are registered only for a picker the application turned on.
    getEnabledResourcePickers(userOptions.resourcePickers).forEach(({component, componentPath, handlerPath, route}) => {
      addServerHandler({handler: resolve(handlerPath), route});
      addComponent({filePath: resolve(componentPath), name: component});
    });

    // ── Admin (management) ──────────────────────────────────────────────────
    // Opt-in: the route performs management requests with the signed-in user's session. The admin
    // components and composables come straight from @thunderid/vue — no Nuxt wrappers — since they
    // only need the `http.fetcher` the client plugin installs when this is on.
    if (userOptions.management === true) {
      addServerHandler({
        handler: resolve('./runtime/server/routes/auth/management.post'),
        method: 'post',
        route: NuxtAPIRoutes.MANAGEMENT,
      });
      addImports(MANAGEMENT_COMPOSABLES.map((name: string) => ({from: '@thunderid/vue', name})));
      MANAGEMENT_COMPONENTS.forEach((name: string) => {
        addComponent({export: name, filePath: '@thunderid/vue', name});
      });
    }

    // ── Auth callback ────────────────────────────────────────────────────────
    addComponent({filePath: resolve('./runtime/components/auth/Callback'), name: 'Callback'});

    // Tell Vite to pre-bundle @thunderid/browser, @thunderid/javascript, and @thunderid/vue, and the CJS-only packages
    // they carry as external dependencies.
    // Without this, Vite serves them raw from disk via @fs URLs and fails with
    // "Export 'X' is not defined in module" errors when installed from npm.
    // This is only needed for the client Vite build; Nitro handles the server.
    extendViteConfig(
      (viteConfig: ViteUserConfig) => {
        // The application depends on @thunderid/nuxt only, so each package is resolved through the package that
        // depends on it (Vite's nested `a > b` syntax) rather than from the application root.
        const deps: string[] = [
          `${PACKAGE_NAME} > @thunderid/browser`,
          `${PACKAGE_NAME} > @thunderid/browser > @thunderid/javascript`,
          `${PACKAGE_NAME} > @thunderid/vue`,
          `${PACKAGE_NAME} > @thunderid/browser > base64url`,
          `${PACKAGE_NAME} > @thunderid/browser > fast-sha256`,
        ];

        const existingInclude: string[] = viteConfig.optimizeDeps?.include! ?? [];
        const newDeps: string[] = deps.filter((dep: string) => !existingInclude.includes(dep));

        Object.assign(viteConfig, {
          optimizeDeps: {
            ...viteConfig.optimizeDeps,
            include: [...existingInclude, ...newDeps],
          },
        });
      },
      {client: true},
    );
  },
});

declare module '@nuxt/schema' {
  interface NuxtConfig {
    thunderid?: ThunderIDNuxtConfig;
  }
  interface NuxtOptions {
    thunderid?: ThunderIDNuxtConfig;
  }
  interface PublicRuntimeConfig {
    thunderid: {
      afterSignInUrl: string;
      afterSignOutUrl: string;
      applicationId?: string;
      baseUrl: string;
      clientId: string;
      endpoints?: ThunderIDNuxtConfig['endpoints'];
      management?: boolean;
      platform?: ThunderIDNuxtConfig['platform'];
      preferences?: ThunderIDNuxtConfig['preferences'];
      scopes: string | string[];
      signInUrl?: string;
      signUpUrl?: string;
    };
  }

  interface RuntimeConfig {
    thunderid: {
      backchannelLogout?: ThunderIDNuxtConfig['backchannelLogout'];
      clientSecret: string;
      flowSecret: string;
      sessionSecret: string;
      storage: ThunderIDNuxtConfig['storage'];
    };
  }
}

declare module 'h3' {
  interface H3EventContext {
    thunderid?: {
      isSignedIn?: boolean;
      session?: ThunderIDSessionPayload | {sub?: string} | null;
      ssr?: ThunderIDSSRData;
    };
  }
}
