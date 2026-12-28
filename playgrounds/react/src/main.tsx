// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {applyDevtoolsOverrides} from '@thunderid/devtools';
import {ThunderIDDevtools} from '@thunderid/devtools/react';
import {ThunderIDProvider, ThunderIDProviderProps} from '@thunderid/react';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import playgroundConfig from './config';
import './styles.css';

// Changes made in the devtools panel are applied on top, so the SDK starts with them after a reload.
const providerConfig: ThunderIDProviderProps = applyDevtoolsOverrides<ThunderIDProviderProps>({
  afterSignInUrl: playgroundConfig.afterSignInUrl,
  afterSignOutUrl: playgroundConfig.afterSignOutUrl,
  applicationId: playgroundConfig.applicationId,
  baseUrl: playgroundConfig.baseUrl,
  clientId: playgroundConfig.clientId,
  endpoints: playgroundConfig.endpoints,
  scopes: playgroundConfig.scopes,
  signInOptions: playgroundConfig.resource ? {resource: playgroundConfig.resource} : undefined,
  storage: playgroundConfig.storage,
  tokenRequest: playgroundConfig.resource ? {params: {resource: playgroundConfig.resource}} : undefined,
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThunderIDProvider {...providerConfig}>
      <App />
      <ThunderIDDevtools />
    </ThunderIDProvider>
  </StrictMode>,
);
