// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import type {Passkey} from '@thunderid/browser';
import {BasePasskeys, type BasePasskeysRenderProps, Passkeys} from '@thunderid/vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import {Component, defineComponent, h, onBeforeUnmount, PropType, Ref, ref, VNode} from 'vue';
import {prime} from './ManagementAreaWidgets';
import {bool, handler, omit, quoted, str, tpl} from './storyKit';
import type {Action, Args, ComponentDef, PropControl, Snippet} from './types';
import {narrow} from './widgets';

/** Sample passkeys for the Base stories. Nothing here reaches a server. */
const SAMPLE_PASSKEYS: Passkey[] = [
  {id: 'pk_macbook_touch_id', name: 'MacBook Touch ID'},
  {id: 'pk_pixel_8', name: 'Pixel 8'},
  {id: 'pk_security_key'},
];

/** How long the sample pretends the device or the server takes. */
const DEVICE_DELAY_MS = 1200;
const SERVER_DELAY_MS = 600;

/**
 * The default scoped slot drawn with PrimeVue: the passkeys in a PrimeVue DataTable, an add button, a name
 * field once the device has created a passkey, and a remove button that asks for confirmation in the row,
 * since the slot's `onRemove` removes straight away.
 */
const PrimePasskeys: Component = defineComponent({
  name: 'PrimePasskeys',
  props: {
    state: {required: true, type: Object as PropType<BasePasskeysRenderProps>},
  },
  setup(props: {state: BasePasskeysRenderProps}): () => VNode {
    const name: Ref<string> = ref('');
    const confirming: Ref<string | null> = ref(null);

    const save = (value: string): void => {
      props.state.onSave?.(value);
      name.value = '';
    };

    return (): VNode => {
      const {state} = props;

      return h('div', {class: 'pg-prime-stack'}, [
        state.error ? h(Message, {severity: 'error'}, {default: () => state.error}) : null,
        state.success ? h(Message, {severity: 'success'}, {default: () => state.success}) : null,
        state.supported
          ? null
          : h(Message, {severity: 'warn'}, {default: () => 'This browser cannot create passkeys.'}),
        state.naming
          ? h('div', {class: 'pg-prime-stack'}, [
              h('label', {class: 'pg-prime-field'}, [
                h('span', 'Name your passkey'),
                h(InputText, {
                  disabled: state.saving,
                  maxlength: state.nameMaxLength,
                  modelValue: name.value,
                  'onUpdate:modelValue': (value: string | undefined): void => {
                    name.value = value ?? '';
                  },
                  placeholder: 'e.g. Work laptop',
                }),
              ]),
              h('div', {class: 'pg-prime-actions'}, [
                h(Button, {
                  disabled: state.saving,
                  label: 'Skip',
                  onClick: (): void => save(''),
                  severity: 'secondary',
                  text: true,
                }),
                h(Button, {label: 'Save', loading: state.saving, onClick: (): void => save(name.value)}),
              ]),
            ])
          : state.onAdd
            ? h('div', {class: 'pg-prime-actions'}, [
                h(Button, {
                  disabled: !state.supported,
                  label: state.adding ? 'Waiting for your device…' : 'Add passkey',
                  loading: state.adding,
                  onClick: state.onAdd,
                  size: 'small',
                }),
              ])
            : null,
        h(
          DataTable,
          {dataKey: 'id', loading: state.loading, size: 'small', value: state.passkeys},
          {
            default: () => [
              h(Column, {header: 'Name'}, {body: ({data}: {data: Passkey}) => state.getDisplayName(data)}),
              h(Column, null, {
                body: ({data}: {data: Passkey}) => {
                  if (!state.onRemove) return null;

                  if (confirming.value === data.id) {
                    return h('div', {class: 'pg-prime-actions'}, [
                      h('span', 'Remove this passkey?'),
                      h(Button, {
                        label: 'Cancel',
                        onClick: (): void => {
                          confirming.value = null;
                        },
                        severity: 'secondary',
                        size: 'small',
                        text: true,
                      }),
                      h(Button, {
                        label: 'Remove',
                        loading: state.removingPasskeyId === data.id,
                        onClick: (): void => {
                          confirming.value = null;
                          state.onRemove?.(data.id);
                        },
                        severity: 'danger',
                        size: 'small',
                      }),
                    ]);
                  }

                  return h(Button, {
                    label: 'Remove',
                    loading: state.removingPasskeyId === data.id,
                    onClick: (): void => {
                      confirming.value = data.id;
                    },
                    severity: 'danger',
                    size: 'small',
                    text: true,
                  });
                },
              }),
            ],
            empty: () => 'No passkeys yet.',
          },
        ),
      ]);
    };
  },
});

/**
 * The Base card with the sample passkeys. Adding pretends the device creates a passkey, then waits for a
 * name; saving and removing change the local list.
 */
const SamplePasskeys: Component = defineComponent({
  name: 'SamplePasskeys',
  props: {
    action: {required: true, type: Function as PropType<Action>},
    cardLayout: {default: true, type: Boolean},
    custom: {default: false, type: Boolean},
    empty: {default: false, type: Boolean},
    supported: {default: true, type: Boolean},
    title: {default: undefined, type: String},
  },
  setup(props: {
    action: Action;
    cardLayout: boolean;
    custom: boolean;
    empty: boolean;
    supported: boolean;
    title?: string;
  }): () => VNode {
    const passkeys: Ref<Passkey[]> = ref(props.empty ? [] : SAMPLE_PASSKEYS);
    const adding: Ref<boolean> = ref(false);
    const naming: Ref<boolean> = ref(false);
    const saving: Ref<boolean> = ref(false);
    const removingPasskeyId: Ref<string | null> = ref(null);
    const success: Ref<string | null> = ref(null);
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let created = 0;

    const later = (delay: number, run: () => void): void => {
      const timer: ReturnType<typeof setTimeout> = setTimeout(() => {
        timers.delete(timer);
        run();
      }, delay);
      timers.add(timer);
    };

    onBeforeUnmount(() => timers.forEach((timer: ReturnType<typeof setTimeout>) => clearTimeout(timer)));

    const handleAdd = (): void => {
      props.action('add');
      success.value = null;
      adding.value = true;
      later(DEVICE_DELAY_MS, () => {
        adding.value = false;
        naming.value = true;
      });
    };

    const handleSave = (name: string): void => {
      props.action('save', quoted(name));
      saving.value = true;
      later(SERVER_DELAY_MS, () => {
        created += 1;
        passkeys.value = [...passkeys.value, {id: `pk_new_${created}`, name: name.trim() || undefined}];
        saving.value = false;
        naming.value = false;
        success.value = 'Passkey added.';
      });
    };

    const handleRemove = (passkeyId: string): void => {
      props.action('remove', quoted(passkeyId));
      success.value = null;
      removingPasskeyId.value = passkeyId;
      later(SERVER_DELAY_MS, () => {
        passkeys.value = passkeys.value.filter(({id}: Passkey) => id !== passkeyId);
        removingPasskeyId.value = null;
        success.value = 'Passkey removed.';
      });
    };

    return (): VNode =>
      h(
        BasePasskeys,
        {
          adding: adding.value,
          cardLayout: props.cardLayout,
          naming: naming.value,
          onAdd: handleAdd,
          onRemove: handleRemove,
          onSave: handleSave,
          passkeys: passkeys.value,
          removingPasskeyId: removingPasskeyId.value,
          saving: saving.value,
          success: success.value,
          supported: props.supported,
          title: props.title,
        },
        props.custom
          ? {default: (state: BasePasskeysRenderProps): VNode => prime(h(PrimePasskeys, {state}))}
          : undefined,
      );
  },
});

const SOURCE: PropControl = {
  control: ['base', 'live', 'custom'],
  description:
    "base renders the Base component with sample passkeys; live lists the signed-in user's passkeys; custom renders the sample passkeys through the default scoped slot, drawn with PrimeVue.",
  name: 'source',
  type: "'base' | 'live' | 'custom' (playground only)",
};

export const PASSKEY_COMPONENTS: ComponentDef[] = [
  {
    code: (args: Args): Snippet => {
      if (str(args, 'source') === 'custom') {
        return {
          imports: ['Passkeys'],
          otherImports: [
            "import Button from 'primevue/button';",
            "import Column from 'primevue/column';",
            "import DataTable from 'primevue/datatable';",
            "import InputText from 'primevue/inputtext';",
            "import Message from 'primevue/message';",
          ],
          script: ["const name = ref('');", 'const confirming = ref<string | null>(null);'],
          template: `<Passkeys>
  <template
    #default="{passkeys, loading, adding, naming, saving, supported, error, success, removingPasskeyId, nameMaxLength, getDisplayName, onAdd, onSave, onRemove}"
  >
    <Message v-if="error" severity="error">{{ error }}</Message>
    <Message v-if="success" severity="success">{{ success }}</Message>
    <template v-if="naming">
      <InputText v-model="name" :maxlength="nameMaxLength" placeholder="e.g. Work laptop" />
      <Button label="Skip" text @click="onSave('')" />
      <Button label="Save" :loading="saving" @click="onSave(name)" />
    </template>
    <Button v-else-if="onAdd" label="Add passkey" :disabled="!supported" :loading="adding" @click="onAdd" />
    <DataTable :value="passkeys" :loading="loading" data-key="id" size="small">
      <Column header="Name">
        <template #body="{data}">{{ getDisplayName(data) }}</template>
      </Column>
      <Column>
        <template #body="{data}">
          <template v-if="confirming === data.id">
            Remove this passkey?
            <Button label="Cancel" text @click="confirming = null" />
            <Button
              label="Remove"
              severity="danger"
              :loading="removingPasskeyId === data.id"
              @click="confirming = null; onRemove(data.id)"
            />
          </template>
          <Button v-else-if="onRemove" label="Remove" severity="danger" text @click="confirming = data.id" />
        </template>
      </Column>
    </DataTable>
  </template>
</Passkeys>`,
          vueImports: ['ref'],
        };
      }

      // `tpl` drops false props, but `cardLayout` defaults to true, so a false one is written out explicitly.
      const cardLayout: string[] = bool(args, 'cardLayout') ? [] : [':card-layout="false"'];

      return str(args, 'source') === 'live'
        ? {
            imports: ['Passkeys'],
            otherImports: ["import type {Passkey} from '@thunderid/browser';"],
            script: [
              'const handleAdd = (passkey: Passkey): void => {};',
              'const handleRemove = (passkeyId: string): void => {};',
            ],
            template: tpl('Passkeys', omit(args, 'source', 'empty', 'supported'), {
              extra: [...cardLayout, '@add="handleAdd"', '@remove="handleRemove"'],
            }),
          }
        : {
            imports: ['BasePasskeys'],
            otherImports: ["import type {Passkey} from '@thunderid/browser';"],
            script: [
              'const passkeys = ref<Passkey[]>([]);',
              'const adding = ref(false);',
              'const naming = ref(false);',
              ...handler('handleAdd'),
              ...handler('handleSave'),
              ...handler('handleRemove'),
            ],
            template: tpl('BasePasskeys', omit(args, 'source', 'empty', 'supported'), {
              extra: [
                ...cardLayout,
                ...(bool(args, 'supported') ? [] : [':supported="false"']),
                ':passkeys="passkeys"',
                ':adding="adding"',
                ':naming="naming"',
                '@add="handleAdd"',
                '@save="handleSave"',
                '@remove="handleRemove"',
              ],
            }),
            vueImports: ['ref'],
          };
    },
    controls: [
      SOURCE,
      {control: 'bool', description: 'Wraps the list in a bordered card.', name: 'cardLayout', type: 'boolean'},
      {
        control: 'bool',
        description: 'Base only: shows the empty list.',
        name: 'empty',
        type: 'boolean (playground only)',
      },
      {
        control: 'bool',
        description: 'Base only: whether this browser can create passkeys. Off shows the unsupported-browser state.',
        name: 'supported',
        type: 'boolean',
      },
      {control: 'text', description: 'Heading. Leave empty for the default.', name: 'title', type: 'string'},
    ],
    defaults: {cardLayout: true, empty: false, source: 'base', supported: true, title: ''},
    group: 'User',
    id: 'passkeys',
    live: true,
    name: 'Passkeys',
    render: (args: Args, action: Action): VNode =>
      narrow(
        760,
        str(args, 'source') === 'live'
          ? h(Passkeys, {
              cardLayout: bool(args, 'cardLayout'),
              onAdd: (passkey: Passkey): void => action('add', quoted(passkey.name ?? passkey.id)),
              onRemove: (passkeyId: string): void => action('remove', quoted(passkeyId)),
              title: str(args, 'title') || undefined,
            })
          : h(SamplePasskeys, {
              action,
              cardLayout: bool(args, 'cardLayout'),
              custom: str(args, 'source') === 'custom',
              empty: bool(args, 'empty'),
              key: `${str(args, 'source')}-${bool(args, 'empty')}`,
              supported: bool(args, 'supported'),
              title: str(args, 'title') || undefined,
            }),
      ),
    stories: [
      {args: {}, id: 'base', name: 'Sample passkeys'},
      {args: {empty: true}, id: 'empty', name: 'No passkeys'},
      {args: {supported: false}, id: 'unsupported', name: 'Unsupported browser'},
      {args: {source: 'custom'}, id: 'custom', name: 'Custom rendering'},
      {args: {source: 'live'}, id: 'live', name: 'Signed-in user'},
    ],
  },
];
