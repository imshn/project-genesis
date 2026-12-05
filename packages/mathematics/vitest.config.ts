import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'mathematics', include: ['test/**/*.test.ts'] },
});
