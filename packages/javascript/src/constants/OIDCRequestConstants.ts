// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import ScopeConstants from './ScopeConstants';

/**
 * Constants representing standard OpenID Connect (OIDC) request and response parameters.
 * These parameters are commonly used during authorization, token exchange, and logout flows.
 */
const OIDCRequestConstants: {
  readonly Params: {
    readonly AUTHORIZATION_CODE: string;
    readonly SIGN_OUT_SUCCESS: string;
    readonly STATE: string;
  };
  readonly SignIn: {
    readonly Payload: {
      readonly DEFAULT_SCOPES: readonly string[];
    };
    readonly Storage: {
      readonly StorageKeys: {
        readonly STATE: string;
      };
    };
  };
  readonly SignOut: {
    readonly Storage: {
      readonly StorageKeys: {
        readonly SIGN_OUT_URL: string;
      };
    };
  };
} = {
  Params: {
    /**
     * The authorization code returned from the authorization endpoint.
     * Used in the authorization code flow.
     */
    AUTHORIZATION_CODE: 'code',

    /**
     * Indicates whether sign-out was successful during the end-session flow.
     * May be returned by the OP after a logout request.
     */
    SIGN_OUT_SUCCESS: 'sign_out_success',

    /**
     * State parameter used to maintain state between the request and the callback.
     * Helps in preventing CSRF attacks.
     */
    STATE: 'state',
  },

  /**
   * Constants related to the OpenID Connect (OIDC) sign-in flow.
   */
  SignIn: {
    /**
     * Constants related to the payload of the OIDC sign-in request.
     */
    Payload: {
      /**
       * The default scopes used in OIDC sign-in requests.
       */
      DEFAULT_SCOPES: [ScopeConstants.OPENID, ScopeConstants.PROFILE],
    },

    Storage: {
      StorageKeys: {
        /**
         * Key prefix under which the `state` sent with an authorization request is kept, so the
         * callback can be compared with it. Suffixed with the request index, like the PKCE key.
         */
        STATE: 'authorization_state',
      },
    },
  },

  /**
   * Sign-out related constants for managing the end-session flow in OIDC.
   */
  SignOut: {
    /**
     * Storage-related constants for managing sign-out state.
     */
    Storage: {
      /**
       * Collection of storage keys used in sign-out implementation
       */
      StorageKeys: {
        /**
         * Storage key for the sign-out URL.
         * Used to store the complete URL where the user should be redirected after
         * completing the OIDC logout process.
         */
        SIGN_OUT_URL: 'sign-out-url',
      },
    },
  },
} as const;

export default OIDCRequestConstants;
