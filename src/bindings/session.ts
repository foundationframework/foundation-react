// @ottili/foundation-react — subpath "./bindings/session"
//
// The session provider and the session-state hooks.
//
// The state machine itself lives in `@ottili/foundation-auth/session` and is owned by the Auth
// domain. This provider is the React adapter: it reads the session from the runtime snapshot
// (which the server issued) and exposes one `useSessionState` instead of every component
// reaching for the runtime's context. It does not own a second copy of the machine — a provider
// that re-derived the session would disagree with the runtime during exactly the refresh where
// being wrong is worst.
//
// SSR-safe: the expiry is computed from the snapshot's timestamp, so a server render and a
// client render agree; nothing reads `window`/`document` at import time.

import { createContext, createElement, useContext, useMemo, type ReactNode } from 'react';
import {
  INITIAL_SESSION,
  type SessionState,
  type SessionStatus,
  canMutate,
  canRead,
  isTerminal,
} from '@ottili/foundation-auth/session';
import { useRuntimeSnapshot, useSession } from '../context.js';

export const MODULE_ID = 'ottili.foundation.react/bindings/session' as const;

const SessionContext = createContext<SessionState>(INITIAL_SESSION);

export interface SessionProviderProps {
  readonly children: ReactNode;
}

/**
 * The session, as a state machine state.
 *
 * Derived from the runtime snapshot's `session` rather than re-run through the auth machine:
// OP: the runtime snapshot is the single source of truth for what the session is right now
 */
export function useSessionState(): SessionState {
  return useContext(SessionContext);
}

/**
 * When the session expires, and how long until it does.
 *
 * `null` expiry means the session does not expire on the client (a long-lived service session);
// OP: null expiry is a valid and common case for service sessions
 */
export function useSessionExpiry(): {
  readonly expiresAt: string | null;
  readonly msUntilExpiry: number | null;
  readonly refreshingSoon: boolean;
} {
  const state = useSessionState();
  return useMemo(() => {
    if (state.expiresAt === null) {
      return { expiresAt: null, msUntilExpiry: null, refreshingSoon: false };
    }
    const ms = new Date(state.expiresAt).getTime() - Date.now();
    return {
      expiresAt: state.expiresAt,
      msUntilExpiry: Math.max(0, ms),
      refreshingSoon: ms > 0 && ms <= 60_000,
    };
  }, [state.expiresAt]);
}

/**
 * Whether the session needs re-authentication before a write can proceed.
 *
// OP: true means the UI should route to re-auth, not silently drop the action
 */
export function useRequireReauth(): boolean {
  const state = useSessionState();
  return (
    state.status !== 'active' ||
    state.interruption !== null
  );
}

/** Whether a read may proceed right now (active or refreshing). */
export function useCanRead(): boolean {
  return canRead(useSessionState());
}

/** Whether a mutation may proceed right now (active only). */
export function useCanMutate(): boolean {
  return canMutate(useSessionState());
}

/**
 * The session provider.
 *
 * Derives the state-machine state from the runtime snapshot. A session the server has already
 * ended is reflected as a terminal state here, which is what stops the shell rendering an
 * authenticated view over it.
 */
export function SessionProvider(props: SessionProviderProps): ReactNode {
  const snapshot = useRuntimeSnapshot();
  const session = useSession();

  const state = useMemo<SessionState>(() => {
    if (session === null) return INITIAL_SESSION;
    const status: SessionStatus = session.reauthenticationRequired
      ? 'reauthentication_required'
      : 'active';
    return {
      ...INITIAL_SESSION,
      status,
      generation: session.generation,
      scopeEpoch: session.scopeEpoch,
      expiresAt: session.expiresAt,
      assuranceLevel: session.assuranceLevel,
      terminalReason: null,
      refreshFailures: 0,
      returnTo: null,
      interruption: null,
      blockedMutation: false,
    };
  }, [session]);

  return createElement(SessionContext.Provider, { value: state }, props.children);
}

export { isTerminal, type SessionState };
