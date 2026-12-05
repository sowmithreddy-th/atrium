import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'filter',
    include: ['src/**/*.test.ts'],
  },
});
