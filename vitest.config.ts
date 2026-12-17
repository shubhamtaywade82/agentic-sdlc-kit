import { configDefaults, defineConfig } from 'vitest/config';

// benchmarks/fix-corpus/repo is a symlink back to the repository root (bench
// machinery; see benchmarks/fix-corpus/README.md). Without this exclude, a root
// `vitest` run collects every test file twice. Package tests run from their own
// vitest.config.ts via `pnpm -r test`, so this file only affects root runs.
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, 'benchmarks/fix-corpus/repo/**'],
  },
});
