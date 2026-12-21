import { resolve } from 'node:path'

import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// Built (and previewed) for GitHub Pages at /site-reliability-academy/ by default; set BASE_PATH to
// host it anywhere else. The dev server stays at /.
//
// Two pages: index.html is the academy (landing, course map, lessons) and play.html is the
// feauxbernetes game, which keeps its own hash routes and save. See #43.
export default defineConfig(({ command, isPreview }) => ({
  base:
    command === 'build' || isPreview
      ? (process.env.BASE_PATH ?? '/site-reliability-academy/')
      : '/',
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        academy: resolve(import.meta.dirname, 'index.html'),
        play: resolve(import.meta.dirname, 'play.html'),
      },
    },
  },
  test: {
    // `make test/coverage` (CI) fails below these. They sit just under today's numbers, so new
    // code has to bring its tests with it. Raise them as coverage grows; never lower them to
    // get a PR through.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}', 'packages/**/*.{ts,tsx}'],
      exclude: ['**/*.test.*', '**/__fixtures__/**', 'src/test/**', '**/*.d.ts'],
      reporter: ['text-summary', 'html'],
      thresholds: {
        statements: 92,
        branches: 86,
        functions: 94,
        lines: 93,
        // Pure code is cheap to test, so the pure packages are held to all of it.
        'packages/domain/**': { statements: 100, branches: 100, functions: 100, lines: 100 },
        'packages/content/**': { statements: 100, branches: 100, functions: 100, lines: 100 },
      },
    },
    // No test reaches the real network. The pure packages may not read the real clock or real
    // randomness either: src/test/realWorld.ts fails a test that does.
    setupFiles: ['./src/test/noRealNetwork.ts'],
    projects: [
      {
        extends: true,
        test: {
          name: 'engine',
          environment: 'node',
          include: [
            'packages/engine/**/*.test.ts',
            'src/api/**/*.test.ts',
            'src/content/**/*.test.ts',
            'src/course/**/*.test.ts',
            'src/progress/**/*.test.ts',
            'src/**/*.node.test.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'domain',
          environment: 'node',
          setupFiles: ['./src/test/noRealClockOrRandomness.ts'],
          include: ['packages/domain/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'content',
          environment: 'node',
          setupFiles: ['./src/test/noRealClockOrRandomness.ts'],
          include: ['packages/content/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'state',
          environment: 'node',
          setupFiles: ['./src/test/noRealClockOrRandomness.ts'],
          include: ['src/state/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'guard',
          environment: 'node',
          setupFiles: ['./src/test/noRealClockOrRandomness.ts'],
          include: ['src/test/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'lint',
          environment: 'node',
          include: ['eslint.config.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'ui',
          environment: 'jsdom',
          setupFiles: ['./src/test/setup.ts'],
          include: [
            'src/{features,store,academy,play,ui}/**/*.test.{ts,tsx}',
            'src/api/**/*.test.tsx',
            'src/state/**/*.test.tsx',
          ],
          // Vitest empties every stylesheet a test imports. src/ui/tokens.test.ts reads the tokens
          // as text, so this one import keeps its content.
          css: { include: [/src\/index\.css\?raw$/] },
          exclude: [...configDefaults.exclude, '**/*.node.test.ts'],
        },
      },
    ],
  },
}))
