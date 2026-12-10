// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import MuiAlert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import {BasePasskeys, type BasePasskeysRenderProps, type Passkey} from '@thunderid/react';
import {FormEvent, ReactElement, useEffect, useRef, useState} from 'react';
import {Mui} from './CustomRenderWidgets';
import {bool, str} from './storyHelpers';
import type {Action, Args} from './types';

/**
 * How long the sample device takes to create a passkey.
 */
const CREATE_DELAY_MS = 1200;

const SAMPLE_PASSKEYS: Passkey[] = [
  {id: 'cGFzc2tleS1tYWNib29r', name: 'MacBook Touch ID'},
  {id: 'cGFzc2tleS1waG9uZQ', name: 'Pixel 8'},
  // No name, so it shows through `getDisplayName`.
  {id: 'cGFzc2tleS15dWJpa2V5'},
];

/**
 * A custom render drawn with MUI: a list of passkeys, each removed after its own confirmation, and an add
 * button that turns into a name field once the device has created the passkey.
 */
const MuiPasskeys = ({
  adding,
  error,
  getDisplayName,
  nameMaxLength,
  naming,
  onAdd,
  onRemove,
  onSave,
  passkeys,
  removingPasskeyId,
  saving,
  success,
  supported,
}: BasePasskeysRenderProps): ReactElement => {
  // The passkey awaiting confirmation. The render prop's onRemove does not confirm by itself.
  const [confirming, setConfirming] = useState<string | null>(null);
  const [name, setName] = useState<string>('');

  const save = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    onSave?.(name);
    setName('');
  };

  return (
    <Mui>
      <Stack spacing={1}>
        {error && <MuiAlert severity="error">{error}</MuiAlert>}
        {success && <MuiAlert severity="success">{success}</MuiAlert>}
        {!supported && <MuiAlert severity="info">This browser cannot create passkeys.</MuiAlert>}
        {passkeys.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            No passkeys yet.
          </Typography>
        ) : (
          <List dense>
            {passkeys.map((passkey: Passkey) => (
              <ListItem
                key={passkey.id}
                secondaryAction={
                  onRemove && confirming !== passkey.id ? (
                    <Button
                      color="error"
                      disabled={removingPasskeyId === passkey.id}
                      onClick={(): void => setConfirming(passkey.id)}
                    >
                      Remove
                    </Button>
                  ) : undefined
                }
              >
                {confirming === passkey.id && onRemove ? (
                  <Stack direction="row" spacing={1} sx={{alignItems: 'center'}}>
                    <Typography variant="body2">{`Remove ${getDisplayName(passkey)}?`}</Typography>
                    <Button onClick={(): void => setConfirming(null)}>Cancel</Button>
                    <Button
                      color="error"
                      variant="contained"
                      onClick={(): void => {
                        setConfirming(null);
                        onRemove(passkey.id);
                      }}
                    >
                      Remove
                    </Button>
                  </Stack>
                ) : (
                  <ListItemText primary={getDisplayName(passkey)} secondary={passkey.name ? undefined : 'No name'} />
                )}
              </ListItem>
            ))}
          </List>
        )}
        {naming || saving ? (
          <Stack component="form" direction="row" spacing={1} sx={{alignItems: 'center'}} onSubmit={save}>
            <TextField
              size="small"
              label="Passkey name"
              placeholder="Optional"
              sx={{flex: 1}}
              value={name}
              disabled={saving}
              slotProps={{htmlInput: {maxLength: nameMaxLength}}}
              onChange={(event): void => setName(event.target.value)}
            />
            <Button type="submit" variant="contained" disabled={saving}>
              Save
            </Button>
          </Stack>
        ) : (
          onAdd && (
            <Button variant="outlined" sx={{alignSelf: 'flex-start'}} disabled={adding} onClick={onAdd}>
              {adding ? 'Waiting for your device…' : 'Add a passkey'}
            </Button>
          )
        )}
      </Stack>
    </Mui>
  );
};

/**
 * The Base list with sample passkeys, added and removed locally. Adding simulates the device creating a
 * passkey before asking for its name.
 */
export const SamplePasskeys = ({args, action}: {action: Action; args: Args}): ReactElement => {
  const [passkeys, setPasskeys] = useState<Passkey[]>(SAMPLE_PASSKEYS);
  const [adding, setAdding] = useState<boolean>(false);
  const [naming, setNaming] = useState<boolean>(false);
  const [success, setSuccess] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => (): void => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return (
    <BasePasskeys
      adding={adding}
      cardLayout={bool(args, 'cardLayout')}
      naming={naming}
      passkeys={bool(args, 'empty') ? [] : passkeys}
      success={success}
      supported={bool(args, 'supported')}
      title={str(args, 'title') || undefined}
      onAdd={(): void => {
        action('onAdd');
        setSuccess(null);
        setAdding(true);
        timer.current = setTimeout(() => {
          setAdding(false);
          setNaming(true);
        }, CREATE_DELAY_MS);
      }}
      onRemove={(passkeyId: string): void => {
        action('onRemove', passkeyId);
        setPasskeys((current: Passkey[]) => current.filter(({id}: Passkey) => id !== passkeyId));
        setSuccess('Passkey removed.');
      }}
      onSave={(name: string): void => {
        action('onSave', name);
        const trimmed: string = name.trim();
        const passkey: Passkey = {id: `cGFzc2tleS0${Date.now().toString(36)}`, ...(trimmed ? {name: trimmed} : {})};

        setPasskeys((current: Passkey[]) => [...current, passkey]);
        setNaming(false);
        setSuccess('Passkey added.');
      }}
    >
      {str(args, 'source') === 'custom'
        ? (props: BasePasskeysRenderProps): ReactElement => <MuiPasskeys {...props} />
        : undefined}
    </BasePasskeys>
  );
};
