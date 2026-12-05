import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'universe', include: ['test/**/*.test.ts'] },
});
