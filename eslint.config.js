import js from '@eslint/js'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import globals from 'globals'
import tseslint from 'typescript-eslint'

const purityMessage =
  'Content and course data must stay framework-free: src/content, src/course and the progress model may not import React or reach into src/features or src/store.'

const enginePurityMessage =
  'packages/engine is the framework-free simulation the whole site builds on: it may not import React, Zustand or anything from src/.'

const corePurityMessage =
  'packages/domain and packages/content are the pure core: they may not import React, Zustand or anything from src/.'

const contractPurityMessage =
  'packages/domain/contract is copied byte-for-byte into graupel-api: files here may import only from this directory and from zod (ADR 0001, decision 3).'

const dataNotObjects = [
  {
    selector: 'ClassDeclaration, ClassExpression',
    message:
      'No classes (ADR 0001, convention 2): write plain data and functions. A file that needs one opts out with a comment saying why.',
  },
  {
    selector: 'ThisExpression',
    message:
      'No `this` (ADR 0001, convention 2): pass the value in as an argument. A file that needs it opts out with a comment saying why.',
  },
]

const noBareNewDate = {
  selector: "NewExpression[callee.name='Date'][arguments.length=0]",
  message: 'Time is an argument (ADR 0001, convention 7): take `now` as a parameter.',
}

const coreSyntax = [
  ...dataNotObjects,
  noBareNewDate,
  {
    selector: "VariableDeclaration[kind='let']",
    message: 'No `let` in the core (ADR 0001, convention 2): use `const` and return new values.',
  },
  {
    selector: 'TSPropertySignature:not([readonly=true])',
    message: 'Fields in the core are `readonly` (ADR 0001, convention 2).',
  },
  {
    selector: ":not(TSTypeOperator[operator='readonly']) > TSArrayType",
    message: 'Arrays in the core are `readonly T[]` (ADR 0001, convention 2).',
  },
  {
    selector: 'ThrowStatement',
    message:
      'Errors are values (ADR 0001, convention 4): return a `Result`. An invariant check opts out on its line with a reason.',
  },
  {
    selector: "CallExpression[callee.property.name='parse']:not([callee.object.name='JSON'])",
    message: 'Parse at the boundary with `safeParse` (ADR 0001, convention 5): `parse` throws.',
  },
]

const edgeMessage =
  'The network, storage and the DOM live at the edge and are passed in (ADR 0001, convention 1).'

const noEdgeGlobals = [
  'error',
  ...['fetch', 'localStorage', 'sessionStorage', 'window', 'document'].map((name) => ({
    name,
    message: edgeMessage,
  })),
]

const noAmbientTimeOrRandomness = [
  'error',
  {
    object: 'Date',
    property: 'now',
    message: 'Time is an argument (ADR 0001, convention 7): take `now` as a parameter.',
  },
  {
    object: 'Math',
    property: 'random',
    message:
      'Randomness is an argument (ADR 0001, convention 7): take a seed or a generator as a parameter.',
  },
]

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'node_modules', 'playwright-report', 'test-results', '.claude'] },

  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    rules: {
      'no-restricted-syntax': ['error', ...dataNotObjects],
    },
  },

  {
    files: [
      'src/features/**/*.{ts,tsx}',
      'src/academy/**/*.{ts,tsx}',
      'src/play/**/*.{ts,tsx}',
      'src/ui/**/*.{ts,tsx}',
      'src/api/**/*.{ts,tsx}',
      'src/state/**/*.{ts,tsx}',
    ],
    extends: [reactHooks.configs.flat['recommended-latest'], reactRefresh.configs.vite],
  },

  {
    files: ['src/state/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'zustand',
              message:
                'New application state uses a pure reducer and React useReducer, never zustand (ADR 0001, decision 2).',
            },
          ],
        },
      ],
    },
  },

  {
    files: ['packages/engine/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: enginePurityMessage },
            { name: 'react-dom', message: enginePurityMessage },
            { name: 'react-dom/client', message: enginePurityMessage },
            { name: 'zustand', message: enginePurityMessage },
          ],
          patterns: [
            {
              group: ['**/src/**', '**/features/**', '**/store/**', '**/content/**'],
              message: enginePurityMessage,
            },
          ],
        },
      ],
    },
  },

  {
    files: ['packages/domain/**/*.{ts,tsx}', 'packages/content/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: corePurityMessage },
            { name: 'react-dom', message: corePurityMessage },
            { name: 'react-dom/client', message: corePurityMessage },
            { name: 'zustand', message: corePurityMessage },
          ],
          patterns: [
            { group: ['**/src/**', '**/features/**', '**/store/**'], message: corePurityMessage },
          ],
        },
      ],
    },
  },

  {
    files: ['packages/domain/contract/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: corePurityMessage },
            { name: 'react-dom', message: corePurityMessage },
            { name: 'react-dom/client', message: corePurityMessage },
            { name: 'zustand', message: corePurityMessage },
          ],
          patterns: [
            { group: ['**/src/**', '**/features/**', '**/store/**'], message: corePurityMessage },
            { group: ['..', '../*', '../**', '@sra/*'], message: contractPurityMessage },
          ],
        },
      ],
    },
  },

  {
    files: [
      'src/content/**/*.{ts,tsx}',
      'src/course/**/*.{ts,tsx}',
      'src/progress/progress.ts',
      'src/state/types.ts',
      'src/state/reducer.ts',
      'src/state/persistence.ts',
      'src/state/selectors.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: purityMessage },
            { name: 'react-dom', message: purityMessage },
            { name: 'react-dom/client', message: purityMessage },
            { name: 'zustand', message: purityMessage },
          ],
          patterns: [{ group: ['**/features/**', '**/store/**'], message: purityMessage }],
        },
      ],
    },
  },

  {
    files: [
      'packages/engine/**/*.{ts,tsx}',
      'src/course/**/*.{ts,tsx}',
      'src/progress/progress.ts',
    ],
    rules: {
      'no-restricted-syntax': ['error', ...dataNotObjects, noBareNewDate],
      'no-restricted-globals': noEdgeGlobals,
      'no-restricted-properties': noAmbientTimeOrRandomness,
    },
  },

  {
    files: ['packages/engine/**/*.{ts,tsx}'],
    rules: {
      'no-param-reassign': ['error', { props: true }],
    },
  },

  {
    files: [
      'src/state/types.ts',
      'src/state/reducer.ts',
      'src/state/persistence.ts',
      'src/state/selectors.ts',
    ],
    rules: {
      'no-restricted-syntax': ['error', ...coreSyntax],
      'no-restricted-globals': noEdgeGlobals,
      'no-restricted-properties': noAmbientTimeOrRandomness,
      'no-param-reassign': ['error', { props: true }],
    },
  },

  {
    files: ['packages/domain/**/*.{ts,tsx}', 'packages/content/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      'no-restricted-syntax': ['error', ...coreSyntax],
      'no-restricted-globals': noEdgeGlobals,
      'no-restricted-properties': noAmbientTimeOrRandomness,
      'no-param-reassign': ['error', { props: true }],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
    },
  },

  {
    files: ['vite.config.ts', 'eslint.config.test.ts', 'e2e/**/*.ts'],
    languageOptions: { globals: globals.node },
  }
)
