import { createEslintConfig } from '@monorepo/eslint-config';

export default createEslintConfig({ tsconfigRootDir: import.meta.dirname });
