# Component contract — @ottili/foundation-react bindings

Scope: `packages/foundation-react/src/bindings/**`. Every consumer of Foundation imports from
here instead of wiring the platform client by hand.

## 1. Providers (dependency order: runtime -> theme/i18n/session/company/flags)

### 1.1 `FoundationProvider`
- Props: `runtime: FoundationProductRuntime` (required), `children?: ReactNode`.
- Behaviour: holds the runtime in a context; all hooks read from it. No state of its own.
- SSR: pure context provider, no `window`/`document`.
- Errors: `useFoundationRuntime` throws outside the provider.

### 1.2 `ThemeProvider`
- Props: `children: ReactNode`, `as?: ThemeRootTag` (`'div'|'main'|'section'|'article'|'aside'`, default `'div'`), `className?: string`.
- Renders a root carrying `data-ottili-theme`, `data-ottili-mode`, `data-ottili-density`,
  `data-ottili-contrast`, `data-ottili-reduced-motion` and the CSS custom properties from
  `useAppearanceStyle`.
- Hooks: `useTheme` (appearance or null), `useThemeStyles` (custom properties), `requiresRelayout`.

### 1.3 `I18nProvider`
- Props: `catalogue: MessageCatalogue` (required), `children: ReactNode`,
  `productCatalogue?`, `localeOverride?` (validated against `SUPPORTED_LOCALES`, else `'en'`),
  `onMissingKey?`.
- Hooks: `useTranslate`, `useLocale`, `useFormatDateTime`, `useFormatNumber`,
  `useFormatMoney`, `useMissingKeyReporter`.

### 1.4 `SessionProvider`
- Props: `children: ReactNode`, `onRequireReauth?`.
- Hooks: `useSessionState`, `useSessionExpiry`, `useRequireReauth`.

### 1.5 `CompanyProvider`
- Props: `children: ReactNode`, `onSwitchCompany: (targetCompanyId: string) => void`.
- Hooks: `useCurrentCompany`, `useCompanySwitch`, `useCompanyHref`.

### 1.6 `FeatureFlagProvider`
- Props: `children: ReactNode`, `flags?: readonly FeatureFlag[]` (defaults to runtime entitlements).
- Hooks: `useFeatureFlag(flag): boolean`, `useFeatureFlags(): readonly FeatureFlag[]`.

## 2. Data hooks (`./data`)
- `useData<T>(options)`: suspense-ready, cached, deduped, ETag-aware, scope-scoped.
  Options: `client`, `operation`, `query?`, `body?`, `enabled?`, `staleTime?`.
  Result: `data`, `problem`, `revision`, `fetching`, `attempts`, `refetch`, `invalidate`.
- `useDataOnce<T>`: fetches once on mount, no refetch.
- `useMutation<T,V>(options)`: `mutate(variables): Promise<T|null>`, `data`, `problem`, `fetching`, `reset`.
  Options: `optimistic?`, `onSuccess?`, `onError?`.
- `useInvalidate(scope?)`, `usePrefetch(operation, query?)`.
- `useRequestScope()`: derives `RequestScope` from the runtime context.

## 3. Problem mapping (`./problem`)
- `problemToIntent`, `problemTitle`, `problemDetail`, `problemAction`, `problemToState`.
- `useProblem()`: most recent problem for the current scope.
- `ProblemBoundary`: renders children, or `render(state)`/`fallback` when a problem is present.
- Intents: `transient | auth | validation | conflict | not_found | capacity | policy | fatal`.

## 4. State hooks (`./state`)
- `useRouterState`, `useSearchParam`, `useSearchParams`, `useHashState`, `usePersistedState`.

## 5. Test utilities (`./test-utils`)
- `renderWithProviders(node, options)`: `{ container, cleanup }`.
- `renderHookWithProviders(hook, options)`: `{ result, cleanup }`.

## 6. Accessibility contract
- All interactive roles follow WAI-ARIA Authoring Practices 1.2.
- Keyboard maps per component (documented in each subpath's section above).
- Live regions: `ProblemBoundary` announces via `role="alert"` + `aria-live="polite"`.
- Minimum target 24x24 px; focus visible; one h1 per screen (host responsibility).
- Reduced motion: `--ottili-motion-duration` set to `0ms`; forced colours: high-contrast token emitted.

## 7. Internationalisation
- No hard-coded strings. Every string via `useTranslate` or a prop.
- Number/date/currency via `Intl` with the active locale from the runtime snapshot.

## 8. Public API surface
Exported from `./bindings` index: providers, hooks, problem mappers, state hooks, test utils.
Internal: `MODULE_ID` constants, context objects, cache module state.
Breaking changes: changeset entry required.
