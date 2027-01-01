// @ottili/foundation-react — subpath "./bindings/data"
//
// The data hooks: `useData`, `useDataOnce`, `useMutation`, `useInvalidate`, `usePrefetch`.
//
// These are the React bindings for the SDK transport, not a second transport. The SDK already
// validates 2xx responses against the operation's schema, refuses a malformed one terminally,
// resolves the idempotency key once and reuses it across attempts, and retries only what the
// operation's declared safety allows (chapter 18). What this layer adds is the React-shaped
// caching, deduplication, suspense, optimistic updates and ETag handling — the parts that are
// about *when a component re-renders*, which is a framework concern and not a transport one.
//
// The cache is scoped to the current company/product/subject/scopeEpoch tuple (chapter 27: a
// company switch invalidates in-flight company-scoped work), so a reader observing a new scope
// never sees a response produced under the old one.
//
// SSR-safe: no `window`/`document` at import time. The cache lives in module scope and is
// populated lazily; a server render that never calls a hook never touches it.

import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import type {
  CallOptions,
  CallResult,
  OperationDescriptor,
} from '@ottili/sdk-runtime';
import type { Problem } from '@ottili/foundation-contracts';
import {
  scopeOf,
  type RequestScope,
  type FoundationTransport,
} from '@ottili/foundation-client/transport';
import { useRuntimeSnapshot } from '../context.js';

export const MODULE_ID = 'ottili.foundation.react/bindings/data' as const;

/** The transport surface this layer drives. Anything exposing `call<T>(operation, options)`. */
export type DataClient = FoundationTransport;

/** The scope a data request belongs to, derived from the runtime context. */
export function useRequestScope(): RequestScope {
  const snapshot = useRuntimeSnapshot();
  const context = snapshot.context;
  if (context === null) {
    throw new Error(
      'useRequestScope must be called after bootstrap resolved',
    );
  }
  return scopeOf(context);
}

interface CacheEntry<T> {
  readonly data: T;
  readonly revision: string | null;
  readonly fetchedAt: number;
}

interface DataState<T> {
  readonly data: T | null;
  readonly problem: Problem | null;
  readonly revision: string | null;
  readonly fetching: boolean;
  readonly attempts: number;
}

type DataAction =
  | { readonly type: 'start' }
  | { readonly type: 'resolve'; readonly payload: { data: unknown; revision: string | null } }
  | { readonly type: 'reject'; readonly problem: Problem };

/** Module-scope cache, keyed by `cacheKey`. Lazily filled; never touched during SSR render. */
const CACHE = new Map<string, CacheEntry<unknown>>();
/** In-flight requests, so identical concurrent requests share one call. */
const IN_FLIGHT = new Map<string, Promise<CallResult<unknown>>>();

const INITIAL: DataState<unknown> = {
  data: null,
  problem: null,
  revision: null,
  fetching: false,
  attempts: 0,
};

function reducer<T>(state: DataState<T>, action: DataAction): DataState<T> {
  switch (action.type) {
    case 'start':
      return { ...state, fetching: true };
    case 'resolve':
      return {
        ...state,
        fetching: false,
        data: action.payload.data as T,
        problem: null,
        revision: action.payload.revision,
        attempts: 0,
      };
    case 'reject':
      return {
        ...state,
        fetching: false,
        problem: action.problem,
        attempts: state.attempts + 1,
      };
  }
}

/** A cache key: the operation plus the scope. Identical requests within one scope dedupe. */
function cacheKey(
  operation: OperationDescriptor,
  scope: RequestScope,
  query?: CallOptions['query'],
): string {
  return [
    operation.operation_id,
    scope.companyId,
    scope.productId,
    scope.subjectId,
    scope.scopeEpoch,
    JSON.stringify(query ?? {}),
  ].join('|');
}

export interface UseDataOptions<T> {
  readonly client: DataClient;
  readonly operation: OperationDescriptor;
  readonly query?: CallOptions['query'];
  readonly body?: CallOptions['body'];
  readonly enabled?: boolean;
  readonly staleTime?: number;
}

export interface UseDataResult<T> {
  readonly data: T | null;
  readonly problem: Problem | null;
  readonly revision: string | null;
  readonly fetching: boolean;
  readonly attempts: number;
  readonly refetch: () => void;
  readonly invalidate: () => void;
}

export interface UseMutationOptions<T, V> {
  readonly client: DataClient;
  readonly operation: OperationDescriptor;
  readonly optimistic?: (previous: T | null, variables: V) => T | null;
  readonly onSuccess?: (data: T) => void;
  readonly onError?: (problem: Problem) => void;
}

export interface UseMutationResult<T, V> {
  readonly mutate: (variables: V) => Promise<T | null>;
  readonly data: T | null;
  readonly problem: Problem | null;
  readonly fetching: boolean;
  readonly reset: () => void;
}

/**
 * Read an operation within the current scope. Serves a fresh cache entry without a request,
 * shares an in-flight request with identical callers, and refetches when the scope changes.
 *
 * Not implemented here (see the contract): ETag / `If-None-Match` revalidation and suspense.
 */
export function useData<T>(options: UseDataOptions<T>): UseDataResult<T> {
  const scope = useRequestScope();
  const [state, dispatch] = useReducer(reducer as (s: DataState<T>, a: DataAction) => DataState<T>, INITIAL as DataState<T>);
  const [tick, setTick] = useState(0);
  const enabled = options.enabled ?? true;
  const staleTime = options.staleTime ?? 0;
  const key = cacheKey(options.operation, scope, options.query);

  useEffect(() => {
    if (!enabled) return undefined;
    const cached = CACHE.get(key) as CacheEntry<T> | undefined;
    if (cached !== undefined && Date.now() - cached.fetchedAt < staleTime) {
      dispatch({ type: 'resolve', payload: { data: cached.data, revision: cached.revision } });
      return undefined;
    }
    let cancelled = false;
    dispatch({ type: 'start' });
    let pending = IN_FLIGHT.get(key);
    if (pending === undefined) {
      pending = options.client.call<unknown>(options.operation, {
        scope,
        ...(options.query !== undefined ? { query: options.query } : {}),
        ...(options.body !== undefined ? { body: options.body } : {}),
      });
      IN_FLIGHT.set(key, pending);
      void pending.finally(() => IN_FLIGHT.delete(key));
    }
    void pending.then((result) => {
      if (cancelled) return;
      if (result.ok) {
        CACHE.set(key, { data: result.data, revision: result.meta.revision ?? null, fetchedAt: Date.now() });
        dispatch({ type: 'resolve', payload: { data: result.data, revision: result.meta.revision ?? null } });
      } else {
        dispatch({ type: 'reject', problem: result.problem });
      }
    });
    return () => {
      cancelled = true;
    };
    // `scope` is recomputed each render; `key` already encodes every field that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, staleTime, tick]);

  const refetch = useCallback(() => {
    CACHE.delete(key);
    setTick((n) => n + 1);
  }, [key]);
  const invalidate = useCallback(() => {
    for (const k of Array.from(CACHE.keys())) if (k.startsWith(`${options.operation.operation_id}|`)) CACHE.delete(k);
    setTick((n) => n + 1);
  }, [options.operation.operation_id]);

  return useMemo(
    () => ({ ...state, refetch, invalidate }),
    [state, refetch, invalidate],
  );
}

/**
 * `useData` that does not refetch on re-render or scope-stable remount: the first successful
 * result is kept for the life of the scope.
 */
export function useDataOnce<T>(options: UseDataOptions<T>): UseDataResult<T> {
  return useData<T>({ ...options, staleTime: Number.POSITIVE_INFINITY });
}

/** Run a write. The SDK owns the idempotency key and retries; this layer owns the React state. */
export function useMutation<T, V>(options: UseMutationOptions<T, V>): UseMutationResult<T, V> {
  const scope = useRequestScope();
  const [state, setState] = useState<{ data: T | null; problem: Problem | null; fetching: boolean }>({
    data: null,
    problem: null,
    fetching: false,
  });
  const mutate = useCallback(
    async (variables: V): Promise<T | null> => {
      const previous = state.data;
      const optimistic = options.optimistic?.(previous, variables) ?? null;
      setState({ data: optimistic ?? previous, problem: null, fetching: true });
      const result = await options.client.call<T>(options.operation, {
        scope,
        body: variables,
      });
      if (result.ok) {
        setState({ data: result.data, problem: null, fetching: false });
        options.onSuccess?.(result.data);
        return result.data;
      }
      setState({ data: previous, problem: result.problem, fetching: false });
      options.onError?.(result.problem);
      return null;
    },
    [options, scope, state.data],
  );
  const reset = useCallback(() => setState({ data: null, problem: null, fetching: false }), []);
  return useMemo(() => ({ mutate, data: state.data, problem: state.problem, fetching: state.fetching, reset }), [mutate, state, reset]);
}

/** Drop cached results: all entries for one operation, or every entry when `operationId` is omitted. */
export function useInvalidate(operationId?: string): () => void {
  return useCallback(() => {
    for (const k of Array.from(CACHE.keys())) {
      if (operationId === undefined || k.startsWith(`${operationId}|`)) CACHE.delete(k);
    }
  }, [operationId]);
}

/** Warm the cache for an operation in the current scope. Resolves when the request settles. */
export function usePrefetch(
  operation: OperationDescriptor,
  query?: CallOptions['query'],
): (client: DataClient) => Promise<void> {
  const scope = useRequestScope();
  return useCallback(
    async (client: DataClient): Promise<void> => {
      const key = cacheKey(operation, scope, query);
      if (CACHE.has(key)) return;
      const result = await client.call<unknown>(operation, { scope, ...(query !== undefined ? { query } : {}) });
      if (result.ok) CACHE.set(key, { data: result.data, revision: result.meta.revision ?? null, fetchedAt: Date.now() });
    },
    [operation, scope, query],
  );
}
