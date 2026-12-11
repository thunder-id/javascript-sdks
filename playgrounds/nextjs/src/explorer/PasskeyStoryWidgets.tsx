// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use client';

import MuiAlert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type {Passkey} from '@thunderid/browser';
import {BasePasskeys, type BasePasskeysRenderProps} from '@thunderid/react';
import {FormEvent, ReactElement, useEffect, useRef, useState} from 'react';
import {Mui} from './CustomRenderParts';
import {bool, str} from './helpers';
import type {Action, Args} from './types';

/** How long the sample device takes to create a passkey. */
const CREATE_DELAY_MS = 1200;

const SAMPLE_PASSKEYS: Passkey[] = [
  {id: 'pk_macbook', name: 'MacBook Touch ID'},
  {id: 'pk_pixel', name: 'Pixel 8'},
  {id: 'pk_security_key'},
];

/**
 * A custom render drawn with MUI: the passkeys, an add button, a name field once the device has created
 * one, and a remove button that asks for confirmation inline, since `onRemove` does not confirm by itself.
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
        {naming && onSave ? (
          <Stack component="form" direction="row" spacing={1} sx={{alignItems: 'center'}} onSubmit={save}>
            <TextField
              disabled={saving}
              label="Passkey name"
              size="small"
              slotProps={{htmlInput: {maxLength: nameMaxLength}}}
              value={name}
              onChange={(event): void => setName(event.target.value)}
            />
            <Button disabled={saving} type="submit" variant="contained">
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </Stack>
        ) : (
          onAdd && (
            <Button
              disabled={!supported || adding}
              startIcon={adding ? <CircularProgress size={16} /> : undefined}
              sx={{alignSelf: 'flex-end'}}
              variant="outlined"
              onClick={onAdd}
            >
              {adding ? 'Waiting for your device...' : 'Add a passkey'}
            </Button>
          )
        )}
        {passkeys.length === 0 ? (
          <Typography color="text.secondary" variant="body2">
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
      </Stack>
    </Mui>
  );
};

/**
 * The Base card with sample passkeys. Adding simulates the device creating a passkey, then asks for its
 * name; saving and removing change the list locally.
 */
export const SamplePasskeys = ({args, action}: {action: Action; args: Args}): ReactElement => {
  const [passkeys, setPasskeys] = useState<Passkey[]>(SAMPLE_PASSKEYS);
  const [adding, setAdding] = useState<boolean>(false);
  const [naming, setNaming] = useState<boolean>(false);
  const [success, setSuccess] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => (): void => clearTimeout(timer.current), []);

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
        const passkey: Passkey = {id: `pk_${Date.now()}`, ...(trimmed ? {name: trimmed} : {})};

        setPasskeys((current: Passkey[]) => [...current, passkey]);
        setNaming(false);
        setSuccess(`Added ${trimmed || 'a passkey'}.`);
      }}
    >
      {str(args, 'source') === 'custom'
        ? (props: BasePasskeysRenderProps): ReactElement => <MuiPasskeys {...props} />
        : undefined}
    </BasePasskeys>
  );
};
