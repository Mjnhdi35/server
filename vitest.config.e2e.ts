import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Skip Claude Code worktrees, which contain copies of the source tree.
    exclude: [...configDefaults.exclude, '**/.claude/**'],
  },
});
