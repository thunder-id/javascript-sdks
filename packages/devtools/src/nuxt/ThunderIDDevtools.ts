// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {type Component, defineComponent, h, type PropType, type VNode} from 'vue';
import VueThunderIDDevtools from '../vue/ThunderIDDevtools';

interface ThunderIDDevtoolsProps {
  initialOpen: boolean;
  position: 'bottom-left' | 'bottom-right';
}

/**
 * The ThunderID devtools for `@thunderid/nuxt`. Render it once, inside `<ClientOnly>`. The Nuxt SDK
 * keeps its configuration on the server, so theme and language can be changed and the rest is shown
 * for reference. It renders nothing in a production build.
 */
const ThunderIDDevtools: Component = defineComponent({
  name: 'ThunderIDDevtools',
  props: {
    /** Opens the panel on first mount. After that the panel remembers whether it was open. */
    initialOpen: {default: false, type: Boolean},
    /** The corner the button sits in. */
    position: {default: 'bottom-right', type: String as PropType<'bottom-left' | 'bottom-right'>},
  },
  setup(props: ThunderIDDevtoolsProps): () => VNode {
    return (): VNode =>
      h(VueThunderIDDevtools, {initialOpen: props.initialOpen, position: props.position, scope: 'preferences'});
  },
});

export default ThunderIDDevtools;
