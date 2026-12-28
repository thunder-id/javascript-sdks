// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {useThunderID, useTranslation} from '@thunderid/react';
import {FC, ReactElement, RefObject, useEffect, useRef} from 'react';
import {DevtoolsAdapter, DevtoolsConfig, DevtoolsOptions, DevtoolsScope} from '../models/devtools';
import mountDevtools from '../mountDevtools';

export interface ThunderIDDevtoolsProps extends Pick<DevtoolsOptions, 'initialOpen' | 'position'> {
  /**
   * What the SDK can change while the app runs. Leave it as `all` with `@thunderid/react`. With an SDK
   * whose configuration lives on a server, `preferences` leaves only theme and language changeable.
   */
  scope?: DevtoolsScope;
}

type Context = ReturnType<typeof useThunderID>;

/**
 * The ThunderID devtools: a button in the corner of the app that opens a panel for viewing and
 * changing the SDK's configuration. Render it once, anywhere inside `ThunderIDProvider`. It renders
 * nothing in a production build.
 *
 * @example
 * ```tsx
 * <ThunderIDProvider {...config}>
 *   <App />
 *   <ThunderIDDevtools />
 * </ThunderIDProvider>
 * ```
 */
const ThunderIDDevtools: FC<ThunderIDDevtoolsProps> = ({
  initialOpen,
  position,
  scope = 'all',
}: ThunderIDDevtoolsProps): ReactElement | null => {
  const context: Context = useThunderID();
  const {currentLanguage} = useTranslation();
  // The panel outlives re-renders, so it reads the latest context through a ref.
  const latest: RefObject<Context> = useRef(context);
  const latestLanguage: RefObject<string> = useRef(currentLanguage);
  const {isInitialized, vendor} = context;

  useEffect(() => {
    latest.current = context;
    latestLanguage.current = currentLanguage;
  });

  useEffect(() => {
    if (!isInitialized) return undefined;

    const adapter: DevtoolsAdapter = {
      apply: async (overrides: DevtoolsConfig): Promise<void> => {
        await latest.current.reInitialize(overrides);
      },
      clearSession: async (): Promise<void> => {
        // The provider's `clearSession` resolves once the session is gone, whatever its type says.
        await Promise.resolve(latest.current.clearSession());
      },
      getConfig: async (): Promise<DevtoolsConfig> => {
        const {afterSignInUrl, applicationId, baseUrl, clientId, endpoints, organizationHandle, preferences, scopes} =
          latest.current;
        const {signInUrl, signUpUrl} = latest.current;
        // The client's own record is the fuller one. An SDK that keeps its configuration on a server
        // has none, and what its context carries is shown instead.
        const stored: unknown = await (await latest.current.getStorageManager())?.getConfigData();

        return {
          afterSignInUrl,
          applicationId,
          baseUrl,
          clientId,
          endpoints,
          organizationHandle,
          scopes,
          signInUrl,
          signUpUrl,
          ...((stored as DevtoolsConfig | undefined) ?? {}),
          preferences,
        };
      },
      getLanguages: () => ({
        available: latest.current.meta?.i18n?.languages ?? [],
        current: latestLanguage.current,
      }),
      scope,
    };

    return mountDevtools({adapter, initialOpen, position, vendor});
  }, [isInitialized, initialOpen, position, scope, vendor]);

  return null;
};

export default ThunderIDDevtools;
