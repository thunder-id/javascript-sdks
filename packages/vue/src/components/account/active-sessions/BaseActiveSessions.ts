// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  ManagedSession,
  PlatformIcon,
  PlatformIconElement,
  UserAgentDescription,
  SessionListDescription,
  bem,
  describeSessionList,
  describeUserAgent,
  getSessionDeviceName,
  getSessionIp,
  resolvePlatformIcon,
  withVendorCSSClassPrefix,
} from '@thunderid/browser';
import {
  type Component,
  type ComponentPublicInstance,
  type PropType,
  type Ref,
  type SetupContext,
  type VNode,
  defineComponent,
  h,
  nextTick,
  ref,
  useId,
  watch,
} from 'vue';
import AppsStrip from './AppsStrip';
import useI18n from '../../../composables/useI18n';
import Alert from '../../primitives/Alert';
import Button from '../../primitives/Button';
import {ChevronDownIcon} from '../../primitives/Icons';
import Spinner from '../../primitives/Spinner';

/**
 * What the default scoped slot of `BaseActiveSessions` receives: everything needed to draw the sessions.
 */
export interface BaseActiveSessionsRenderProps {
  /** An error to show, such as a failed load or revoke, already translated. */
  error: string | null;
  loading: boolean;
  /**
   * Revokes one session. Undefined when not allowed. The built-in UI offers it for every session but the current one
   * and asks for confirmation first; a custom render must ask too.
   */
  onRevoke: ((sessionId: string) => void) | undefined;
  /**
   * Revokes every session but the current one. Undefined when not allowed, or when there is no other session. The
   * built-in UI asks for confirmation first; a custom render must too.
   */
  onRevokeOthers: (() => void) | undefined;
  revokingOthers: boolean;
  revokingSessionId: string | null;
  /** The sessions, the current one first. */
  sessions: ManagedSession[];
  totalResults: number;
}

type BaseActiveSessionsProps = Readonly<{
  cardLayout: boolean;
  className: string;
  error: string | null;
  loading: boolean;
  onRevoke: ((sessionId: string) => void) | undefined;
  onRevokeOthers: (() => void) | undefined;
  revokingOthers: boolean;
  revokingSessionId: string | null;
  sessions: ManagedSession[];
  t?: (key: string, params?: Record<string, string | number>) => string;
  title?: string;
  totalResults?: number;
}>;

const ALL_OTHERS = 'all-others';

const cls = (element?: string, modifier?: string): string =>
  withVendorCSSClassPrefix(bem('active-sessions', element, modifier));

/**
 * Presentational list of the signed-in user's sessions. Each session is a row naming its device, which opens to show
 * its IP address, when it signed in and was last active, and its applications. With `onRevoke` (`@revoke`), an opened
 * session other than the current one can be revoked, and with `onRevokeOthers` (`@revoke-others`) all of them at
 * once, after an inline confirmation.
 *
 * Holds no context and performs no network calls. Use `ActiveSessions` for the context-wired variant. The default
 * scoped slot replaces the built-in list and receives {@link BaseActiveSessionsRenderProps}.
 */
const BaseActiveSessions: Component = defineComponent({
  name: 'BaseActiveSessions',
  props: {
    /** Whether to wrap the list in a bordered card. */
    cardLayout: {default: false, type: Boolean},
    /** Extra CSS class added to the root element. */
    className: {default: '', type: String},
    /** An error to show above the list, such as a failed load or revoke. */
    error: {default: null, type: String as PropType<string | null>},
    /** Whether the sessions are loading. */
    loading: {default: false, type: Boolean},
    /**
     * Revokes a session, given its identifier, once the user confirms. The revoke action is hidden when omitted. Also
     * available as `@revoke`.
     */
    onRevoke: {default: undefined, type: Function as PropType<(sessionId: string) => void>},
    /**
     * Revokes every session but the current one, once the user confirms. The action is hidden when omitted. Also
     * available as `@revoke-others`.
     */
    onRevokeOthers: {default: undefined, type: Function as PropType<() => void>},
    /** Whether revoking every other session is in flight. */
    revokingOthers: {default: false, type: Boolean},
    /** The session whose revoke is in flight. */
    revokingSessionId: {default: null, type: String as PropType<string | null>},
    /** The sessions to list. */
    sessions: {default: () => [], type: Array as PropType<ManagedSession[]>},
    /** Translation function, injected by the container so both variants resolve the same bundle. */
    t: {
      default: undefined,
      type: Function as PropType<(key: string, params?: Record<string, string | number>) => string>,
    },
    /** Overrides the default "Active sessions" heading. Pass an empty string to omit it. */
    title: {default: undefined, type: String},
    /**
     * How many sessions the user has in all, when `sessions` is one page of them. Defaults to the
     * number of `sessions`.
     */
    totalResults: {default: undefined, type: Number},
  },
  setup(props: BaseActiveSessionsProps, {slots}: SetupContext): () => VNode {
    const {t: fallbackT, currentLanguage} = useI18n();
    const idPrefix: string = useId();
    // The session awaiting confirmation, or ALL_OTHERS when it is for revoking every other one.
    const confirming: Ref<string | null> = ref(null);
    // The session whose details are open. One at a time, so a long list stays short.
    const expandedId: Ref<string | null> = ref(null);
    const rootRef: Ref<HTMLElement | null> = ref(null);
    const cancelRef: Ref<ComponentPublicInstance | null> = ref(null);
    // The button that opened the confirmation, so focus can return to it once the confirmation closes.
    let opener: HTMLButtonElement | null = null;

    const openConfirm = (target: string, event: MouseEvent): void => {
      opener = event.currentTarget as HTMLButtonElement;
      confirming.value = target;
    };

    watch(confirming, async (value: string | null) => {
      await nextTick();

      if (value !== null) {
        (cancelRef.value?.$el as HTMLButtonElement | undefined)?.focus();

        return;
      }

      const returnTo: HTMLButtonElement | null = opener;

      if (!returnTo) {
        return;
      }

      opener = null;

      // The opener is disabled while its revoke is in flight, or gone once revoked, so fall back to the list.
      if (returnTo.isConnected && !returnTo.disabled) {
        returnTo.focus();
      } else {
        rootRef.value?.focus();
      }
    });
    const translate = (key: string, params?: Record<string, string | number>): string =>
      (props.t ?? fallbackT)(key, params);

    const formatDate = (value: string): string =>
      new Date(value).toLocaleDateString(currentLanguage.value, {dateStyle: 'medium'});
    const formatTime = (value: string): string =>
      new Date(value).toLocaleTimeString(currentLanguage.value, {timeStyle: 'short'});

    const renderPlatformIcon = (kind: 'browser' | 'os', name?: string): VNode => {
      const {elements, size}: PlatformIcon = resolvePlatformIcon(kind, name);

      return h(
        'svg',
        {'aria-hidden': 'true', height: String(size), viewBox: '0 0 24 24', width: String(size)},
        elements.map(({tag, attributes}: PlatformIconElement) => h(tag, attributes)),
      );
    };

    const renderConfirm = (message: string, busy: boolean, onConfirm: () => void): VNode =>
      h('div', {'aria-label': message, class: cls('confirm'), role: 'group'}, [
        h('p', {class: cls('confirm-message')}, message),
        h('div', {class: cls('confirm-actions')}, [
          h(
            Button,
            {
              class: cls('cancel'),
              color: 'secondary',
              onClick: (): void => {
                confirming.value = null;
              },
              ref: cancelRef,
              size: 'small',
              variant: 'outline',
            },
            () => translate('user.sessions.cancel'),
          ),
          h(
            Button,
            {
              class: cls('confirm-revoke'),
              color: 'danger',
              disabled: busy,
              onClick: (): void => {
                confirming.value = null;
                onConfirm();
              },
              size: 'small',
              variant: 'solid',
            },
            () => translate('user.sessions.revoke'),
          ),
        ]),
      ]);

    const renderTime = (label: string, value: string): VNode =>
      h('div', {class: cls('detail')}, [
        h('dt', {class: cls('detail-label')}, label),
        h('dd', {class: `${cls('detail-value')} ${cls('detail-value', 'datetime')}`}, [
          h('span', {class: cls('detail-date')}, formatDate(value)),
          h('span', {class: cls('detail-time')}, formatTime(value)),
        ]),
      ]);

    const renderSession = (session: ManagedSession, busy: boolean): VNode => {
      const deviceId = `${idPrefix}-${session.id}`;
      const panelId = `${deviceId}-details`;
      const expanded: boolean = expandedId.value === session.id;
      const userAgent: UserAgentDescription = describeUserAgent(session.userAgent);
      const device: string = getSessionDeviceName(session, translate);
      const ip: string | undefined = getSessionIp(session);

      return h(
        'li',
        {
          class: cls('session'),
          'data-current': String(session.isCurrent),
          key: session.id,
        },
        [
          h('div', {class: cls('session-header')}, [
            h(
              'button',
              {
                'aria-controls': panelId,
                'aria-expanded': String(expanded),
                class: cls('session-toggle'),
                onClick: (): void => {
                  expandedId.value = expanded ? null : session.id;
                  // A confirmation belongs to the open session, so it closes with it.
                  confirming.value = null;
                },
                type: 'button',
              },
              [
                h('span', {class: cls('device-icon')}, [
                  h('span', {class: cls('os-icon'), title: userAgent.os}, [renderPlatformIcon('os', userAgent.os)]),
                  h('span', {class: cls('browser-icon'), title: userAgent.browser}, [
                    renderPlatformIcon('browser', userAgent.browser),
                  ]),
                ]),
                h('span', {class: cls('session-title')}, [
                  h('span', {class: cls('device'), id: deviceId}, device),
                  session.isCurrent ? h('span', {class: cls('current')}, translate('user.sessions.current')) : null,
                ]),
                h('span', {'aria-hidden': 'true', class: [cls('chevron'), expanded ? cls('chevron', 'open') : '']}, [
                  ChevronDownIcon(),
                ]),
              ],
            ),
          ]),
          expanded
            ? h('div', {class: cls('session-details'), id: panelId}, [
                h('dl', {class: cls('details')}, [
                  h('div', {class: cls('detail')}, [
                    h('dt', {class: cls('detail-label')}, translate('user.sessions.ip')),
                    h(
                      'dd',
                      {class: `${cls('detail-value')} ${cls('detail-value', 'ip')}`},
                      ip ?? translate('user.sessions.unknown'),
                    ),
                  ]),
                  renderTime(translate('user.sessions.signed_in'), session.authenticatedAt),
                  renderTime(translate('user.sessions.last_active'), session.lastActiveAt),
                ]),
                h('div', {class: cls('apps-row')}, [
                  h('span', {class: cls('apps-label')}, translate('user.sessions.applications')),
                  session.participants.length > 0
                    ? h(AppsStrip, {participants: session.participants, translate})
                    : h('span', {class: cls('app')}, translate('user.sessions.unknown')),
                ]),
                !props.onRevoke || session.isCurrent
                  ? null
                  : h('div', {class: cls('session-actions')}, [
                      h(
                        Button,
                        {
                          'aria-describedby': deviceId,
                          'aria-expanded': String(confirming.value === session.id),
                          class: cls('revoke'),
                          color: 'danger',
                          disabled: busy,
                          loading: props.revokingSessionId === session.id,
                          onClick: (event: MouseEvent): void => openConfirm(session.id, event),
                          size: 'small',
                          variant: 'outline',
                        },
                        () => translate('user.sessions.revoke_session'),
                      ),
                    ]),
                confirming.value === session.id
                  ? renderConfirm(translate('user.sessions.revoke.confirm', {device}), busy, (): void =>
                      props.onRevoke?.(session.id),
                    )
                  : null,
              ])
            : null,
        ],
      );
    };

    return (): VNode => {
      const busy: boolean = props.revokingOthers || props.revokingSessionId !== null;
      const {
        hasOtherSessions,
        sessions: orderedSessions,
        summary,
        totalResults: total,
      }: SessionListDescription = describeSessionList(props.sessions, props.totalResults, translate);
      const canRevokeOthers: boolean = Boolean(props.onRevokeOthers) && hasOtherSessions;
      const heading: string = props.title ?? translate('user.sessions.heading');
      if (slots['default']) {
        return h(
          'div',
          {class: [cls(), props.className].filter(Boolean).join(' ')},
          slots['default']({
            error: props.error,
            loading: props.loading,
            onRevoke: props.onRevoke,
            onRevokeOthers: canRevokeOthers ? props.onRevokeOthers : undefined,
            revokingOthers: props.revokingOthers,
            revokingSessionId: props.revokingSessionId,
            sessions: orderedSessions,
            totalResults: total,
          } satisfies BaseActiveSessionsRenderProps),
        );
      }

      const rootClass: string = [cls(), props.cardLayout ? cls(undefined, 'card') : '', props.className]
        .filter(Boolean)
        .join(' ');

      return h('div', {'aria-busy': String(props.loading), class: rootClass, ref: rootRef, tabindex: '-1'}, [
        heading || props.sessions.length > 0
          ? h('div', {class: cls('header')}, [
              h('div', {class: cls('header-text')}, [
                heading ? h('h3', {class: cls('heading')}, heading) : null,
                summary ? h('p', {class: cls('summary')}, summary) : null,
              ]),
              canRevokeOthers
                ? h(
                    Button,
                    {
                      'aria-expanded': String(confirming.value === ALL_OTHERS),
                      class: cls('revoke-others'),
                      color: 'danger',
                      disabled: busy,
                      loading: props.revokingOthers,
                      onClick: (event: MouseEvent): void => openConfirm(ALL_OTHERS, event),
                      size: 'small',
                      variant: 'outline',
                    },
                    () => translate('user.sessions.revoke_others'),
                  )
                : null,
            ])
          : null,

        confirming.value === ALL_OTHERS
          ? renderConfirm(translate('user.sessions.revoke_others.confirm'), busy, (): void => props.onRevokeOthers?.())
          : null,

        props.error
          ? h(Alert, {class: cls('error'), severity: 'error'}, {default: (): string[] => [props.error!]})
          : null,

        props.loading && props.sessions.length === 0
          ? h('div', {class: cls('loading')}, [h(Spinner, {size: 'medium'})])
          : null,

        !props.loading && props.sessions.length === 0 && !props.error
          ? h('p', {class: cls('empty')}, translate('user.sessions.empty'))
          : null,

        orderedSessions.length > 0
          ? h(
              'ul',
              {class: cls('list')},
              orderedSessions.map((session: ManagedSession) => renderSession(session, busy)),
            )
          : null,
      ]);
    };
  },
});

export default BaseActiveSessions;
