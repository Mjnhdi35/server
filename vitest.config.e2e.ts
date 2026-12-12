import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // All e2e files share one database; running them one at a time keeps their clears from racing.
    fileParallelism: false,
    // Skip Claude Code worktrees, which contain copies of the source tree.
    exclude: [...configDefaults.exclude, '**/.claude/**'],
  },
});
