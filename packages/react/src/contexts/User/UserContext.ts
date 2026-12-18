// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {User, UpdateMeProfileConfig, AttributeSchema, SelfFlows} from '@thunderid/browser';
import {Context, createContext} from 'react';

/**
 * Props interface of {@link UserContext}
 */
export interface UserContextProps {
  flattenedProfile: User | null;
  onUpdateProfile: (payload: User) => void;
  profile: User | null;
  revalidateProfile: () => Promise<void>;
  /**
   * Handles of the self-service flows the server names in GET /users/me/meta (`flows`), or `null` when
   * they were not read.
   */
  selfFlows?: SelfFlows | null;
  updateProfile: (
    requestConfig: UpdateMeProfileConfig,
    sessionId?: string,
  ) => Promise<{data: {user: User}; error: string; success: boolean}>;
  userSchema?: Record<string, AttributeSchema> | null;
}

/**
 * Context object for managing user profile data and related operations.
 */
const UserContext: Context<UserContextProps | null> = createContext<null | UserContextProps>({
  flattenedProfile: null,
  onUpdateProfile: () => null,
  profile: null,
  revalidateProfile: () => null as unknown as Promise<void>,
  selfFlows: null,
  updateProfile: () => null as unknown as Promise<{data: {user: User}; error: string; success: boolean}>,
  userSchema: null,
});

UserContext.displayName = 'UserContext';

export default UserContext;
