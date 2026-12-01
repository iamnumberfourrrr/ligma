import { defineConfig } from 'drizzle-kit'

// Generates SQL into ./drizzle, which wrangler applies to D1:
//   bun run db:generate && bun run db:migrate:local
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './drizzle',
})
