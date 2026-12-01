# Tidepool

TanStack Start app deployed to Cloudflare Workers. Bun is the package manager; use `bun` / `bunx`, never npm or pnpm.

- Server code reads bindings and secrets with `import { env } from 'cloudflare:workers'`. Only import `#/db` and `#/lib/auth` from server-only code (route `server.handlers`, server functions).
- Database is D1 (SQLite). Change `src/db/schema.ts`, then `bun run db:generate` and `bun run db:migrate:local`. Commit the generated files in `drizzle/`.
- After editing `wrangler.jsonc`, run `bun run cf-typegen`.
- Libraries must run on Workers (fetch-based, no Node-only APIs beyond `nodejs_compat`).
- Before finishing: `bun run lint && bun run typecheck && bun run test && bun run build`.
- UI work: use the impeccable skill (`/impeccable ...`).
