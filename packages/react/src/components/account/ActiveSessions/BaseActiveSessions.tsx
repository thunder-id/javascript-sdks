// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  ManagedSession,
  ManagedSessionParticipant,
  PlatformIcon,
  PlatformIconElement,
  Preferences,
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
  FC,
  MouseEvent,
  ReactElement,
  ReactNode,
  createElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import useStyles from './BaseActiveSessions.styles';
import useTheme from '../../../contexts/Theme/useTheme';
import useTranslation from '../../../hooks/useTranslation';
import {cx} from '../../../styles/emotion';
import AlertPrimitive from '../../primitives/Alert/Alert';
import Avatar from '../../primitives/Avatar/Avatar';
import Button from '../../primitives/Button/Button';
import ChevronDown from '../../primitives/Icons/ChevronDown';
import Spinner from '../../primitives/Spinner/Spinner';
import Tooltip from '../../primitives/Tooltip/Tooltip';
import Typography from '../../primitives/Typography/Typography';

/**
 * What {@link BaseActiveSessions} hands its `children` render function: everything needed to draw the sessions.
 */
export interface BaseActiveSessionsRenderProps {
  /**
   * An error to show, such as a failed load or revoke, already translated.
   */
  error: string | null;
  loading: boolean;
  /**
   * Revokes one session. Undefined when not allowed. The built-in UI offers it for every session but the current one
   * and asks for confirmation first; a custom render must ask too.
   */
  onRevoke?: (sessionId: string) => void;
  /**
   * Revokes every session but the current one. Undefined when not allowed, or when there is no other session. The
   * built-in UI asks for confirmation first; a custom render must too.
   */
  onRevokeOthers?: () => void;
  revokingOthers: boolean;
  revokingSessionId: string | null;
  /**
   * The sessions, the current one first.
   */
  sessions: ManagedSession[];
  totalResults: number;
}

export interface BaseActiveSessionsProps {
  /**
   * Whether to wrap the list in a bordered card.
   */
  cardLayout?: boolean;
  /**
   * Renders custom UI in place of the built-in list. Receives the sessions, the loading and error state, and the
   * revoke actions when they are allowed.
   */
  children?: (props: BaseActiveSessionsRenderProps) => ReactNode;
  /**
   * Additional CSS class names for the root element.
   */
  className?: string;
  /**
   * An error to show above the list, such as a failed load or revoke.
   */
  error?: string | null;
  /**
   * Whether the sessions are loading.
   */
  loading?: boolean;
  /**
   * Called with a session's identifier once the user confirms revoking it. The revoke action is hidden when omitted.
   */
  onRevoke?: (sessionId: string) => void;
  /**
   * Called once the user confirms revoking every session except the current one. The action is hidden when omitted.
   */
  onRevokeOthers?: () => void;
  /**
   * Component-level preference overrides, including i18n.
   */
  preferences?: Preferences;
  /**
   * Whether revoking every other session is in flight.
   */
  revokingOthers?: boolean;
  /**
   * The session whose revoke is in flight.
   */
  revokingSessionId?: string | null;
  /**
   * The sessions to list.
   */
  sessions?: ManagedSession[];
  /**
   * Overrides the default "Active sessions" heading. Pass an empty string to omit it.
   */
  title?: string;
  /**
   * How many sessions the user has in all, when `sessions` is one page of them. Defaults to the
   * number of `sessions`.
   */
  totalResults?: number;
}

const ALL_OTHERS = 'all-others';

const APP_ICON_SIZE = 28;

const cls = (element?: string, modifier?: string): string =>
  withVendorCSSClassPrefix(bem('active-sessions', element, modifier));

const toReactAttributes = (attributes: Record<string, string>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(attributes).map(([name, value]: [string, string]) => [
      name.replace(/-([a-z])/g, (_match: string, letter: string) => letter.toUpperCase()),
      value,
    ]),
  );

type Translate = ReturnType<typeof useTranslation>['t'];

interface AppsStripProps {
  participants: ManagedSessionParticipant[];
  styles: Record<string, string>;
  t: Translate;
}

/**
 * The applications of a session, as a strip of overlapping icons named by tooltips. When the icons don't
 * fit, the strip scrolls sideways, and each side that has more fades out and offers an arrow.
 */
const AppsStrip: FC<AppsStripProps> = ({participants, styles, t}: AppsStripProps) => {
  const stripRef = useRef<HTMLUListElement>(null);
  // Which sides of the strip have icons scrolled out of view.
  const [overflow, setOverflow] = useState<{left: boolean; right: boolean}>({left: false, right: false});

  const updateOverflow = useCallback((): void => {
    const strip: HTMLUListElement | null = stripRef.current;
    if (!strip) {
      return;
    }
    // A pixel of slack absorbs the rounding of fractional scroll positions.
    setOverflow({
      left: strip.scrollLeft > 1,
      right: strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1,
    });
  }, []);

  useEffect(() => {
    const strip: HTMLUListElement | null = stripRef.current;
    if (!strip || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    updateOverflow();
    const observer: ResizeObserver = new ResizeObserver(updateOverflow);
    observer.observe(strip);
    return (): void => observer.disconnect();
  }, [updateOverflow, participants.length]);

  // Half the visible width, so the icons scrolled into view appear beside ones already seen.
  const scroll = (direction: 1 | -1): void => {
    const strip: HTMLUListElement | null = stripRef.current;
    strip?.scrollBy({behavior: 'smooth', left: (direction * strip.clientWidth) / 2});
  };

  const arrow = (direction: 1 | -1): ReactElement => (
    <button
      type="button"
      className={cx(
        cls('apps-scroll'),
        cls('apps-scroll', direction < 0 ? 'left' : 'right'),
        styles['appsScroll'],
        direction < 0 ? styles['appsScrollLeft'] : styles['appsScrollRight'],
      )}
      aria-label={t(
        direction < 0 ? 'user.sessions.applications.scroll_left' : 'user.sessions.applications.scroll_right',
      )}
      onClick={(): void => scroll(direction)}
    >
      <ChevronDown width={14} height={14} />
    </button>
  );

  let fade: string | undefined;
  if (overflow.left && overflow.right) {
    fade = styles['appsFadeBoth'];
  } else if (overflow.left) {
    fade = styles['appsFadeLeft'];
  } else if (overflow.right) {
    fade = styles['appsFadeRight'];
  }

  return (
    <div className={cx(cls('apps-strip'), styles['appsStrip'])}>
      {overflow.left && arrow(-1)}
      <ul
        ref={stripRef}
        onScroll={updateOverflow}
        aria-label={t('user.sessions.applications')}
        className={cx(
          cls('apps'),
          overflow.left && cls('apps', 'fade-left'),
          overflow.right && cls('apps', 'fade-right'),
          styles['apps'],
          fade,
        )}
      >
        {participants.map((participant: ManagedSessionParticipant) => {
          const appLabel: string = participant.appName ?? participant.appId;
          return (
            <li key={participant.appId} className={cx(cls('app'), styles['appItem'])}>
              <Tooltip helperText={appLabel} ariaLabel={appLabel} position="top">
                <Avatar
                  alt={appLabel}
                  className={cx(cls('app-icon'), styles['appIcon'])}
                  imageUrl={participant.appLogoUrl}
                  name={appLabel}
                  size={APP_ICON_SIZE}
                  variant="square"
                />
              </Tooltip>
            </li>
          );
        })}
      </ul>
      {overflow.right && arrow(1)}
    </div>
  );
};

/**
 * Presentational list of the signed-in user's sessions. Each session is a row naming its device, which opens to show
 * its IP address, when it signed in and was last active, and its applications. With `onRevoke`, an opened session
 * other than the current one can be revoked, and with `onRevokeOthers` all of them at once, after an inline
 * confirmation.
 *
 * Holds no context and performs no network calls: it renders the sessions it is given and reports a
 * confirmed revoke through `onRevoke` and `onRevokeOthers`. Use {@link ActiveSessions} for the
 * context-wired variant.
 *
 * @example
 * ```tsx
 * <BaseActiveSessions className="my-sessions" sessions={sessions} onRevoke={(id) => revoke(id)} />
 * ```
 */
const BaseActiveSessions: FC<BaseActiveSessionsProps> = ({
  cardLayout = false,
  children = undefined,
  className = '',
  error = null,
  loading = false,
  onRevoke = undefined,
  onRevokeOthers = undefined,
  preferences = undefined,
  revokingOthers = false,
  revokingSessionId = null,
  sessions = [],
  title = undefined,
  totalResults = undefined,
}: BaseActiveSessionsProps) => {
  const {theme, colorScheme}: ReturnType<typeof useTheme> = useTheme();
  const styles: Record<string, string> = useStyles(theme, colorScheme);
  const {t, currentLanguage} = useTranslation(preferences?.i18n);
  const idPrefix: string = useId();
  // The session awaiting confirmation, or ALL_OTHERS when it is for revoking every other one.
  const [confirming, setConfirming] = useState<string | null>(null);
  // The session whose details are open. One at a time, so a long list stays short.
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  // The button that opened the confirmation, so focus can return to it once the confirmation closes.
  const openerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (confirming !== null) {
      cancelRef.current?.focus();

      return;
    }

    const opener: HTMLButtonElement | null = openerRef.current;

    if (!opener) {
      return;
    }

    openerRef.current = null;

    // The opener is disabled while its revoke is in flight, or gone once revoked, so fall back to the list.
    if (opener.isConnected && !opener.disabled) {
      opener.focus();
    } else {
      rootRef.current?.focus();
    }
  }, [confirming]);

  const openConfirm = (target: string, event: MouseEvent<HTMLButtonElement>): void => {
    openerRef.current = event.currentTarget;
    setConfirming(target);
  };

  const busy: boolean = revokingOthers || revokingSessionId !== null;
  const {
    hasOtherSessions,
    sessions: orderedSessions,
    summary,
    totalResults: total,
  }: SessionListDescription = describeSessionList(sessions, totalResults, t);
  const canRevokeOthers: boolean = Boolean(onRevokeOthers) && hasOtherSessions;
  const heading: string = title ?? t('user.sessions.heading');

  const formatDate = (value: string): string =>
    new Date(value).toLocaleDateString(currentLanguage, {dateStyle: 'medium'});
  const formatTime = (value: string): string =>
    new Date(value).toLocaleTimeString(currentLanguage, {timeStyle: 'short'});

  const renderPlatformIcon = (kind: 'browser' | 'os', name?: string): ReactElement => {
    const {elements, size}: PlatformIcon = resolvePlatformIcon(kind, name);

    return (
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        {elements.map(({tag, attributes}: PlatformIconElement, index: number) =>
          // The shapes of an icon never change order, so their position is a stable key.
          // eslint-disable-next-line react/no-array-index-key
          createElement(tag, {...toReactAttributes(attributes), key: index}),
        )}
      </svg>
    );
  };

  const renderConfirm = (message: string, onConfirm: () => void, inSession: boolean): ReactElement => (
    <div
      role="group"
      aria-label={message}
      className={cx(cls('confirm'), styles['confirm'], inSession ? styles['confirmInSession'] : '')}
    >
      <Typography variant="body2" component="p" color="textSecondary" className={cls('confirm-message')}>
        {message}
      </Typography>
      <div className={cx(cls('confirm-actions'), styles['confirmActions'])}>
        <Button
          ref={cancelRef}
          type="button"
          size="small"
          color="secondary"
          variant="outline"
          className={cls('cancel')}
          onClick={(): void => setConfirming(null)}
        >
          {t('user.sessions.cancel')}
        </Button>
        <Button
          type="button"
          size="small"
          variant="solid"
          className={cx(cls('confirm-revoke'), styles['confirmRevoke'])}
          disabled={busy}
          onClick={(): void => {
            setConfirming(null);
            onConfirm();
          }}
        >
          {t('user.sessions.revoke')}
        </Button>
      </div>
    </div>
  );

  const renderTime = (label: string, value: string): ReactElement => (
    <div className={cx(cls('detail'), styles['detail'])}>
      <dt className={cx(cls('detail-label'), styles['detailLabel'])}>{label}</dt>
      <dd
        className={cx(cls('detail-value'), cls('detail-value', 'datetime'), styles['detailValue'], styles['dateTime'])}
      >
        <span className={cls('detail-date')}>{formatDate(value)}</span>
        <span className={cls('detail-time')}>{formatTime(value)}</span>
      </dd>
    </div>
  );

  const renderSession = (session: ManagedSession): ReactElement => {
    const deviceId = `${idPrefix}-${session.id}`;
    const panelId = `${deviceId}-details`;
    const expanded: boolean = expandedId === session.id;
    const userAgent: UserAgentDescription = describeUserAgent(session.userAgent);
    const device: string = getSessionDeviceName(session, t);
    const ip: string | undefined = getSessionIp(session);

    return (
      <li key={session.id} data-current={session.isCurrent} className={cx(cls('session'), styles['session'])}>
        <div className={cx(cls('session-header'), styles['sessionHeader'])}>
          <button
            type="button"
            className={cx(cls('session-toggle'), styles['sessionToggle'])}
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={(): void => {
              setExpandedId(expanded ? null : session.id);
              // A confirmation belongs to the open session, so it closes with it.
              setConfirming(null);
            }}
          >
            <span className={cx(cls('device-icon'), styles['deviceIcon'])}>
              <span title={userAgent.os} className={cx(cls('os-icon'), styles['osIcon'])}>
                {renderPlatformIcon('os', userAgent.os)}
              </span>
              <span title={userAgent.browser} className={cx(cls('browser-icon'), styles['browserIcon'])}>
                {renderPlatformIcon('browser', userAgent.browser)}
              </span>
            </span>
            <span className={cx(cls('session-title'), styles['sessionTitle'])}>
              <Typography
                id={deviceId}
                variant="body1"
                component="span"
                fontWeight="semibold"
                className={cls('device')}
              >
                {device}
              </Typography>
              {session.isCurrent && (
                <span className={cx(cls('current'), styles['current'])}>{t('user.sessions.current')}</span>
              )}
            </span>
            <span
              aria-hidden="true"
              className={cx(cls('chevron'), styles['chevron'], expanded && styles['chevronOpen'])}
            >
              <ChevronDown width={16} height={16} />
            </span>
          </button>
        </div>
        {expanded && (
          <div id={panelId} className={cls('session-details')}>
            <dl className={cx(cls('details'), styles['details'])}>
              <div className={cx(cls('detail'), styles['detail'])}>
                <dt className={cx(cls('detail-label'), styles['detailLabel'])}>{t('user.sessions.ip')}</dt>
                <dd className={cx(cls('detail-value'), cls('detail-value', 'ip'), styles['detailValue'])}>
                  {ip ?? t('user.sessions.unknown')}
                </dd>
              </div>
              {renderTime(t('user.sessions.signed_in'), session.authenticatedAt)}
              {renderTime(t('user.sessions.last_active'), session.lastActiveAt)}
            </dl>
            <div className={cx(cls('apps-row'), styles['appsRow'])}>
              <span className={cx(cls('apps-label'), styles['appsLabel'])}>{t('user.sessions.applications')}</span>
              {session.participants.length > 0 ? (
                <AppsStrip participants={session.participants} styles={styles} t={t} />
              ) : (
                <span className={cx(cls('app'), styles['app'])}>{t('user.sessions.unknown')}</span>
              )}
            </div>
            {onRevoke && !session.isCurrent && (
              <div className={cx(cls('session-actions'), styles['sessionActions'])}>
                <Button
                  type="button"
                  size="small"
                  color="secondary"
                  variant="outline"
                  className={cx(cls('revoke'), styles['destructive'])}
                  aria-describedby={deviceId}
                  aria-expanded={confirming === session.id}
                  loading={revokingSessionId === session.id}
                  disabled={busy}
                  onClick={(event: MouseEvent<HTMLButtonElement>): void => openConfirm(session.id, event)}
                >
                  {t('user.sessions.revoke_session')}
                </Button>
              </div>
            )}
            {confirming === session.id &&
              renderConfirm(t('user.sessions.revoke.confirm', {device}), (): void => onRevoke?.(session.id), true)}
          </div>
        )}
      </li>
    );
  };

  if (children) {
    return (
      <div className={cx(cls(), className)}>
        {children({
          error,
          loading,
          onRevoke,
          onRevokeOthers: canRevokeOthers ? onRevokeOthers : undefined,
          revokingOthers,
          revokingSessionId,
          sessions: orderedSessions,
          totalResults: total,
        })}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      aria-busy={loading}
      className={cx(cls(), styles['root'], cardLayout ? styles['card'] : '', className)}
    >
      {(heading || sessions.length > 0) && (
        <div className={cx(cls('header'), styles['header'])}>
          <div className={cls('header-text')}>
            {heading && (
              <Typography variant="h5" className={cx(cls('heading'), styles['heading'])}>
                {heading}
              </Typography>
            )}
            {summary && (
              <Typography variant="body2" component="p" color="textSecondary" className={cls('summary')}>
                {summary}
              </Typography>
            )}
          </div>
          {canRevokeOthers && (
            <Button
              type="button"
              size="small"
              color="secondary"
              variant="outline"
              className={cx(cls('revoke-others'), styles['destructive'])}
              aria-expanded={confirming === ALL_OTHERS}
              loading={revokingOthers}
              disabled={busy}
              onClick={(event: MouseEvent<HTMLButtonElement>): void => openConfirm(ALL_OTHERS, event)}
            >
              {t('user.sessions.revoke_others')}
            </Button>
          )}
        </div>
      )}

      {confirming === ALL_OTHERS &&
        renderConfirm(t('user.sessions.revoke_others.confirm'), (): void => onRevokeOthers?.(), false)}

      {error && (
        <AlertPrimitive variant="error" className={cls('error')}>
          <AlertPrimitive.Description>{error}</AlertPrimitive.Description>
        </AlertPrimitive>
      )}

      {loading && sessions.length === 0 && (
        <div className={cx(cls('loading'), styles['loading'])}>
          <Spinner size="medium" />
        </div>
      )}

      {!loading && sessions.length === 0 && !error && (
        <Typography variant="body2" component="p" color="textSecondary" className={cx(cls('empty'), styles['empty'])}>
          {t('user.sessions.empty')}
        </Typography>
      )}

      {orderedSessions.length > 0 && (
        <ul className={cx(cls('list'), styles['list'])}>{orderedSessions.map(renderSession)}</ul>
      )}
    </div>
  );
};

export default BaseActiveSessions;
