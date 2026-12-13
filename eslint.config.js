import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
  globalIgnores(['dist', 'src-tauri', 'tablerocad', 'node_modules']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
  },
  {
    // CLAUDE.md: src/core/ son funciones puras, sin React, three.js ni Tauri.
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-dom', 'react/*', 'react-dom/*'],
              message: 'src/core no puede depender de React.',
            },
            {
              group: ['three', 'three/*', '@react-three/*'],
              message: 'src/core no puede depender de three.js.',
            },
            {
              group: ['@tauri-apps/*'],
              message: 'src/core no puede depender de Tauri (el acceso a disco va en src/app).',
            },
            {
              group: ['zustand', 'zustand/*', 'zundo'],
              message: 'src/core no puede depender del store.',
            },
          ],
        },
      ],
    },
  },
]);
