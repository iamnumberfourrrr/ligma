import { defineConfig } from 'vitest/config'

// Unit tests for plain modules, plus database tests for code that takes the database as
// an argument: src/test/d1.ts gives those a real local D1 with the migrations applied.
export default defineConfig({
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
})
