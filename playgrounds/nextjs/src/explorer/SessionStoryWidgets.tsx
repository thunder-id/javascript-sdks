// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use client';

import MuiAlert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import {
  BaseActiveSessions,
  type BaseActiveSessionsRenderProps,
  type ManagedSession,
  getSessionDeviceName,
  useTranslation,
} from '@thunderid/react';
import {ReactElement, useState} from 'react';
import {Mui} from './CustomRenderParts';
import {bool, str} from './helpers';
import type {Action, Args} from './types';

const minutesAgo = (minutes: number): string => new Date(Date.now() - minutes * 60_000).toISOString();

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

/**
 * A custom render drawn with MUI: a list of sessions, each signed out after its own confirmation.
 */
const MuiActiveSessions = ({
  error,
  onRevoke,
  onRevokeOthers,
  sessions,
}: BaseActiveSessionsRenderProps): ReactElement => {
  const {t} = useTranslation();
  // The session awaiting confirmation, or `others` for revoking every other one.
  const [confirming, setConfirming] = useState<string | null>(null);

  const confirm = (message: string, onConfirm: () => void): ReactElement => (
    <Stack direction="row" spacing={1} sx={{alignItems: 'center'}}>
      <Typography variant="body2">{message}</Typography>
      <Button onClick={(): void => setConfirming(null)}>Cancel</Button>
      <Button
        color="error"
        variant="contained"
        onClick={(): void => {
          setConfirming(null);
          onConfirm();
        }}
      >
        Revoke
      </Button>
    </Stack>
  );

  return (
    <Mui>
      <Stack spacing={1}>
        {error && <MuiAlert severity="error">{error}</MuiAlert>}
        {onRevokeOthers &&
          (confirming === 'others' ? (
            confirm('Revoke every other session?', onRevokeOthers)
          ) : (
            <Button color="error" sx={{alignSelf: 'flex-end'}} onClick={(): void => setConfirming('others')}>
              Revoke all others
            </Button>
          ))}
        <List dense>
          {sessions.map((session: ManagedSession) => (
            <ListItem
              key={session.id}
              secondaryAction={
                onRevoke && !session.isCurrent && confirming !== session.id ? (
                  <Button color="error" onClick={(): void => setConfirming(session.id)}>
                    Revoke
                  </Button>
                ) : undefined
              }
            >
              {confirming === session.id && onRevoke ? (
                confirm(`Revoke ${getSessionDeviceName(session, t)}?`, (): void => onRevoke(session.id))
              ) : (
                <ListItemText
                  primary={`${getSessionDeviceName(session, t)}${session.isCurrent ? ' (this device)' : ''}`}
                  secondary={session.lastActiveIp ?? session.creationIp}
                />
              )}
            </ListItem>
          ))}
        </List>
      </Stack>
    </Mui>
  );
};

/**
 * The Base list with sample sessions, revoked locally.
 */
export const SampleActiveSessions = ({args, action}: {action: Action; args: Args}): ReactElement => {
  const [sessions, setSessions] = useState<ManagedSession[]>(SAMPLE_SESSIONS);

  return (
    <BaseActiveSessions
      cardLayout={bool(args, 'cardLayout')}
      sessions={bool(args, 'empty') ? [] : sessions}
      title={str(args, 'title') || undefined}
      onRevoke={(sessionId: string): void => {
        action('onRevoke', sessionId);
        setSessions((current: ManagedSession[]) => current.filter(({id}: ManagedSession) => id !== sessionId));
      }}
      onRevokeOthers={(): void => {
        action('onRevokeOthers');
        setSessions((current: ManagedSession[]) => current.filter(({isCurrent}: ManagedSession) => isCurrent));
      }}
    >
      {str(args, 'source') === 'custom'
        ? (props: BaseActiveSessionsRenderProps): ReactElement => <MuiActiveSessions {...props} />
        : undefined}
    </BaseActiveSessions>
  );
};
