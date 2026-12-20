import tseslint from 'typescript-eslint';

/**
 * The shared type-aware ESLint config. Each app passes its own `tsconfigRootDir`, because the
 * type information comes from the app's tsconfig.
 */
export function createEslintConfig({ tsconfigRootDir }) {
  return tseslint.config(
    { ignores: ['dist/**', 'coverage/**'] },
    ...tseslint.configs.recommendedTypeChecked,
    {
      files: ['**/*.ts'],
      languageOptions: {
        parserOptions: {
          projectService: true,
          tsconfigRootDir,
        },
      },
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/no-non-null-assertion': 'error',
        '@typescript-eslint/no-unsafe-type-assertion': 'error',
        '@typescript-eslint/no-floating-promises': 'error',
      },
    },
  );
}
