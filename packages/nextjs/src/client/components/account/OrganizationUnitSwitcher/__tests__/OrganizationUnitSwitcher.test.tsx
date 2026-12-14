// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/**
 * @vitest-environment jsdom
 */

import {cleanup, render, screen, waitFor} from '@testing-library/react';
import {AccessibleOrganizationUnitList} from '@thunderid/node';
import {I18nProvider, OrganizationUnitSwitcherRenderProps, ThemeProvider, ThunderIDContext} from '@thunderid/react';
import {ReactElement, ReactNode} from 'react';
import {Mock, afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

const getAccessibleOrganizationUnitsAction: Mock = vi.fn();
const useThunderID: Mock = vi.fn();

vi.mock('../../../../contexts/ThunderID/useThunderID', () => ({
  default: (): unknown => useThunderID() as unknown,
}));

vi.mock('../../../../../server/actions/account/getAccessibleOrganizationUnitsAction', () => ({
  default: (...args: unknown[]): unknown => getAccessibleOrganizationUnitsAction(...args) as unknown,
}));

const {default: OrganizationUnitSwitcher} = await import('../OrganizationUnitSwitcher');

const page = (overrides: Partial<AccessibleOrganizationUnitList> = {}): AccessibleOrganizationUnitList => ({
  count: 2,
  current: 'ou-acme',
  organizationUnits: [
    {handle: 'acme', id: 'ou-acme', name: 'Acme'},
    {handle: 'globex', id: 'ou-globex', name: 'Globex'},
  ],
  startIndex: 1,
  totalResults: 2,
  ...overrides,
});

const renderWithProviders = (node: ReactNode): ReturnType<typeof render> =>
  render(
    <ThunderIDContext.Provider value={{} as never}>
      <I18nProvider>
        <ThemeProvider>{node}</ThemeProvider>
      </I18nProvider>
    </ThunderIDContext.Provider>,
  );

/** The field that shows the current unit and opens the menu. */
const field = (): HTMLElement => screen.getByRole('button', {name: /^Organization/});

beforeEach(() => {
  vi.clearAllMocks();
  getAccessibleOrganizationUnitsAction.mockResolvedValue({data: page(), success: true});
  useThunderID.mockReturnValue({currentOrganizationUnit: null, isSignedIn: true, preferences: {}});
});

afterEach(() => {
  cleanup();
});

describe('OrganizationUnitSwitcher (Next.js)', () => {
  it('shows the current unit from the loaded page', async () => {
    renderWithProviders(<OrganizationUnitSwitcher />);

    await waitFor(() => expect(field().textContent).toBe('OrganizationAcme'));
  });

  it('shows the current unit from the session when the loaded page does not list it', async () => {
    getAccessibleOrganizationUnitsAction.mockResolvedValue({data: page({current: 'ou-initech'}), success: true});
    useThunderID.mockReturnValue({
      currentOrganizationUnit: {handle: 'initech', id: 'ou-initech', name: 'Initech'},
      isSignedIn: true,
      preferences: {},
    });

    renderWithProviders(<OrganizationUnitSwitcher />);

    await waitFor(() => expect(field().textContent).toBe('OrganizationInitech'));
  });

  it('gives a custom render the session unit name when the loaded page does not list it', async () => {
    getAccessibleOrganizationUnitsAction.mockResolvedValue({data: page({current: 'ou-initech'}), success: true});
    useThunderID.mockReturnValue({
      currentOrganizationUnit: {handle: 'initech', id: 'ou-initech', name: 'Initech'},
      isSignedIn: true,
      preferences: {},
    });
    const renderer: Mock = vi.fn(
      (props: OrganizationUnitSwitcherRenderProps): ReactElement => (
        <span data-testid="current">{props.currentName}</span>
      ),
    );

    renderWithProviders(<OrganizationUnitSwitcher>{renderer}</OrganizationUnitSwitcher>);

    await waitFor(() => expect(screen.getByTestId('current').textContent).toBe('Initech'));
    expect(screen.queryByRole('button', {name: /^Organization/})).toBeNull();
  });
});
