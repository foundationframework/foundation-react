// @ottili/foundation-react — subpath "./context"
//
// The provider and the hooks every other subpath of this package reads from.
//
// Written with `createElement` rather than JSX on purpose. This package's job is to bind a
// framework-independent runtime to React, and keeping the source free of JSX means the binding
// itself has no build-time dependency on a JSX transform — which matters because a consumer with
// a different `jsx` setting should not have to match ours to consume our `.d.ts`.
//
// The provider holds no state of its own. Everything it exposes comes from the
// `FoundationProductRuntime` it is given, and the runtime is where the state machine lives. A
// provider that owned a copy would be a second answer to "what company are we in", and the two
// would disagree during exactly the transition — a company switch — where being wrong is worst.

import { createContext, createElement, useContext, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { FoundationContext } from '@ottili/foundation-core';
import type { RuntimeSnapshot, FoundationProductRuntime } from './runtime-port.js';

export const MODULE_ID = 'ottili.foundation.react/context' as const;

const RuntimeContext = createContext<FoundationProductRuntime | null>(null);

export interface FoundationProviderProps {
  readonly runtime: FoundationProductRuntime;
  readonly children?: ReactNode;
}

export function FoundationProvider(props: FoundationProviderProps): ReactNode {
  return createElement(RuntimeContext.Provider, { value: props.runtime }, props.children);
}

/**
 * The runtime, or a thrown error.
 *
 * Thrown rather than `null`-returning. A hook that returns null outside its provider produces a
 * crash three components later, in a component that is not the one with the mistake; throwing
 * here names the actual problem at the actual place.
 */
export function useFoundationRuntime(): FoundationProductRuntime {
  const runtime = useContext(RuntimeContext);
  if (runtime === null) {
    throw new Error('useFoundationRuntime must be called inside a <FoundationProvider>');
  }
  return runtime;
}

/**
 * Subscribe to the runtime through `useSyncExternalStore`.
 *
 * `useSyncExternalStore` rather than `useState` plus an effect because the runtime is an
 * external store and React 18 concurrent rendering can tear one that is read with the latter: a
 * company switch that lands mid-render would otherwise show one component the old company and
 * its sibling the new one. Tearing on a tenant identifier is not a cosmetic bug.
 */
export function useRuntimeSnapshot(): RuntimeSnapshot {
  const runtime = useFoundationRuntime();
  return useSyncExternalStore(
    (listener) => runtime.subscribe(listener),
    () => runtime.snapshot(),
    () => runtime.snapshot(),
  );
}

/**
 * The current context, or `null` while bootstrap has not resolved.
 *
 * Nullable on purpose. The alternative — a placeholder context with empty permission sets —
 * would let a component render its authorised branch by accident during loading, and "the button
 * flashed and then disappeared" is the mildest version of that failure.
 */
export function useFoundationContext(): FoundationContext | null {
  return useRuntimeSnapshot().context;
}

/** The company, or `null` before bootstrap. Never a client-supplied id. */
export function useCompany(): FoundationContext['company'] | null {
  return useFoundationContext()?.company ?? null;
}

export function useActor(): FoundationContext['actor'] | null {
  return useFoundationContext()?.actor ?? null;
}

export function useSession(): FoundationContext['session'] | null {
  return useFoundationContext()?.session ?? null;
}

export { RuntimeContext };
