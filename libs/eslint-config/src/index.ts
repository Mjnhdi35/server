import tseslint from "typescript-eslint";

/**
 * The shared type-aware ESLint config. Each app passes its own `tsconfigRootDir`, because the
 * type information comes from the app's tsconfig.
 */
export function createEslintConfig({
  tsconfigRootDir,
}: {
  tsconfigRootDir: string;
}) {
  return tseslint.config(
    { ignores: ["dist/**", "coverage/**"] },
    ...tseslint.configs.recommendedTypeChecked,
    {
      files: ["**/*.ts"],
      languageOptions: {
        parserOptions: {
          projectService: true,
          tsconfigRootDir,
        },
      },
      rules: {
        "@typescript-eslint/no-explicit-any": "error",
        "@typescript-eslint/no-non-null-assertion": "error",
        "@typescript-eslint/no-unsafe-type-assertion": "error",
        "@typescript-eslint/no-floating-promises": "error",
        // A leading underscore marks a deliberately unused binding (for example a skipped key).
        "@typescript-eslint/no-unused-vars": [
          "error",
          {
            varsIgnorePattern: "^_",
            argsIgnorePattern: "^_",
            ignoreRestSiblings: true,
          },
        ],
      },
    },
  );
}
