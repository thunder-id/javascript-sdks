// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use client';

import {
  Passkey,
  PasskeyListResponse,
  PasskeyRegistrationCredential,
  PasskeyRegistrationStartResponse,
  UserQueryKeys,
  resolvePasskeyErrorKey,
} from '@thunderid/node';
import {
  BasePasskeys,
  PasskeysProps as ReactPasskeysProps,
  ResourceMutationResult,
  ResourceQueryResult,
  handlePasskeyRegistration,
  isWebAuthnSupported,
  signalUnknownPasskey,
  useResourceMutation,
  useResourceQuery,
  useTranslation,
} from '@thunderid/react';
import {FC, ReactElement, useEffect, useMemo, useState} from 'react';
import deleteMePasskeyAction from '../../../../server/actions/account/deleteMePasskeyAction';
import finishMePasskeyRegistrationAction from '../../../../server/actions/account/finishMePasskeyRegistrationAction';
import getMePasskeysAction from '../../../../server/actions/account/getMePasskeysAction';
import startMePasskeyRegistrationAction from '../../../../server/actions/account/startMePasskeyRegistrationAction';
import useThunderID from '../../../contexts/ThunderID/useThunderID';
import loadMeFromAction from '../../../loadMeFromAction';

const PASSKEYS_QUERY_KEY: readonly string[] = [UserQueryKeys.MY_PASSKEYS];

/**
 * How long a success message, or an error from adding or removing a passkey, stays before it clears.
 */
const MESSAGE_TIMEOUT_MS = 5000;

/**
 * Props for the Passkeys component. Mirrors `@thunderid/react`'s `PasskeysProps`, so a consumer moving between the
 * React and Next.js SDKs calls it the same way.
 */
export type PasskeysProps = ReactPasskeysProps;

/**
 * A passkey the device created that has not been saved yet.
 */
interface PendingPasskey {
  credential: PasskeyRegistrationCredential;
  sessionToken: string;
}

/**
 * Passkeys lets the signed-in user see, add and remove their own passkeys.
 *
 * This is the Next.js-specific implementation: it uses `BasePasskeys` from `@thunderid/react` for rendering, and
 * runs the WebAuthn ceremony in the browser, but lists, starts, saves and removes passkeys through server actions
 * that use the signed-in user's server-held session, so the access token never reaches the browser.
 *
 * @example
 * ```tsx
 * <Passkeys onAdd={(passkey) => toast(`Added ${passkey.name ?? 'a passkey'}`)} />
 * ```
 */
const Passkeys: FC<PasskeysProps> = ({
  onAdd = undefined,
  onRemove = undefined,
  preferences = undefined,
  relyingPartyId = undefined,
  ...rest
}: PasskeysProps): ReactElement => {
  const {preferences: contextPreferences} = useThunderID();
  const resolvedPreferences = useMemo(
    () => ({...contextPreferences, ...preferences, user: {...contextPreferences?.user, ...preferences?.user}}),
    [contextPreferences, preferences],
  );
  const {t} = useTranslation(resolvedPreferences?.i18n);

  const rpId: string = relyingPartyId ?? (typeof window === 'undefined' ? '' : window.location.hostname);
  const [actionErrorKey, setActionErrorKey] = useState<string | null>(null);
  const [successKey, setSuccessKey] = useState<string | null>(null);
  const [removingPasskeyId, setRemovingPasskeyId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingPasskey | null>(null);
  // Read after mount: the server render has no WebAuthn, and reading it there would make the server and browser
  // markup differ.
  const [supported, setSupported] = useState<boolean>(false);

  useEffect(() => {
    setSupported(isWebAuthnSupported());
  }, []);

  useEffect(() => {
    if (!successKey) return undefined;

    const timerId: ReturnType<typeof setTimeout> = setTimeout(() => setSuccessKey(null), MESSAGE_TIMEOUT_MS);

    return (): void => clearTimeout(timerId);
  }, [successKey]);

  useEffect(() => {
    if (!actionErrorKey) return undefined;

    const timerId: ReturnType<typeof setTimeout> = setTimeout(() => setActionErrorKey(null), MESSAGE_TIMEOUT_MS);

    return (): void => clearTimeout(timerId);
  }, [actionErrorKey]);

  const list: ResourceQueryResult<PasskeyListResponse> = useResourceQuery(PASSKEYS_QUERY_KEY, () =>
    loadMeFromAction(getMePasskeysAction()),
  );

  const create: ResourceMutationResult<PendingPasskey, void> = useResourceMutation(
    async (): Promise<PendingPasskey> => {
      const {publicKeyCredentialCreationOptions, sessionToken}: PasskeyRegistrationStartResponse =
        await loadMeFromAction(startMePasskeyRegistrationAction(rpId));
      const credential: PasskeyRegistrationCredential = JSON.parse(
        await handlePasskeyRegistration(JSON.stringify(publicKeyCredentialCreationOptions)),
      ) as PasskeyRegistrationCredential;

      return {credential, sessionToken};
    },
    () => [],
  );

  const save: ResourceMutationResult<Passkey, {name: string; passkey: PendingPasskey}> = useResourceMutation(
    ({name, passkey}: {name: string; passkey: PendingPasskey}): Promise<Passkey> =>
      loadMeFromAction(finishMePasskeyRegistrationAction({name, ...passkey})),
    () => [PASSKEYS_QUERY_KEY],
  );

  const remove: ResourceMutationResult<void, string> = useResourceMutation(
    async (passkeyId: string): Promise<void> => {
      await loadMeFromAction(deleteMePasskeyAction(passkeyId));
      await signalUnknownPasskey(rpId, passkeyId);
    },
    () => [PASSKEYS_QUERY_KEY],
  );

  const handleAdd = async (): Promise<void> => {
    setActionErrorKey(null);
    setSuccessKey(null);

    try {
      setPending(await create.mutateAsync());
    } catch (caughtError: unknown) {
      setActionErrorKey(resolvePasskeyErrorKey(caughtError, 'user.passkeys.error.add'));
    }
  };

  const handleSave = async (name: string): Promise<void> => {
    if (!pending) {
      return;
    }

    setActionErrorKey(null);

    try {
      const passkey: Passkey = await save.mutateAsync({name: name.trim(), passkey: pending});

      setPending(null);
      setSuccessKey('user.passkeys.add.success');
      onAdd?.(passkey);
    } catch (caughtError: unknown) {
      // The registration can't be finished once it fails, so drop it and show the error.
      setPending(null);
      setActionErrorKey(resolvePasskeyErrorKey(caughtError, 'user.passkeys.error.add'));
    }
  };

  const handleRemove = async (passkeyId: string): Promise<void> => {
    setActionErrorKey(null);
    setSuccessKey(null);
    setRemovingPasskeyId(passkeyId);

    try {
      await remove.mutateAsync(passkeyId);

      setSuccessKey('user.passkeys.remove.success');
      onRemove?.(passkeyId);
    } catch (caughtError: unknown) {
      setActionErrorKey(resolvePasskeyErrorKey(caughtError, 'user.passkeys.error.remove'));
    } finally {
      setRemovingPasskeyId(null);
    }
  };

  let errorKey: string | null = actionErrorKey;

  if (!errorKey && list.error) {
    errorKey = resolvePasskeyErrorKey(list.error, 'user.passkeys.error.load');
  }

  return (
    <BasePasskeys
      {...rest}
      adding={create.isLoading}
      error={errorKey ? t(errorKey) : null}
      loading={list.isLoading}
      naming={pending !== null && !save.isLoading}
      passkeys={list.data?.passkeys ?? []}
      preferences={resolvedPreferences}
      removingPasskeyId={removingPasskeyId}
      saving={save.isLoading}
      success={successKey ? t(successKey) : null}
      supported={supported}
      onAdd={(): void => {
        void handleAdd();
      }}
      onRemove={(passkeyId: string): void => {
        void handleRemove(passkeyId);
      }}
      onSave={(name: string): void => {
        void handleSave(name);
      }}
    />
  );
};

Passkeys.displayName = 'Passkeys';

export default Passkeys;
