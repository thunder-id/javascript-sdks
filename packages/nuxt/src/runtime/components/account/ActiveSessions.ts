// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  type ManagedSessionListResponse,
  type ManagedSessionRevocationResponse,
  SessionQueryKeys,
  toManagementErrorMessage,
} from '@thunderid/browser';
import {
  BaseActiveSessions,
  type ResourceMutationResult,
  type ResourceQueryResult,
  useI18n,
  useResourceMutation,
  useResourceQuery,
} from '@thunderid/vue';
import {type Component, type Ref, type SetupContext, type VNode, defineComponent, h, ref} from 'vue';
import NuxtAPIRoutes from '../../constants/NuxtAPIRoutes';
import loadMeFromRoute from '../../utils/loadMeFromRoute';

type ActiveSessionsProps = Readonly<{
  cardLayout: boolean;
  className: string;
  limit?: number;
  title?: string;
}>;

/**
 * ActiveSessions lists the signed-in user's active sessions. The user can revoke any session other than the
 * current one, or all of them at once, after confirming.
 *
 * This is the Nuxt implementation: it renders `BaseActiveSessions` from `@thunderid/vue` and reads and revokes the
 * sessions through the module's server routes, so the access token stays on the server.
 *
 * @example
 * ```vue
 * <ActiveSessions />
 * ```
 */
const ActiveSessions: Component = defineComponent({
  name: 'ActiveSessions',
  props: {
    /** Whether to wrap the list in a bordered card. Set to `false` to render it without one. */
    cardLayout: {default: true, type: Boolean},
    /** Extra CSS class added to the root element. */
    className: {default: '', type: String},
    /**
     * The most sessions to list, from 1 to 100. Defaults to the server's page size. Only this first page
     * is listed; sessions beyond it can still be revoked with Revoke all others.
     */
    limit: {default: undefined, type: Number},
    /** Overrides the default "Active sessions" heading. Pass an empty string to omit it. */
    title: {default: undefined, type: String},
  },
  setup(props: ActiveSessionsProps, {slots}: SetupContext): () => VNode {
    const {t} = useI18n();
    // Revokes in call order, the running one first; `null` stands for every other session.
    const revokeQueue: Ref<(string | null)[]> = ref([]);

    const list: ResourceQueryResult<ManagedSessionListResponse> = useResourceQuery(
      () => [SessionQueryKeys.ME_SESSIONS, {limit: props.limit}],
      () =>
        loadMeFromRoute($fetch<ManagedSessionListResponse>(NuxtAPIRoutes.USER_SESSIONS, {query: {limit: props.limit}})),
    );
    const revoke: ResourceMutationResult<ManagedSessionRevocationResponse, string | null> = useResourceMutation(
      (sessionId: string | null) =>
        loadMeFromRoute(
          $fetch<ManagedSessionRevocationResponse>(
            sessionId ? `${NuxtAPIRoutes.USER_SESSIONS}/${encodeURIComponent(sessionId)}` : NuxtAPIRoutes.USER_SESSIONS,
            {method: 'DELETE'},
          ),
        ),
      () => [[SessionQueryKeys.ME_SESSIONS]],
    );

    // Runs revokes one at a time in call order, skipping a repeat of one that is running or waiting.
    const run = async (sessionId: string | null): Promise<void> => {
      if (revokeQueue.value.includes(sessionId)) {
        return;
      }
      revokeQueue.value.push(sessionId);
      // The running loop below takes it in turn.
      if (revokeQueue.value.length > 1) {
        return;
      }
      while (revokeQueue.value.length > 0) {
        await revoke.mutate(revokeQueue.value[0]);
        revokeQueue.value.shift();
      }
    };

    return (): VNode =>
      h(
        BaseActiveSessions,
        {
          cardLayout: props.cardLayout,
          className: props.className,
          error:
            toManagementErrorMessage(t, revoke.error.value, 'user.sessions.revoke.error') ??
            toManagementErrorMessage(t, list.error.value, 'user.sessions.load.error'),
          loading: list.isLoading.value,
          onRevoke: (sessionId: string): void => {
            void run(sessionId);
          },
          onRevokeOthers: (): void => {
            void run(null);
          },
          revokingOthers: revokeQueue.value[0] === null,
          revokingSessionId: revokeQueue.value[0] ?? null,
          sessions: list.data.value?.sessions ?? [],
          t,
          title: props.title,
          totalResults: list.data.value?.totalResults,
        },
        {...slots},
      );
  },
});

export default ActiveSessions;
