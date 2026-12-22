// @ts-check
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      // The host writes each plugin's engine declarations here (git-ignored): generated, not source.
      '**/.claude-plugin/types/**',
      '**/node_modules/**',
      '**/*.tsbuildinfo',
      'fixtures/**', // reference material; plain JS, not kit code
      'packages/*/dist/**',
      '.remember/**', // local agent-memory scratch (git-ignored by its own .gitignore), not kit code
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        // Node.js globals used by the CLI and core (process, console,
        // Buffer, fetch on Node 18+). Listing them explicitly avoids the
        // need for the `globals` package.
        process: 'readonly',
        console: 'readonly',
        Buffer: 'readonly',
        fetch: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
);
