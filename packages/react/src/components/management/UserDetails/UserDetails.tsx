// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  AdministrationFlowConfigKey,
  AdministrationMode,
  GroupQueryKeys,
  ManagedUser,
  ManagedUserTypeDetails,
  MembershipGroupListResponse,
  SendUserAttributeVerificationResult,
  UpdateManagedUserRequest,
  UserQueryKeys,
  deleteUser,
  getAdminResettableCredentials,
  getUser,
  getUserGroups,
  getUserTypeByHandle,
  resolveAdministrationFlowHandles,
  sendUserAttributeVerification,
  sendUserCredentialReset,
  toManagementErrorMessage,
  updateUser,
} from '@thunderid/browser';
import {FC, ReactElement, useEffect, useRef} from 'react';
import BaseUserDetails, {BaseUserDetailsProps} from './BaseUserDetails';
import useThunderID from '../../../contexts/ThunderID/useThunderID';
import useAccountLifecycle, {AccountLifecycleState} from '../../../hooks/management/useAccountLifecycle';
import useManagementEndpoint, {ManagementEndpoint} from '../../../hooks/management/useManagementEndpoint';
import useResourceMutation, {ResourceMutationResult} from '../../../hooks/management/useResourceMutation';
import useResourceQuery, {ResourceQueryResult} from '../../../hooks/management/useResourceQuery';
import useTranslation from '../../../hooks/useTranslation';

interface UpdateUserVariables {
  data: UpdateManagedUserRequest;
  userId: string;
}

interface CredentialResetTarget {
  credential: string;
  userId: string;
}

interface VerificationTarget {
  attribute: string;
  userId: string;
  value: unknown;
}

export type UserDetailsProps = Omit<
  BaseUserDetailsProps,
  | 'error'
  | 'groups'
  | 'isDeleting'
  | 'isLoading'
  | 'isRunningLifecycleAction'
  | 'isSendingCredentialReset'
  | 'isSendingVerification'
  | 'isUpdating'
  | 'lifecycleActions'
  | 'onDelete'
  | 'onLifecycleAction'
  | 'onSendCredentialReset'
  | 'onSendVerification'
  | 'onUpdate'
  | 'resettableCredentials'
  | 'sentCredentialReset'
  | 'sentVerification'
  | 'user'
  | 'userSchema'
> & {
  /**
   * How the delete runs. `flow` runs the user deletion flow the server configures, which revokes the
   * user's grants and ends their sessions before the record goes. It needs `baseUrl`.
   * @default 'native'
   */
  administrationMode?: AdministrationMode;
  /**
   * Whether a verification link can be sent to the user's unverified email from this view. It runs the
   * server's administrator-initiated verification flow, and the user finishes from the link. It needs
   * `baseUrl`, and the action is offered only when the server names that flow under
   * `adminAttributeVerificationFlow` in its `flow` configuration; reading it needs a token that may read
   * the server configuration.
   * @default false
   */
  attributeVerification?: boolean;
  /**
   * Whether a link to set a new password or other text credential can be sent to the user from this view.
   * The current value stops working as soon as the link is sent, so each send asks for confirmation. It
   * runs the server's administrator-initiated reset flow, and the user finishes from the link. It needs
   * `baseUrl`, and the action is offered only when the server names that flow under
   * `adminUserCredentialResetFlow` in its `flow` configuration; reading it needs a token that may read the
   * server configuration.
   * @default false
   */
  credentialReset?: boolean;
  /**
   * Whether the user can be deleted from this view.
   * @default false
   */
  deletable?: boolean;
  /**
   * Whether the user's text attributes can be edited from this view.
   * @default false
   */
  editable?: boolean;
  /**
   * Whether the user can be suspended, unsuspended and unlocked from this view. Each action runs
   * through its administration flow and is offered only when the server configures that flow. Reading
   * the configured flows needs a token that may read the server configuration.
   * @default false
   */
  lifecycleActions?: boolean;
  /**
   * Called after the user has been deleted.
   */
  onDeleted?: () => void;
  userId: string;
};

/**
 * Shows a user and the groups they belong to, and optionally lets the signed-in user delete them, edit
 * them, run account lifecycle actions, or send them a link to verify their email or reset a credential.
 *
 * @example
 * ```tsx
 * <UserDetails userId={userId} deletable attributeVerification onDeleted={() => navigate('/users')} />
 * ```
 */
const UserDetails: FC<UserDetailsProps> = ({
  administrationMode,
  attributeVerification = false,
  credentialReset = false,
  deletable = false,
  editable = false,
  lifecycleActions = false,
  onDeleted,
  preferences,
  userId,
  ...rest
}: UserDetailsProps): ReactElement => {
  const {t} = useTranslation(preferences?.i18n);
  const {baseUrl} = useThunderID();
  const endpoint: ManagementEndpoint = useManagementEndpoint('users');
  const user: ResourceQueryResult<ManagedUser> = useResourceQuery(
    [UserQueryKeys.USER, userId],
    (fetcher) => getUser({...endpoint, fetcher, userId}),
    {enabled: Boolean(userId)},
  );
  const userTypesEndpoint: ManagementEndpoint = useManagementEndpoint('userTypes');
  const typeHandle: string | undefined = user.data?.id === userId ? user.data.type : undefined;
  const userType: ResourceQueryResult<ManagedUserTypeDetails | undefined> = useResourceQuery(
    [UserQueryKeys.USER_TYPES, {handle: typeHandle}],
    (fetcher) => getUserTypeByHandle({...userTypesEndpoint, fetcher, handle: typeHandle!}),
    {
      enabled:
        Boolean(typeHandle) && ((attributeVerification && Boolean(user.data?.verifiedAttributes)) || credentialReset),
    },
  );
  const userSchema = userType.data?.handle === typeHandle ? userType.data?.schema : undefined;
  const groups: ResourceQueryResult<MembershipGroupListResponse> = useResourceQuery(
    [GroupQueryKeys.MEMBERSHIPS, 'user', userId, {limit: 100}],
    (fetcher) => getUserGroups({...endpoint, fetcher, limit: 100, userId}),
    {enabled: Boolean(userId)},
  );
  const deletion: ResourceMutationResult<void, string> = useResourceMutation(
    (id: string, fetcher) => deleteUser({...endpoint, administrationMode, fetcher, userId: id}),
    () => [[UserQueryKeys.USERS]],
    {onSuccess: onDeleted},
  );
  const update: ResourceMutationResult<ManagedUser, UpdateUserVariables> = useResourceMutation(
    ({data, userId: id}: UpdateUserVariables, fetcher) => updateUser({...endpoint, fetcher, payload: data, userId: id}),
    ({userId: id}: UpdateUserVariables) => [[UserQueryKeys.USER, id], [UserQueryKeys.USERS]],
  );

  const verificationFlow: ResourceQueryResult<Record<string, string>> = useResourceQuery(
    ['administration-flows', 'attribute-verification'],
    (fetcher) =>
      resolveAdministrationFlowHandles({baseUrl, fetcher}, [AdministrationFlowConfigKey.ADMIN_ATTRIBUTE_VERIFICATION]),
    {enabled: attributeVerification},
  );
  const verificationHandle: string | undefined =
    verificationFlow.data?.[AdministrationFlowConfigKey.ADMIN_ATTRIBUTE_VERIFICATION];
  const verificationTarget = useRef<VerificationTarget | null>(null);
  const verification: ResourceMutationResult<SendUserAttributeVerificationResult, VerificationTarget> =
    useResourceMutation(
      ({attribute, userId: id}, fetcher) =>
        sendUserAttributeVerification({...endpoint, attribute, fetcher, handle: verificationHandle, userId: id}),
      ({userId: id}) => [[UserQueryKeys.USER, id]],
    );
  const target: VerificationTarget | null = verificationTarget.current;
  const showVerificationResult: boolean =
    attributeVerification && target?.userId === userId && user.data?.attributes?.[target.attribute] === target.value;

  const credentialResetFlow: ResourceQueryResult<Record<string, string>> = useResourceQuery(
    ['administration-flows', 'credential-reset'],
    (fetcher) =>
      resolveAdministrationFlowHandles({baseUrl, fetcher}, [AdministrationFlowConfigKey.ADMIN_USER_CREDENTIAL_RESET]),
    {enabled: credentialReset},
  );
  const credentialResetHandle: string | undefined =
    credentialResetFlow.data?.[AdministrationFlowConfigKey.ADMIN_USER_CREDENTIAL_RESET];
  const credentialResetTarget = useRef<CredentialResetTarget | null>(null);
  // Read live; isLoading lags a render.
  const credentialResetInFlight = useRef<boolean>(false);
  // Resolves with the credential the link was sent for, so the success message can name it.
  const credentialResetSend: ResourceMutationResult<string, CredentialResetTarget> = useResourceMutation(
    async ({credential, userId: id}, fetcher) => {
      await sendUserCredentialReset({...endpoint, credential, fetcher, handle: credentialResetHandle, userId: id});

      return credential;
    },
    () => [],
  );
  // Another user clears the result, and a send still running for the last one cannot bring it back.
  const {reset: resetCredentialResetSend} = credentialResetSend;
  useEffect(() => {
    credentialResetTarget.current = null;
    resetCredentialResetSend();
  }, [userId, resetCredentialResetSend]);
  const showCredentialResetResult: boolean = credentialReset && credentialResetTarget.current?.userId === userId;
  const resettableCredentials: string[] =
    credentialReset && credentialResetHandle && user.data?.id === userId
      ? getAdminResettableCredentials(userSchema)
      : [];

  const lifecycle: AccountLifecycleState = useAccountLifecycle({
    enabled: lifecycleActions,
    invalidatedKeys: [[UserQueryKeys.USER, userId], [UserQueryKeys.USERS]],
    kind: 'user',
    status: user.data?.status?.value,
    subject: userId,
  });

  return (
    <BaseUserDetails
      user={user.data}
      userSchema={userSchema}
      groups={groups.data?.groups}
      isLoading={user.isLoading}
      error={
        toManagementErrorMessage(t, user.error, 'admin.users.details.error') ??
        toManagementErrorMessage(t, deletion.error, 'admin.users.details.delete.error') ??
        toManagementErrorMessage(t, update.error, 'admin.users.details.edit.error') ??
        toManagementErrorMessage(
          t,
          showVerificationResult ? verification.error : null,
          'admin.users.details.verification.error',
        ) ??
        toManagementErrorMessage(
          t,
          showCredentialResetResult ? credentialResetSend.error : null,
          'admin.users.details.credentials.error',
        ) ??
        toManagementErrorMessage(t, lifecycle.error, 'admin.common.lifecycle.error') ??
        toManagementErrorMessage(t, lifecycle.loadError, 'admin.common.lifecycle.load_error') ??
        toManagementErrorMessage(
          t,
          verificationFlow.error ?? (attributeVerification ? userType.error : null),
          'admin.users.details.verification.load_error',
        ) ??
        toManagementErrorMessage(
          t,
          credentialResetFlow.error ?? (credentialReset ? userType.error : null),
          'admin.users.details.credentials.load_error',
        )
      }
      isDeleting={deletion.isLoading}
      onDelete={deletable ? (): void => void deletion.mutate(userId) : undefined}
      lifecycleActions={lifecycle.actions}
      isRunningLifecycleAction={lifecycle.isRunning}
      onLifecycleAction={lifecycleActions ? lifecycle.run : undefined}
      isSendingVerification={verification.isLoading}
      onSendVerification={
        attributeVerification && verificationHandle && userSchema && user.data?.id === userId
          ? (attribute: string): void => {
              const target: VerificationTarget = {attribute, userId, value: user.data?.attributes?.[attribute]};
              verificationTarget.current = target;
              credentialResetTarget.current = null;
              verification.reset();
              void verification.mutate(target);
            }
          : undefined
      }
      sentVerification={showVerificationResult ? (verification.data ?? null) : null}
      resettableCredentials={resettableCredentials}
      isSendingCredentialReset={credentialResetSend.isLoading}
      onSendCredentialReset={
        resettableCredentials.length > 0
          ? (credential: string): void => {
              // One send at a time, so a late result cannot land on a newer one.
              if (credentialResetInFlight.current) {
                return;
              }
              credentialResetInFlight.current = true;
              const target: CredentialResetTarget = {credential, userId};
              credentialResetTarget.current = target;
              // One send's result at a time.
              verificationTarget.current = null;
              credentialResetSend.reset();
              void credentialResetSend.mutate(target).finally((): void => {
                credentialResetInFlight.current = false;
              });
            }
          : undefined
      }
      sentCredentialReset={showCredentialResetResult ? (credentialResetSend.data ?? null) : null}
      isUpdating={update.isLoading}
      onUpdate={
        editable && user.data
          ? (attributes: Record<string, unknown>): void =>
              void update.mutate({data: {attributes, ouId: user.data!.ouId, type: user.data!.type}, userId})
          : undefined
      }
      preferences={preferences}
      {...rest}
    />
  );
};

export default UserDetails;
