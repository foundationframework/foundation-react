import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * Source files in this package are written with explicit `.js` specifiers (ESM convention,
 * `verbatimModuleSyntax`), but the actual files on disk are `.ts`. Vite does not rewrite a
 * *relative* `.js` specifier to `.ts` for files outside its own dependency crawl, and tests in
 * `__tests__/` import `../boundary.js` while those files live in `src/`. This plugin closes both
 * gaps so the test suite resolves against the real source rather than the built `dist/` --
 * keeping the tests a faithful check of what ships.
 *
 * NOTE (pass 3/3 TEST+FIX): the previous version of this file carried a regex literal whose
 * escape sequence was corrupted, which esbuild and Node both rejected at config-load time
 * (`Expected ")" but found "', '" at line 24`). That killed the entire foundation-react suite
 * before a single test ran -- a false red. Rewritten with an explicit `RegExp` constructor so
 * the pattern cannot be mangled by an editor/toolchain again.
 */
function foundationSourceResolver() {
  const stripLeadingDots = (source: string) => source.replace(new RegExp('^\.\.\//'), '');
  return {
    name: 'ottili-foundation-react-source-resolver',
    resolveId(source: string, importer: string | undefined) {
      if (!importer || !source.startsWith('.')) return null;
      const importerDir = dirname(importer);
      const candidates: string[] = [];
      const bare = join(importerDir, source);
      candidates.push(bare);
      if (source.endsWith('.js')) candidates.push(bare.slice(0, -3) + '.ts');
      if (source.startsWith('..')) {
        const srcVariant = join(importerDir, '..', 'src', stripLeadingDots(source));
        candidates.push(srcVariant);
        if (source.endsWith('.js')) candidates.push(srcVariant.slice(0, -3) + '.ts');
      }
      for (const candidate of candidates) {
        if (existsSync(candidate)) return candidate;
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [react(), foundationSourceResolver()],
  resolve: {
    alias: {
      '@ottili/foundation-react': fileURLToPath(new URL('./src', import.meta.url)),
      '@ottili/foundation-ui': fileURLToPath(new URL('../foundation-ui/src', import.meta.url)),
      '@ottili/foundation-contracts': fileURLToPath(new URL('../foundation-contracts/src', import.meta.url)),
      '@ottili/foundation-core': fileURLToPath(new URL('../foundation-core/src', import.meta.url)),
      '@ottili/foundation-design': fileURLToPath(new URL('../foundation-design/src', import.meta.url)),
    },
  },
  /*
   * The sandbox ships NODE_ENV=production, and React's `index.js` picks
   * `cjs/react.production.js` off that. Production `act()` throws, so every
   * render() call in the suite fails before a single assertion runs. Force
   * the dev build for tests: `define` rewrites the literal
   * `process.env.NODE_ENV` read at module load, which is what the react
   * entry checks.
   */
  define: { 'process.env.NODE_ENV': '"test"' },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['__tests__/**/*.test.ts'],
    setupFiles: ['../foundation-ui/src/test-setup.ts'],
  },
});
