// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {Passkeys, type Passkey} from '@thunderid/react';
import {SamplePasskeys} from './PasskeyStoryWidgets';
import {bool, jsx, omit, str} from './storyHelpers';
import {Narrow} from './StoryWidgets';
import type {Action, Args, ComponentDef, PropControl} from './types';

const SOURCE: PropControl = {
  control: ['base', 'live', 'custom'],
  description:
    "base renders the Base component with sample passkeys; live lists the signed-in user's passkeys; custom draws the sample passkeys with MUI through the children render function.",
  name: 'source',
  type: "'base' | 'live' | 'custom' (playground only)",
};

export const PASSKEYS_STORY: ComponentDef = {
  code: (args: Args) => {
    if (str(args, 'source') === 'custom') {
      return {
        imports: ['Passkeys'],
        jsx: `<Passkeys>
  {({error, getDisplayName, nameMaxLength, naming, onAdd, onRemove, onSave, passkeys, success}) => (
    <Stack spacing={1}>
      {error && <Alert severity="error">{error}</Alert>}
      {success && <Alert severity="success">{success}</Alert>}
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
      {naming ? (
        <form onSubmit={(event) => { event.preventDefault(); onSave?.(String(new FormData(event.currentTarget).get('name') ?? '')); }}>
          <TextField name="name" label="Passkey name" slotProps={{htmlInput: {maxLength: nameMaxLength}}} />
          <Button type="submit">Save</Button>
        </form>
      ) : (
        onAdd && <Button onClick={onAdd}>Add a passkey</Button>
      )}
    </Stack>
  )}
</Passkeys>`,
        otherImports: ["import {Alert, Button, List, ListItem, ListItemText, Stack, TextField} from '@mui/material';"],
      };
    }

    // `jsx` drops false props, but `cardLayout` defaults to true, so a false one is written out explicitly.
    const cardLayout: string[] = bool(args, 'cardLayout') ? [] : ['cardLayout={false}'];

    return str(args, 'source') === 'live'
      ? {
          imports: ['Passkeys'],
          jsx: jsx('Passkeys', omit(args, 'source', 'empty', 'supported'), {extra: cardLayout}),
        }
      : {
          imports: ['BasePasskeys'],
          jsx: jsx('BasePasskeys', omit(args, 'source', 'empty', 'supported'), {
            extra: [
              ...cardLayout,
              'passkeys={passkeys}',
              ...(bool(args, 'supported') ? [] : ['supported={false}']),
              'adding={adding}',
              'naming={naming}',
              'success={success}',
              'onAdd={create}',
              'onSave={save}',
              'onRemove={remove}',
            ],
          }),
        };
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
    {
      control: 'bool',
      description: 'Whether this browser can create passkeys. Turn off to see the unsupported state (base only).',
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
      {str(args, 'source') === 'live' ? (
        <Passkeys
          cardLayout={bool(args, 'cardLayout')}
          title={str(args, 'title') || undefined}
          onAdd={(passkey: Passkey): void => action('onAdd', JSON.stringify(passkey))}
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
