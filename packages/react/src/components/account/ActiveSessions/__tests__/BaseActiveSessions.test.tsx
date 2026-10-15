// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {FlowMetaTheme, ManagedSession} from '@thunderid/browser';
import {renderToString} from 'react-dom/server';
import {afterEach, describe, expect, it, vi} from 'vitest';
import I18nProvider from '../../../../contexts/I18n/I18nProvider';
import ThemeProvider from '../../../../contexts/Theme/ThemeProvider';
import BaseActiveSessions from '../BaseActiveSessions';

const sessions: ManagedSession[] = [
  {
    authenticatedAt: '2026-10-14T09:00:00Z',
    createdAt: '2026-10-14T09:00:00Z',
    id: 'sess-current',
    isCurrent: true,
    lastActiveAt: '2026-10-14T09:05:00Z',
    participants: [],
    subjectId: 'user-1',
    type: 'SSO',
  },
  {
    authenticatedAt: '2026-10-13T09:00:00Z',
    createdAt: '2026-10-13T09:00:00Z',
    id: 'sess-other',
    isCurrent: false,
    lastActiveAt: '2026-10-13T09:05:00Z',
    participants: [],
    subjectId: 'user-1',
    type: 'SSO',
  },
];

// The row headers that open and close each session's details, in the order the sessions are listed.
const toggles = (): HTMLButtonElement[] =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('.thunderid-active-sessions__session-toggle'));

// Opens the details of the session listed at `index`, which stay collapsed until its row is clicked.
const expand = (index: number): void => {
  fireEvent.click(toggles()[index]);
};

describe('BaseActiveSessions', () => {
  afterEach(() => {
    cleanup();
  });

  it('carries its vendor classes and the caller className', () => {
    const {container} = render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions className="my-sessions" sessions={sessions} onRevoke={vi.fn()} />
        </ThemeProvider>
      </I18nProvider>,
    );

    expand(1);
    const root: HTMLElement = container.firstChild as HTMLElement;

    expect(root.classList.contains('thunderid-active-sessions')).toBe(true);
    expect(root.classList.contains('my-sessions')).toBe(true);
    expect(
      screen.getByRole('button', {name: 'Revoke session'}).classList.contains('thunderid-active-sessions__revoke'),
    ).toBe(true);
  });

  it('names a mobile SDK session by the application and the device', () => {
    const mobile: ManagedSession = {
      ...sessions[1],
      participants: [
        {
          appId: 'app-1',
          appName: 'Quickstart',
          firstJoinedAt: '2026-10-13T09:00:00Z',
          lastActiveAt: '2026-10-13T09:05:00Z',
        },
      ],
      userAgent: 'ThunderID-Android/1.4.0 (Android 11; Redmi Note 8 Pro)',
    };

    render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={[sessions[0], mobile]} />
        </ThemeProvider>
      </I18nProvider>,
    );

    expect(screen.getByText('Quickstart on Redmi Note 8 Pro')).toBeTruthy();
  });

  it('reports a confirmed revoke through its callbacks', () => {
    const onRevoke = vi.fn();
    const onRevokeOthers = vi.fn();

    render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={sessions} onRevoke={onRevoke} onRevokeOthers={onRevokeOthers} />
        </ThemeProvider>
      </I18nProvider>,
    );

    expand(1);
    fireEvent.click(screen.getByRole('button', {name: 'Revoke session'}));
    fireEvent.click(document.querySelector<HTMLButtonElement>('.thunderid-active-sessions__confirm-revoke')!);
    fireEvent.click(screen.getByRole('button', {name: 'Revoke all others'}));
    fireEvent.click(document.querySelector<HTMLButtonElement>('.thunderid-active-sessions__confirm-revoke')!);

    expect(onRevoke).toHaveBeenCalledWith('sess-other');
    expect(onRevokeOthers).toHaveBeenCalledOnce();
  });

  it('shows the revoke in flight as loading and disables the others', () => {
    render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions
            sessions={sessions}
            revokingSessionId="sess-other"
            onRevoke={vi.fn()}
            onRevokeOthers={vi.fn()}
          />
        </ThemeProvider>
      </I18nProvider>,
    );

    expand(1);
    const revoke: HTMLButtonElement = document.querySelector<HTMLButtonElement>('.thunderid-active-sessions__revoke')!;

    expect(revoke.querySelector('[role="status"]')).toBeTruthy();
    expect(revoke.disabled).toBe(true);
    const revokeOthers: HTMLButtonElement = screen.getByRole('button', {name: 'Revoke all others'});

    expect(revokeOthers.disabled).toBe(true);
  });

  it('counts every session when the list is one page of them', () => {
    render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={sessions} totalResults={12} />
        </ThemeProvider>
      </I18nProvider>,
    );

    expect(screen.getByText(/^12 active sessions/)).toBeTruthy();
  });

  it('omits the heading for an empty title and wraps the list in a card on request', () => {
    const {container: plain} = render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={sessions} title="" />
        </ThemeProvider>
      </I18nProvider>,
    );
    const plainClassName: string = (plain.firstChild as HTMLElement).className;

    cleanup();

    const {container} = render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions cardLayout sessions={sessions} title="" />
        </ThemeProvider>
      </I18nProvider>,
    );

    expect(screen.queryByRole('heading')).toBeNull();
    expect((container.firstChild as HTMLElement).className).not.toBe(plainClassName);
  });

  it('shows the loading state until the sessions arrive', () => {
    render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions loading />
        </ThemeProvider>
      </I18nProvider>,
    );

    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.queryByText('No active sessions.')).toBeNull();
  });

  it('moves focus into the confirmation and back to the button that opened it', () => {
    render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={sessions} onRevoke={vi.fn()} />
        </ThemeProvider>
      </I18nProvider>,
    );

    expand(1);
    const revoke: HTMLButtonElement = screen.getByRole('button', {name: 'Revoke session'});

    fireEvent.click(revoke);
    expect(document.activeElement).toBe(screen.getByRole('button', {name: 'Cancel'}));

    fireEvent.click(screen.getByRole('button', {name: 'Cancel'}));
    expect(document.activeElement).toBe(revoke);
  });

  it('offers revoking every other session when the current one is on another page', () => {
    render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={[sessions[1]]} totalResults={2} onRevokeOthers={vi.fn()} />
        </ThemeProvider>
      </I18nProvider>,
    );

    expect(screen.getByRole('button', {name: 'Revoke all others'})).toBeTruthy();
  });

  it('shows each application as an icon named by a tooltip', () => {
    const withApps: ManagedSession = {
      ...sessions[1],
      participants: [
        {
          appId: 'app-1',
          appLogoUrl: 'https://example.com/store.png',
          appName: 'Store',
          firstJoinedAt: '',
          lastActiveAt: '',
        },
        {appId: 'app-2', firstJoinedAt: '', lastActiveAt: ''},
      ],
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/129.0.0.0 Safari/537.36',
    };

    const {container} = render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={[sessions[0], withApps]} />
        </ThemeProvider>
      </I18nProvider>,
    );

    expand(1);
    expect(container.querySelector('img[src="https://example.com/store.png"]')).toBeTruthy();
    expect(screen.queryByRole('tooltip')).toBeNull();

    const store: HTMLElement = screen.getByRole('button', {name: 'Store'});
    fireEvent.mouseEnter(store);
    expect(screen.getByRole('tooltip').textContent).toBe('Store');
    fireEvent.mouseLeave(store);
    expect(screen.queryByRole('tooltip')).toBeNull();

    fireEvent.focus(screen.getByRole('button', {name: 'app-2'}));
    expect(screen.getByRole('tooltip').textContent).toBe('app-2');
  });

  it('shows every application in a strip with no toggle, and arrows only on the sides that overflow', async () => {
    const withApps: ManagedSession = {
      ...sessions[1],
      participants: ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'].map(
        (appName: string) => ({appId: `app-${appName}`, appName, firstJoinedAt: '', lastActiveAt: ''}),
      ),
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/129.0.0.0 Safari/537.36',
    };

    render(
      <div style={{width: 260}}>
        <I18nProvider>
          <ThemeProvider>
            <BaseActiveSessions sessions={[withApps]} />
          </ThemeProvider>
        </I18nProvider>
      </div>,
    );

    expand(0);
    expect(screen.getByRole('button', {name: 'One'})).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Ten'})).toBeTruthy();
    expect(screen.queryByText(/more/)).toBeNull();

    const strip: HTMLElement = screen.getByRole('list', {name: 'Applications'});
    expect(getComputedStyle(strip).overflowX).toBe('auto');
    expect(await screen.findByRole('button', {name: 'Scroll applications right'})).toBeTruthy();
    expect(screen.queryByRole('button', {name: 'Scroll applications left'})).toBeNull();

    fireEvent.click(screen.getByRole('button', {name: 'Scroll applications right'}));
    await waitFor(() => expect(strip.scrollLeft).toBeGreaterThan(0));

    strip.scrollLeft = strip.scrollWidth;
    fireEvent.scroll(strip);
    expect(await screen.findByRole('button', {name: 'Scroll applications left'})).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', {name: 'Scroll applications right'})).toBeNull());
  });

  it('offers no scroll arrows when every application fits', () => {
    const withApps: ManagedSession = {
      ...sessions[1],
      participants: [{appId: 'app-1', appName: 'Store', firstJoinedAt: '', lastActiveAt: ''}],
    };

    render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={[withApps]} />
        </ThemeProvider>
      </I18nProvider>,
    );

    expect(screen.queryByRole('button', {name: /Scroll applications/})).toBeNull();
  });

  it('shows when the session signed in and was last active as a date and time', () => {
    render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={[sessions[1]]} />
        </ThemeProvider>
      </I18nProvider>,
    );

    expand(0);
    const times: NodeListOf<HTMLElement> = document.querySelectorAll(
      '.thunderid-active-sessions__detail-value--datetime',
    );

    expect(times).toHaveLength(2);
    times.forEach((time: HTMLElement) => {
      expect(time.querySelector('.thunderid-active-sessions__detail-date')?.textContent).toBeTruthy();
      expect(time.querySelector('.thunderid-active-sessions__detail-time')?.textContent).toBeTruthy();
    });
  });

  it('offers revoking a session only inside its opened details, and closes a confirmation with them', () => {
    render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={sessions} onRevoke={vi.fn()} />
        </ThemeProvider>
      </I18nProvider>,
    );

    expect(screen.queryByRole('button', {name: 'Revoke session'})).toBeNull();
    expand(0);
    expect(screen.queryByRole('button', {name: 'Revoke session'})).toBeNull();

    expand(1);
    fireEvent.click(screen.getByRole('button', {name: 'Revoke session'}));
    expect(screen.getByRole('button', {name: 'Cancel'})).toBeTruthy();

    expand(1);
    expand(1);
    expect(screen.queryByRole('button', {name: 'Cancel'})).toBeNull();
  });

  it('takes its font and colors from the branding theme, like the other components', () => {
    const branding: FlowMetaTheme = {
      colorSchemes: {light: {palette: {primary: {main: 'rgb(124, 58, 237)'}}}},
      typography: {fontFamily: '"Brand Sans", serif'},
    };

    render(
      <I18nProvider>
        <ThemeProvider designTheme={branding} mode="light">
          <BaseActiveSessions sessions={sessions} onRevoke={vi.fn()} />
        </ThemeProvider>
      </I18nProvider>,
    );

    expand(1);
    const revoke: HTMLElement = screen.getByRole('button', {name: 'Revoke session'});

    for (const element of [
      document.querySelector('.thunderid-active-sessions')!,
      toggles()[0],
      document.querySelector('.thunderid-active-sessions__detail-label')!,
      revoke,
    ]) {
      expect(getComputedStyle(element).fontFamily).toContain('Brand Sans');
    }
    // Dates and IP addresses alone are monospace, so their digits line up.
    expect(getComputedStyle(document.querySelector('.thunderid-active-sessions__detail-value')!).fontFamily).toContain(
      'monospace',
    );
    expect(getComputedStyle(document.querySelector('.thunderid-active-sessions__current')!).color).not.toBe(
      getComputedStyle(document.querySelector('.thunderid-active-sessions__device')!).color,
    );
  });

  it('offers no revoke action unless the app allows it', () => {
    render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={sessions} />
        </ThemeProvider>
      </I18nProvider>,
    );

    expect(screen.queryByRole('button', {name: 'Revoke session'})).toBeNull();
    expect(screen.queryByRole('button', {name: 'Revoke all others'})).toBeNull();
  });

  it('hands a custom render the sessions, current first, and only the actions the app allows', () => {
    const onRevoke = vi.fn();

    render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={[sessions[1], sessions[0]]} onRevoke={onRevoke} totalResults={2}>
            {({onRevokeOthers, onRevoke: revoke, sessions: rows, totalResults}) => (
              <div>
                <p>{`${rows.map(({id}) => id).join(',')} of ${totalResults}`}</p>
                <p>{onRevokeOthers ? 'others allowed' : 'others not allowed'}</p>
                <button type="button" onClick={() => revoke?.(rows[1].id)}>
                  Revoke other
                </button>
              </div>
            )}
          </BaseActiveSessions>
        </ThemeProvider>
      </I18nProvider>,
    );

    expect(screen.getByText('sess-current,sess-other of 2')).toBeTruthy();
    expect(screen.getByText('others not allowed')).toBeTruthy();
    expect(document.querySelector('.thunderid-active-sessions__list')).toBeNull();

    fireEvent.click(screen.getByRole('button', {name: 'Revoke other'}));
    expect(onRevoke).toHaveBeenCalledWith('sess-other');
  });

  it('renders on the server, as frameworks such as Next.js do before hydrating', () => {
    const withApps: ManagedSession = {
      ...sessions[1],
      participants: [{appId: 'app-1', appName: 'Store', firstJoinedAt: '', lastActiveAt: ''}],
    };

    const html: string = renderToString(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={[withApps]} />
        </ThemeProvider>
      </I18nProvider>,
    );

    expect(html).toContain('thunderid-active-sessions__session-toggle');
    expect(html).toContain('aria-expanded="false"');
  });

  it('shows only the device of each session until its row is opened, one session at a time', () => {
    const withApps: ManagedSession = {
      ...sessions[1],
      participants: [{appId: 'app-1', appName: 'Store', firstJoinedAt: '', lastActiveAt: ''}],
    };

    render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={[sessions[0], withApps]} />
        </ThemeProvider>
      </I18nProvider>,
    );

    const [current, other] = toggles();

    expect(current.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Last active')).toBeNull();
    expect(document.querySelector('img, .thunderid-active-sessions__app')).toBeNull();

    fireEvent.click(other);
    expect(other.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById(other.getAttribute('aria-controls')!)).toBeTruthy();
    expect(screen.getByText('Last active')).toBeTruthy();
    expect(screen.getByRole('list', {name: 'Applications'})).toBeTruthy();

    fireEvent.click(current);
    expect(current.getAttribute('aria-expanded')).toBe('true');
    expect(other.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getAllByText('Last active')).toHaveLength(1);
    expect(screen.queryByRole('list', {name: 'Applications'})).toBeNull();

    fireEvent.click(current);
    expect(screen.queryByText('Last active')).toBeNull();
  });

  it('shows no summary for a lone session that is not this device', () => {
    const {container} = render(
      <I18nProvider>
        <ThemeProvider>
          <BaseActiveSessions sessions={[sessions[1]]} />
        </ThemeProvider>
      </I18nProvider>,
    );

    expect(container.querySelector('.thunderid-active-sessions__summary')).toBeNull();
    expect(screen.queryByRole('button', {name: 'Revoke all others'})).toBeNull();
  });
});
