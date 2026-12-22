# Tidepool

Event hosting for community organizers: create an event page, take RSVPs and paid tickets, and keep guests in the loop.

## Stack

| Layer               | Choice                                                                                       |
| ------------------- | -------------------------------------------------------------------------------------------- |
| Framework           | [TanStack Start](https://tanstack.com/start) (React 19, file-based routes, server functions) |
| Runtime and hosting | Cloudflare Workers via `@cloudflare/vite-plugin`                                             |
| Package manager     | Bun                                                                                          |
| Database            | Cloudflare D1 with Drizzle ORM; migrations in `drizzle/`                                     |
| Auth                | Better Auth: 6-digit email code, optional Google                                             |
| Payments            | Deferred (host bank QR for the demo)                                                         |
| Email               | Resend HTTP API                                                                              |
| Files               | Cloudflare R2 (`MEDIA` binding) for event covers                                             |
| Background work     | Cloudflare Queues and Cron Triggers (planned)                                                |
| Styling             | Tailwind CSS v4                                                                              |
| Tooling             | Biome (lint and format), Vitest, GitHub Actions                                              |

## Getting started

```sh
bun install
cp .dev.vars.example .dev.vars   # then set BETTER_AUTH_SECRET
bun run db:migrate:local         # creates the local D1 database
bun run db:seed:local            # sample host with 30 daily reading sessions
bun run dev                      # http://localhost:3000
```

Without `RESEND_API_KEY`, sign-in links are printed to the dev server log.

## Scripts

| Script                                           | What it does                                                 |
| ------------------------------------------------ | ------------------------------------------------------------ |
| `bun run dev`                                    | Vite dev server running inside workerd, with local D1 and R2 |
| `bun run build`                                  | Production build                                             |
| `bun run deploy`                                 | Build and `wrangler deploy`                                  |
| `bun run deploy:staging` / `deploy:production`   | Create what is missing, migrate and deploy one environment   |
| `bun run typecheck` / `lint` / `format` / `test` | Checks                                                       |
| `bun run db:generate`                            | Generate a SQL migration from `src/db/schema.ts`             |
| `bun run db:migrate:local` / `db:migrate:remote` | Apply migrations to D1                                       |
| `bun run cf-typegen`                             | Regenerate binding types after editing `wrangler.jsonc`      |

## Deploying

The app runs on Cloudflare Workers with D1 and R2. A merge to `main` deploys staging, and production is deployed from the Actions tab; each is a GitHub environment holding the credentials of the Cloudflare account it goes to. Follow the step-by-step guide in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): Cloudflare setup, database and bucket, secrets, migrations, custom domain, Resend email, smoke test, rollback and common errors. For the days after launch (logs, rollback, restoring the database, moderation, data requests) see [docs/RUNBOOK.md](docs/RUNBOOK.md).

`bun run e2e` runs the browser tests against the built app on a local Cloudflare runtime with an empty database. It writes its own `.dev.vars`, so move yours aside first.

## Layout

```
src/
  routes/          file routes; api/auth/$.ts mounts Better Auth
  db/schema.ts     auth tables + community, event, ticket_type, registration
  lib/             auth, auth client, email, helpers
drizzle/           generated SQL migrations (applied by wrangler)
.claude/           Claude Code skills and plugin settings
```

## Claude Code

- **impeccable** (`.claude/skills/impeccable`, from [pbakaus/impeccable](https://github.com/pbakaus/impeccable)): design commands such as `/impeccable critique` and `/impeccable polish`. Run `/impeccable init` once to write `PRODUCT.md`.
- **pstack** (Lauren Tan's skill stack from [cursor/plugins](https://github.com/cursor/plugins/tree/main/pstack)): enabled in `.claude/settings.json`; Claude Code offers to install it when you trust the folder. Start with `/pstack:setup-pstack`, then use `/pstack:poteto-mode`.
