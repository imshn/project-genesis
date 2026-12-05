import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'adventure', include: ['test/**/*.test.ts'] },
});
