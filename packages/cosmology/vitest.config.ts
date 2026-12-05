import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'cosmology', include: ['test/**/*.test.ts'] },
});
