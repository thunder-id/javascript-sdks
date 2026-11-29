// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {defineEventHandler, deleteCookie} from 'h3';
import type {H3Event} from 'h3';
import ThunderIDNuxtClient from '../../../ThunderIDNuxtClient';
import {refuseCrossSiteRequest} from '../../../utils/checkBffRequest';
import {deleteChunkedCookie} from '../../../utils/chunkedCookie';
import {verifyAndRehydrateSession} from '../../../utils/serverSession';
import {
  getSessionCookieName,
  getSessionCookieOptions,
  getTempSessionCookieName,
  getTempSessionCookieOptions,
  endServerSession,
} from '../../../utils/session';
import {useRuntimeConfig} from '#imports';

/**
 * POST /api/auth/signout
 *
 * Signs the user out by:
 * 1. Getting the sign-out URL from ThunderID (for RP-Initiated Logout)
 * 2. Clearing all session cookies
 * 3. Returning `{ redirectUrl }` for the client to navigate to
 *
 * Using POST instead of GET prevents CSRF-based forced sign-outs.
 */
export default defineEventHandler(async (event: H3Event): Promise<{error: string} | {redirectUrl: string}> => {
  const refusal: {error: string; message: string} | undefined = refuseCrossSiteRequest(event);

  if (refusal) {
    return refusal;
  }

  const config: ReturnType<typeof useRuntimeConfig> = useRuntimeConfig();
  const sessionSecret: string | undefined = config.thunderid?.sessionSecret;
  const publicConfig: typeof config.public.thunderid = config.public.thunderid;
  const fallbackUrl: string = (publicConfig as any).afterSignOutUrl || '/';

  const clearCookies = (): void => {
    deleteChunkedCookie(event, getSessionCookieName(), getSessionCookieOptions());
    deleteCookie(event, getTempSessionCookieName(), getTempSessionCookieOptions());
  };

  // Decode + rehydrate so the legacy client can read the id_token from the
  // in-memory store when building the RP-Initiated Logout URL.
  const session: Awaited<ReturnType<typeof verifyAndRehydrateSession>> = await verifyAndRehydrateSession(
    event,
    sessionSecret,
  );
  if (!session) {
    clearCookies();
    return {redirectUrl: fallbackUrl};
  }

  // With a storage, the session is also removed from it, so a copy of the cookie stops working. When that fails,
  // the cookies are kept, so the session is not left valid in storage with no way to sign it out again.
  const endSession = async (): Promise<boolean> => {
    try {
      await endServerSession(session.sessionId);

      return true;
    } catch (err: unknown) {
      // eslint-disable-next-line no-console
      console.error('[thunderid] Could not remove the session from storage:', err instanceof Error ? err.message : err);

      return false;
    }
  };
  const sessionNotEnded: {error: string} = {error: 'The session could not be ended. Try signing out again.'};

  try {
    const client: ThunderIDNuxtClient = ThunderIDNuxtClient.getInstance();
    const signOutUrl: string = await client.signOut(session.sessionId);

    if (!(await endSession())) {
      return sessionNotEnded;
    }

    clearCookies();

    return {redirectUrl: signOutUrl || fallbackUrl};
  } catch (err: any) {
    // eslint-disable-next-line no-console
    console.error('[thunderid] Sign-out error:', err?.message || err);
    if (!(await endSession())) {
      return sessionNotEnded;
    }

    clearCookies();
    return {redirectUrl: fallbackUrl};
  }
});
