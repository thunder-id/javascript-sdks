// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {ManagedSessionListResponse, getDefaultI18nBundles, substituteTranslationParams} from '@thunderid/browser';
import {DOMWrapper, VueWrapper, enableAutoUnmount, flushPromises, mount} from '@vue/test-utils';
import {Mock, afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {type VNode, createSSRApp, h, nextTick, ref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import ActiveSessions from '../../../components/account/active-sessions/ActiveSessions';
import BaseActiveSessions, {
  type BaseActiveSessionsRenderProps,
} from '../../../components/account/active-sessions/BaseActiveSessions';
import {I18N_KEY, THUNDERID_KEY} from '../../../keys';
import type {I18nContextValue, ThunderIDContext} from '../../../models/contexts';
import injectStyles from '../../../styles/injectStyles';

enableAutoUnmount(afterEach);
const fetcher: Mock = vi.fn();

vi.mock('@thunderid/browser', async (importOriginal: () => Promise<Record<string, unknown>>) => ({
  ...(await importOriginal()),
  createHttpClientFetcher: (): Mock => fetcher,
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
const answer = (list: ManagedSessionListResponse | null = page, revokeStatus = 204): void => {
  fetcher.mockImplementation((_url: string, init: RequestInit) => {
    if (init.method === 'DELETE') {
      return Promise.resolve(response(revokeStatus < 400 ? undefined : {code: 'SSM-1007'}, revokeStatus));
    }

    return Promise.resolve(list ? response(list) : response({code: 'SSM-5000'}, 500));
  });
};

const i18nContext = {
  bundles: ref({}),
  currentLanguage: ref('en-US'),
  fallbackLanguage: 'en-US',
  injectBundles: vi.fn(),
  setLanguage: vi.fn(),
  t: (key: string, params?: Record<string, string | number>): string => {
    const translations = getDefaultI18nBundles()['en-US']?.translations as Record<string, string>;
    const value: string = translations?.[key] ?? key;

    return params ? substituteTranslationParams(value, params) : value;
  },
} as unknown as I18nContextValue;

const mountActiveSessions = async (slots?: {
  default: (state: BaseActiveSessionsRenderProps) => VNode;
}): Promise<VueWrapper> => {
  const wrapper = mount(ActiveSessions, {
    global: {
      provide: {
        [I18N_KEY as symbol]: i18nContext,
        [THUNDERID_KEY as symbol]: {baseUrl, instanceId: 0} as unknown as ThunderIDContext,
      },
    },
    slots,
  });

  await flushPromises();

  return wrapper;
};

const requests = (): string[] =>
  fetcher.mock.calls.map(([url, init]: [string, RequestInit]) => `${init.method} ${url}`);

const button = (wrapper: VueWrapper, text: string) =>
  wrapper.findAll('button').filter((candidate) => candidate.text() === text);

// Opens the details of the session listed at `index`, which stay collapsed until its row is clicked.
// Typed by what it uses, so it takes a wrapper of either component.
const expand = async (
  wrapper: {findAll: (selector: string) => {trigger: (event: string) => Promise<void>}[]},
  index: number,
): Promise<void> => {
  await wrapper.findAll('.thunderid-active-sessions__session-toggle')[index].trigger('click');
};

const confirmRevoke = async (wrapper: VueWrapper): Promise<void> => {
  await wrapper.find('.thunderid-active-sessions__confirm-revoke').trigger('click');
  await flushPromises();
};

describe('ActiveSessions', () => {
  beforeEach(() => {
    fetcher.mockReset();
  });

  it('lists each session with its device and applications, and marks the current one', async () => {
    answer();
    const wrapper: VueWrapper = await mountActiveSessions();

    expect(wrapper.text()).toContain('Chrome on macOS');
    expect(wrapper.text()).toContain('Firefox on Android');
    expect(wrapper.text()).toContain('This device');
    expect(wrapper.text()).toContain('Active sessions');
    expect(wrapper.text()).toContain('2 active sessions · revoke any you don’t recognize');

    const apps = (): (string | undefined)[] =>
      wrapper.findAll('li.thunderid-active-sessions__app [role="button"]').map((app) => app.attributes('aria-label'));
    await expand(wrapper, 0);
    expect(apps()).toEqual(['Store']);
    await expand(wrapper, 1);
    expect(apps()).toEqual(['app-2']);
  });

  it('shows the IP address and when the session signed in and was last active', async () => {
    answer();
    const wrapper: VueWrapper = await mountActiveSessions();
    const values = (): string[] => wrapper.findAll('dd').map((value) => value.text());

    await expand(wrapper, 0);
    expect(wrapper.findAll('dt').map((label) => label.text())).toEqual(['IP address', 'Signed in', 'Last active']);
    expect(wrapper.find('.thunderid-active-sessions__apps-label').text()).toBe('Applications');
    expect(values()).toContain('203.0.113.7');
    expect(wrapper.findAll('.thunderid-active-sessions__detail-time').map((time) => time.text())).toContain(
      new Date('2026-10-14T09:05:00Z').toLocaleTimeString('en-US', {timeStyle: 'short'}),
    );

    await expand(wrapper, 1);
    expect(values()).not.toContain('203.0.113.7');
    expect(values()).toContain('Unknown');
  });

  it('draws a browser and an operating system icon for each session', async () => {
    answer();
    const wrapper: VueWrapper = await mountActiveSessions();

    expect(wrapper.find('[title="Chrome"] svg').exists()).toBe(true);
    expect(wrapper.find('[title="macOS"] svg').exists()).toBe(true);
    expect(wrapper.find('[title="Android"] svg').exists()).toBe(true);
  });

  it('lists the current session first', async () => {
    answer({...page, sessions: [...page.sessions].reverse()});
    const wrapper: VueWrapper = await mountActiveSessions();

    expect(wrapper.find('[data-current]').attributes('data-current')).toBe('true');
  });

  it('wraps the list in a card and builds its actions from the Button primitive', async () => {
    answer();
    const wrapper: VueWrapper = await mountActiveSessions();
    const base = mount(BaseActiveSessions, {
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {className: 'my-sessions', onRevoke: vi.fn(), sessions: page.sessions},
    });

    expect(wrapper.classes()).toContain('thunderid-active-sessions--card');
    expect(base.classes()).toEqual(['thunderid-active-sessions', 'my-sessions']);
    await expand(base, 1);
    expect(base.find('[aria-describedby]').classes()).toContain('thunderid-active-sessions__revoke');
    expect(base.find('[aria-describedby]').classes()).toContain('thunderid-button');
  });

  it('offers revoke only for sessions other than the current one', async () => {
    answer();
    const wrapper: VueWrapper = await mountActiveSessions();

    await expand(wrapper, 0);
    expect(button(wrapper, 'Revoke session')).toHaveLength(0);
    await expand(wrapper, 1);
    expect(button(wrapper, 'Revoke session')).toHaveLength(1);
  });

  it('asks for confirmation before revoking a session', async () => {
    answer();
    const wrapper: VueWrapper = await mountActiveSessions();

    await expand(wrapper, 1);
    await button(wrapper, 'Revoke session')[0].trigger('click');

    expect(wrapper.text()).toContain('Revoke the session on Firefox on Android?');

    await button(wrapper, 'Cancel')[0].trigger('click');

    expect(wrapper.text()).not.toContain('Revoke the session on Firefox on Android?');
    expect(requests()).toEqual([`GET ${baseUrl}/users/me/sessions`]);
  });

  it('revokes a session once confirmed, then reloads the list', async () => {
    answer();
    const wrapper: VueWrapper = await mountActiveSessions();

    await expand(wrapper, 1);
    await button(wrapper, 'Revoke session')[0].trigger('click');
    await confirmRevoke(wrapper);

    expect(requests()).toEqual([
      `GET ${baseUrl}/users/me/sessions`,
      `DELETE ${baseUrl}/users/me/sessions/sess-other`,
      `GET ${baseUrl}/users/me/sessions`,
    ]);
  });

  it('revokes every session except the current one', async () => {
    answer();
    const wrapper: VueWrapper = await mountActiveSessions();

    await button(wrapper, 'Revoke all others')[0].trigger('click');

    expect(wrapper.text()).toContain('Revoke all other sessions? You’ll stay signed in here.');

    await confirmRevoke(wrapper);

    expect(requests()).toContain(`DELETE ${baseUrl}/users/me/sessions?excludeCurrent=true`);
  });

  it('queues a revoke a custom render starts while another is in flight, and skips a repeat', async () => {
    answer({...page, sessions: [...page.sessions, {...page.sessions[1], id: 'sess-third'}]});
    const respond = fetcher.getMockImplementation() as (url: string, init: RequestInit) => Promise<Response>;
    const waiting: (() => void)[] = [];
    // Holds each revoke until released, oldest first, and answers the list at once.
    fetcher.mockImplementation((url: string, init: RequestInit) =>
      init.method === 'DELETE'
        ? new Promise<Response>((resolve: (value: Response) => void) => {
            waiting.push((): void => resolve(response(undefined, 204)));
          })
        : respond(url, init),
    );
    const wrapper: VueWrapper = await mountActiveSessions({
      default: (state: BaseActiveSessionsRenderProps) =>
        h('div', [
          h('p', {class: 'in-flight'}, state.revokingOthers ? 'others' : (state.revokingSessionId ?? 'nothing')),
          ...state.sessions.map(({id}) =>
            h('button', {class: `revoke-${id}`, onClick: () => state.onRevoke?.(id)}, `Revoke ${id}`),
          ),
          h('button', {class: 'revoke-others', onClick: () => state.onRevokeOthers?.()}, 'Revoke all others'),
        ]),
    });
    const release = async (): Promise<void> => {
      waiting.shift()?.();
      await flushPromises();
    };
    const deletes = (): string[] => requests().filter((request: string) => request.startsWith('DELETE'));

    // The second and third clicks land before a render shows the first revoke.
    void wrapper.find('.revoke-sess-other').trigger('click');
    void wrapper.find('.revoke-sess-third').trigger('click');
    await wrapper.find('.revoke-sess-other').trigger('click');

    expect(deletes()).toEqual([`DELETE ${baseUrl}/users/me/sessions/sess-other`]);
    expect(wrapper.find('.in-flight').text()).toBe('sess-other');

    await release();
    expect(deletes()).toEqual([
      `DELETE ${baseUrl}/users/me/sessions/sess-other`,
      `DELETE ${baseUrl}/users/me/sessions/sess-third`,
    ]);
    expect(wrapper.find('.in-flight').text()).toBe('sess-third');

    await release();
    expect(wrapper.find('.in-flight').text()).toBe('nothing');
    expect(deletes()).toHaveLength(2);

    await wrapper.find('.revoke-others').trigger('click');
    await flushPromises();
    expect(deletes()).toContain(`DELETE ${baseUrl}/users/me/sessions?excludeCurrent=true`);
  });

  it('hides revoking other sessions when no session is the current one', async () => {
    answer({...page, sessions: page.sessions.map((session) => ({...session, isCurrent: false}))});
    const wrapper: VueWrapper = await mountActiveSessions();

    expect(button(wrapper, 'Revoke all others')).toHaveLength(0);
  });

  it('shows an error when the sessions fail to load', async () => {
    answer(null);
    const wrapper: VueWrapper = await mountActiveSessions();

    expect(wrapper.text()).toContain('An error occurred while loading your sessions. Please try again.');
  });

  it('shows an error when revoking a session fails', async () => {
    answer(page, 500);
    const wrapper: VueWrapper = await mountActiveSessions();

    await expand(wrapper, 1);
    await button(wrapper, 'Revoke session')[0].trigger('click');
    await confirmRevoke(wrapper);

    expect(wrapper.text()).toContain('An error occurred while revoking the session. Please try again.');
  });

  it('says so when the user has no sessions', async () => {
    answer({...page, count: 0, sessions: [], totalResults: 0});
    const wrapper: VueWrapper = await mountActiveSessions();

    expect(wrapper.text()).toContain('No active sessions.');
  });

  it('counts every session the server reports, not only the listed page', async () => {
    answer({...page, totalResults: 12});
    const wrapper: VueWrapper = await mountActiveSessions();

    expect(wrapper.text()).toContain('12 active sessions');
  });

  it('clears a load error once the sessions load', async () => {
    answer(null);
    const wrapper: VueWrapper = await mountActiveSessions();

    answer(page);
    await wrapper.setProps({limit: 5});
    await flushPromises();

    expect(wrapper.text()).not.toContain('An error occurred while loading your sessions. Please try again.');
    expect(wrapper.text()).toContain('2 active sessions');
  });

  it('shows an error, rather than success, when the server has no revoke route', async () => {
    answer(page, 404);
    const wrapper: VueWrapper = await mountActiveSessions();

    await expand(wrapper, 1);
    await button(wrapper, 'Revoke session')[0].trigger('click');
    await confirmRevoke(wrapper);

    expect(wrapper.text()).toContain('This item could not be found.');
  });

  it('shows an error when revoking every other session fails', async () => {
    answer(page, 500);
    const wrapper: VueWrapper = await mountActiveSessions();

    await button(wrapper, 'Revoke all others')[0].trigger('click');
    await confirmRevoke(wrapper);

    expect(wrapper.text()).toContain('An error occurred while revoking the session. Please try again.');
  });

  it('falls back when a session records no device, IP address or applications', async () => {
    const bare = {...page.sessions[1], lastActiveIp: undefined, participants: [], userAgent: undefined};
    answer({...page, sessions: [page.sessions[0], bare]});
    const wrapper: VueWrapper = await mountActiveSessions();

    expect(wrapper.text()).toContain('Unknown device');
    await expand(wrapper, 1);
    expect(wrapper.findAll('.thunderid-active-sessions__detail-value--ip').map((ip) => ip.text())).toContain('Unknown');
    expect(wrapper.findAll('span.thunderid-active-sessions__app').map((app) => app.text())).toEqual(['Unknown']);
  });

  it('names a mobile SDK session by the application and the device', () => {
    const mobile = {
      ...page.sessions[1],
      participants: [{appId: 'app-1', appName: 'Quickstart', firstJoinedAt: '2026-10-13T09:00:00Z', lastActiveAt: ''}],
      userAgent: 'ThunderID-Android/1.4.0 (Android 11; Redmi Note 8 Pro)',
    };
    const base = mount(BaseActiveSessions, {
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {sessions: [page.sessions[0], mobile]},
    });

    expect(base.findAll('.thunderid-active-sessions__device').map((device) => device.text())).toContain(
      'Quickstart on Redmi Note 8 Pro',
    );
  });

  it('omits the heading for an empty title and shows the loading state', () => {
    const base = mount(BaseActiveSessions, {
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {loading: true, title: ''},
    });

    expect(base.find('h3').exists()).toBe(false);
    expect(base.find('[role="status"]').exists()).toBe(true);
  });

  it('calls onRevoke with the session once the revoke is confirmed', async () => {
    const onRevoke = vi.fn();
    const base = mount(BaseActiveSessions, {
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {onRevoke, sessions: page.sessions},
    });

    await expand(base, 1);
    await base.find('.thunderid-active-sessions__revoke').trigger('click');
    await base.find('.thunderid-active-sessions__confirm-revoke').trigger('click');

    expect(onRevoke).toHaveBeenCalledWith('sess-other');
  });

  it('offers revoking a session only inside its opened details, and closes a confirmation with them', async () => {
    const base = mount(BaseActiveSessions, {
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {onRevoke: vi.fn(), sessions: page.sessions},
    });

    expect(base.find('.thunderid-active-sessions__revoke').exists()).toBe(false);
    await expand(base, 0);
    expect(base.find('.thunderid-active-sessions__revoke').exists()).toBe(false);

    await expand(base, 1);
    await base.find('.thunderid-active-sessions__revoke').trigger('click');
    expect(base.find('.thunderid-active-sessions__cancel').exists()).toBe(true);

    await expand(base, 1);
    await expand(base, 1);
    expect(base.find('.thunderid-active-sessions__cancel').exists()).toBe(false);
  });

  it('takes its font and colors from the branding theme variables, like the other components', async () => {
    injectStyles();
    const host: HTMLElement = document.createElement('div');
    // What the ThemeProvider sets from the branding the console configures.
    host.style.setProperty('--thunderid-typography-fontFamily', '"Brand Sans", serif');
    host.style.setProperty('--thunderid-color-error-main', 'rgb(190, 18, 60)');
    document.body.appendChild(host);
    const base = mount(BaseActiveSessions, {
      attachTo: host,
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {onRevoke: vi.fn(), sessions: page.sessions},
    });
    await expand(base, 1);

    for (const selector of [
      '.thunderid-active-sessions',
      '.thunderid-active-sessions__session-toggle',
      '.thunderid-active-sessions__detail-label',
      '.thunderid-active-sessions__revoke',
    ]) {
      expect(getComputedStyle(base.find(selector).element).fontFamily).toContain('Brand Sans');
    }
    // Dates and IP addresses alone are monospace, so their digits line up.
    expect(getComputedStyle(base.find('.thunderid-active-sessions__detail-value--ip').element).fontFamily).toContain(
      'monospace',
    );
    expect(getComputedStyle(base.find('.thunderid-active-sessions__revoke').element).color).toBe('rgb(190, 18, 60)');
    expect(base.find('.thunderid-active-sessions__revoke').text()).toBe('Revoke session');

    base.unmount();
    host.remove();
  });

  it('offers revoking a session and every other one without any setting', async () => {
    answer();
    const wrapper: VueWrapper = await mountActiveSessions();
    await expand(wrapper, 1);

    expect(wrapper.find('.thunderid-active-sessions__revoke').exists()).toBe(true);
    expect(wrapper.find('.thunderid-active-sessions__revoke-others').exists()).toBe(true);
  });

  it('offers no revoke action in the Base variant unless the app passes the callbacks', async () => {
    const base = mount(BaseActiveSessions, {
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {sessions: page.sessions},
    });
    await expand(base, 1);

    expect(base.find('.thunderid-active-sessions__revoke').exists()).toBe(false);
    expect(base.find('.thunderid-active-sessions__revoke-others').exists()).toBe(false);
  });

  it('hands the default scoped slot the sessions, current first, and only the actions the app allows', async () => {
    const onRevoke = vi.fn();
    const base = mount(BaseActiveSessions, {
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {onRevoke, sessions: [page.sessions[1], page.sessions[0]], totalResults: 2},
      slots: {
        default: (state: BaseActiveSessionsRenderProps) =>
          h('div', [
            h('p', {class: 'rows'}, `${state.sessions.map(({id}) => id).join(',')} of ${state.totalResults}`),
            h('p', {class: 'others'}, state.onRevokeOthers ? 'others allowed' : 'others not allowed'),
            h('button', {class: 'mine', onClick: () => state.onRevoke?.(state.sessions[1].id)}, 'Revoke other'),
          ]),
      },
    });

    expect(base.find('.rows').text()).toBe('sess-current,sess-other of 2');
    expect(base.find('.others').text()).toBe('others not allowed');
    expect(base.find('.thunderid-active-sessions__list').exists()).toBe(false);

    await base.find('.mine').trigger('click');
    expect(onRevoke).toHaveBeenCalledWith('sess-other');
  });

  it('moves focus into the confirmation and back to the button that opened it', async () => {
    const base = mount(BaseActiveSessions, {
      attachTo: document.body,
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {onRevoke: vi.fn(), sessions: page.sessions},
    });
    await expand(base, 1);
    const revoke = base.find('.thunderid-active-sessions__revoke');

    await revoke.trigger('click');
    await flushPromises();
    expect(document.activeElement).toBe(base.find('.thunderid-active-sessions__cancel').element);

    await base.find('.thunderid-active-sessions__cancel').trigger('click');
    await flushPromises();
    expect(document.activeElement).toBe(revoke.element);

    base.unmount();
  });

  it('offers revoking every other session when the current one is on another page', () => {
    const base = mount(BaseActiveSessions, {
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {onRevokeOthers: vi.fn(), sessions: [page.sessions[1]], totalResults: 2},
    });

    expect(base.find('.thunderid-active-sessions__revoke-others').exists()).toBe(true);
  });

  it('shows each application as its logo, or its initial, named by a tooltip', async () => {
    const withApps = {
      ...page.sessions[1],
      participants: [
        {
          appId: 'app-1',
          appLogoUrl: 'https://example.com/store.png',
          appName: 'Store',
          firstJoinedAt: '',
          lastActiveAt: '',
        },
        {appId: 'app-2', appName: 'quickstart', firstJoinedAt: '', lastActiveAt: ''},
      ],
    };
    const base = mount(BaseActiveSessions, {
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {sessions: [withApps]},
    });
    await expand(base, 0);

    const logo = base.find('img.thunderid-active-sessions__app-icon');
    expect(logo.attributes('src')).toBe('https://example.com/store.png');
    expect(logo.attributes('alt')).toBe('Store');
    expect(base.find('.thunderid-active-sessions__app-icon--initial').text()).toBe('Q');

    const store = base.find('[role="button"][aria-label="Store"]');
    await store.trigger('mouseenter');
    expect(new DOMWrapper(document.body).find('[role="tooltip"]').text()).toBe('Store');

    await logo.trigger('error');
    expect(base.find('img.thunderid-active-sessions__app-icon').exists()).toBe(false);
    expect(base.findAll('.thunderid-active-sessions__app-icon--initial').map((initial) => initial.text())).toEqual([
      'S',
      'Q',
    ]);
  });

  it('resolves emoji and generated logos, and shows up to two initials without one', async () => {
    const withApps = {
      ...page.sessions[1],
      participants: [
        {appId: 'app-1', appLogoUrl: 'emoji:🛒', appName: 'Store', firstJoinedAt: '', lastActiveAt: ''},
        {
          appId: 'app-2',
          appLogoUrl: 'avatar:shape=rounded,variant=anonymous_entity,content=cube,colors=0',
          appName: 'Console',
          firstJoinedAt: '',
          lastActiveAt: '',
        },
        {appId: 'app-3', appName: 'Admin Portal', firstJoinedAt: '', lastActiveAt: ''},
      ],
    };
    const base = mount(BaseActiveSessions, {
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {sessions: [withApps]},
    });
    await expand(base, 0);

    expect(base.find('.thunderid-active-sessions__app-icon--glyph').text()).toBe('🛒');
    expect(base.find('img.thunderid-active-sessions__app-icon').attributes('src')).toMatch(/^data:image\/svg\+xml/);
    expect(base.find('.thunderid-active-sessions__app-icon--initial').text()).toBe('AP');
  });

  it('shows every application in a strip with no toggle, and arrows only on the sides that overflow', async () => {
    injectStyles();
    const host: HTMLElement = document.createElement('div');
    host.style.width = '260px';
    document.body.appendChild(host);
    const withApps = {
      ...page.sessions[1],
      participants: ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'].map(
        (appName: string) => ({appId: `app-${appName}`, appName, firstJoinedAt: '', lastActiveAt: ''}),
      ),
    };
    const base = mount(BaseActiveSessions, {
      attachTo: host,
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {sessions: [withApps]},
    });
    await expand(base, 0);
    await nextTick();

    expect(base.findAll('.thunderid-active-sessions__app-icon')).toHaveLength(10);
    expect(base.text()).not.toContain('more');
    const strip = base.find('ul.thunderid-active-sessions__apps');
    expect(strip.attributes('aria-label')).toBe('Applications');
    expect(getComputedStyle(strip.element).overflowX).toBe('auto');
    expect(base.find('[aria-label="Scroll applications right"]').exists()).toBe(true);
    expect(base.find('[aria-label="Scroll applications left"]').exists()).toBe(false);

    strip.element.scrollLeft = strip.element.scrollWidth;
    await strip.trigger('scroll');

    expect(base.find('[aria-label="Scroll applications left"]').exists()).toBe(true);
    expect(base.find('[aria-label="Scroll applications right"]').exists()).toBe(false);
    base.unmount();
    host.remove();
  });

  it('offers no scroll arrows when every application fits', async () => {
    const base = mount(BaseActiveSessions, {
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {sessions: [page.sessions[0]]},
    });
    await expand(base, 0);
    await nextTick();

    expect(base.find('ul.thunderid-active-sessions__apps').exists()).toBe(true);
    expect(base.find('.thunderid-active-sessions__apps-scroll').exists()).toBe(false);
  });

  it('shows when the session signed in and was last active as a date and time', async () => {
    const base = mount(BaseActiveSessions, {
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {sessions: [page.sessions[1]]},
    });
    await expand(base, 0);
    const times = base.findAll('.thunderid-active-sessions__detail-value--datetime');

    expect(times).toHaveLength(2);
    times.forEach((time) => {
      expect(time.find('.thunderid-active-sessions__detail-date').text()).toBeTruthy();
      expect(time.find('.thunderid-active-sessions__detail-time').text()).toBeTruthy();
    });
  });

  it('renders on the server, as Nuxt does before hydrating', async () => {
    const withApps = {
      ...page.sessions[1],
      participants: [{appId: 'app-1', appName: 'Store', firstJoinedAt: '', lastActiveAt: ''}],
    };
    const app = createSSRApp({render: () => h(BaseActiveSessions, {sessions: [withApps]})});
    app.provide(I18N_KEY as symbol, i18nContext);

    const html: string = await renderToString(app);

    expect(html).toContain('Firefox on Android');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('Last active');
  });

  it('shows only the device of each session until its row is opened, one session at a time', async () => {
    const base = mount(BaseActiveSessions, {
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {sessions: page.sessions},
    });
    const toggles = () => base.findAll('.thunderid-active-sessions__session-toggle');

    expect(toggles().map((toggle) => toggle.attributes('aria-expanded'))).toEqual(['false', 'false']);
    expect(base.find('.thunderid-active-sessions__details').exists()).toBe(false);

    await expand(base, 1);
    expect(toggles().map((toggle) => toggle.attributes('aria-expanded'))).toEqual(['false', 'true']);
    expect(base.find(`#${toggles()[1].attributes('aria-controls')}`).exists()).toBe(true);
    expect(base.find('[aria-label="app-2"]').exists()).toBe(true);

    await expand(base, 0);
    expect(toggles().map((toggle) => toggle.attributes('aria-expanded'))).toEqual(['true', 'false']);
    expect(base.findAll('.thunderid-active-sessions__details')).toHaveLength(1);
    expect(base.find('[aria-label="app-2"]').exists()).toBe(false);

    await expand(base, 0);
    expect(base.find('.thunderid-active-sessions__details').exists()).toBe(false);
  });

  it('shows no summary for a lone session that is not this device', () => {
    const base = mount(BaseActiveSessions, {
      global: {provide: {[I18N_KEY as symbol]: i18nContext}},
      props: {sessions: [page.sessions[1]]},
    });

    expect(base.find('.thunderid-active-sessions__summary').exists()).toBe(false);
    expect(base.find('.thunderid-active-sessions__revoke-others').exists()).toBe(false);
  });
});
