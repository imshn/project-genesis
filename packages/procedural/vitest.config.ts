import { defineProject } from 'vitest/config';

export default defineProject({
  test: { name: 'procedural', include: ['test/**/*.test.ts'] },
});
