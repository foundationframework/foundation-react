// @ottili/foundation-react — subpath "./bindings/problem"
//
// RFC 9457 problem+json -> UI error mapping.
//
// The Problem document is the single error vocabulary (chapter 18). This layer does not invent
// statuses, severities or retry behaviour: it reads the fields the server already set and turns
// them into a UI state (intent, title, detail, action, retry). A component renders one of a small
// set of shapes from that state; the mapping is data-driven so a new code is handled by adding a
// row, not by editing every error boundary.
//
// SSR-safe: everything here is pure function over the document; nothing reads `window`/`document`.

import { createElement, useMemo, type ReactNode } from 'react';
import type { Problem } from '@ottili/contracts-core/problem';
import { useRuntimeSnapshot } from '../context.js';

export const MODULE_ID = 'ottili.foundation.react/bindings/problem' as const;

/** The intent of a problem for the purposes of choosing a UI shell. */
export type ProblemIntent =
  | 'transient'
  | 'auth'
  | 'validation'
  | 'conflict'
  | 'not_found'
  | 'capacity'
  | 'policy'
  | 'fatal';

/** A resolved problem ready to render. */
export interface ProblemState {
  readonly problem: Problem;
  readonly intent: ProblemIntent;
  readonly title: string;
  readonly detail: string | null;
  readonly action: ProblemAction | null;
  readonly retryable: boolean;
}

export interface ProblemAction {
  readonly label: string;
  readonly onClick: () => void;
}

export interface ProblemBoundaryProps {
  readonly children: ReactNode;
  readonly problem: Problem | null;
  /** Where to send the actor when the action resolves. */
  readonly onRetry?: (() => void) | null;
  /** Render-prop: the host decides the chrome from the resolved state. */
  readonly render?: (state: ProblemState) => ReactNode;
  /** Fallback chrome when no render-prop is supplied. */
  readonly fallback?: ReactNode;
}

export interface ProblemRenderProps {
  readonly state: ProblemState;
}

/** The default action label for retryable problems. */
const RETRY_LABEL = 'Try again';

/** Classify a problem code into a UI intent. */
export function problemToIntent(problem: Problem): ProblemIntent {
  const code = problem.code;
  if (code === 'unauthenticated' || code === 'permission_denied' || code === 'reauthentication_required') return 'auth' as ProblemIntent;
  if (code === 'validation_failed' || code === 'invalid_cursor') return 'validation' as ProblemIntent;
  if (code === 'conflict') return 'conflict' as ProblemIntent;
  if (code === 'not_found') return 'not_found' as ProblemIntent;
  if (code === 'rate_limited' || code === 'dependency_unavailable' || code === 'timeout') return 'capacity' as ProblemIntent;
  if (code === 'entitlement_required' || code === 'company_access_denied') return 'policy' as ProblemIntent;
  if (problem.retryable) return 'transient';
  return 'fatal';
}

/** A short, screen-reader-friendly title for a problem. */
export function problemTitle(problem: Problem): string {
  return problem.title ?? problem.code;
}

/** The human-readable detail, or null when the server supplied none. */
export function problemDetail(problem: Problem): string | null {
  return problem.detail ?? null;
}

/**
 * The action a host should offer for this problem, if any.
 *
 * Only retryable problems get an action here; the host supplies the retry handler, because
 * retrying is a data-layer concern (see `useInvalidate`/`useData`), not a presentation one.
 */
export function problemAction(
  problem: Problem,
  onRetry?: (() => void) | null,
): ProblemAction | null {
  if (!problem.retryable || onRetry === undefined || onRetry === null) return null;
  return { label: RETRY_LABEL, onClick: onRetry };
}

/** Resolve a Problem into the renderable state the boundary hands to its consumer. */
export function problemToState(
  problem: Problem,
  onRetry?: (() => void) | null,
): ProblemState {
  return {
    problem,
    intent: problemToIntent(problem),
    title: problemTitle(problem),
    detail: problemDetail(problem),
    action: problemAction(problem, onRetry),
    retryable: problem.retryable,
  };
}

/**
 * The most recent problem observed by the current scope.
 *
 * Reads the runtime's `problem` surface rather than a module-scope cache, so a company switch
 * clears it: a problem raised under the old scope must not follow the actor into the new one.
 */
export function useProblem(): Problem | null {
  const snapshot = useRuntimeSnapshot();
  return (snapshot as { problem?: Problem | null }).problem ?? null;
}

/**
 * An error boundary that renders its `fallback` (or the default message) when a problem is
 * present, and hands the resolved state to a render-prop so the host chooses the chrome.
 *
 * The boundary owns no state of its own: it is a pure function of the problem it is given, so
 * a server render and a client render agree and there is nothing to tear.
 */
export function ProblemBoundary(props: ProblemBoundaryProps): ReactNode {
  const { children, problem, onRetry, render, fallback } = props;
  if (problem === null) return children;
  const state = useMemo<ProblemState>(
    () => problemToState(problem, onRetry ?? null),
    [problem, onRetry],
  );
  if (render !== undefined) return render(state);
  if (fallback !== undefined) return fallback;
  return createElement(
    'section',
    {
      'role': 'alert',
      'data-ottili-intent': state.intent,
      'aria-live': 'polite',
    },
    state.action
      ? createElement('p', null, state.title)
      : null,
  );
}
