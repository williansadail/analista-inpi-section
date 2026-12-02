import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/benchmarks/**/*.test.ts'],
    coverage: {
      enabled: false,
    },
  },
});
