// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use client';

import type {Passkey} from '@thunderid/browser';
import {Passkeys} from '@thunderid/nextjs';
import {bool, fromReact, isLive, jsx, omit, str} from './helpers';
import Narrow from './Narrow';
import {SamplePasskeys} from './PasskeyStoryWidgets';
import type {Action, Args, ComponentDef, PropControl} from './types';

const SOURCE: PropControl = {
  control: ['base', 'live', 'custom'],
  description:
    "base renders the Base component from @thunderid/react with sample passkeys; live lists, adds and removes the signed-in user's passkeys through server actions; custom draws the sample passkeys with MUI through the children render function.",
  name: 'source',
  type: "'base' | 'live' | 'custom' (playground only)",
};

export const PASSKEYS_STORY: ComponentDef = {
  code: (args: Args) => {
    if (str(args, 'source') === 'custom') {
      return {
        imports: ['Passkeys'],
        jsx: `<Passkeys>
  {({adding, error, getDisplayName, naming, onAdd, onRemove, onSave, passkeys, supported}) => (
    <Stack spacing={1}>
      {error && <Alert severity="error">{error}</Alert>}
      {naming && onSave ? (
        <form onSubmit={(event) => { event.preventDefault(); onSave(String(new FormData(event.currentTarget).get('name') ?? '')); }}>
          <TextField name="name" label="Passkey name" size="small" />
          <Button type="submit">Save</Button>
        </form>
      ) : (
        onAdd && (
          <Button disabled={!supported || adding} onClick={onAdd}>
            {adding ? 'Waiting for your device...' : 'Add a passkey'}
          </Button>
        )
      )}
      <List dense>
        {passkeys.map((passkey) => (
          <ListItem
            key={passkey.id}
            secondaryAction={
              onRemove && (
                <Button color="error" onClick={() => window.confirm('Remove this passkey?') && onRemove(passkey.id)}>
                  Remove
                </Button>
              )
            }
          >
            <ListItemText primary={getDisplayName(passkey)} />
          </ListItem>
        ))}
      </List>
    </Stack>
  )}
</Passkeys>`,
        otherImports: ["import {Alert, Button, List, ListItem, ListItemText, Stack, TextField} from '@mui/material';"],
      };
    }

    // `jsx` drops false props, but `cardLayout` defaults to true, so a false one is written out explicitly.
    const cardLayout: string[] = bool(args, 'cardLayout') ? [] : ['cardLayout={false}'];

    return isLive(args)
      ? {
          imports: ['Passkeys'],
          jsx: jsx('Passkeys', omit(args, 'source', 'empty', 'supported'), {extra: cardLayout}),
        }
      : fromReact({
          imports: ['BasePasskeys'],
          jsx: jsx('BasePasskeys', omit(args, 'source', 'empty', 'supported'), {
            extra: [
              ...cardLayout,
              'passkeys={passkeys}',
              'adding={adding}',
              'naming={naming}',
              ...(bool(args, 'supported') ? [] : ['supported={false}']),
              'onAdd={create}',
              'onSave={save}',
              'onRemove={remove}',
            ],
          }),
        });
  },
  controls: [
    SOURCE,
    {control: 'bool', description: 'Wraps the passkeys in a bordered card.', name: 'cardLayout', type: 'boolean'},
    {
      control: 'bool',
      description: 'Shows the empty list (base only).',
      name: 'empty',
      type: 'boolean (playground only)',
    },
    {
      control: 'bool',
      description: 'Whether this browser can create passkeys. Turn off for the unsupported-browser state (base only).',
      name: 'supported',
      type: 'boolean',
    },
    {control: 'text', description: 'Heading. Pass an empty string for the default.', name: 'title', type: 'string'},
  ],
  defaults: {cardLayout: true, empty: false, source: 'base', supported: true, title: ''},
  group: 'User',
  id: 'passkeys',
  live: true,
  name: 'Passkeys',
  render: (args: Args, action: Action) => (
    <Narrow width={760}>
      {isLive(args) ? (
        <Passkeys
          cardLayout={bool(args, 'cardLayout')}
          title={str(args, 'title') || undefined}
          onAdd={(passkey: Passkey): void => action('onAdd', passkey.name ?? passkey.id)}
          onRemove={(passkeyId: string): void => action('onRemove', passkeyId)}
        />
      ) : (
        <SamplePasskeys args={args} action={action} />
      )}
    </Narrow>
  ),
  stories: [
    {args: {}, id: 'base', name: 'Sample passkeys'},
    {args: {empty: true}, id: 'empty', name: 'No passkeys'},
    {args: {supported: false}, id: 'unsupported', name: 'Unsupported browser'},
    {args: {source: 'custom'}, id: 'custom', name: 'Custom rendering'},
    {args: {source: 'live'}, id: 'live', name: 'Signed-in user'},
  ],
};
