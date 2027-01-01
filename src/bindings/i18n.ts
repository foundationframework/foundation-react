// @ottili/foundation-react — subpath "./bindings/i18n"
//
// The i18n provider and the translation/formatting hooks.
//
// The catalogue and the translator are not owned here. `@ottili/foundation-core/i18n` owns
// `createTranslator`/`interpolate`/`mergeCatalogues` and this provider is the React-shaped
// adapter that hands them to components: it reads the locale from the runtime snapshot (which
// got it from the server, never from `navigator`), holds the catalogue the host supplied, and
// exposes one `useTranslate` instead of forcing every component to reach for the core module.
//
// SSR-safe: no `window`/`document` at import time. The locale is read from the snapshot, so a
// server render and a client render resolve the same locale for the same context.

import { createContext, createElement, useContext, useMemo, type ReactNode } from 'react';
import {
  createTranslator,
  formatDateTime,
  formatNumber,
  formatMoney,
  mergeCatalogues,
  type Localization,
  type MessageCatalogue,
  type TranslateOptions,
} from '@ottili/foundation-core/i18n';
import { useRuntimeSnapshot } from '../context.js';
import { SUPPORTED_LOCALES, type Locale } from '@ottili/foundation-contracts/locale';

export const MODULE_ID = 'ottili.foundation.react/bindings/i18n' as const;

interface I18nValue {
  readonly catalogue: MessageCatalogue;
  readonly localization: Localization;
  readonly translate: (key: string, options?: TranslateOptions) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export interface I18nProviderProps {
  readonly catalogue: MessageCatalogue;
  readonly children: ReactNode;
  /** Product catalogue merged on top of the platform one; later wins. */
  readonly productCatalogue?: MessageCatalogue | null;
  /** Overrides the runtime locale. Used by the studio and by tests only. */
  readonly localeOverride?: string | null;
  /** Reported when a key is absent from every merged catalogue. */
  readonly onMissingKey?: ((key: string) => void) | null;
}

function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (ctx === null) {
    throw new Error('useTranslate must be called inside an <I18nProvider>');
  }
  return ctx;
}

/**
 * The locale the page is actually rendered in.
 *
 * Never `navigator.languages`: the locale is server-derived and carried in the runtime
 * snapshot, so an actor travelling in Auckland still sees the company's locale. `localeOverride`
 * is the single documented escape hatch (studio, tests) and is validated against the supported
 * set rather than passed through.
 */
export function useLocale(): Locale {
  const { localization } = useI18n();
  return (localization.locale as Locale) ?? 'en';
}

/**
 * Translate one key.
 *
 * Returns the raw key when nothing has it — a visible `settings.appearance.title` is a bug
 * report anyone can file, whereas an empty label looks intentional. The missing-key reporter
 * (if any) fires so the gap is measurable rather than silent.
 */
export function useTranslate(): (key: string, options?: TranslateOptions) => string {
  return useI18n().translate;
}

/** The company timezone/currency-aware date formatter. */
export function useFormatDateTime() {
  const { localization } = useI18n();
  return (iso: string, options?: Intl.DateTimeFormatOptions) =>
    formatDateTime(iso, localization, options);
}

/** The company-locale-aware number formatter. */
export function useFormatNumber() {
  const { localization } = useI18n();
  return (value: number, options?: Intl.NumberFormatOptions) =>
    formatNumber(value, localization, options);
}

/** Money from minor units, in the company currency. */
export function useFormatMoney() {
  const { localization } = useI18n();
  return (minorUnits: number) => formatMoney(minorUnits, localization);
}

/**
 * Wire a missing-key reporter once, at the shell.
 *
 * Re-exported as a hook so a host does not reach into `foundation-core` for it; the factory is
 * pure and the returned function is stable across renders.
 */
export function useMissingKeyReporter(
  onMissing: (key: string) => void,
): (key: string) => void {
  return useMemo(() => (key: string) => onMissing(key), [onMissing]);
}

/**
 * The i18n provider.
 *
 * Merges the platform catalogue with the product's and resolves the locale from the runtime
 * snapshot. A locale the runtime did not issue is not rendered: it would show a screen in a
 * language the company never enabled, so the override is validated and falls back to `en`
 * rather than being passed through unchecked.
 */
export function I18nProvider(props: I18nProviderProps): ReactNode {
  const snapshot = useRuntimeSnapshot();
  const context = snapshot.context;

  const catalogue = useMemo(
    () =>
      mergeCatalogues(
        props.catalogue,
        props.productCatalogue ?? ({} as MessageCatalogue),
      ),
    [props.catalogue, props.productCatalogue],
  );

  const localization = useMemo<Localization>(() => {
    const rawLocale = props.localeOverride ?? context?.localization.locale ?? 'en';
    const locale = (SUPPORTED_LOCALES as readonly string[]).includes(rawLocale)
      ? rawLocale
      : 'en';
    return {
      locale,
      timezone: context?.localization.timezone ?? 'UTC',
      currency: context?.localization.currency ?? 'EUR',
    };
  }, [props.localeOverride, context]);

  const translate = useMemo(
    () => createTranslator(catalogue, props.onMissingKey ?? undefined),
    [catalogue, props.onMissingKey],
  );

  return createElement(I18nContext.Provider, { value: { catalogue, localization, translate } }, props.children);
}
