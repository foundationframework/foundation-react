// @ottili/foundation-react — subpath "./bindings/state"
//
// URL-state and persisted-state hooks.
//
// URL state is read from the live `Location` and written through `history.pushState` /
// `replaceState`. Persisted state is read from and written to `localStorage` under a key scoped
// to the current company/product/scopeEpoch, so a company switch never resurrects a key the
// actor typed under the old scope.
//
// SSR-safe: `window`/`document`/`localStorage` are never touched at import time. Every access
// happens inside a hook's render or effect, so a server render that never calls one of these
// hooks never touches the browser. The `isBrowser` guard turns a server import into a no-op
// rather than a crash.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRuntimeSnapshot } from '../context.js';

export const MODULE_ID = 'ottili.foundation.react/bindings/state' as const;

/** The slice of the URL a component may drive. */
export interface RouterState {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
}

const NO_WINDOW: RouterState = { pathname: '/', search: '', hash: '' };

/** Whether we are currently rendering in a browser. */
function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.location !== 'undefined';
}

/** Read the current URL slice. Pure: no side effects, safe to call during SSR. */
function readRouterState(): RouterState {
  if (!isBrowser()) return NO_WINDOW;
  const { pathname, search, hash } = window.location;
  return { pathname, search, hash };
}

/** The live URL, re-rendering on `popstate` and `pushState`/`replaceState`. */
export function useRouterState(): RouterState {
  const [state, setState] = useState<RouterState>(readRouterState);
  useEffect(() => {
    if (!isBrowser()) return;
    const onPop = () => setState(readRouterState());
    window.addEventListener('popstate', onPop);
    // A `pushState`/`replaceState` made by another part of the shell does not fire a popstate,
    // so we also patch the history methods to keep this hook in sync with programmatic nav.
    const push = history.pushState.bind(history);
    const replace = history.replaceState.bind(history);
    history.pushState = (...args: Parameters<typeof push>) => {
      push(...args);
      setState(readRouterState());
    };
    history.replaceState = (...args: Parameters<typeof replace>) => {
      replace(...args);
      setState(readRouterState());
    };
    return () => {
      window.removeEventListener('popstate', onPop);
      history.pushState = push;
      history.replaceState = replace;
    };
  }, []);
  return state;
}

/** A single query parameter, decoded. Returns `null` when absent. */
export function useSearchParam(name: string): string | null {
  const { search } = useRouterState();
  return useMemo(() => {
    if (!search) return null;
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    const value = params.get(name);
    return value === null ? null : decodeURIComponent(value);
  }, [search, name]);
}

/** All query parameters as a stable record. */
export function useSearchParams(): Readonly<Record<string, string>> {
  const { search } = useRouterState();
  return useMemo(() => {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    const record: Record<string, string> = {};
    for (const [key, value] of params) record[key] = decodeURIComponent(value);
    return record;
  }, [search]);
}

/** The URL hash (without the leading `#`), or `''` when absent. */
export function useHashState(): string {
  const { hash } = useRouterState();
  return hash.startsWith('#') ? hash.slice(1) : hash;
}

/**
 * A piece of persisted state.
 *
 * The value is restored from `localStorage` on mount and written back on change. The storage key
 * is scoped to the current company/product/scopeEpoch, so a scope switch starts fresh rather
 * than resurrecting a key the actor typed under the old scope.
 */
export function usePersistedState<T>(
  key: string,
  initialValue: T,
  options?: { readonly storageKey?: string | null },
): [T, (next: T | ((prev: T) => T)) => void] {
  const snapshot = useRuntimeSnapshot();
  const context = snapshot.context;
  const scope = context
    ? [context.company?.companyId ?? 'none', context.product?.productId ?? 'none', context.session?.scopeEpoch ?? '0'].join(':')
    : 'unbound';
  const storageKey = options?.storageKey ?? `ottili:${scope}:${key}`;

  const read = (): T => {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return initialValue;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw === null) return initialValue;
      return JSON.parse(raw) as T;
    } catch {
      return initialValue;
    }
  };

  const [state, setState] = useState<T>(read);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Quota/private-mode failures are not fatal: the actor keeps working without persistence.
    }
  }, [state, storageKey]);

  return [state, setState];
}
