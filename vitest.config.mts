import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const database = {
  globalSetup: ['tests/setup/replicaSet.ts'],
  setupFiles: ['tests/setup/env.ts'],
}

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
  test: {
    environment: 'node',
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 180_000,
    projects: [
      { extends: true, test: { name: 'unit', include: ['tests/unit/**/*.test.ts'] } },
      { extends: true, test: { name: 'integration', include: ['tests/integration/**/*.test.ts'], ...database } },
      { extends: true, test: { name: 'database', include: ['tests/database/**/*.test.ts'], ...database } },
      {
        extends: true,
        test: {
          name: 'benchmark',
          include: ['benchmarks/**/*.test.ts'],
          testTimeout: 600_000,
          hookTimeout: 600_000,
          ...database,
        },
      },
    ],
  },
})
