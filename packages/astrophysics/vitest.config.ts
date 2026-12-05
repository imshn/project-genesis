import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'astrophysics', include: ['test/**/*.test.ts'] },
});
