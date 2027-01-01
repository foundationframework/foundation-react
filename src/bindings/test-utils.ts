// @ottili/foundation-react — subpath "./bindings/test-utils"
//
// Test utilities: render a tree with every provider wired, and a renderHook helper.
//
// Tests must exercise the same provider stack a consumer ships, or they measure a facade.
// This helper composes the providers in dependency order (runtime -> theme/i18n/session/
// company/flags) and returns the container plus a `cleanup` that unmounts. It deliberately
// avoids `@testing-library` so the package has no extra runtime dependency; what it needs
// (`react-dom/client`, `act`) ships with React.
//
// SSR-safe: the module itself is pure — the DOM is only touched inside `render`, which is a
// test entry, never an application import.

import { createElement, type ReactNode } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { FoundationProvider } from '../context.js';
import { ThemeProvider } from './theme.js';
import { I18nProvider } from './i18n.js';
import { SessionProvider } from './session.js';
import { CompanyProvider } from './company.js';
import { FeatureFlagProvider } from './flags.js';
import type { FoundationProductRuntime } from '../runtime-port.js';
import type { MessageCatalogue } from '@ottili/foundation-core/i18n';

export const MODULE_ID = 'ottili.foundation.react/bindings/test-utils' as const;

export interface RenderWithProvidersOptions {
  readonly runtime?: FoundationProductRuntime;
  readonly catalogue?: MessageCatalogue;
  readonly onSwitchCompany?: (targetCompanyId: string) => void;
  /** A hook to render without a DOM container. */
  readonly render?: (container: HTMLElement) => ReactNode;
}

interface RenderResult {
  readonly container: HTMLElement;
  readonly cleanup: () => void;
}

/**
 * Render a node inside the full provider stack.
 *
 * Returns the container and a `cleanup` that unmounts. Callers that need to assert on the
 * rendered DOM read `container.textContent` / `container.querySelector(...)`.
 */
export function renderWithProviders(
  node: ReactNode,
  options: RenderWithProvidersOptions = {},
): RenderResult {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const runtime = options.runtime ?? createStubRuntime();
  const tree = wrapWithProviders(node, runtime, options);
  let root: ReturnType<typeof createRoot> | null = null;
  act(() => {
    root = createRoot(container);
    root.render(tree);
  });
  return {
    container,
    cleanup: () => {
      act(() => root?.unmount());
      container.remove();
    },
  };
}

/**
 * Render a hook inside the provider stack, returning its result.
 *
 * The hook is rendered into a throwaway element; its return value is captured in a ref so the
 * caller can assert on it directly.
 */
export function renderHookWithProviders<T>(
  hook: () => T,
  options: RenderWithProvidersOptions = {},
): { readonly result: { readonly current: T | null }; readonly cleanup: () => void } {
  const ref = { current: null as T | null };
  const node = createElement(HookCapture, { hook, ref });
  const { container, cleanup } = renderWithProviders(node, options);
  return { result: ref, cleanup };
}

function HookCapture<T>(props: { readonly hook: () => T; readonly ref: { current: T | null } }) {
  props.ref.current = props.hook();
  return null;
}

function wrapWithProviders(
  node: ReactNode,
  runtime: FoundationProductRuntime,
  options: RenderWithProvidersOptions,
): ReactNode {
  const catalogue = options.catalogue ?? ({} as MessageCatalogue);
  const onSwitchCompany = options.onSwitchCompany ?? (() => {});
  const flags = createElement(FeatureFlagProvider, null, node);
  const company = createElement(CompanyProvider, { onSwitchCompany, children: flags });
  const session = createElement(SessionProvider, null, company);
  const i18n = createElement(I18nProvider, { catalogue, children: session });
  return createElement(
    FoundationProvider,
    { runtime },
    createElement(ThemeProvider, null, i18n),
  );
}

/** A minimal runtime stub for tests; the snapshot carries a resolved context. */
function createStubRuntime(): FoundationProductRuntime {
  return {
    snapshot: () =>
      ({
        context: {
          company: { id: 'co_test', slug: 'test', name: 'Test' },
          actor: { id: 'ac_test', type: 'user' },
          session: {
            status: 'active',
            generation: 1,
            scopeEpoch: 1,
            expiresAt: null,
            assuranceLevel: 'a',
            reauthenticationRequired: false,
          },
          localization: { locale: 'en', timezone: 'UTC', currency: 'EUR' },
          permissions: [],
          entitlements: [],
        },
        state: {},
        navigation: [],
        actions: [],
        settings: [],
        appearance: null,
        degraded: [],
        staleSurfaces: [],
      }) as never,
    subscribe: () => () => {},
    emit: () => {},
    translate: (key: string) => key,
  };
}
