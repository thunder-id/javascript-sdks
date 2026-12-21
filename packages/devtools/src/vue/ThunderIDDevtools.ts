// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {useI18n, useThunderID} from '@thunderid/vue';
import {type Component, defineComponent, onBeforeUnmount, type PropType, watch} from 'vue';
import {DevtoolsAdapter, DevtoolsConfig, DevtoolsScope, DevtoolsUnmount} from '../models/devtools';
import mountDevtools from '../mountDevtools';

type Context = ReturnType<typeof useThunderID>;

interface ThunderIDDevtoolsProps {
  initialOpen: boolean;
  position: 'bottom-left' | 'bottom-right';
  scope: DevtoolsScope;
}

/**
 * The ThunderID devtools: a button in the corner of the app that opens a panel for viewing and
 * changing the SDK's configuration. Render it once, anywhere inside `ThunderIDProvider`. It renders
 * nothing in a production build.
 *
 * @example
 * ```vue
 * <ThunderIDProvider v-bind="config">
 *   <App />
 *   <ThunderIDDevtools />
 * </ThunderIDProvider>
 * ```
 */
const ThunderIDDevtools: Component = defineComponent({
  name: 'ThunderIDDevtools',
  props: {
    /** Opens the panel on first mount. After that the panel remembers whether it was open. */
    initialOpen: {default: false, type: Boolean},
    /** The corner the button sits in. */
    position: {default: 'bottom-right', type: String as PropType<'bottom-left' | 'bottom-right'>},
    /**
     * What the SDK can change while the app runs. Leave it as `all` with `@thunderid/vue`. With an
     * SDK whose configuration lives on a server, `preferences` leaves only theme and language changeable.
     */
    scope: {default: 'all', type: String as PropType<DevtoolsScope>},
  },
  setup(props: ThunderIDDevtoolsProps): () => null {
    const context: Context = useThunderID();
    const {currentLanguage} = useI18n();
    let unmount: DevtoolsUnmount | undefined;

    const adapter: DevtoolsAdapter = {
      apply: async (overrides: DevtoolsConfig): Promise<void> => {
        await context.reInitialize(overrides);
      },
      clearSession: async (): Promise<void> => {
        await Promise.resolve(context.clearSession());
      },
      getConfig: async (): Promise<DevtoolsConfig> => {
        let stored: unknown;

        try {
          // The client's own record is the fuller one. An SDK that keeps its configuration on a
          // server has none, and what its context carries is shown instead.
          stored = await context.getStorageManager()?.getConfigData();
        } catch {
          stored = undefined;
        }

        return {
          afterSignInUrl: context.afterSignInUrl,
          applicationId: context.applicationId,
          baseUrl: context.baseUrl,
          clientId: context.clientId,
          endpoints: context.endpoints,
          organizationHandle: context.organizationHandle,
          scopes: context.scopes,
          signInUrl: context.signInUrl,
          signUpUrl: context.signUpUrl,
          ...((stored as DevtoolsConfig | undefined) ?? {}),
          // Read now, from the provider, so a change made since this component's setup shows.
          preferences: context.preferences,
        };
      },
      getLanguages: () => ({
        available: context.meta?.value?.i18n?.languages ?? [],
        current: currentLanguage.value,
      }),
      scope: props.scope,
    };

    watch(
      () => context.isInitialized.value,
      (isInitialized: boolean): void => {
        if (isInitialized && !unmount) {
          unmount = mountDevtools({
            adapter,
            initialOpen: props.initialOpen,
            position: props.position,
            vendor: context.vendor,
          });
        }
      },
      {immediate: true},
    );

    onBeforeUnmount((): void => {
      unmount?.();
      unmount = undefined;
    });

    return (): null => null;
  },
});

export default ThunderIDDevtools;
