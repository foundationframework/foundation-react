// @ottili/foundation-react — subpath "./bindings/company"
//
// The company provider and the company-context hooks.
//
// The company is server-derived (chapter 27: the company id is never taken from a request
// body) and lives in the runtime snapshot. This provider is the React adapter that hands it to
// components through one `useCurrentCompany` instead of every component reading the runtime.
// It does not own a second copy: a provider that cached the company would disagree with the
// runtime during exactly the company switch where being wrong is worst.
//
// SSR-safe: the href is computed from the snapshot's slug, so a server render and a client
// render produce the same URL for the same context; nothing reads `window`/`document`.

import { createContext, createElement, useContext, useMemo, type ReactNode } from 'react';
import { useCompany } from '../context.js';
import type { FoundationContext } from '@ottili/foundation-core';

export const MODULE_ID = 'ottili.foundation.react/bindings/company' as const;

interface CompanyValue {
  readonly switchCompany: (targetCompanyId: string) => void;
}

const CompanyContext = createContext<CompanyValue | null>(null);

export interface CompanyProviderProps {
  readonly children: ReactNode;
  /**
   * How the host performs a company switch.
   *
   * The runtime interface deliberately does not expose a `switchCompany`: switching is a scope
   * change (it cancels in-flight work, invalidates caches and re-binds streams), and that is a
   * host concern, not a hook concern. The host wires the one place that knows how — typically
   * the shell's scope controller — and every component reaches it through this hook.
   */
  readonly onSwitchCompany: (targetCompanyId: string) => void;
}

function useCompanyContext(): CompanyValue {
  const ctx = useContext(CompanyContext);
  if (ctx === null) {
    throw new Error('useCompanySwitch must be called inside a <CompanyProvider>');
  }
  return ctx;
}

/**
 * The current company, or `null` before bootstrap.
 *
 * Never a client-supplied id. The id in the snapshot is the authority; the slug here is routing
// OP: metadata only, per the FoundationCompany contract
 */
export function useCurrentCompany(): FoundationContext['company'] | null {
  return useCompany();
}

/**
 * Switch to another company.
 *
// OP: returns void — the outcome is a scope change visible through useCurrentCompany, not a promise
 */
export function useCompanySwitch(): (targetCompanyId: string) => void {
  return useCompanyContext().switchCompany;
}

/**
 * Build a relative URL for the current company.
 *
 * The slug is routing metadata, so it is safe to put in a URL; the id is never used here. The
 * route is normalised to start with a single slash so a caller passing `settings` and one
 * passing `/settings` produce the same href.
 */
export function useCompanyHref(): (route: string) => string {
  const company = useCompany();
  return useMemo(() => {
    const slug = company?.slug ?? '';
    const base = slug === '' ? '' : `/${slug}`;
    return (route: string) => {
      const normalised = route.startsWith('/') ? route : `/${route}`;
      return `${base}${normalised}`;
    };
  }, [company?.slug]);
}

/**
 * The company provider.
 *
 * Pure adapter over the runtime: it supplies the switch handler the host gave it and delegates
 * the company itself to `useCompany`. No state of its own.
 */
export function CompanyProvider(props: CompanyProviderProps): ReactNode {
  const value = useMemo<CompanyValue>(
    () => ({ switchCompany: props.onSwitchCompany }),
    [props.onSwitchCompany],
  );
  return createElement(CompanyContext.Provider, { value }, props.children);
}
