import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'biology', include: ['test/**/*.test.ts'] },
});
