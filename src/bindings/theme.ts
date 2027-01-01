// @ottili/foundation-react — subpath "./bindings/theme"
//
// The theme provider and the appearance hooks.
//
// `ThemeProvider` is a thin wrapper that additionally applies the resolved appearance as CSS
// custom properties to a `data-ottili-theme` root element. It owns no state of its own: the
// appearance comes from the runtime snapshot, which got it from the server, and writing a copy
// here would create a second answer to "what theme is this page in".
//
// SSR-safe: the style object is computed and returned rather than written to `document`, so a
// server render produces the same object a client render does, and the host decides where to put
// it. No `window`/`document` at import time.

import { createElement, useMemo, type ReactNode } from 'react';
import { useAppearance, useAppearanceStyle, requiresRelayout } from '../customization.js';
import type { EffectiveAppearance } from '@ottili/foundation-core/customization';

export const MODULE_ID = 'ottili.foundation.react/bindings/theme' as const;

export { useAppearance, useAppearanceStyle } from '../customization.js';

/** The HTML element tags a theme root may render as. */
export type ThemeRootTag = 'div' | 'main' | 'section' | 'article' | 'aside';

export interface ThemeProviderProps {
  readonly children: ReactNode;
  /** The element tag the theme root renders as. Defaults to `div`; a `main` is common for a shell. */
  readonly as?: ThemeRootTag;
  /** Optional class name appended by the host for its own layout rules. */
  readonly className?: string;
}

/**
 * The active appearance, or `null` before bootstrap.
 *
 * Thin re-export of `useAppearance` so a consumer imports one name from `./bindings` rather than
 * reaching into the runtime subpath.
 */
export function useTheme(): EffectiveAppearance | null {
  return useAppearance();
}

/**
 * The CSS custom properties for the active appearance, or an empty object before bootstrap.
 *
 * This is the binding's own computation over `useAppearanceStyle` (density, scale, motion,
 * contrast). The token-level properties (colours, typography, elevation) come from the design
 * system's `cssVariables` and are applied by the host once it has a token set; this hook owns
 * the properties that are knowable from the appearance alone, which is everything before the
 * first bootstrap lands.
 */
export function useThemeStyles(): Readonly<Record<string, string>> {
  return useAppearanceStyle();
}

/**
 * Whether the appearance changed in a way that needs a full reflow, given the previous one.
 *
 * Delegated to `requiresRelayout` in `foundation-core`; re-exported here so a consumer does not
 * have to import the core package for a boolean.
 */
export { requiresRelayout };

/**
 * The theme provider.
 *
 * Renders its children inside a themable root carrying the current appearance as CSS custom
 * properties and as data attributes. The host is responsible for injecting the design-system
 * stylesheet that reads these properties; this provider guarantees only that the values exist.
 */
export function ThemeProvider(props: ThemeProviderProps): ReactNode {
  const styles = useThemeStyles();
  const appearance = useAppearance();
  const Tag = props.as ?? 'div';
  return createElement(Tag, {
    'data-ottili-theme': appearance?.themeId ?? 'default',
    'data-ottili-mode': appearance?.themeMode ?? 'system',
    'data-ottili-density': appearance?.density ?? 'comfortable',
    'data-ottili-contrast': appearance?.highContrast ? 'high' : 'normal',
    'data-ottili-reduced-motion': appearance?.reducedMotion ? 'true' : 'false',
    className: props.className,
    style: styles,
  }, props.children);
}
