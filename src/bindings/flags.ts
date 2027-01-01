// @ottili/foundation-react — subpath "./bindings/flags"
//
// The feature-flag provider and the flag hooks.
//
// Flags are entitlements, not preferences: a flag is "is this capability licensed for this
// company in this context", and the authority for that is the bootstrap's authorization
// snapshot, not a client-side toggle. This provider is the React adapter that exposes one
// `useFeatureFlag` instead of every component reaching for the snapshot's entitlement map. It
// owns no state of its own — the flags come from the runtime, and a provider that cached them
// would show a stale entitlement after a license change.
//
// SSR-safe: the flag set is read from the snapshot, so a server render and a client render
// answer the same question; nothing reads `window`/`document` at import time.

import { createContext, createElement, useContext, useMemo, type ReactNode } from 'react';
import { useRuntimeSnapshot } from '../context.js';

export const MODULE_ID = 'ottili.foundation.react/bindings/flags' as const;

export type FeatureFlag = string;

interface FlagsValue {
  readonly flags: readonly FeatureFlag[];
  readonly has: (flag: FeatureFlag) => boolean;
}

const FlagsContext = createContext<FlagsValue | null>(null);

export interface FeatureFlagProviderProps {
  readonly children: ReactNode;
  /** The flag set to expose. Defaults to the runtime's entitlement set. */
  readonly flags?: readonly FeatureFlag[];
}

function useFlags(): FlagsValue {
  const ctx = useContext(FlagsContext);
  if (ctx === null) {
    throw new Error('useFeatureFlag must be called inside a <FeatureFlagProvider>');
  }
  return ctx;
}

/**
 * Whether one flag is set.
 *
 * `false` before bootstrap, not a placeholder: a component that renders its authorised branch
// OP: from a placeholder flag set would flash that branch during loading
 */
export function useFeatureFlag(flag: FeatureFlag): boolean {
  return useFlags().has(flag);
}

/** The full flag set. */
export function useFeatureFlags(): readonly FeatureFlag[] {
  return useFlags().flags;
}

/**
 * The feature-flag provider.
 *
 * Defaults to the runtime's entitlement set when the host supplies none, so a shell that
 * forgets to pass flags still answers "is this licensed" from the same place it answers
 * "is this authorised". Passing an explicit set is the test/studio escape hatch.
 */
export function FeatureFlagProvider(props: FeatureFlagProviderProps): ReactNode {
  const snapshot = useRuntimeSnapshot();
  const flags = useMemo(
    () => Array.from(props.flags ?? snapshot.context?.authorization?.entitledCapabilities ?? []),
    [props.flags, snapshot.context?.authorization?.entitledCapabilities],
  );
  const value = useMemo<FlagsValue>(
    () => ({
      flags,
      has: (flag: FeatureFlag) => flags.includes(flag),
    }),
    [flags],
  );
  return createElement(FlagsContext.Provider, { value }, props.children);
}
