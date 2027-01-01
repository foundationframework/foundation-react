// @ottili/foundation-react — internal
//
// The runtime surface this package binds to, expressed as an interface rather than imported from
// `@ottili/foundation-framework`.
//
// Chapter 15: "No feature package may depend on `foundation-framework`." React bindings are a
// feature package, and the framework composes them — so the edge runs one way and this file is
// how. `FoundationProductRuntime` in `@ottili/foundation-framework/runtime` structurally
// satisfies this interface; a compile-time test in that package asserts it, so the two cannot
// drift without something failing.

import type { FoundationContext } from '@ottili/foundation-core';
import type { DegradedPlan } from '@ottili/foundation-core';
import type { FeatureState } from '@ottili/foundation-contracts/renderer';
import type { ResolvedNavigationItem } from '@ottili/foundation-contracts/manifest';
import type { FoundationActionSummary } from '@ottili/foundation-contracts/bootstrap';
import type { EffectiveAppearance } from '@ottili/foundation-core/customization';
import type { SettingsEntry } from '@ottili/foundation-core/settings';
import type { TelemetryEvent } from '@ottili/foundation-core/observability';

export interface RuntimeSnapshot {
  readonly context: FoundationContext | null;
  readonly state: FeatureState;
  readonly navigation: readonly ResolvedNavigationItem[];
  readonly actions: readonly FoundationActionSummary[];
  readonly settings: readonly SettingsEntry[];
  readonly appearance: EffectiveAppearance | null;
  readonly degraded: readonly DegradedPlan[];
  /** Surfaces a realtime event marked stale; the shell refetches these and nothing else. */
  readonly staleSurfaces: readonly string[];
}

export interface FoundationProductRuntime {
  snapshot(): RuntimeSnapshot;
  subscribe(listener: () => void): () => void;
  emit(event: TelemetryEvent): void;
  translate(key: string, values?: Readonly<Record<string, string | number>>): string;
}
