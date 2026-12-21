<script setup lang="ts">
// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {applyDevtoolsOverrides} from '@thunderid/devtools';
import {ThunderIDDevtools} from '@thunderid/devtools/vue';
import {ThunderIDProvider} from '@thunderid/vue';
import playgroundConfig from './config';
import Shell from './Shell.vue';

// Changes made in the devtools panel are applied on top, so the SDK starts with them after a reload.
const providerConfig: Record<string, unknown> = applyDevtoolsOverrides({
  afterSignInUrl: playgroundConfig.afterSignInUrl,
  afterSignOutUrl: playgroundConfig.afterSignOutUrl,
  applicationId: playgroundConfig.applicationId,
  baseUrl: playgroundConfig.baseUrl,
  clientId: playgroundConfig.clientId,
  endpoints: playgroundConfig.endpoints,
  scopes: playgroundConfig.scopes,
  storage: playgroundConfig.storage,
});
</script>

<template>
  <ThunderIDProvider v-bind="providerConfig">
    <Shell />
    <ThunderIDDevtools />
  </ThunderIDProvider>
</template>
