// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/**
 * The fields a presentation definition request and response share.
 */
export interface PresentationDefinitionBase {
  /**
   * Values a claim must take, keyed by claim name.
   */
  claimValues?: Record<string, string[]>;
  description?: string;
  /**
   * The credential format. Defaults to `dc+sd-jwt`.
   */
  format?: string;
  /**
   * The definition's unique handle.
   */
  handle: string;
  mandatoryClaims?: string[];
  name?: string;
  optionalClaims?: string[];
  /**
   * The organization unit that owns the definition.
   */
  ouId: string;
  requestedClaims?: string[];
  /**
   * The verifiable credential type URI.
   */
  vct: string;
}

/**
 * The payload used to create or replace an OpenID4VP presentation definition.
 */
export interface PresentationDefinitionRequest extends PresentationDefinitionBase {
  /**
   * IDs of the credential issuer (`vc-issuer`) connections the definition trusts, 1 to 10. Each must be a
   * credential issuer connection the definition's organization unit can see, and a presented credential is
   * matched to exactly one of them by its issuer. The list replaces the stored one.
   */
  trustedIssuers: string[];
}

/**
 * An OpenID4VP presentation definition.
 */
export interface PresentationDefinition extends PresentationDefinitionBase {
  /**
   * Whether holders can sign in with the definition: every trusted issuer shares one subject claim and it is
   * one of the mandatory claims. Otherwise the definition only verifies presentations. Computed by the server
   * on every read.
   */
  readonly canSignIn?: boolean;
  format: string;
  id: string;
  /**
   * The owning organization unit's handle, resolved for display.
   */
  ouHandle?: string;
  /**
   * IDs of the credential issuer connections the definition trusts.
   */
  trustedIssuers?: string[];
}

/**
 * A presentation definition as a listing returns it.
 */
export type PresentationDefinitionSummary = Pick<
  PresentationDefinition,
  'format' | 'handle' | 'id' | 'name' | 'ouHandle' | 'ouId' | 'vct'
>;
