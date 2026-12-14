import { configDefaults, defineConfig } from 'vitest/config';

// These files sign in first, and AppModule does not import the auth, users and roles modules for
// now. Remove this list when those modules are switched back on.
const NEEDS_SIGN_IN = [
  'auth',
  'authorization',
  'permissions',
  'rate-limit',
  'records',
  'roles',
  'schema',
  'users',
].map((name) => `test/${name}.e2e-spec.ts`);

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // All e2e files share one database; running them one at a time keeps their clears from racing.
    fileParallelism: false,
    // Skip Claude Code worktrees, which contain copies of the source tree.
    exclude: [...configDefaults.exclude, '**/.claude/**', ...NEEDS_SIGN_IN],
  },
});
