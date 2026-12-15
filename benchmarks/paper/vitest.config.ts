import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    name: 'paper-experiments',
    include: ['src/**/*.test.ts'],
  },
});
