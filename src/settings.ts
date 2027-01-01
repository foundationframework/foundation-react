// @ottili/foundation-react — subpath "./settings"
//
// Settings hooks: the visible sections, the deep-link resolver and the unsaved guard.
//
// The guard is the part worth reading. `useUnsavedGuard` returns the blocking fields rather than
// installing a `beforeunload` handler, because a package that installed one would decide for
// every host how the confirmation looks and would fight the host's own router. The host owns the
// interruption; this owns the question of whether there is anything to interrupt for.

import { useCallback, useMemo, useState } from 'react';
import {
  CLEAN_UNSAVED_STATE,
  blockingFields,
  clearDirty,
  groupSettings,
  resolveSettingsRoute,
  saveModeFor,
  searchSettings,
  trackChange,
} from '@ottili/foundation-core/settings';
import type {
  DirtyField,
  SaveMode,
  SettingsEntry,
  SettingsGroup,
  SettingsMatch,
  UnsavedState,
} from '@ottili/foundation-core/settings';
import type { SettingsSectionContribution } from '@ottili/foundation-contracts/manifest';
import { useFoundationRuntime, useRuntimeSnapshot } from './context.js';

export const MODULE_ID = 'ottili.foundation.react/settings' as const;

export function useSettingsSections(): readonly SettingsEntry[] {
  return useRuntimeSnapshot().settings;
}

export function useSettingsGroups(): readonly SettingsGroup[] {
  const sections = useSettingsSections();
  return useMemo(() => groupSettings(sections), [sections]);
}

export function useSettingsSearch(query: string): readonly SettingsMatch[] {
  const sections = useSettingsSections();
  const runtime = useFoundationRuntime();
  return useMemo(
    () => searchSettings(sections, query, (key) => runtime.translate(key)),
    [sections, query, runtime],
  );
}

export function useSettingsRoute(route: string): SettingsEntry | null {
  const sections = useSettingsSections();
  return useMemo(() => resolveSettingsRoute(sections, route), [sections, route]);
}

export interface UnsavedGuard {
  readonly state: UnsavedState;
  readonly saveMode: SaveMode;
  /** Fields that must be saved or discarded before leaving. Empty means leaving is safe. */
  readonly blocking: readonly DirtyField[];
  readonly track: (field: DirtyField) => void;
  readonly clear: (paths?: readonly string[]) => void;
}

export function useUnsavedGuard(section: SettingsSectionContribution): UnsavedGuard {
  const [state, setState] = useState<UnsavedState>(CLEAN_UNSAVED_STATE);
  const track = useCallback((field: DirtyField) => {
    setState((current) => trackChange(current, field));
  }, []);
  const clear = useCallback((paths?: readonly string[]) => {
    setState((current) => clearDirty(current, paths));
  }, []);
  return {
    state,
    saveMode: saveModeFor(section),
    blocking: blockingFields(state, section),
    track,
    clear,
  };
}
