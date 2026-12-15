// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {FC, ReactElement} from 'react';
import ReactThunderIDDevtools, {
  ThunderIDDevtoolsProps as ReactThunderIDDevtoolsProps,
} from '../react/ThunderIDDevtools';

export type ThunderIDDevtoolsProps = Omit<ReactThunderIDDevtoolsProps, 'scope'>;

/**
 * The ThunderID devtools for `@thunderid/nextjs`. Render it once, anywhere inside `ThunderIDProvider`.
 * The Next.js SDK keeps its configuration on the server, so theme and language can be changed and the
 * rest is shown for reference. It renders nothing in a production build.
 */
const ThunderIDDevtools: FC<ThunderIDDevtoolsProps> = (props: ThunderIDDevtoolsProps): ReactElement => (
  <ReactThunderIDDevtools {...props} scope="preferences" />
);

export default ThunderIDDevtools;
