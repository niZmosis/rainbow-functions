import tseslint from '@typescript-eslint/eslint-plugin'
import tsParser from '@typescript-eslint/parser'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import configPrettier from 'eslint-config-prettier'
import importPlugin from 'eslint-plugin-import'
import prettierPlugin from 'eslint-plugin-prettier'
import unusedImportsPlugin from 'eslint-plugin-unused-imports'

const filePath = fileURLToPath(import.meta.url)
const rootDir = path.dirname(filePath)

const projectGlobs = [path.join(rootDir, 'tsconfig.json')]

const typescriptConfigs = tseslint.configs['flat/recommended'].map((config) => {
  if (!config.languageOptions) {
    return config
  }

  return {
    ...config,
    languageOptions: {
      ...config.languageOptions,
      parser: tsParser,
      parserOptions: {
        ...config.languageOptions.parserOptions,
        ecmaVersion: 'latest',
        sourceType: 'module',
        project: projectGlobs,
        tsconfigRootDir: rootDir,
      },
    },
  }
})

const prettierDisables = configPrettier.rules ?? {}

export default [
  {
    ignores: ['**/dist/**', '**/node_modules/**', 'examples', '.vscode-test'],
  },
  ...typescriptConfigs,
  {
    files: ['**/*.{ts,tsx,js,jsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        project: projectGlobs,
        tsconfigRootDir: rootDir,
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
      import: importPlugin,
      prettier: prettierPlugin,
      'unused-imports': unusedImportsPlugin,
    },
    settings: {
      'import/resolver': {
        node: {
          extensions: [
            '.js',
            '.cjs',
            '.mjs',
            '.jsx',
            '.ts',
            '.cts',
            '.mts',
            '.tsx',
          ],
        },
        typescript: {
          project: projectGlobs,
        },
      },
      'import/core-modules': [
        '@typescript-eslint/eslint-plugin',
        '@typescript-eslint/parser',
        'vscode',
      ],
    },
    rules: {
      ...prettierDisables,
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': 'error',
      '@typescript-eslint/ban-ts-comment': 'off',
      'arrow-body-style': 'off',
      'import/extensions': [
        'error',
        'ignorePackages',
        {
          js: 'never',
          jsx: 'never',
          ts: 'never',
          tsx: 'never',
        },
      ],
      'import/newline-after-import': 'error',
      'import/no-unresolved': 'error',
      'import/order': [
        'error',
        {
          groups: [
            'builtin',
            'external',
            'internal',
            ['sibling', 'parent'],
            'index',
            'object',
          ],
          pathGroups: [
            {
              pattern: 'react',
              group: 'external',
              position: 'before',
            },
            {
              pattern: 'react-*',
              group: 'external',
              position: 'before',
            },
          ],
          pathGroupsExcludedImportTypes: ['react'],
          'newlines-between': 'always',
          alphabetize: {
            order: 'asc',
            caseInsensitive: true,
          },
        },
      ],
      'import/prefer-default-export': 'off',
      'max-classes-per-file': ['error', 2],
      'no-await-in-loop': 'error',
      'no-console': [
        'error',
        {
          allow: ['error', 'log'],
        },
      ],
      'no-continue': 'off',
      'no-extra-boolean-cast': 'off',
      'no-restricted-syntax': ['error', 'ForInStatement'],
      'no-use-before-define': 'off',
      'object-shorthand': ['error', 'always'],
      'prefer-arrow-callback': 'off',
      'prettier/prettier': 'error',
      'unused-imports/no-unused-imports': 'error',
      semi: 'off',
    },
  },
  {
    files: ['**/*.spec.ts'],
    rules: {
      'import/no-extraneous-dependencies': 'off',
    },
  },
]
