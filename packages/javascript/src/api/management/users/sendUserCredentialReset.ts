// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  AdministrationFlowConfigKey,
  AdministrationFlowData,
  AdministrationFlowInput,
} from '../../../constants/AdministrationConstants';
import AdministrationFlowError from '../../../errors/AdministrationFlowError';
import ThunderIDAPIError from '../../../errors/ThunderIDAPIError';
import {AdministrationFlowExecutionResponse} from '../../../models/administration';
import {ManagementRequestConfig} from '../../../models/api';
import {EmbeddedFlowType} from '../../../models/embedded-flow';
import requestManagementResource from '../../../utils/requestManagementResource';
import resolveAdministrationFlowHandles from '../administration/resolveAdministrationFlowHandles';
import toServerConfig from '../administration/toServerConfig';

/**
 * Configuration for the sendUserCredentialReset request.
 */
export interface SendUserCredentialResetConfig extends ManagementRequestConfig {
  /**
   * The credential attribute to reset, such as `password`. Only a text credential can be reset this way.
   */
  credential: string;
  /**
   * Handle of the administrator-initiated reset flow to run. When omitted, the handle the server names
   * under `adminUserCredentialResetFlow` in its `flow` configuration is used. The flow must send the link by
   * email: the call succeeds only when the flow reports `emailSent`.
   */
  handle?: string;
  /**
   * Identifier of the user.
   */
  userId: string;
}

const OPERATION = 'sendUserCredentialReset';

/**
 * Sends a user a link to set a new value for one of their credentials, through the server's
 * administrator-initiated reset flow. Once the link is sent, the flow removes the current value, so the
 * credential stops working until the user sets a new one from the link. The flow then pauses; the user
 * finishes it without the administrator.
 *
 * Resolves only when the flow reports the email as sent. A refused step raises
 * {@link AdministrationFlowError} with the step's code, such as a suspended user. Without a `handle`, the
 * flow is the one the server's `adminUserCredentialResetFlow` setting names; when that is unset the call
 * fails with `sendUserCredentialReset-NotConfiguredError-001`. A flow that pauses without reporting a sent
 * email fails with `sendUserCredentialReset-NotSentError-001`: the credential may already be removed, so
 * the administrator should send the link again.
 *
 * @param config - Request configuration. Requires `baseUrl` and a token with the permission to update the user.
 * @throws {ThunderIDAPIError} If required input is missing or the request fails.
 * @throws {AdministrationFlowError} If no flow is configured, the flow refuses the start or no email is reported sent.
 *
 * @example
 * ```typescript
 * await sendUserCredentialReset({baseUrl, credential: 'password', userId});
 * ```
 */
const sendUserCredentialReset = async ({
  credential,
  handle,
  userId,
  ...config
}: SendUserCredentialResetConfig): Promise<void> => {
  if (typeof userId !== 'string' || userId.trim() === '' || typeof credential !== 'string' || !credential.trim()) {
    throw new ThunderIDAPIError(
      'A user identifier and a credential are required.',
      `${OPERATION}-ValidationError-002`,
      'javascript',
      400,
      'The provided user identifier or credential is empty.',
    );
  }

  const flowHandle: string | undefined =
    handle ??
    (await resolveAdministrationFlowHandles(config, [AdministrationFlowConfigKey.ADMIN_USER_CREDENTIAL_RESET]))[
      AdministrationFlowConfigKey.ADMIN_USER_CREDENTIAL_RESET
    ];

  if (!flowHandle) {
    throw new AdministrationFlowError(
      'No administrator credential reset flow is configured, so no link was sent. ' +
        `Configure a flow for "${AdministrationFlowConfigKey.ADMIN_USER_CREDENTIAL_RESET}" in the server's flow configuration.`,
      `${OPERATION}-NotConfiguredError-001`,
    );
  }

  const result: AdministrationFlowExecutionResponse | undefined = await requestManagementResource(
    toServerConfig(config, OPERATION),
    {
      body: {
        flowType: EmbeddedFlowType.AdminInitiated,
        handle: flowHandle,
        inputs: {
          [AdministrationFlowInput.CREDENTIAL]: credential,
          [AdministrationFlowInput.SUBJECT]: userId,
        },
        verbose: true,
      },
      collection: 'flow',
      failureMessage: 'Failed to send the credential reset link',
      id: 'execute',
      method: 'POST',
      operation: OPERATION,
    },
  );

  if (
    result?.flowStatus === 'INCOMPLETE' &&
    result.data?.additionalData?.[AdministrationFlowData.EMAIL_SENT] === 'true'
  ) {
    return;
  }

  if (result?.flowStatus === 'ERROR') {
    const flowError: AdministrationFlowExecutionResponse['error'] = result.error ?? {};

    throw new AdministrationFlowError(
      flowError.message?.defaultValue ?? flowError.description?.defaultValue ?? 'The reset link was not sent.',
      flowError.code ?? `${OPERATION}-FlowError-001`,
      flowError,
    );
  }

  throw new AdministrationFlowError(
    'The credential reset flow did not report a sent link. The credential may already be removed, so send the link again.',
    `${OPERATION}-NotSentError-001`,
  );
};

export default sendUserCredentialReset;
