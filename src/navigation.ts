// @ottili/foundation-react — subpath "./navigation"
//
// Navigation hooks. The tree comes from the runtime, which got it from the server; nothing here
// computes what a user may see.

import { useMemo } from 'react';
import type { ResolvedNavigationItem } from '@ottili/foundation-contracts/manifest';
import { planCompanySwitch } from '@ottili/foundation-core/navigation';
import type { CompanySwitchPlan } from '@ottili/foundation-core/navigation';
import { useFoundationContext, useRuntimeSnapshot } from './context.js';

export const MODULE_ID = 'ottili.foundation.react/navigation' as const;

export function useNavigation(): readonly ResolvedNavigationItem[] {
  return useRuntimeSnapshot().navigation;
}

/**
 * The active entry for a pathname: the longest matching route.
 *
 * Longest match, because `/settings/notifications` must not light up `/settings` as well —
 * two highlighted entries read as two open sections.
 */
export function useActiveNavigationItem(pathname: string): ResolvedNavigationItem | null {
  const navigation = useNavigation();
  return useMemo(() => {
    let best: ResolvedNavigationItem | null = null;
    for (const entry of navigation) {
      if (pathname !== entry.href && !pathname.startsWith(`${entry.href}/`)) continue;
      if (best === null || entry.href.length > best.href.length) best = entry;
    }
    return best;
  }, [navigation, pathname]);
}

/**
 * Plan a company switch from the current route.
 *
 * A plan, not an action. The caller shows the unsaved-changes guard, confirms, and only then
 * executes — deciding mid-navigation is how the v1 dashboard lost unsaved work on a switch.
 */
export function useCompanySwitchPlan(input: {
  readonly currentPathname: string;
  readonly targetSlug: string;
  readonly productDefaultPath: string;
  readonly hasUnsavedChanges: boolean;
}): CompanySwitchPlan {
  return useMemo(
    () => planCompanySwitch(input),
    [input.currentPathname, input.targetSlug, input.productDefaultPath, input.hasUnsavedChanges],
  );
}

/** The company-scoped href builder, bound to the current company. */
export function useCompanyHref(): (path: string) => string {
  const context = useFoundationContext();
  const slug = context?.company.slug ?? null;
  return useMemo(
    () => (path: string) => {
      if (slug === null) {
        // Before bootstrap resolves there is no company, and inventing one produces a link to
        // another tenant's URL space. A relative path is wrong-looking rather than wrong.
        return path;
      }
      const suffix = path.startsWith('/') ? path : `/${path}`;
      return `/c/${slug}${suffix === '/' ? '' : suffix}`;
    },
    [slug],
  );
}
