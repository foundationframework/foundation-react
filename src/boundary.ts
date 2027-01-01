// @ottili/foundation-react — subpath "./boundary"
//
// The bootstrap boundary — the thing that has to sit above every consumer of
// `useFoundationContext()`, which throws rather than return `null` precisely so that no component
// can render without a tenant scope. A guarantee is only usable if something enforces it, so the
// boundary ships here rather than being reinvented per product: the version each product writes
// is the one that gets the session-expired case subtly wrong.
//
// Ported from foundation-2.1 `foundation-context/src/wip/FoundationBoundary.tsx`, which was never
// finished. The behaviour is 2.1's behaviour; the shape is this line's, and five things had to
// change rather than be copied. Each is a case where copying 2.1 produces code that compiles,
// passes review and is wrong here.
//
// 1. **2.1 classified on an error-code string.** `classifyBoundaryState(code?: string)` switched
//    on `FOUNDATION_NO_COMPANY`, `FOUNDATION_MEMBERSHIP_REMOVED` and six more. Chapter 36 already
//    closes this into a sixteen-value `FeatureState` union with a shared presentation, and
//    `intentOf`/`allowsRetry`/`presentState` decide severity, retryability and copy for every
//    renderer. Switching on code strings again would create a second, stringly-typed authority
//    over the same question — the exact duplication `foundation-design/states` exists to remove.
//    So the port switches on `FeatureState` and reads everything else from `presentState`:
//    detail line, intent, announcement level, and which recovery the state offers. A state
//    chapter 36 adds later is a typecheck error here, not a silent fall-through.
//
// 2. **2.1 had a degraded state that degraded nothing.** Its rule was "render children whenever
//    context exists", so a Platform answering `FOUNDATION_SERVICE_DEGRADED` still rendered the
//    module and dropped the banner on the floor — the one failure the state was named for. Here
//    `degraded` is a banner *above* the content, because a degraded dependency may still serve
//    reads; only the states that mean "there is no tenant scope here" gate.
//
// 3. **2.1 shipped copy in the component.** `DEFAULT_BOUNDARY_LABELS` is nine English strings,
//    which is a product decision made in a design system — a German tenant reads them. Every
//    string here is a message key from `@ottili/foundation-design/messages`, the same catalogue
//    `foundation-ui/states` renders from, so `locale="de"` localises the whole boundary. `labels`
//    remains the escape hatch for a product that wants words the catalogue does not have.
//
// 4. **2.1's class names do not exist here.** `ott-state`, `ott-state__title`, `ott-button` and
//    `ott-visually-hidden` are all absent from this line's stylesheet, which ships
//    `ottili-state*`, `ottili-button*` and `ottili-visually-hidden`. Ported verbatim, the markup
//    renders unstyled text and an unstyled button — a degraded banner that looks like a
//    paragraph. The names here are the ones `foundation-ui`'s own state panels use, so the
//    boundary is themed by Foundation tokens and carries no colour, spacing or typography of
//    its own.
//
// 5. **2.1's loading branch was a visually-hidden string** — an empty screen with a screen-reader
//    label on it, which is the failure this component exists to prevent. The loading state is a
//    real panel, and the boundary moves focus when it takes the content away.
//
// The kind table below is the boundary's own judgement and belongs to no other package: which of
// chapter 36's sixteen states mean "the module content cannot be shown" is a bootstrap question,
// not a surface question. `presentState` still decides *how* a state reads, so severity cannot
// drift between this boundary and the panels inside it.

import { createElement, useEffect, useRef, type ReactNode } from 'react';
import { allowsRetry, type FeatureState } from '@ottili/foundation-contracts/renderer';
import { createTranslator } from '@ottili/foundation-core/i18n';
import { presentState, type StateAction } from '@ottili/foundation-design/states';
import { CATALOGUES, type Locale } from '@ottili/foundation-design/messages';

import { useFoundationRuntime, useRuntimeSnapshot } from './context.js';

export const MODULE_ID = 'ottili.foundation.react/boundary' as const;

/**
 * The six things a bootstrap can be. Five are failures or refusals; `ready` is not one.
 *
 * `degraded` is the only failure that does not gate. A dependency that is unhealthy may still
 * serve reads, and replacing a working page with a panel because one part of it is slow is the
 * behaviour this boundary is meant to stop.
 */
export type BoundaryKind =
  | 'ready'
  | 'loading'
  | 'degraded'
  | 'forbidden'
  | 'not_entitled'
  | 'error';

/** Every kind that renders a panel — that is, every kind except `ready`. */
type StoryKind = Exclude<BoundaryKind, 'ready'>;

/**
 * Every chapter 36 state, once each.
 *
 * Annotated rather than `satisfies`, so a state the catalogue adds later is a typecheck error
 * here instead of a value that falls through and tells a customer something failed when nothing
 * did.
 *
 * The four that map to `ready` are answers about the *content*, not about whether the module can
 * be shown. An empty list, a partly-loaded surface, a read-only window and a pending approval
 * each have a rendered surface that can say so itself; the boundary replacing a working shell
 * with a panel because a list came back empty is the empty-screen bug wearing a title.
 */
const KIND_BY_STATE: Readonly<Record<FeatureState['state'], BoundaryKind>> = Object.freeze({
  ready: 'ready',
  loading: 'loading',
  // Stale banners, it does not gate: the values on screen are real, they are just old, and the
  // point of saying "as of <time>" is that the person can keep working.
  degraded: 'degraded',
  offline: 'degraded',
  rate_limited: 'degraded',
  maintenance: 'degraded',
  stale: 'degraded',
  empty: 'ready',
  partial: 'ready',
  approval_pending: 'ready',
  read_only: 'ready',
  permission_denied: 'forbidden',
  entitlement_locked: 'not_entitled',
  contract_mismatch: 'error',
  conflict: 'error',
  failed: 'error',
});

/** Which state this bootstrap is in, for the renderer. */
export function classifyBoundaryState(state: FeatureState): BoundaryKind {
  return KIND_BY_STATE[state.state];
}

/** Whether this kind replaces the module content rather than sitting above it. */
export function gatesContent(kind: BoundaryKind): boolean {
  return kind !== 'ready' && kind !== 'degraded';
}

/**
 * Whether the boundary must move focus, given the kind it was in and the kind it is in now.
 *
 * Focus follows the content. When the boundary takes the module away, whatever had focus inside
 * it is about to be unmounted, and a keyboard user left on a removed node falls back to the top
 * of the document with no idea why. So focus moves exactly once per takeover — never on entry,
 * never while the content is still on screen, and never when the kind did not change.
 *
 * `previous === null` is the first paint. It returns `false` on purpose: the page is still
 * arriving, and moving focus out from under a browser that is still deciding where it goes is how
 * a boundary makes an application feel broken.
 */
export function shouldMoveFocus(previous: BoundaryKind | null, next: BoundaryKind): boolean {
  if (previous === null) return false;
  if (previous === next) return false;
  return gatesContent(next) && !gatesContent(previous);
}

/**
 * The story each kind tells, in message keys.
 *
 * Keyed by *kind*, not by state: an offline client, a throttled one and a stale one are three
 * different facts inside one story ("reduced service"), and giving each its own heading is how a
 * customer reads four different explanations for one incident. The per-state fact still reaches
 * them — it is the detail line, read from `presentState`.
 */
interface BoundaryCopy {
  readonly titleLabel: keyof BoundaryLabels;
  readonly titleKey: string;
  readonly bodyLabel: keyof BoundaryLabels;
  readonly bodyKey: string;
}

const COPY_BY_KIND: Readonly<Record<StoryKind, BoundaryCopy>> = Object.freeze({
  loading: {
    titleLabel: 'loadingTitle',
    titleKey: 'foundation.state.loading.title',
    bodyLabel: 'loadingBody',
    bodyKey: 'foundation.state.loading.body',
  },
  degraded: {
    titleLabel: 'degradedTitle',
    titleKey: 'foundation.state.degraded.title',
    bodyLabel: 'degradedBody',
    bodyKey: 'foundation.state.degraded.body',
  },
  forbidden: {
    titleLabel: 'forbiddenTitle',
    titleKey: 'foundation.state.permission_denied.title',
    bodyLabel: 'forbiddenBody',
    bodyKey: 'foundation.state.permission_denied.body',
  },
  not_entitled: {
    titleLabel: 'notEntitledTitle',
    titleKey: 'foundation.state.entitlement_locked.title',
    bodyLabel: 'notEntitledBody',
    bodyKey: 'foundation.state.entitlement_locked.body',
  },
  error: {
    titleLabel: 'errorTitle',
    titleKey: 'foundation.state.failed.title',
    bodyLabel: 'errorBody',
    bodyKey: 'foundation.state.failed.body',
  },
});

/**
 * Which of `presentState`'s recoveries this boundary can wire up, and under which label.
 *
 * `null` means "no button": the action is real but the boundary has no handler for it, and a
 * disabled or dead button teaches people the product is broken. `wait` and `report` are always
 * `null` — waiting is not a button, and `report` belongs to a support surface this boundary does
 * not own.
 */
const LABEL_BY_ACTION: Readonly<Record<StateAction, keyof BoundaryLabels | null>> = Object.freeze({
  retry: 'retry',
  reload: 'retry',
  reconnect: 'retry',
  request_access: 'requestAccess',
  view_entitlement: 'viewEntitlement',
  view_approval: null,
  clear_filters: null,
  create_first: null,
  wait: null,
  report: null,
});

/**
 * Bespoke copy, for a product that wants words the catalogue does not have.
 *
 * Every entry is optional and every one falls back to the shared catalogue, so a product that
 * overrides only the retry button still gets localised headings.
 */
export interface BoundaryLabels {
  readonly loadingTitle: string;
  readonly loadingBody: string;
  readonly degradedTitle: string;
  readonly degradedBody: string;
  readonly forbiddenTitle: string;
  readonly forbiddenBody: string;
  readonly notEntitledTitle: string;
  readonly notEntitledBody: string;
  readonly errorTitle: string;
  readonly errorBody: string;
  readonly retry: string;
  readonly requestAccess: string;
  readonly viewEntitlement: string;
  readonly supportIdLabel: string;
}

/**
 * Which part of the platform is degraded, for the banner's detail list.
 *
 * The banner says "reduced service" and this says which services, because a person deciding
 * whether to keep working needs the list, not the adjective. Values are service names and short
 * codes, never upstream error text: this line renders into a customer's screen.
 */
export interface DegradedSignal {
  readonly service: string;
  readonly code?: string;
  readonly status?: number;
}

export interface FoundationBoundaryProps {
  /** The bootstrap state. Chapter 36's closed union — there is no third option. */
  readonly state: FeatureState;
  readonly children?: ReactNode;
  /** Re-runs the bootstrap. Offered only where the state says a retry can work. */
  readonly onRetry?: () => void;
  /** Offered in the `forbidden` state. Wire this to the access-request flow. */
  readonly onRequestAccess?: () => void;
  /** Offered in the `not_entitled` state. Wire this to the plan surface. */
  readonly onViewEntitlement?: () => void;
  /**
   * The correlation id, when the product holds one the state does not already carry.
   *
   * `failed` requires a `request_id`, so the error state always shows one; this exists for the
   * other two error states and for a product that catches its own bootstrap failures. It is
   * labelled `Support ID` — the same term `foundation-ui`'s `FeatureStateView` uses — so one
   * failure never shows two names for the same string.
   */
  readonly supportId?: string;
  /** Detail lines for the degraded banner. Ignored unless the kind is `degraded`. */
  readonly degraded?: readonly DegradedSignal[];
  /** Language for the shared catalogue. Defaults to `en`. */
  readonly locale?: Locale;
  readonly labels?: Partial<BoundaryLabels>;
  /**
   * Heading level for the panel title. `2` because a boundary normally wraps a module inside a
   * page that already owns the `h1`; a boundary that is the whole page passes `1`.
   */
  readonly headingLevel?: 1 | 2 | 3;
}

type Translate = (key: string) => string;

/**
 * A translator that cannot fail open into a blank string.
 *
 * A missing key returns the key rather than `''`. A boundary that renders an empty paragraph when
 * the catalogue loses an entry is a boundary that has produced an empty screen, which is the one
 * outcome this file is not allowed to have.
 */
function translatorFor(locale: Locale): Translate {
  const translate = createTranslator(CATALOGUES[locale] ?? CATALOGUES.en);
  return (key) => translate(key).trim() || key;
}

/** `labels` wins over the catalogue, and the catalogue wins over nothing at all. */
function copy(
  translate: Translate,
  labels: Partial<BoundaryLabels> | undefined,
  labelKey: keyof BoundaryLabels,
  messageKey: string,
): string {
  return labels?.[labelKey] ?? translate(messageKey);
}

/** The `failed` state's `request_id` is the correlation id; the other error states have none. */
function correlationIdOf(state: FeatureState, supportId: string | undefined): string | undefined {
  if (supportId !== undefined && supportId !== '') return supportId;
  return state.state === 'failed' ? state.request_id : undefined;
}

interface Recovery {
  readonly name: StateAction;
  readonly label: string;
  readonly run: () => void;
}

/**
 * The recovery this boundary can actually offer.
 *
 * `presentState` decides *which* recovery a state wants; this decides whether the boundary has
 * one to give. A state that declares itself non-retryable never gets a retry however the action
 * reads — a boundary that offers "Try again" on a state whose own contract says the attempt
 * cannot succeed is how people learn that the button is a lie.
 */
function recoveryFor(
  state: FeatureState,
  action: StateAction | null,
  handlers: {
    readonly onRetry: (() => void) | undefined;
    readonly onRequestAccess: (() => void) | undefined;
    readonly onViewEntitlement: (() => void) | undefined;
    readonly translate: Translate;
    readonly labels: Partial<BoundaryLabels> | undefined;
  },
): Recovery | null {
  if (action === null) return null;
  const run =
    LABEL_BY_ACTION[action] === 'retry'
      ? handlers.onRetry
      : action === 'request_access'
        ? handlers.onRequestAccess
        : action === 'view_entitlement'
          ? handlers.onViewEntitlement
          : undefined;
  if (run === undefined) return null;
  // The only states that can *say* a retry will not help are the two that carry `retryable`.
  // `allowsRetry` is false for a conflict and a contract mismatch as well, but those are not
  // failed attempts — the request never got that far — and their own catalogue bodies ("reload
  // to see the current version") are asking for exactly that button. Vetoing on `allowsRetry`
  // alone would leave a conflict with instructions and nothing to carry them out.
  const vetoed = (state.state === 'failed' || state.state === 'degraded') && !allowsRetry(state);
  if (vetoed) return null;
  const labelKey = LABEL_BY_ACTION[action];
  if (labelKey === null || labelKey === undefined) return null;
  return {
    name: action,
    label: copy(handlers.translate, handlers.labels, labelKey, `foundation.action.${action}`),
    run,
  };
}

export function FoundationBoundary(props: FoundationBoundaryProps): ReactNode {
  const {
    state,
    children,
    onRetry,
    onRequestAccess,
    onViewEntitlement,
    supportId,
    degraded = [],
    locale = 'en',
    labels,
    headingLevel = 2,
  } = props;

  const kind = classifyBoundaryState(state);
  const gates = gatesContent(kind);

  // Both hooks sit above the `ready` early return on purpose. Returning first is the obvious way
  // to write this — the happy path renders nothing of ours — and it is a hook-order violation:
  // a boundary that goes from a failure back to `ready` drops from two hooks to none, which React
  // rejects outright, and going the other way it silently mis-registers the effect so the focus
  // takeover never runs at all. Both directions were live before a browser probe caught them.
  const panel = useRef<HTMLDivElement | null>(null);
  const previousKind = useRef<BoundaryKind | null>(null);
  useEffect(() => {
    const was = previousKind.current;
    previousKind.current = kind;
    if (shouldMoveFocus(was, kind)) panel.current?.focus();
  }, [kind]);

  if (kind === 'ready') {
    // No wrapper: the boundary costs a product's happy path exactly zero DOM.
    return children ?? null;
  }

  const translate = translatorFor(locale);
  const presentation = presentState(state);
  const story = COPY_BY_KIND[kind];
  const recovery = recoveryFor(state, presentation.action, {
    onRetry,
    onRequestAccess,
    onViewEntitlement,
    translate,
    labels,
  });
  const correlationId = kind === 'error' ? correlationIdOf(state, supportId) : undefined;
  const Heading = `h${headingLevel}` as 'h1' | 'h2' | 'h3';

  const region = createElement(
    'div',
    {
      className: `ottili-state ottili-state--${presentation.intent}`,
      'data-ottili-state': state.state,
      'data-ottili-boundary': kind,
      // A degraded banner names the service it is about, so a product's smoke test and its CSS
      // can address one dependency without matching on copy. This is a contract, not a debug
      // affordance, and it is the hook the starter's degraded journey asserts on.
      ...(state.state === 'degraded' ? { 'data-degraded': state.service_id } : {}),
      // One role, one live region, for the whole life of the boundary. `alert` is defined as
      // `status` with `aria-live="assertive"`; holding the role steady and letting the level
      // follow the state's own severity is the pattern `foundation-ui`'s `StateAnnouncer`
      // documents — a region whose role changes under assistive technology is a second thing to
      // get right, and the failure is silence rather than a visible error.
      role: 'status',
      'aria-live': presentation.announce,
      'aria-atomic': 'true',
      ...(gates ? { tabIndex: -1, ref: panel } : {}),
    },
    createElement(
      Heading,
      { className: 'ottili-state__title' },
      copy(translate, labels, story.titleLabel, story.titleKey),
    ),
    createElement(
      'p',
      { className: 'ottili-state__body' },
      // `permission_denied` carries a `reason_key`, and `presentState` promotes it to the body
      // key: "your role does not include billing" reaches the customer instead of "ask an
      // administrator". A denial without a reason falls back to the kind's generic body.
      copy(
        translate,
        labels,
        story.bodyLabel,
        state.state === 'permission_denied' ? state.reason_key : story.bodyKey,
      ),
    ),
    presentation.detail === null
      ? null
      : createElement(
          'p',
          { className: 'ottili-state__detail' },
          createElement('code', null, presentation.detail),
        ),
    kind === 'degraded' && degraded.length > 0
      ? createElement(
          'ul',
          // `__detail`, not a new `__list` class: the stylesheet has no list rule in this family,
          // and a class nothing styles is exactly how the 2.1 port ended up unstyled. This is the
          // same monospaced small type as the detail line, which is what a service list wants.
          { className: 'ottili-state__detail', 'data-ottili-degraded': String(degraded.length) },
          ...degraded.map((signal) =>
            createElement(
              'li',
              { key: `${signal.service}:${signal.code ?? ''}` },
              signal.service,
              signal.code === undefined ? null : `: ${signal.code}`,
              signal.status === undefined || signal.status === 0
                ? null
                : ` (HTTP ${signal.status})`,
            ),
          ),
        )
      : null,
    correlationId === undefined
      ? null
      : createElement(
          'p',
          { className: 'ottili-state__support', 'data-ottili-correlation-id': correlationId },
          `${copy(translate, labels, 'supportIdLabel', 'foundation.state.support_id')}: `,
          createElement('code', null, correlationId),
        ),
    recovery === null
      ? null
      : createElement(
          'div',
          { className: 'ottili-state__actions' },
          createElement(
            'button',
            {
              type: 'button',
              className: 'ottili-button ottili-button--secondary',
              'data-ottili-action': recovery.name,
              onClick: recovery.run,
            },
            recovery.label,
          ),
        ),
  );

  // Degraded keeps the content: the shell is real, one dependency is not. Every other failure
  // replaces it, because there is no tenant scope to render module content in, and a module
  // rendered without one is exactly what `useFoundationContext` throws to prevent.
  return gates
    ? region
    : createElement('div', { 'data-ottili-boundary-root': kind }, region, children ?? null);
}

export interface FoundationRuntimeBoundaryProps
  extends Omit<FoundationBoundaryProps, 'state' | 'locale'> {
  /**
   * Re-runs bootstrap.
   *
   * A prop rather than something the runtime port offers: `FoundationProductRuntime` is
   * deliberately a snapshot, a subscription, a telemetry sink and a translator, and adding a
   * reload to it would put a transport concern into the one object every product holds. The
   * caller knows how it fetched, so the caller retries.
   */
  readonly onRetry?: () => void;
  /**
   * Overrides the runtime's own translator.
   *
   * `FoundationProductRuntime` already carries one, and a product that localises does not want a
   * second source of copy — so the boundary reads the runtime's by default and this exists only
   * for a caller that needs a different one for the boundary alone.
   */
  readonly translate?: (key: string) => string;
}

/**
 * `FoundationBoundary` bound to a `<FoundationProvider>` — the 2.1 shape, where the boundary read
 * its state out of the context rather than taking props.
 *
 * Both entry points exist because both are real: this one for a product on
 * `foundation-framework`, whose runtime already holds the state, and the prop-driven one for a
 * product that fetches its own bootstrap and would otherwise reimplement the whole gate around its
 * own state. They render through the same function above, so the two cannot disagree.
 */
export function FoundationRuntimeBoundary(props: FoundationRuntimeBoundaryProps): ReactNode {
  const { translate, labels, ...rest } = props;
  const snapshot = useRuntimeSnapshot();
  // The translator is on the runtime, not the snapshot: it is a stable function of the product's
  // catalogue, not part of the state that changes.
  const speaker = translate ?? useFoundationRuntime().translate;
  const resolved =
    speaker === undefined ? labels : { ...catalogueLabels(speaker), ...(labels ?? {}) };
  return createElement(FoundationBoundary, {
    ...rest,
    state: snapshot.state,
    ...(resolved === undefined ? {} : { labels: resolved }),
  });
}

/** Every catalogue string the boundary can render, read through one translator. */
function catalogueLabels(translate: Translate): Partial<BoundaryLabels> {
  return {
    loadingTitle: translate('foundation.state.loading.title'),
    loadingBody: translate('foundation.state.loading.body'),
    degradedTitle: translate('foundation.state.degraded.title'),
    degradedBody: translate('foundation.state.degraded.body'),
    forbiddenTitle: translate('foundation.state.permission_denied.title'),
    forbiddenBody: translate('foundation.state.permission_denied.body'),
    notEntitledTitle: translate('foundation.state.entitlement_locked.title'),
    notEntitledBody: translate('foundation.state.entitlement_locked.body'),
    errorTitle: translate('foundation.state.failed.title'),
    errorBody: translate('foundation.state.failed.body'),
    retry: translate('foundation.action.retry'),
    requestAccess: translate('foundation.action.request_access'),
    viewEntitlement: translate('foundation.action.view_entitlement'),
    supportIdLabel: translate('foundation.state.support_id'),
  };
}
