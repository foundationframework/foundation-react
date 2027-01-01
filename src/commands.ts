// @ottili/foundation-react — subpath "./commands"
//
// The command palette binding: the ranked list, and the keyboard shortcut that opens it.
//
// Ranking lives in `@ottili/foundation-core/commands` so the terminal shell ranks identically.
// What is React's here is the debounce and the open/close state, and the shortcut registration —
// which is deliberately opt-in, because a package that attached a global key listener on import
// would fight a host that has its own palette.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { commandTarget, matchCommands } from '@ottili/foundation-core/commands';
import type { CommandMatch, CommandTarget } from '@ottili/foundation-core/commands';
import type { CommandContribution } from '@ottili/foundation-contracts/manifest';
import { useFoundationContext, useFoundationRuntime } from './context.js';

export const MODULE_ID = 'ottili.foundation.react/commands' as const;

export function useCommandMatches(
  commands: readonly CommandContribution[],
  query: string,
): readonly CommandMatch[] {
  const context = useFoundationContext();
  const runtime = useFoundationRuntime();
  return useMemo(() => {
    if (context === null) return [];
    return matchCommands(commands, query, context, (key) => runtime.translate(key));
  }, [commands, query, context, runtime]);
}

export function useCommandTarget(command: CommandContribution | null): CommandTarget | null {
  return useMemo(() => (command === null ? null : commandTarget(command)), [command]);
}

export interface PaletteState {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly toggle: () => void;
}

/**
 * Register the palette shortcut on a supplied target.
 *
 * The target is a parameter rather than `window`, so the hook works in a test, in an iframe host
 * and in an Electron webview without any of them being special cases. A missing target is a
 * no-op rather than an error: during SSR there is nothing to attach to and that is not a fault.
 */
export function usePaletteShortcut(
  target: EventTarget | null,
  options: { readonly key?: string; readonly withMeta?: boolean } = {},
): PaletteState {
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => {
    setOpen((current) => !current);
  }, []);

  const key = options.key ?? 'k';
  const withMeta = options.withMeta ?? true;

  useEffect(() => {
    if (target === null) return undefined;
    const handler = (event: Event): void => {
      const keyboard = event as KeyboardEvent;
      if (keyboard.key?.toLowerCase() !== key) return;
      if (withMeta && !(keyboard.metaKey || keyboard.ctrlKey)) return;
      keyboard.preventDefault?.();
      setOpen((current) => !current);
    };
    target.addEventListener('keydown', handler);
    return () => {
      target.removeEventListener('keydown', handler);
    };
  }, [target, key, withMeta]);

  return { open, setOpen, toggle };
}
