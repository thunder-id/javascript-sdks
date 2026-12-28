// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {deepMerge, resolveLocaleDisplayName} from '@thunderid/browser';
import LOGO_SVG from './logo';
import STYLES from './styles';
import SECTIONS, {RAW_SECTION_ID} from '../constants/sections';
import {
  DevtoolsApplyMode,
  DevtoolsConfig,
  DevtoolsField,
  DevtoolsFieldOption,
  DevtoolsLanguages,
  DevtoolsOptions,
  DevtoolsSection,
  DevtoolsUnmount,
} from '../models/devtools';
import formatConfigSource from '../utils/formatConfigSource';
import {clearOverrides, loadOpen, loadOverrides, saveOpen, saveOverrides} from '../utils/overridesStore';
import {flatten, getAt, isPlainObject, setAt, unsetAt} from '../utils/path';
import sanitizeOverrides, {RELATIVE_URL_KEYS, isHttpUrl, isSameOriginPath} from '../utils/sanitizeOverrides';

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

const isAllowedUrl = (path: string, value: string): boolean =>
  isHttpUrl(value) || (RELATIVE_URL_KEYS.has(path) && isSameOriginPath(value));

/**
 * Theme and language never touch the session: they apply straight away.
 */
const isLivePreference = (path: string): boolean =>
  path.startsWith('preferences.theme.') || path.startsWith('preferences.i18n.');

/**
 * How a change to a setting takes effect. A setting with no control of its own is placed by where it
 * lives: theme and language straight away, other preferences on Apply, and anything else could be
 * anything, so it is applied the cautious way.
 */
const applyModeOf = (path: string): DevtoolsApplyMode => {
  const known: DevtoolsApplyMode | undefined = APPLY_BY_PATH.get(path);

  if (known) return known;
  if (isLivePreference(path)) return 'live';

  return path.startsWith('preferences.') ? 'reinitialize' : 'reload';
};

const strongest = (modes: DevtoolsApplyMode[]): DevtoolsApplyMode | null => {
  if (modes.length === 0) return null;
  if (modes.includes('reload')) return 'reload';

  return modes.includes('reinitialize') ? 'reinitialize' : 'live';
};

const changedPaths = (from: DevtoolsConfig, to: DevtoolsConfig): string[] => {
  const before: Record<string, unknown> = flatten(from);
  const after: Record<string, unknown> = flatten(to);

  return Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).filter(
    (path: string) => JSON.stringify(before[path]) !== JSON.stringify(after[path]),
  );
};

const describeError = (error: unknown): string => (error instanceof Error ? error.message : String(error));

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
  // An SDK whose configuration lives on a server changes only theme and language while it runs.
  const isEditable = (path: string): boolean => !preferencesOnly || isLivePreference(path);
  // What this SDK cannot change at runtime is never kept, wherever it came from.
  const withinScope = (overrides: DevtoolsConfig): DevtoolsConfig => {
    if (!preferencesOnly) return overrides;

    return Object.entries(flatten(overrides)).reduce(
      (kept: DevtoolsConfig, [path, value]: [string, unknown]) => (isEditable(path) ? setAt(kept, path, value) : kept),
      {},
    );
  };

  const stored: DevtoolsConfig = loadOverrides(vendor);
  let open: boolean = loadOpen(vendor) ?? initialOpen;
  let sectionId: string = SECTIONS[0].id;
  // The configuration the SDK reports it is running with.
  let base: DevtoolsConfig = {};
  // What the panel has changed, including changes not applied yet.
  let draft: DevtoolsConfig = withinScope(stored);
  // The changes the SDK is running with. Stored changes count only once the SDK has taken them again.
  let applied: DevtoolsConfig = {};
  // The JSON as typed, kept while it is not valid so that it survives a switch of section.
  let rawText: string | null = null;
  let rawError = '';
  // Fields whose text is not an address the panel accepts, with that text. Apply waits for them.
  const invalidFields = new Map<string, string>();
  let applying = false;
  let status = '';
  let disposed = false;

  if (JSON.stringify(draft) !== JSON.stringify(stored)) saveOverrides(draft, vendor);

  /**
   * A setting that is no longer overridden goes back to what the app had. Re-initializing only adds to
   * the configuration, so it is sent back explicitly, and one the app never set needs a fresh start.
   * Preferences need neither: each update replaces the earlier one.
   */
  const restoreOf = (from: DevtoolsConfig, to: DevtoolsConfig): {canRestore: boolean; restore: DevtoolsConfig} =>
    changedPaths(from, to)
      .filter((path: string) => getAt(to, path) === undefined && !path.startsWith('preferences.'))
      .reduce(
        (result: {canRestore: boolean; restore: DevtoolsConfig}, path: string) => {
          const original: unknown = getAt(base, path);

          return original === undefined
            ? {...result, canRestore: false}
            : {...result, restore: setAt(result.restore, path, original)};
        },
        {canRestore: true, restore: {}},
      );

  const modeFor = (from: DevtoolsConfig, to: DevtoolsConfig): DevtoolsApplyMode | null => {
    const mode: DevtoolsApplyMode | null = strongest(changedPaths(from, to).map(applyModeOf));

    return mode && mode !== 'reload' && !restoreOf(from, to).canRestore ? 'reload' : mode;
  };

  const pendingMode = (): DevtoolsApplyMode | null => modeFor(applied, draft);

  const blocker = (): string => {
    if (rawError) return 'Fix the JSON under Everything else first.';
    if (invalidFields.size > 0) return `Fix the address in ${Array.from(invalidFields.keys()).join(', ')} first.`;

    return '';
  };

  /**
   * What re-initializing takes to go from one set of changes to another: the changes themselves, what
   * no longer is overridden, and, when any changed, the full preferences, which replace the earlier ones.
   */
  const updateFor = (from: DevtoolsConfig, to: DevtoolsConfig): DevtoolsConfig => {
    const {restore} = restoreOf(from, to);
    const {preferences, ...rest} = to;
    const update: DevtoolsConfig = deepMerge(restore, rest);

    if (!changedPaths(from, to).some((path: string) => path.startsWith('preferences.'))) return update;

    return {...update, preferences: isPlainObject(preferences) ? preferences : {}};
  };

  const baseValue = (field: DevtoolsField): unknown => getAt(base, field.path) ?? field.defaultValue;

  const currentValue = (field: DevtoolsField): unknown => getAt(draft, field.path) ?? baseValue(field);

  const readLanguages = (): DevtoolsLanguages => {
    try {
      return adapter.getLanguages?.() ?? {available: []};
    } catch {
      return {available: []};
    }
  };

  // The languages configured for the application, as the SDK's language switcher offers them. Until
  // any are configured, or while they load, only the current language is offered.
  const languageOptions = (field: DevtoolsField): DevtoolsFieldOption[] => {
    const {available, current} = readLanguages();
    const codes: string[] = available.length > 0 ? [...available] : ([current].filter(Boolean) as string[]);
    const selected: string = asText(currentValue(field));

    // A value set earlier stays visible, so the control shows what is in effect.
    if (selected && !codes.includes(selected)) codes.push(selected);

    return [
      {label: 'Not set', value: ''},
      ...codes.map((code: string) => {
        const name: string = resolveLocaleDisplayName(code, code) || code;
        const unlisted: boolean = available.length > 0 && !available.includes(code);

        return {label: unlisted ? `${name} (not configured)` : name, value: code};
      }),
    ];
  };

  const languageNote = (): string =>
    readLanguages().available.length > 0
      ? 'The languages configured for this application on the server, the same ones the SDK’s language switcher offers.'
      : 'No languages are configured for this application on the server yet, so only the current one is offered. Configure them on the server to switch between them here.';

  let render: () => void = noop;
  let refresh: () => void = noop;

  // Live changes go out in order, each from what the one before left running.
  let liveQueue: Promise<void> = Promise.resolve();

  const applyLive = (): void => {
    liveQueue = liveQueue.then(async (): Promise<void> => {
      // Only the live changes go out: other pending preferences wait for Apply.
      const next: DevtoolsConfig = changedPaths(applied, draft)
        .filter((path: string) => applyModeOf(path) === 'live')
        .reduce((result: DevtoolsConfig, path: string) => {
          const value: unknown = getAt(draft, path);

          return value === undefined ? unsetAt(result, path) : setAt(result, path, value);
        }, applied);
      const preferences: unknown = next.preferences;

      try {
        await adapter.apply({preferences: isPlainObject(preferences) ? preferences : {}});
        applied = next;
        status = saveOverrides(applied, vendor) ? '' : 'Applied, but it could not be kept for the next page load.';
      } catch (error) {
        status = `Could not apply: ${describeError(error)}`;
      }
      refresh();
    });
  };

  const change = (field: DevtoolsField, value: unknown): void => {
    const unchanged: boolean = value === '' || value === undefined || asText(value) === asText(getAt(base, field.path));

    draft = unchanged ? unsetAt(draft, field.path) : setAt(draft, field.path, value);
    status = '';

    if (field.apply === 'live') {
      applyLive();
    } else {
      refresh();
    }
  };

  const applyAll = async (): Promise<void> => {
    if (applying || blocker()) return;

    // What goes out is fixed now: edits made while it is applied stay pending.
    const edited: DevtoolsConfig = draft;
    const submitted: DevtoolsConfig = withinScope(sanitizeOverrides(edited));
    const from: DevtoolsConfig = applied;
    const mode: DevtoolsApplyMode | null = modeFor(from, submitted);

    if (!mode) return;

    applying = true;
    refresh();

    try {
      if (mode === 'reload') {
        // The session belongs to the old server or client, so it goes first. The new configuration is
        // kept only then, and the page reloads only if it was kept.
        await adapter.clearSession?.();
        if (!saveOverrides(submitted, vendor)) {
          status = 'Could not keep the changes in this tab’s storage, so the page was not reloaded.';
          return;
        }
        reload();

        return;
      }
      await adapter.apply(updateFor(from, submitted));
      applied = submitted;
      // Untouched since, the draft becomes what was applied, without anything the panel refused.
      if (draft === edited) draft = submitted;
      // Kept for the next page load only once the SDK has taken it.
      status = saveOverrides(applied, vendor)
        ? 'Applied.'
        : 'Applied, but it could not be kept for the next page load.';
    } catch (error) {
      status = `Could not apply: ${describeError(error)}`;
    } finally {
      applying = false;
      refresh();
    }
  };

  const reset = async (): Promise<void> => {
    if (!clearOverrides(vendor)) {
      status = 'Could not clear this tab’s storage, so nothing was reset.';
      refresh();

      return;
    }
    // Re-initializing only ever adds to the configuration, so going back to the app's own means
    // starting the SDK again.
    // Theme and language have nothing to do with the session, so undoing only those keeps it.
    if (Object.keys(flatten({...applied, ...draft})).some((path: string) => !path.startsWith('preferences.'))) {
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
        (field.optionsFrom === 'languages' ? languageOptions(field) : (field.options ?? [])).map(
          (option: DevtoolsFieldOption) => el('option', {value: option.value}, [option.label]),
        ),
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

      const message: HTMLElement = el('span', {class: 'error', id: `${id}-error`});
      const describe = (invalid: boolean): void => {
        input.setAttribute('aria-invalid', String(invalid));
        message.textContent = invalid
          ? RELATIVE_URL_KEYS.has(field.path)
            ? 'Enter an http or https address, or a path on this app such as /signin.'
            : 'Enter an http or https address.'
          : '';
      };

      input.setAttribute('aria-describedby', `${id}-key ${id}-error`);
      input.value = invalidFields.get(field.label) ?? asText(value);
      describe(invalidFields.has(field.label));
      input.addEventListener('input', () => {
        const text: string = input.value.trim();
        const invalid: boolean = field.control === 'url' && text !== '' && !isAllowedUrl(field.path, text);

        describe(invalid);
        // An address the panel does not accept is never stored or applied, and Apply waits for it.
        if (invalid) {
          invalidFields.set(field.label, input.value);
          status = '';
          refresh();
        } else {
          invalidFields.delete(field.label);
          change(field, text);
        }
      });
      control = el('div', {class: 'stack'}, [input, message]);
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

    textarea.value = rawText ?? JSON.stringify(withoutFields(draft), null, 2);
    textarea.setAttribute('aria-describedby', 'raw-note raw-error');
    textarea.setAttribute('aria-invalid', String(rawError !== ''));
    textarea.addEventListener('input', () => {
      try {
        const parsed: unknown = JSON.parse(textarea.value.trim() || '{}');

        if (!isPlainObject(parsed)) throw new Error('Not an object');
        draft = deepMerge(withinScope(sanitizeOverrides(parsed)), onlyFields(draft));
        rawText = null;
        rawError = '';
      } catch {
        rawText = textarea.value;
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
      const note: string | undefined = section.id === 'language' ? languageNote() : section.note;

      if (note) main.append(el('p', {class: 'note'}, [note]));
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
      const failed = (): void => {
        status = 'Could not copy. Select the code instead.';
        refresh();
      };

      // The clipboard API needs a secure context, which a development server does not always have.
      if (typeof navigator.clipboard?.writeText !== 'function') {
        failed();

        return;
      }
      navigator.clipboard.writeText(formatConfigSource(draft)).then(() => {
        status = 'Copied.';
        refresh();
      }, failed);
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

      const blocked: string = blocker();

      applyButton.textContent = mode === 'reload' ? 'Apply and reload' : 'Apply';
      applyButton.disabled = mode === null || blocked !== '' || applying;
      resetButton.disabled = Object.keys(draft).length === 0 && Object.keys(applied).length === 0;
      copyButton.disabled = Object.keys(draft).length === 0;
      code.textContent = formatConfigSource(draft);

      if (status) {
        statusLine.textContent = status;
      } else if (blocked && mode !== null) {
        statusLine.textContent = blocked;
      } else if (applying) {
        statusLine.textContent = 'Applying…';
      } else if (mode === 'reload') {
        statusLine.textContent = 'Applying signs you out and reloads the page.';
      } else {
        statusLine.textContent = 'The panel keeps its changes in this browser tab only. Your code is not changed.';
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
      // The stored changes count as running only once the SDK has taken them again. If it does not,
      // they stay pending, so Apply can retry them.
      if (Object.keys(draft).length > 0) {
        const submitted: DevtoolsConfig = draft;

        await adapter.apply(updateFor({}, submitted));
        applied = submitted;
      }
    } catch (error) {
      status = `Could not apply: ${describeError(error)}`;
    }
    render();
  })().catch(noop);

  return (): void => {
    disposed = true;
    host.remove();
  };
};

export default createPanel;
