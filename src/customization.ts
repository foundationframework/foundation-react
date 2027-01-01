// @ottili/foundation-react — subpath "./customization"
//
// Appearance hooks, and the CSS custom properties a shell applies.
//
// The properties are returned as an object rather than written to `document.documentElement`,
// because a package that wrote to the document could not be used twice on one page — an
// extension host rendering a second product in an iframe-less container is exactly that case —
// and because SSR has no document to write to.

import { useMemo } from 'react';
import type { EffectiveAppearance } from '@ottili/foundation-core/customization';
import { requiresRelayout } from '@ottili/foundation-core/customization';
import { useRuntimeSnapshot } from './context.js';

export const MODULE_ID = 'ottili.foundation.react/customization' as const;

export function useAppearance(): EffectiveAppearance | null {
  return useRuntimeSnapshot().appearance;
}

/**
 * The custom properties for one appearance.
 *
 * `prefers-reduced-motion` is expressed as a duration of zero rather than by omitting the
 * animation, so a component that reads the property gets an animation that completes instantly
 * instead of one that never fires a transition-end event.
 */
export function useAppearanceStyle(): Readonly<Record<string, string>> {
  const appearance = useAppearance();
  return useMemo(() => {
    if (appearance === null) return {};
    return Object.freeze({
      '--ottili-theme': appearance.themeId,
      '--ottili-theme-mode': appearance.themeMode,
      '--ottili-density': appearance.density,
      '--ottili-ui-scale': `${appearance.uiScale / 100}`,
      '--ottili-motion-duration': appearance.reducedMotion ? '0ms' : '150ms',
      '--ottili-contrast': appearance.highContrast ? 'high' : 'normal',
    });
  }, [appearance]);
}

export { requiresRelayout };
