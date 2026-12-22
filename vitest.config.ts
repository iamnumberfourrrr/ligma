import { defineConfig } from 'vitest/config'

// Unit tests for plain modules. Code that touches Worker bindings should be
// tested with @cloudflare/vitest-pool-workers once the first such test exists.
export default defineConfig({
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
})
