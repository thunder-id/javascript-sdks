// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {withVendorCSSClassPrefix} from '@thunderid/browser';
import {type Component, type PropType, type Ref, type SetupContext, type VNode, defineComponent, h, ref} from 'vue';
import type {AdminTranslate} from './useAdminTranslation';
import Button from '../../primitives/Button/Button';

const cls = (element: string): string => withVendorCSSClassPrefix(`admin__${element}`);

type ConfirmButtonProps = Readonly<{
  ariaDescribedBy?: string;
  ariaLabel?: string;
  closeOnConfirm: boolean;
  color: 'danger' | 'primary';
  confirmText: string;
  disabled: boolean;
  isLoading: boolean;
  startIcon?: VNode;
  t: AdminTranslate;
  variant: 'outline' | 'text';
}>;

/**
 * An action that asks for confirmation inline before it runs. The default slot is the label of the
 * button that starts the action.
 */
const ConfirmButton: Component = defineComponent({
  name: 'AdminConfirmButton',
  props: {
    /** Id of an element that explains the action, such as why it is disabled. */
    ariaDescribedBy: {default: undefined, type: String},
    /** Accessible name of the button that starts the action, when its label alone is ambiguous. */
    ariaLabel: {default: undefined, type: String},
    /**
     * Whether the question closes as soon as it is confirmed, for an action that leaves the page as it was.
     * The button then shows the loading state.
     */
    closeOnConfirm: {default: false, type: Boolean},
    /**
     * Color of both buttons. Defaults to `danger`; use `primary` for an action that sends something to the
     * user, such as a reset link.
     */
    color: {default: 'danger', type: String as PropType<'danger' | 'primary'>},
    /** Question asked before the action runs, already translated. */
    confirmText: {required: true, type: String},
    disabled: {default: false, type: Boolean},
    isLoading: {default: false, type: Boolean},
    /** Icon shown before the label of the button that starts the action. */
    startIcon: {default: undefined, type: Object as PropType<VNode>},
    t: {required: true, type: Function as PropType<AdminTranslate>},
    /** Look of the button that starts the action: `outline`, or `text` for a small link-style button such as Verify. */
    variant: {default: 'outline', type: String as PropType<'outline' | 'text'>},
  },
  emits: ['confirm'],
  setup(props: ConfirmButtonProps, {emit, slots}: SetupContext): () => VNode {
    const isConfirming: Ref<boolean> = ref(false);

    return (): VNode => {
      if (!isConfirming.value) {
        return h(
          Button,
          {
            'aria-describedby': props.ariaDescribedBy,
            'aria-label': props.ariaLabel,
            color: props.color,
            disabled: props.disabled,
            loading: props.closeOnConfirm && props.isLoading,
            onClick: (): void => {
              isConfirming.value = true;
            },
            size: props.variant === 'text' ? 'small' : undefined,
            startIcon: props.startIcon,
            variant: props.variant,
          },
          {default: (): VNode[] | undefined => slots['default']?.()},
        );
      }

      return h('span', {'aria-label': props.confirmText, class: cls('confirm'), role: 'group'}, [
        h('span', {}, props.confirmText),
        h(
          Button,
          {
            disabled: props.isLoading,
            onClick: (): void => {
              isConfirming.value = false;
            },
            size: 'small',
            variant: 'text',
          },
          {default: (): string => props.t('admin.common.actions.cancel')},
        ),
        h(
          Button,
          {
            color: props.color,
            disabled: props.disabled || props.isLoading,
            loading: props.isLoading,
            onClick: (): void => {
              if (props.disabled) {
                return;
              }
              if (props.closeOnConfirm) {
                isConfirming.value = false;
              }
              emit('confirm');
            },
            size: 'small',
          },
          {default: (): string => props.t('admin.common.actions.confirm')},
        ),
      ]);
    };
  },
});

export default ConfirmButton;
