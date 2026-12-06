import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'benchmark-leak',
    include: ['src/**/*.test.ts'],
  },
});
