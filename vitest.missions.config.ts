import { defineConfig } from 'vitest/config'

// `make test/missions`: the week 5 linux missions against the real box, under v86 in Node. It
// needs the snapshots `make build/linux-image` writes and takes minutes, so it is not one of the
// projects in vitest.config.ts and `make check` does not run it.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['images/linux/**/*.test.ts'],
    setupFiles: ['./apps/web/src/test/noRealNetwork.ts'],
    testTimeout: 300_000,
    hookTimeout: 300_000,
    fileParallelism: false,
  },
})
