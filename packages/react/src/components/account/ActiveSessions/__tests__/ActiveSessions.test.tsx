// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {ApiFetcher, ManagedSession, ManagedSessionListResponse} from '@thunderid/browser';
import {afterEach, describe, expect, it, vi, type Mock} from 'vitest';
import I18nProvider from '../../../../contexts/I18n/I18nProvider';
import ThemeProvider from '../../../../contexts/Theme/ThemeProvider';
import ThunderIDContext, {ThunderIDContextProps} from '../../../../contexts/ThunderID/ThunderIDContext';
import ActiveSessions, {ActiveSessionsProps} from '../ActiveSessions';
import {BaseActiveSessionsRenderProps} from '../BaseActiveSessions';

type FetcherMock = Mock<ApiFetcher>;

// The component calls the API through the SDK's default fetcher, which each test replaces with its own.
let sdkFetcher: ApiFetcher;

vi.mock('@thunderid/browser', async (importOriginal: () => Promise<Record<string, unknown>>) => ({
  ...(await importOriginal()),
  createHttpClientFetcher: (): ApiFetcher => (url: string, init: RequestInit) => sdkFetcher(url, init),
}));

const baseUrl = 'https://localhost:8090';

const page: ManagedSessionListResponse = {
  count: 2,
  sessions: [
    {
      authenticatedAt: '2026-10-14T09:00:00Z',
      createdAt: '2026-10-14T09:00:00Z',
      id: 'sess-current',
      isCurrent: true,
      lastActiveAt: '2026-10-14T09:05:00Z',
      lastActiveIp: '203.0.113.7',
      participants: [{appId: 'app-1', appName: 'Store', firstJoinedAt: '2026-10-14T09:00:00Z', lastActiveAt: ''}],
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/129.0.0.0 Safari/537.36',
      subjectId: 'user-1',
      type: 'SSO',
    },
    {
      authenticatedAt: '2026-10-13T09:00:00Z',
      createdAt: '2026-10-13T09:00:00Z',
      id: 'sess-other',
      isCurrent: false,
      lastActiveAt: '2026-10-13T09:05:00Z',
      participants: [{appId: 'app-2', firstJoinedAt: '2026-10-13T09:00:00Z', lastActiveAt: ''}],
      userAgent: 'Mozilla/5.0 (Android 14; Mobile; rv:131.0) Gecko/131.0 Firefox/131.0',
      subjectId: 'user-1',
      type: 'SSO',
    },
  ],
  startIndex: 1,
  totalResults: 2,
};

const response = (body: unknown, status = 200): Response =>
  ({
    json: () => Promise.resolve(body),
    ok: status < 400,
    status,
    statusText: 'OK',
    text: () => Promise.resolve(body === undefined ? '' : JSON.stringify(body)),
  }) as Response;

// Answers the list request with `list`, and every DELETE with `revokeStatus`.
const createFetcher = (list: ManagedSessionListResponse | null = page, revokeStatus = 204): FetcherMock =>
  vi.fn<ApiFetcher>().mockImplementation((_url: string, init: RequestInit) => {
    if (init.method === 'DELETE') {
      return Promise.resolve(response(revokeStatus < 400 ? undefined : {code: 'SSM-1007'}, revokeStatus));
    }

    return Promise.resolve(list ? response(list) : response({code: 'SSM-5000'}, 500));
  });

const renderActiveSessions = (
  fetcher: ApiFetcher,
  endpoints?: ThunderIDContextProps['endpoints'],
  children?: ActiveSessionsProps['children'],
): void => {
  sdkFetcher = fetcher;
  const value = {baseUrl, endpoints, instanceId: 0} as unknown as ThunderIDContextProps;

  render(
    <ThunderIDContext.Provider value={value}>
      <I18nProvider>
        <ThemeProvider>
          <ActiveSessions>{children}</ActiveSessions>
        </ThemeProvider>
      </I18nProvider>
    </ThunderIDContext.Provider>,
  );
};

const confirmRevoke = (): void => {
  fireEvent.click(document.querySelector<HTMLButtonElement>('.thunderid-active-sessions__confirm-revoke')!);
};

// Opens a session's details, which stay collapsed until its row is clicked.
const expand = (device: RegExp | HTMLElement): void => {
  fireEvent.click(device instanceof HTMLElement ? device : screen.getByRole('button', {name: device}));
};

const requests = (fetcher: FetcherMock): string[] =>
  fetcher.mock.calls.map(([url, init]: [string, RequestInit]) => `${init.method} ${url}`);

describe('ActiveSessions', () => {
  afterEach(() => {
    cleanup();
  });

  it('lists each session with its device and applications, and marks the current one', async () => {
    renderActiveSessions(createFetcher());

    expect(await screen.findByText('Chrome on macOS')).toBeTruthy();
    expect(screen.getByText('Firefox on Android')).toBeTruthy();
    expect(screen.getByText('This device')).toBeTruthy();
    expect(screen.getByText('Active sessions')).toBeTruthy();
    expect(screen.getByText('2 active sessions · revoke any you don’t recognize')).toBeTruthy();

    expand(/Chrome on macOS/);
    expect(screen.getByRole('button', {name: 'Store'})).toBeTruthy();
    expand(/Firefox on Android/);
    expect(screen.getByRole('button', {name: 'app-2'})).toBeTruthy();
  });

  it('shows the IP address and when the session signed in and was last active', async () => {
    renderActiveSessions(createFetcher());

    await screen.findByText('Chrome on macOS');

    expand(/Chrome on macOS/);
    expect(screen.getByText('203.0.113.7')).toBeTruthy();
    expect(screen.getByText('Signed in')).toBeTruthy();
    expect(screen.getByText('Last active')).toBeTruthy();
    expect(
      screen.getAllByText(new Date('2026-10-14T09:05:00Z').toLocaleDateString('en-US', {dateStyle: 'medium'})).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText(new Date('2026-10-14T09:05:00Z').toLocaleTimeString('en-US', {timeStyle: 'short'})),
    ).toBeTruthy();

    expand(/Firefox on Android/);
    expect(screen.queryByText('203.0.113.7')).toBeNull();
    expect(screen.getByText('Unknown')).toBeTruthy();
  });

  it('draws a browser and an operating system icon for each session', async () => {
    renderActiveSessions(createFetcher());

    await screen.findByText('Chrome on macOS');

    expect(screen.getByTitle('Chrome').querySelector('svg')).toBeTruthy();
    expect(screen.getByTitle('macOS').querySelector('svg')).toBeTruthy();
    expect(screen.getByTitle('Android').querySelector('svg')).toBeTruthy();
  });

  it('lists the current session first', async () => {
    renderActiveSessions(createFetcher({...page, sessions: [...page.sessions].reverse()}));

    await screen.findByText('Chrome on macOS');

    expect(document.querySelector('[data-current]')?.getAttribute('data-current')).toBe('true');
  });

  it('offers revoking a session and every other one without any setting', async () => {
    renderActiveSessions(createFetcher());

    expect(await screen.findByRole('button', {name: 'Revoke all others'})).toBeTruthy();
    expand(/Firefox on Android/);
    expect(screen.getByRole('button', {name: 'Revoke session'})).toBeTruthy();
  });

  it('offers revoke only for sessions other than the current one', async () => {
    renderActiveSessions(createFetcher());

    await screen.findByText('Chrome on macOS');

    expand(screen.getByRole('button', {name: /Chrome on macOS/}));
    expect(screen.queryByRole('button', {name: 'Revoke session'})).toBeNull();
    expand(screen.getByRole('button', {name: /Firefox on Android/}));
    expect(screen.getAllByRole('button', {name: 'Revoke session'})).toHaveLength(1);
  });

  it('asks for confirmation before revoking a session', async () => {
    const fetcher: FetcherMock = createFetcher();
    renderActiveSessions(fetcher);

    expand(await screen.findByRole('button', {name: /Firefox on Android/}));
    fireEvent.click(screen.getByRole('button', {name: 'Revoke session'}));

    expect(screen.getByText('Revoke the session on Firefox on Android?')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', {name: 'Cancel'}));

    expect(screen.queryByText('Revoke the session on Firefox on Android?')).toBeNull();
    expect(requests(fetcher)).toEqual([`GET ${baseUrl}/users/me/sessions`]);
  });

  it('revokes a session once confirmed, then reloads the list', async () => {
    const fetcher: FetcherMock = createFetcher();
    renderActiveSessions(fetcher);

    expand(await screen.findByRole('button', {name: /Firefox on Android/}));
    fireEvent.click(screen.getByRole('button', {name: 'Revoke session'}));
    confirmRevoke();

    await waitFor(() =>
      expect(requests(fetcher)).toEqual([
        `GET ${baseUrl}/users/me/sessions`,
        `DELETE ${baseUrl}/users/me/sessions/sess-other`,
        `GET ${baseUrl}/users/me/sessions`,
      ]),
    );
  });

  it('revokes every session except the current one', async () => {
    const fetcher: FetcherMock = createFetcher();
    renderActiveSessions(fetcher);

    fireEvent.click(await screen.findByRole('button', {name: 'Revoke all others'}));

    expect(screen.getByText('Revoke all other sessions? You’ll stay signed in here.')).toBeTruthy();

    confirmRevoke();

    await waitFor(() => expect(requests(fetcher)).toContain(`DELETE ${baseUrl}/users/me/sessions?excludeCurrent=true`));
  });

  it('queues a revoke a custom render starts while another is in flight, and skips a repeat', async () => {
    const answer: FetcherMock = createFetcher({
      ...page,
      sessions: [...page.sessions, {...page.sessions[1], id: 'sess-third'}],
    });
    const waiting: (() => void)[] = [];
    // Holds each revoke until released, oldest first, and answers the list at once.
    const fetcher: FetcherMock = vi.fn<ApiFetcher>().mockImplementation((url: string, init: RequestInit) =>
      init.method === 'DELETE'
        ? new Promise<Response>((resolve: (value: Response) => void) => {
            waiting.push((): void => resolve(response(undefined, 204)));
          })
        : answer(url, init),
    );
    renderActiveSessions(
      fetcher,
      undefined,
      ({onRevoke, onRevokeOthers, revokingOthers, revokingSessionId, sessions}: BaseActiveSessionsRenderProps) => (
        <>
          <p>{revokingOthers ? 'Revoking others' : `Revoking ${revokingSessionId ?? 'nothing'}`}</p>
          {sessions.map(({id}: ManagedSession) => (
            <button key={id} type="button" onClick={(): void => onRevoke?.(id)}>
              {`Revoke ${id}`}
            </button>
          ))}
          <button type="button" onClick={(): void => onRevokeOthers?.()}>
            Revoke all others
          </button>
        </>
      ),
    );
    const click = (name: string): void => {
      fireEvent.click(screen.getByRole('button', {name}));
    };
    const release = (): void => {
      waiting.shift()?.();
    };
    const deletes = (): string[] => requests(fetcher).filter((request: string) => request.startsWith('DELETE'));

    await screen.findByRole('button', {name: 'Revoke sess-third'});
    // The second and third clicks land before a render shows the first revoke.
    act(() => {
      click('Revoke sess-other');
      click('Revoke sess-third');
      click('Revoke sess-other');
    });

    expect(deletes()).toEqual([`DELETE ${baseUrl}/users/me/sessions/sess-other`]);
    expect(screen.getByText('Revoking sess-other')).toBeTruthy();

    release();
    expect(await screen.findByText('Revoking sess-third')).toBeTruthy();
    expect(deletes()).toEqual([
      `DELETE ${baseUrl}/users/me/sessions/sess-other`,
      `DELETE ${baseUrl}/users/me/sessions/sess-third`,
    ]);

    release();
    expect(await screen.findByText('Revoking nothing')).toBeTruthy();
    expect(deletes()).toHaveLength(2);
    click('Revoke all others');

    await waitFor(() => expect(deletes()).toContain(`DELETE ${baseUrl}/users/me/sessions?excludeCurrent=true`));
  });

  it('hides revoking other sessions when no session is the current one', async () => {
    renderActiveSessions(createFetcher({...page, sessions: page.sessions.map((s) => ({...s, isCurrent: false}))}));

    await screen.findByText('Chrome on macOS');

    expect(screen.queryByRole('button', {name: 'Revoke all others'})).toBeNull();
  });

  it('uses the usersMeSessions endpoint override', async () => {
    const fetcher: FetcherMock = createFetcher();
    renderActiveSessions(fetcher, {usersMeSessions: 'https://rs.example.com/users/me/sessions'});

    await screen.findByText('Chrome on macOS');

    expect(requests(fetcher)).toEqual(['GET https://rs.example.com/users/me/sessions']);
  });

  it('shows an error when the sessions fail to load', async () => {
    renderActiveSessions(createFetcher(null));

    expect(await screen.findByText('An error occurred while loading your sessions. Please try again.')).toBeTruthy();
  });

  it('shows an error when revoking a session fails', async () => {
    renderActiveSessions(createFetcher(page, 500));

    expand(await screen.findByRole('button', {name: /Firefox on Android/}));
    fireEvent.click(screen.getByRole('button', {name: 'Revoke session'}));
    confirmRevoke();

    expect(await screen.findByText('An error occurred while revoking the session. Please try again.')).toBeTruthy();
  });

  it('says so when the user has no sessions', async () => {
    renderActiveSessions(createFetcher({...page, count: 0, sessions: [], totalResults: 0}));

    expect(await screen.findByText('No active sessions.')).toBeTruthy();
  });

  it('shows an error, rather than success, when the server has no revoke route', async () => {
    renderActiveSessions(createFetcher(page, 404));

    expand(await screen.findByRole('button', {name: /Firefox on Android/}));
    fireEvent.click(screen.getByRole('button', {name: 'Revoke session'}));
    confirmRevoke();

    expect(await screen.findByText('This item could not be found.')).toBeTruthy();
  });

  it('shows an error when revoking every other session fails', async () => {
    renderActiveSessions(createFetcher(page, 500));

    fireEvent.click(await screen.findByRole('button', {name: 'Revoke all others'}));
    confirmRevoke();

    expect(await screen.findByText('An error occurred while revoking the session. Please try again.')).toBeTruthy();
  });

  it('falls back when a session records no device, IP address or applications', async () => {
    const bare = {...page.sessions[1], lastActiveIp: undefined, participants: [], userAgent: undefined};
    renderActiveSessions(createFetcher({...page, sessions: [page.sessions[0], bare]}));

    expect(await screen.findByText('Unknown device')).toBeTruthy();
    expand(/Unknown device/);
    expect(screen.getAllByText('Unknown')).toHaveLength(2);
  });
});
