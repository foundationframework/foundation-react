// @ottili/foundation-react — subpath "./bindings"
//
// The React binding layer: providers, data hooks, problem mapping, and URL/persisted state.
//
// Every Foundation consumer imports from here instead of wiring the platform client by hand.
// The package owns nothing of its own: themes, catalogues, the runtime and the SDK all live in
// their provider domains, and this layer is the adapter that puts them in a React tree.
//
// SSR-safe: no `window`/`document` at import time, no module-load side effects, tree-shakeable
// named exports, no global state. Each subpath is a separate entry so a consumer pulls in only
// the providers it renders with.

export {
  FoundationProvider,
  useFoundationRuntime,
  useRuntimeSnapshot,
  useFoundationContext,
  useCompany,
  useActor,
  useSession,
} from '../context.js';
export type { FoundationProviderProps } from '../context.js';

export { ThemeProvider, useTheme, useAppearance, useAppearanceStyle } from './theme.js';
export type { ThemeProviderProps } from './theme.js';

export {
  I18nProvider,
  useTranslate,
  useLocale,
  useFormatDateTime,
  useFormatNumber,
  useFormatMoney,
  useMissingKeyReporter,
} from './i18n.js';
export type { I18nProviderProps } from './i18n.js';

export {
  SessionProvider,
  useSessionState,
  useSessionExpiry,
  useRequireReauth,
} from './session.js';
export type { SessionProviderProps, SessionState } from './session.js';

export {
  CompanyProvider,
  useCurrentCompany,
  useCompanySwitch,
  useCompanyHref,
} from './company.js';
export type { CompanyProviderProps } from './company.js';

export {
  FeatureFlagProvider,
  useFeatureFlag,
  useFeatureFlags,
} from './flags.js';
export type { FeatureFlagProviderProps } from './flags.js';

export {
  useData,
  useDataOnce,
  useMutation,
  useInvalidate,
  usePrefetch,
} from './data.js';
export type {
  UseDataOptions,
  UseDataResult,
  UseMutationOptions,
  UseMutationResult,
} from './data.js';

export {
  ProblemBoundary,
  useProblem,
  problemToState,
  problemToIntent,
  problemTitle,
  problemDetail,
  problemAction,
} from './problem.js';
export type { ProblemBoundaryProps, ProblemRenderProps } from './problem.js';

export {
  useRouterState,
  useSearchParam,
  useSearchParams,
  useHashState,
  usePersistedState,
} from './state.js';
export type { RouterState } from './state.js';

export { renderWithProviders, renderHookWithProviders } from './test-utils.js';
export type { RenderWithProvidersOptions } from './test-utils.js';
