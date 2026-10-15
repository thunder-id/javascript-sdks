// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import type {ManagedSession} from '@thunderid/browser';
import type {BaseActiveSessionsRenderProps} from '@thunderid/vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import {defineComponent, h, ref, type Component, type PropType, type Ref, type VNode} from 'vue';
import {prime} from './ManagementAreaWidgets';
import {tag} from './storyCode';
import type {Action, Args, ArgValue, ComponentDef, PropControl, Snippet} from './storyTypes';
import {narrow} from './storyWidgets';
import {ActiveSessions, BaseActiveSessions} from '#components';

const str = (args: Args, key: string): string => String(args[key] ?? '');
const bool = (args: Args, key: string): boolean => args[key] === true;
const omit = (args: Args, ...keys: string[]): Args =>
  Object.fromEntries(Object.entries(args).filter(([key]: [string, ArgValue]) => !keys.includes(key)));

const minutesAgo = (minutes: number): string => new Date(Date.now() - minutes * 60_000).toISOString();

/** Sample sessions for the Base stories. Nothing here reaches a server. */
const SAMPLE_SESSIONS: ManagedSession[] = [
  {
    authenticatedAt: minutesAgo(45),
    createdAt: minutesAgo(45),
    id: 'sess_current',
    isCurrent: true,
    lastActiveAt: minutesAgo(2),
    lastActiveIp: '203.0.113.24',
    participants: [
      {appId: 'app_portal', appName: 'Acme Portal', firstJoinedAt: minutesAgo(45), lastActiveAt: minutesAgo(2)},
      {appId: 'app_docs', appName: 'Acme Docs', firstJoinedAt: minutesAgo(30), lastActiveAt: minutesAgo(10)},
    ],
    subjectId: 'user_1',
    type: 'SSO',
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
  },
  {
    authenticatedAt: minutesAgo(60 * 26),
    createdAt: minutesAgo(60 * 26),
    id: 'sess_phone',
    lastActiveAt: minutesAgo(60 * 3),
    lastActiveIp: '198.51.100.7',
    participants: [
      {appId: 'app_mobile', appName: 'Acme Mobile', firstJoinedAt: minutesAgo(60 * 26), lastActiveAt: minutesAgo(180)},
    ],
    subjectId: 'user_1',
    type: 'SSO',
    userAgent: 'ThunderID-Android/1.4.0 (Android 14; Google Pixel 8)',
  },
  {
    authenticatedAt: minutesAgo(60 * 24 * 6),
    createdAt: minutesAgo(60 * 24 * 6),
    id: 'sess_laptop',
    lastActiveAt: minutesAgo(60 * 24 * 2),
    participants: [],
    subjectId: 'user_1',
    type: 'DIRECT',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:131.0) Gecko/20100101 Firefox/131.0',
  },
];

const confirmThen = (message: string, action: (() => void) | undefined): void => {
  if (window.confirm(message)) action?.();
};

const applications = (session: ManagedSession): string =>
  session.participants.map(({appId, appName}) => appName ?? appId).join(', ') || 'Unknown';

/**
 * The default scoped slot drawn with PrimeVue: the sessions in a PrimeVue DataTable, with PrimeVue buttons that ask
 * before revoking a session or every other one.
 */
const primeActiveSessions = (state: BaseActiveSessionsRenderProps): VNode =>
  prime(
    h('div', {class: 'pg-prime-stack'}, [
      state.onRevokeOthers
        ? h(Button, {
            label: 'Revoke all others',
            onClick: (): void => confirmThen('Revoke every other session?', state.onRevokeOthers),
            severity: 'danger',
            size: 'small',
            variant: 'outlined',
          })
        : null,
      h(
        DataTable,
        {dataKey: 'id', loading: state.loading, size: 'small', value: state.sessions},
        {
          default: () => [
            h(Column, {header: 'Applications'}, {body: ({data}: {data: ManagedSession}) => applications(data)}),
            h(
              Column,
              {header: 'IP address'},
              {body: ({data}: {data: ManagedSession}) => data.lastActiveIp ?? data.creationIp ?? 'Unknown'},
            ),
            h(
              Column,
              {header: 'Last active'},
              {body: ({data}: {data: ManagedSession}) => new Date(data.lastActiveAt).toLocaleString()},
            ),
            h(Column, null, {
              body: ({data}: {data: ManagedSession}) => {
                if (data.isCurrent) return 'This device';

                return state.onRevoke
                  ? h(Button, {
                      label: 'Revoke',
                      loading: state.revokingSessionId === data.id,
                      onClick: (): void => confirmThen('Revoke this session?', () => state.onRevoke?.(data.id)),
                      severity: 'danger',
                      size: 'small',
                      text: true,
                    })
                  : null;
              },
            }),
          ],
        },
      ),
    ]),
  );

/** The Base list with the sample sessions, revoked locally. */
const SampleActiveSessions: Component = defineComponent({
  name: 'SampleActiveSessions',
  props: {
    action: {required: true, type: Function as PropType<Action>},
    cardLayout: {default: true, type: Boolean},
    custom: {default: false, type: Boolean},
    empty: {default: false, type: Boolean},
    title: {default: undefined, type: String},
  },
  setup(props: {action: Action; cardLayout: boolean; custom: boolean; empty: boolean; title?: string}): () => VNode {
    const sessions: Ref<ManagedSession[]> = ref(SAMPLE_SESSIONS);

    return (): VNode =>
      h(
        BaseActiveSessions,
        {
          cardLayout: props.cardLayout,
          onRevoke: (sessionId: string): void => {
            props.action('revoke', `"${sessionId}"`);
            sessions.value = sessions.value.filter(({id}: ManagedSession) => id !== sessionId);
          },
          onRevokeOthers: (): void => {
            props.action('revoke-others');
            sessions.value = sessions.value.filter(({isCurrent}: ManagedSession) => isCurrent);
          },
          sessions: props.empty ? [] : sessions.value,
          title: props.title,
        },
        props.custom ? {default: primeActiveSessions} : undefined,
      );
  },
});

const SOURCE: PropControl = {
  control: ['base', 'live', 'custom'],
  description:
    'base renders BaseActiveSessions with sample sessions; live lists and revokes through /api/auth/user/sessions; custom renders the sample sessions through the default scoped slot, drawn with PrimeVue.',
  name: 'source',
  type: "'base' | 'live' | 'custom' (playground only)",
};

export const SESSION_COMPONENTS: ComponentDef[] = [
  {
    code: (args: Args): Snippet => {
      if (str(args, 'source') === 'custom') {
        return {
          imports: [],
          otherImports: [
            "import Button from 'primevue/button';",
            "import Column from 'primevue/column';",
            "import DataTable from 'primevue/datatable';",
          ],
          script: [
            'const confirmThen = (message: string, action: () => void): void => {',
            '  if (window.confirm(message)) action();',
            '};',
          ],
          template: `<ActiveSessions>
  <template #default="{sessions, loading, onRevoke, onRevokeOthers}">
    <Button
      v-if="onRevokeOthers"
      label="Revoke all others"
      severity="danger"
      @click="confirmThen('Revoke every other session?', onRevokeOthers)"
    />
    <DataTable :value="sessions" :loading="loading" data-key="id" size="small">
      <Column header="IP address">
        <template #body="{data}">{{ data.lastActiveIp ?? data.creationIp }}</template>
      </Column>
      <Column header="Last active">
        <template #body="{data}">{{ new Date(data.lastActiveAt).toLocaleString() }}</template>
      </Column>
      <Column>
        <template #body="{data}">
          <span v-if="data.isCurrent">This device</span>
          <Button
            v-else-if="onRevoke"
            label="Revoke"
            text
            @click="confirmThen('Revoke this session?', () => onRevoke(data.id))"
          />
        </template>
      </Column>
    </DataTable>
  </template>
</ActiveSessions>`,
        };
      }

      return str(args, 'source') === 'live'
        ? {imports: [], template: tag('ActiveSessions', omit(args, 'source', 'empty'))}
        : {
            imports: ['ManagedSession'],
            script: [
              'const sessions = ref<ManagedSession[]>([]);',
              'const handleRevoke = (sessionId: string): void => {};',
              'const handleRevokeOthers = (): void => {};',
            ],
            template: tag('BaseActiveSessions', omit(args, 'source', 'empty'), {
              extra: [':sessions="sessions"', '@revoke="handleRevoke"', '@revoke-others="handleRevokeOthers"'],
            }),
          };
    },
    controls: [
      SOURCE,
      {control: 'bool', description: 'Wraps the list in a bordered card.', name: 'cardLayout', type: 'boolean'},
      {
        control: 'bool',
        description: 'Base only: shows the empty list.',
        name: 'empty',
        type: 'boolean (playground only)',
      },
      {control: 'text', description: 'Heading. Leave empty for the default.', name: 'title', type: 'string'},
    ],
    defaults: {cardLayout: true, empty: false, source: 'base', title: ''},
    group: 'User',
    id: 'activesessions',
    live: true,
    name: 'ActiveSessions',
    render: (args: Args, action: Action): VNode =>
      narrow(
        760,
        str(args, 'source') === 'live'
          ? h(ActiveSessions, {
              cardLayout: bool(args, 'cardLayout'),
              title: str(args, 'title') || undefined,
            })
          : h(SampleActiveSessions, {
              action,
              cardLayout: bool(args, 'cardLayout'),
              custom: str(args, 'source') === 'custom',
              empty: bool(args, 'empty'),
              key: str(args, 'source'),
              title: str(args, 'title') || undefined,
            }),
      ),
    stories: [
      {args: {}, id: 'base', name: 'Sample sessions'},
      {args: {empty: true}, id: 'empty', name: 'No sessions'},
      {args: {source: 'custom'}, id: 'custom', name: 'Custom rendering'},
      {args: {source: 'live'}, id: 'live', name: 'Signed-in user'},
    ],
  },
];
