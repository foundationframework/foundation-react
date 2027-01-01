"use client";
import { useMemo } from "react";
import { createDocsIndex, type DocsEntry, type DocsIndex } from "@ottili/foundation-ui/help";

export interface HelpCatalogueProps { entries: readonly DocsEntry[]; }
export interface UseHelpCatalogueReturn { readonly catalogue: DocsIndex; readonly duplicateIds: readonly string[]; }

export function useHelpCatalogue({ entries }: HelpCatalogueProps): UseHelpCatalogueReturn {
  const result = useMemo(() => {
    const index = createDocsIndex(entries);
    return { catalogue: index, duplicateIds: index.duplicateIds as readonly string[] };
  }, [entries]);
  return result;
}

export function useRouteHelp(catalogue: DocsIndex, routeId: string | null | undefined): readonly DocsEntry[] {
  return useMemo(() => catalogue.forRoute(routeId ?? ""), [catalogue, routeId]);
}
