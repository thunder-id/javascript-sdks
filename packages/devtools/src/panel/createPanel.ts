// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import LOGO_SVG from './logo';
import STYLES from './styles';
import SECTIONS, {RAW_SECTION_ID} from '../constants/sections';
import {
  DevtoolsApplyMode,
  DevtoolsConfig,
  DevtoolsField,
  DevtoolsFieldOption,
  DevtoolsOptions,
  DevtoolsSection,
  DevtoolsUnmount,
} from '../models/devtools';
import formatConfigSource from '../utils/formatConfigSource';
import {clearOverrides, loadOpen, loadOverrides, saveOpen, saveOverrides} from '../utils/overridesStore';
import {flatten, getAt, isPlainObject, setAt, unsetAt} from '../utils/path';
import sanitizeOverrides from '../utils/sanitizeOverrides';

type Attributes = Record<string, string | undefined>;

const FIELD_PATHS: string[] = SECTIONS.flatMap((section: DevtoolsSection) =>
  section.fields.map((field: DevtoolsField) => field.path),
);

const APPLY_BY_PATH: ReadonlyMap<string, DevtoolsApplyMode> = new Map(
  SECTIONS.flatMap((section: DevtoolsSection) =>
    section.fields.map((field: DevtoolsField): [string, DevtoolsApplyMode] => [field.path, field.apply]),
  ),
);

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Attributes = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] => {
  const node: HTMLElementTagNameMap[K] = document.createElement(tag);

  Object.keys(attributes).forEach((name: string) => {
    const value: string | undefined = attributes[name];

    if (value !== undefined) node.setAttribute(name, value);
  });
  node.append(...children);

  return node;
};

const logo = (): Element => {
  const holder: HTMLElement = el('span');

  // The markup is a constant of this package, never data.
  holder.innerHTML = LOGO_SVG;

  return holder.firstElementChild!;
};

const noop = (): void => undefined;

const asText = (value: unknown): string => {
  if (Array.isArray(value)) return value.join(' ');
  if (value === undefined || value === null) return '';

  return typeof value === 'string' ? value : JSON.stringify(value);
};

const isHttpUrl = (value: string): boolean => {
  try {
    const {protocol} = new URL(value);

    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

/**
 * The part of the overrides that has no control of its own, which the last section edits as JSON.
 */
const withoutFields = (overrides: DevtoolsConfig): DevtoolsConfig =>
  FIELD_PATHS.reduce((rest: DevtoolsConfig, path: string) => unsetAt(rest, path), overrides);

const onlyFields = (overrides: DevtoolsConfig): DevtoolsConfig =>
  FIELD_PATHS.reduce((kept: DevtoolsConfig, path: string) => {
    const value: unknown = getAt(overrides, path);

    return value === undefined ? kept : setAt(kept, path, value);
  }, {});

const mergeConfig = (target: DevtoolsConfig, source: DevtoolsConfig): DevtoolsConfig => {
  const result: DevtoolsConfig = {...target};

  Object.keys(source).forEach((key: string) => {
    const value: unknown = source[key];
    const existing: unknown = result[key];

    result[key] = isPlainObject(value) && isPlainObject(existing) ? mergeConfig(existing, value) : value;
  });

  return result;
};

/**
 * Draws the devtools button and panel into the page and wires them to the SDK through the adapter.
 *
 * @param reload - Reloads the page. Replaced in tests.
 */
const createPanel = (
  {adapter, initialOpen = false, position = 'bottom-right', vendor}: DevtoolsOptions,
  reload: () => void = (): void => window.location.reload(),
): DevtoolsUnmount => {
  const host: HTMLElement = el('div', {'data-devtools-root': ''});
  const shadow: ShadowRoot = host.attachShadow({mode: 'open'});
  const root: HTMLElement = el('div', {class: 'root'});
  const style: HTMLStyleElement = el('style');

  style.textContent = STYLES;
  shadow.append(style, root);

  const preferencesOnly: boolean = adapter.scope === 'preferences';
  const isEditable = (path: string): boolean => !preferencesOnly || path.startsWith('preferences.');
  // What this SDK cannot change at runtime is never kept, wherever it came from.
  const withinScope = (overrides: DevtoolsConfig): DevtoolsConfig => {
    if (!preferencesOnly) return overrides;

    return isPlainObject(overrides.preferences) ? {preferences: overrides.preferences} : {};
  };

  let open: boolean = loadOpen(vendor) ?? initialOpen;
  let sectionId: string = SECTIONS[0].id;
  // What the app itself configured, before the panel's changes.
  let base: DevtoolsConfig = {};
  // What the panel has changed, including changes not applied yet.
  let draft: DevtoolsConfig = withinScope(loadOverrides(vendor));
  // The changes the SDK is running with.
  let applied: DevtoolsConfig = draft;
  let rawError = '';
  let status = '';
  let disposed = false;

  const pendingPaths = (): string[] => {
    const before: Record<string, unknown> = flatten(applied);
    const after: Record<string, unknown> = flatten(draft);

    return Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).filter(
      (path: string) => JSON.stringify(before[path]) !== JSON.stringify(after[path]),
    );
  };

  // A change with no control of its own could be anything, so it is applied the cautious way.
  const pendingMode = (): DevtoolsApplyMode | null => {
    const modes: DevtoolsApplyMode[] = pendingPaths().map((path: string) => APPLY_BY_PATH.get(path) ?? 'reload');

    if (modes.length === 0) return null;
    if (modes.includes('reload')) return 'reload';

    return modes.includes('reinitialize') ? 'reinitialize' : 'live';
  };

  const baseValue = (field: DevtoolsField): unknown => getAt(base, field.path) ?? field.defaultValue;

  const currentValue = (field: DevtoolsField): unknown => getAt(draft, field.path) ?? baseValue(field);

  let render: () => void = noop;
  let refresh: () => void = noop;

  const applyLive = async (): Promise<void> => {
    const preferences: unknown = draft.preferences;

    try {
      await adapter.apply({preferences: isPlainObject(preferences) ? preferences : {}});
      // Only the live part is now running: anything else stays pending until Apply.
      applied = mergeConfig(unsetAt(applied, 'preferences'), isPlainObject(preferences) ? {preferences} : {});
      saveOverrides(applied, vendor);
      status = '';
    } catch (error) {
      status = `Could not apply: ${error instanceof Error ? error.message : String(error)}`;
    }
    refresh();
  };

  const change = (field: DevtoolsField, value: unknown): void => {
    const unchanged: boolean = value === '' || value === undefined || asText(value) === asText(getAt(base, field.path));

    draft = unchanged ? unsetAt(draft, field.path) : setAt(draft, field.path, value);
    status = '';

    if (field.apply === 'live') {
      applyLive().catch(noop);
    } else {
      refresh();
    }
  };

  const applyAll = async (): Promise<void> => {
    const mode: DevtoolsApplyMode | null = pendingMode();

    if (!mode || rawError) return;

    draft = withinScope(sanitizeOverrides(draft));
    saveOverrides(draft, vendor);

    try {
      if (mode === 'reload') {
        await adapter.clearSession?.();
        reload();

        return;
      }
      await adapter.apply(draft);
      applied = draft;
      status = 'Applied.';
    } catch (error) {
      status = `Could not apply: ${error instanceof Error ? error.message : String(error)}`;
    }
    refresh();
  };

  const reset = async (): Promise<void> => {
    clearOverrides(vendor);
    // Re-initializing only ever adds to the configuration, so going back to the app's own means
    // starting the SDK again.
    // Theme and language have nothing to do with the session, so undoing only those keeps it.
    if (Object.keys(flatten(applied)).some((path: string) => !path.startsWith('preferences.'))) {
      await adapter.clearSession?.();
    }
    reload();
  };

  const focusIn = (selector: string): void => {
    const target: Element | null = shadow.querySelector(selector);

    if (target instanceof HTMLElement) target.focus();
  };

  const setOpen = (next: boolean): void => {
    open = next;
    saveOpen(open, vendor);
    render();
    focusIn(open ? '.close' : '.bubble');
  };

  const renderField = (field: DevtoolsField, index: number): HTMLElement[] => {
    const id = `field-${index}`;
    const value: unknown = currentValue(field);
    const nodes: HTMLElement[] = [];

    if (field.group) nodes.push(el('h3', {class: 'group'}, [field.group]));

    if (field.control === 'toggle') {
      const input: HTMLInputElement = el('input', {id, type: 'checkbox'});

      input.disabled = !isEditable(field.path);

      input.checked = value === true;
      input.addEventListener('change', () => {
        // Back to what the app or the SDK had: nothing to override.
        change(field, input.checked === (baseValue(field) === true) ? undefined : input.checked);
      });
      nodes.push(
        el('label', {class: 'toggle', for: id}, [
          input,
          el('span', {class: 'text'}, [
            el('span', {class: 'name'}, [field.label]),
            el('span', {class: 'key mono'}, [field.path]),
          ]),
        ]),
      );

      return nodes;
    }

    // The key is the control's description, not part of its name.
    const label: HTMLElement = el('div', {class: 'label'}, [
      el('label', {for: id}, [field.label]),
      el('span', {class: 'key mono', id: `${id}-key`, title: field.path}, [field.path]),
    ]);
    let control: HTMLElement;

    if (field.control === 'select') {
      const select: HTMLSelectElement = el(
        'select',
        {'aria-describedby': `${id}-key`, id},
        (field.options ?? []).map((option: DevtoolsFieldOption) => el('option', {value: option.value}, [option.label])),
      );

      select.value = asText(value);
      select.addEventListener('change', () => change(field, select.value));
      control = select;
    } else if (field.control === 'color') {
      const text: string = asText(value);
      const input: HTMLInputElement = el('input', {'aria-describedby': `${id}-key`, id, type: 'color'});
      const readout: HTMLElement = el('span', {class: 'mono'}, [text || 'Default']);

      if (/^#[0-9a-f]{6}$/i.test(text)) input.value = text;
      input.addEventListener('input', () => {
        readout.textContent = input.value;
        change(field, input.value);
      });
      control = el('div', {class: 'inline'}, [input, readout]);
    } else if (field.control === 'range') {
      const unit: string = field.unit ?? '';
      const amount: number = parseFloat(asText(value));
      const input: HTMLInputElement = el('input', {
        'aria-describedby': `${id}-key`,
        id,
        max: String(field.max ?? 100),
        min: String(field.min ?? 0),
        type: 'range',
      });
      const readout: HTMLElement = el('span', {class: 'mono'}, [Number.isNaN(amount) ? 'Default' : `${amount}${unit}`]);

      input.value = String(Number.isNaN(amount) ? (field.min ?? 0) : amount);
      input.addEventListener('input', () => {
        readout.textContent = `${input.value}${unit}`;
        change(field, `${input.value}${unit}`);
      });
      control = el('div', {class: 'inline'}, [input, readout]);
    } else {
      const input: HTMLInputElement = el('input', {
        'aria-describedby': `${id}-key`,
        autocomplete: 'off',
        class: 'mono',
        id,
        placeholder: field.placeholder,
        spellcheck: 'false',
        type: 'text',
      });

      input.value = asText(value);
      input.addEventListener('input', () => {
        const text: string = input.value.trim();
        const invalid: boolean = field.control === 'url' && text !== '' && !isHttpUrl(text);

        input.setAttribute('aria-invalid', String(invalid));
        // An address that is not http or https is never stored or applied.
        if (!invalid) change(field, text);
      });
      control = input;
    }

    if (!isEditable(field.path)) {
      control
        .querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')
        .forEach((item: HTMLInputElement | HTMLSelectElement) => {
          item.disabled = true;
        });
      if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement) control.disabled = true;
    }

    nodes.push(el('div', {class: 'field'}, [label, control]));

    return nodes;
  };

  const renderRaw = (): HTMLElement[] => {
    const textarea: HTMLTextAreaElement = el('textarea', {class: 'mono', id: 'raw', spellcheck: 'false'});
    const error: HTMLElement = el('p', {class: 'error', id: 'raw-error', role: 'alert'}, [rawError]);

    textarea.value = JSON.stringify(withoutFields(draft), null, 2);
    textarea.setAttribute('aria-describedby', 'raw-note raw-error');
    textarea.addEventListener('input', () => {
      try {
        const parsed: unknown = JSON.parse(textarea.value.trim() || '{}');

        if (!isPlainObject(parsed)) throw new Error('Not an object');
        draft = mergeConfig(withinScope(sanitizeOverrides(parsed)), onlyFields(draft));
        rawError = '';
      } catch {
        rawError = 'This is not a JSON object yet, so it is not applied.';
      }
      textarea.setAttribute('aria-invalid', String(rawError !== ''));
      error.textContent = rawError;
      status = '';
      refresh();
    });

    return [
      el('div', {class: 'field', style: 'flex:1'}, [
        el('div', {class: 'label'}, [
          el('label', {for: 'raw'}, ['Everything else, as JSON']),
          el('span', {class: 'key mono'}, ['merged into the configuration']),
        ]),
        textarea,
      ]),
      error,
      el('p', {class: 'note', id: 'raw-note'}, [
        preferencesOnly
          ? 'Only preferences can be changed here, such as other theme values. The rest of the configuration is set on the server in this SDK.'
          : 'For settings with no control of their own, such as sign-in options, token request parameters and other theme values. A client secret is never accepted here.',
      ]),
    ];
  };

  render = (): void => {
    if (disposed) return;
    root.replaceChildren();

    if (!open) {
      const dot: HTMLElement = el('span', {'aria-hidden': 'true', class: 'dot'});
      const bubble: HTMLButtonElement = el(
        'button',
        {
          'aria-expanded': 'false',
          'aria-label': 'Open ThunderID devtools',
          class: 'bubble',
          'data-position': position,
          type: 'button',
        },
        [logo(), dot],
      );

      bubble.addEventListener('click', () => setOpen(true));
      root.append(bubble);
      refresh = noop;

      return;
    }

    const section: DevtoolsSection | undefined = SECTIONS.find((item: DevtoolsSection) => item.id === sectionId);
    const tabs: HTMLElement = el('nav', {'aria-label': 'Devtools sections', class: 'tabs'});

    [
      ...SECTIONS.map(({id, label}: DevtoolsSection) => ({id, label})),
      {id: RAW_SECTION_ID, label: 'Everything else'},
    ].forEach(({id, label}: {id: string; label: string}) => {
      const tab: HTMLButtonElement = el(
        'button',
        {'aria-current': String(id === sectionId), class: 'tab', type: 'button'},
        [label],
      );

      tab.addEventListener('click', () => {
        sectionId = id;
        render();
        focusIn('.tab[aria-current="true"]');
      });
      tabs.append(tab);
    });

    const main: HTMLElement = el('div', {class: 'main'});

    if (section) {
      main.append(el('div', {class: 'grid'}, section.fields.flatMap(renderField)));
      if (section.note) main.append(el('p', {class: 'note'}, [section.note]));
      if (section.fields.some((field: DevtoolsField) => !isEditable(field.path))) {
        main.append(
          el('p', {class: 'note'}, ['These are set on the server in this SDK, so they are shown here for reference.']),
        );
      }
    } else {
      main.append(...renderRaw());
    }

    const applyButton: HTMLButtonElement = el('button', {class: 'btn', type: 'button'});
    const resetButton: HTMLButtonElement = el('button', {class: 'btn secondary', type: 'button'}, [
      'Reset to the app’s own',
    ]);
    const statusLine: HTMLElement = el('span', {'aria-live': 'polite', class: 'note', role: 'status'});

    applyButton.addEventListener('click', () => {
      applyAll().catch(noop);
    });
    resetButton.addEventListener('click', () => {
      reset().catch(noop);
    });
    main.append(el('div', {class: 'actions'}, [applyButton, resetButton, statusLine]));

    const code: HTMLElement = el('pre', {class: 'mono', tabindex: '0'});
    const copyButton: HTMLButtonElement = el('button', {class: 'btn secondary', type: 'button'}, ['Copy']);

    copyButton.addEventListener('click', () => {
      navigator.clipboard?.writeText(formatConfigSource(draft)).then(
        () => {
          status = 'Copied.';
          refresh();
        },
        () => {
          status = 'Could not copy. Select the code instead.';
          refresh();
        },
      );
    });

    const closeButton: HTMLButtonElement = el(
      'button',
      {'aria-label': 'Close ThunderID devtools', class: 'btn secondary icon close', type: 'button'},
      ['✕'],
    );

    closeButton.addEventListener('click', () => setOpen(false));

    const panel: HTMLElement = el('section', {'aria-label': 'ThunderID devtools', class: 'panel'}, [
      el('div', {class: 'head'}, [
        logo(),
        el('h2', {}, ['ThunderID devtools']),
        el('span', {class: 'mono muted'}, [asText(getAt(base, 'baseUrl'))]),
        el('span', {class: 'note'}, ['Development only. Not part of a production build.']),
        closeButton,
      ]),
      el('div', {class: 'body'}, [
        tabs,
        main,
        el('div', {class: 'side'}, [
          el('div', {class: 'top'}, [el('h3', {}, ['To keep these, copy into your configuration']), copyButton]),
          code,
        ]),
      ]),
    ]);

    panel.addEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    });
    root.append(panel);

    refresh = (): void => {
      const mode: DevtoolsApplyMode | null = pendingMode();

      applyButton.textContent = mode === 'reload' ? 'Apply and reload' : 'Apply';
      applyButton.disabled = mode === null || rawError !== '';
      resetButton.disabled = Object.keys(draft).length === 0 && Object.keys(applied).length === 0;
      copyButton.disabled = Object.keys(draft).length === 0;
      code.textContent = formatConfigSource(draft);

      if (status) {
        statusLine.textContent = status;
      } else if (mode === 'reload') {
        statusLine.textContent = 'Applying signs you out and reloads the page.';
      } else {
        statusLine.textContent = 'Kept in this browser tab only. Your code is not changed.';
      }
    };
    refresh();
  };

  document.body.append(host);
  render();

  (async (): Promise<void> => {
    // A mount that is undone straight away, as React's strict mode does, applies nothing.
    await Promise.resolve();
    if (disposed) return;

    try {
      base = (await adapter.getConfig()) ?? {};
      if (disposed) return;
      if (Object.keys(applied).length > 0) await adapter.apply(applied);
    } catch (error) {
      status = `Could not apply: ${error instanceof Error ? error.message : String(error)}`;
    }
    render();
  })().catch(noop);

  return (): void => {
    disposed = true;
    host.remove();
  };
};

export default createPanel;
