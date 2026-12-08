// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use client';

import {ActiveSessions} from '@thunderid/nextjs';
import {bool, fromReact, isLive, jsx, omit, str} from './helpers';
import Narrow from './Narrow';
import {SampleActiveSessions} from './SessionStoryWidgets';
import type {Action, Args, ComponentDef, PropControl} from './types';

const SOURCE: PropControl = {
  control: ['base', 'live', 'custom'],
  description:
    "base renders the Base component from @thunderid/react with sample sessions; live lists the signed-in user's sessions through server actions; custom draws the sample sessions with MUI through the children render function.",
  name: 'source',
  type: "'base' | 'live' | 'custom' (playground only)",
};

export const ACTIVE_SESSIONS_STORY: ComponentDef = {
  code: (args: Args) => {
    if (str(args, 'source') === 'custom') {
      return {
        imports: ['ActiveSessions'],
        jsx: `<ActiveSessions>
  {({error, onRevoke, onRevokeOthers, sessions}) => (
    <List dense>
      {error && <Alert severity="error">{error}</Alert>}
      {onRevokeOthers && (
        <Button color="error" onClick={() => window.confirm('Revoke every other session?') && onRevokeOthers()}>
          Revoke all others
        </Button>
      )}
      {sessions.map((session) => (
        <ListItem
          key={session.id}
          secondaryAction={
            onRevoke && !session.isCurrent && (
              <Button color="error" onClick={() => window.confirm('Revoke this session?') && onRevoke(session.id)}>
                Revoke
              </Button>
            )
          }
        >
          <ListItemText
            primary={session.participants.map((app) => app.appName).join(', ')}
            secondary={session.isCurrent ? 'This device' : session.lastActiveIp}
          />
        </ListItem>
      ))}
    </List>
  )}
</ActiveSessions>`,
        otherImports: ["import {Alert, Button, List, ListItem, ListItemText} from '@mui/material';"],
      };
    }

    return isLive(args)
      ? {
          imports: ['ActiveSessions'],
          jsx: jsx('ActiveSessions', omit(args, 'source', 'empty')),
        }
      : fromReact({
          imports: ['BaseActiveSessions'],
          jsx: jsx('BaseActiveSessions', omit(args, 'source', 'empty'), {
            extra: ['sessions={sessions}', 'onRevoke={revoke}', 'onRevokeOthers={revokeOthers}'],
          }),
        });
  },
  controls: [
    SOURCE,
    {control: 'bool', description: 'Wraps the list in a bordered card.', name: 'cardLayout', type: 'boolean'},
    {
      control: 'bool',
      description: 'Shows the empty list (base only).',
      name: 'empty',
      type: 'boolean (playground only)',
    },
    {control: 'text', description: 'Heading. Pass an empty string for the default.', name: 'title', type: 'string'},
  ],
  defaults: {cardLayout: true, empty: false, source: 'base', title: ''},
  group: 'User',
  id: 'activesessions',
  live: true,
  name: 'ActiveSessions',
  render: (args: Args, action: Action) => (
    <Narrow width={760}>
      {isLive(args) ? (
        <ActiveSessions cardLayout={bool(args, 'cardLayout')} title={str(args, 'title') || undefined} />
      ) : (
        <SampleActiveSessions args={args} action={action} />
      )}
    </Narrow>
  ),
  stories: [
    {args: {}, id: 'base', name: 'Sample sessions'},
    {args: {empty: true}, id: 'empty', name: 'No sessions'},
    {args: {source: 'custom'}, id: 'custom', name: 'Custom rendering'},
    {args: {source: 'live'}, id: 'live', name: 'Signed-in user'},
  ],
};
