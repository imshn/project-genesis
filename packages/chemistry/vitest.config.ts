import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'chemistry', include: ['test/**/*.test.ts'] },
});
