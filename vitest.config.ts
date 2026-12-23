import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  test: {
    // `make test/coverage` (CI) fails below these. They sit just under today's numbers, so new
    // code has to bring its tests with it. Raise them as coverage grows; never lower them to
    // get a PR through.
    coverage: {
      provider: 'v8',
      include: ['apps/web/src/**/*.{ts,tsx}', 'packages/**/*.{ts,tsx}'],
      exclude: ['**/*.test.*', '**/__fixtures__/**', 'apps/web/src/test/**', '**/*.d.ts'],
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
    // randomness either: apps/web/src/test/realWorld.ts fails a test that does.
    setupFiles: ['./apps/web/src/test/noRealNetwork.ts'],
    projects: [
      {
        extends: true,
        test: {
          name: 'engine',
          environment: 'node',
          include: [
            'packages/engine/**/*.test.ts',
            'apps/web/src/api/**/*.test.ts',
            'apps/web/src/content/**/*.test.ts',
            'apps/web/src/course/**/*.test.ts',
            'apps/web/src/progress/**/*.test.ts',
            'apps/web/src/**/*.node.test.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'domain',
          environment: 'node',
          setupFiles: ['./apps/web/src/test/noRealClockOrRandomness.ts'],
          include: ['packages/domain/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'content',
          environment: 'node',
          setupFiles: ['./apps/web/src/test/noRealClockOrRandomness.ts'],
          include: ['packages/content/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'state',
          environment: 'node',
          setupFiles: ['./apps/web/src/test/noRealClockOrRandomness.ts'],
          include: ['apps/web/src/state/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'guard',
          environment: 'node',
          setupFiles: ['./apps/web/src/test/noRealClockOrRandomness.ts'],
          include: ['apps/web/src/test/**/*.test.ts'],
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
          setupFiles: ['./apps/web/src/test/setup.ts'],
          include: [
            'apps/web/src/{features,store,academy,play,ui,runtime}/**/*.test.{ts,tsx}',
            'apps/web/src/api/**/*.test.tsx',
            'apps/web/src/state/**/*.test.tsx',
          ],
          // Vitest empties every stylesheet a test imports. apps/web/src/ui/tokens.test.ts reads
          // the tokens as text, so this one import keeps its content.
          css: { include: [/apps\/web\/src\/index\.css\?raw$/] },
          exclude: [...configDefaults.exclude, '**/*.node.test.ts'],
        },
      },
    ],
  },
})
