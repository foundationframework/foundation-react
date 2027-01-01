// @ottili/foundation-react — subpath "./observability"
//
// The telemetry hook, and the render-time trace reference the error surface shows.
//
// Chapter 36: "show request/trace ID in technical details". That is only possible if the ids are
// reachable from the component that renders the error, which is why they are part of the
// runtime's feature state rather than swallowed by the transport.

import { useCallback, useMemo } from 'react';
import type { TelemetryEvent } from '@ottili/foundation-core/observability';
import { templateRoute } from '@ottili/foundation-core/observability';
import type { FeatureState } from '@ottili/foundation-contracts/renderer';
import { allowsRetry, intentOf } from '@ottili/foundation-contracts/renderer';
import { useFoundationRuntime, useRuntimeSnapshot } from './context.js';

export const MODULE_ID = 'ottili.foundation.react/observability' as const;

export function useTelemetry(): (event: TelemetryEvent) => void {
  const runtime = useFoundationRuntime();
  return useCallback(
    (event: TelemetryEvent) => {
      runtime.emit(event);
    },
    [runtime],
  );
}

export interface RenderableState {
  readonly state: FeatureState;
  readonly intent: ReturnType<typeof intentOf>;
  readonly retryable: boolean;
  /** Present only for a failure, and shown in technical details rather than in the message. */
  readonly requestId: string | null;
}

/**
 * The current feature state, with the presentation decisions already made.
 *
 * Made here rather than in each component so that a permission denial never renders with a retry
 * button. Chapter 36 asks for that distinction explicitly, and a component that has to remember
 * it is a component that will not.
 */
export function useFeatureState(): RenderableState {
  const { state } = useRuntimeSnapshot();
  return useMemo(
    () => ({
      state,
      intent: intentOf(state),
      retryable: allowsRetry(state),
      requestId: state.state === 'failed' ? state.request_id : null,
    }),
    [state],
  );
}

export { templateRoute };
