# Deploying Ligma to Cloudflare

> **Shortest path:** [Deploying from GitHub](#deploying-from-github) sets up a new Cloudflare account and deploys with one button, with no commands to run. The numbered steps below are the manual path and explain what that automation does.
>
> **Interactive:** `scripts/deploy-wizard.sh` walks through steps 2–14 below interactively (opens each dashboard, sets secrets, deploys, smoke-tests). Run it from anywhere with `bash scripts/deploy-wizard.sh`.

A step-by-step guide to putting the app live on Cloudflare Workers, from an empty Cloudflare account to a working site on your own domain. Every command is meant to be copied and run from the repository root.

The app is one Cloudflare Worker that uses:

| What             | Cloudflare / service        | Name in `wrangler.jsonc`                 |
| ---------------- | --------------------------- | ---------------------------------------- |
| Web app and API  | Workers                     | worker `tidepool`                        |
| Database         | D1 (SQLite)                 | binding `DB`, database `tidepool`        |
| Uploaded images  | R2                          | binding `MEDIA`, bucket `tidepool-media` |
| Sign-in emails   | Resend (outside Cloudflare) | secret `RESEND_API_KEY`                  |
| Sign-in sessions | Better Auth                 | secret `BETTER_AUTH_SECRET`              |

The internal names still say `tidepool` (the old placeholder). They are never shown to users, so you can keep them. If you rename them, rename them everywhere in this guide and in `package.json` scripts too.

> **Never commit secrets.** This repository is public. Secrets go in `.dev.vars` (ignored by git) for local work and in `wrangler secret put` for production. Only the non-secret `vars` in `wrangler.jsonc` are committed.

---

## Contents

1. [Before you start](#1-before-you-start)
2. [Log in to Cloudflare](#2-log-in-to-cloudflare)
3. [Create the D1 database](#3-create-the-d1-database)
4. [Create the R2 bucket](#4-create-the-r2-bucket)
5. [Set the production URL and sender](#5-set-the-production-url-and-sender)
6. [Run the database migrations](#6-run-the-database-migrations)
7. [Set the secrets](#7-set-the-secrets)
8. [Deploy](#8-deploy)
9. [Add your custom domain](#9-add-your-custom-domain)
10. [Set up Resend so emails arrive](#10-set-up-resend-so-emails-arrive)
11. [Optional: Google sign-in](#11-optional-google-sign-in)
12. [Optional: demo data](#12-optional-demo-data)
13. [Smoke test](#13-smoke-test)
14. [Deploying updates](#14-deploying-updates)
15. [Rollback](#15-rollback)
16. [Common errors](#16-common-errors)

---

## 1. Before you start

You need:

- **A Cloudflare account.** The free Workers plan is enough to start: the built Worker is about 0.7 MB compressed, under the free plan's 3 MB limit. Sign up at <https://dash.cloudflare.com/sign-up>.
- **A domain** for the real site (for example `ligma.vn`). You can skip this for a first test and use the free `*.workers.dev` address instead. To use a custom domain the domain's DNS must be managed by Cloudflare (step 9).
- **A Resend account** for sign-in emails: <https://resend.com>. Sign-in uses a 6-digit email code, so without working email nobody can sign in.
- **Bun 1.4 or newer** (the version CI uses is 1.4.4). Install from <https://bun.sh>, then check:

  ```sh
  bun --version
  ```

- **The code and its dependencies:**

  ```sh
  git clone https://github.com/iamnumberfourrrr/ligma.git
  cd ligma
  bun install
  ```

Make sure the project builds and its checks pass before your first deploy:

```sh
bun run lint && bun run typecheck && bun run test && bun run build
```

Wrangler (Cloudflare's command-line tool) is installed by `bun install`; always run it as `bunx wrangler ...` so you use the project's version.

## 2. Log in to Cloudflare

```sh
bunx wrangler login
```

A browser window opens. Approve access, then confirm it worked:

```sh
bunx wrangler whoami
```

It prints your email and account ID. If you belong to several Cloudflare accounts, wrangler asks which one to use; pick the one that will own the app every time.

> On a server or in CI there is no browser. Use an API token instead: see [Deploying from GitHub Actions](#deploying-from-github-actions).

## 3. Create the D1 database

```sh
bunx wrangler d1 create tidepool --location apac
```

`--location apac` places the database in Asia Pacific, close to hosts and guests in Vietnam. The output ends with a block like this:

```jsonc
{
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "tidepool",
      "database_id": "1a2b3c4d-....-....-....-............"
    }
  ]
}
```

Open `wrangler.jsonc` and replace the placeholder `database_id` (`00000000-0000-0000-0000-000000000000`) with the real one. Keep `"binding": "DB"` and `"migrations_dir": "drizzle"` as they are.

The database ID is not a secret (nobody can use it without your Cloudflare login), so it is fine to commit it.

## 4. Create the R2 bucket

Event covers, bank QR images, avatars and club photos are stored in R2.

```sh
bunx wrangler r2 bucket create tidepool-media --location apac
```

The name must match `bucket_name` in `wrangler.jsonc` (`tidepool-media`). The bucket stays **private**: the Worker serves images itself at `/api/media/...`, so do not turn on public access or an `r2.dev` URL.

If this is your first time using R2, Cloudflare may ask you to enable R2 in the dashboard first (R2 > Purchase R2 Plan). The free tier includes 10 GB of storage.

## 5. Set the production URL and sender

`wrangler.jsonc` has two non-secret settings under `vars`:

- `BETTER_AUTH_URL`: the public address of the site. Sign-in only works from this exact address.
- `EMAIL_FROM`: the sender of sign-in emails. Its domain must be verified in Resend (step 10).

For the **first test deploy** on `workers.dev`, you do not know the address yet. Deploy once (step 8), note the URL it prints, then come back here. The address looks like:

```
https://tidepool.<your-subdomain>.workers.dev
```

Edit `wrangler.jsonc`:

```jsonc
"vars": {
  "BETTER_AUTH_URL": "https://ligma.example.com",
  "EMAIL_FROM": "Ligma <hello@ligma.example.com>"
}
```

Use `https://`, no trailing slash, and no path.

**Keep local development working.** `vars` now hold the production address, so tell your local dev server its own address in `.dev.vars` (values there override `vars` locally):

```sh
cp -n .dev.vars.example .dev.vars   # skip if you already have one
```

Then make sure `.dev.vars` contains:

```sh
BETTER_AUTH_URL=http://localhost:3000
```

`.dev.vars.example` already has this line, so new copies get it automatically.

## 6. Run the database migrations

This creates all tables in the production database from the SQL files in `drizzle/`:

```sh
bun run db:migrate:remote
```

Wrangler lists the migrations it will apply and asks for confirmation. Answer `y`. Running it again later is safe: it only applies migrations that have not run yet.

Check the tables exist:

```sh
bunx wrangler d1 execute tidepool --remote --command "select name from sqlite_master where type = 'table' order by name"
```

You should see `user`, `session`, `event`, `club`, `registration`, `message` and the rest.

## 7. Set the secrets

Secrets are stored encrypted by Cloudflare and never appear in the code.

**Better Auth secret** (signs sessions; must be random and at least 32 characters):

```sh
openssl rand -base64 32
```

Copy the output, then:

```sh
bunx wrangler secret put BETTER_AUTH_SECRET
```

Paste the value when asked. Store it in your password manager too. Changing it later signs everyone out.

> Use a different secret in production from the one in your local `.dev.vars`.

**Resend API key** (create it in step 10 if you do not have it yet; give it "Sending access" only):

```sh
bunx wrangler secret put RESEND_API_KEY
```

Without `RESEND_API_KEY`, the app does not fail: it only writes the sign-in code to the Worker log, which is useful for a first test (see step 13) but means real users cannot sign in.

If the Worker does not exist yet, `wrangler secret put` offers to create it. Answer `y`.

List what is set (values are never shown):

```sh
bunx wrangler secret list
```

## 8. Deploy

```sh
bun run deploy
```

This builds the app (`vite build`) and uploads it (`wrangler deploy`). The output ends with the live address, for example:

```
Deployed tidepool triggers
  https://tidepool.<your-subdomain>.workers.dev
```

If this was your first deploy and `BETTER_AUTH_URL` still says `http://localhost:3000`, put this address into `wrangler.jsonc` now (step 5) and run `bun run deploy` again.

Open the address in a browser. The home page should load. Continue with step 13 for a full check.

## 9. Add your custom domain

Your domain must be an active zone in your Cloudflare account. If it is registered elsewhere (for example a Vietnamese registrar such as Mắt Bão or PA Vietnam):

1. Cloudflare dashboard > **Add a domain** > enter the domain > pick the Free plan.
2. Cloudflare shows two nameservers. At your registrar, replace the domain's nameservers with those two.
3. Wait until Cloudflare emails you that the domain is active (minutes to a few hours; `.vn` domains can take up to a day).

Then attach the domain to the Worker. Add a `routes` entry to `wrangler.jsonc` (top level, next to `vars`):

```jsonc
"routes": [
  { "pattern": "ligma.example.com", "custom_domain": true }
]
```

Use the bare hostname: no `https://`, no `/*`. Cloudflare creates the DNS record and the HTTPS certificate for you.

Update `BETTER_AUTH_URL` (and `EMAIL_FROM` if needed) in `vars` to the custom domain, then:

```sh
bun run cf-typegen
bun run deploy
```

**Use one address only.** Better Auth only accepts sign-ins from `BETTER_AUTH_URL`, so sign-in breaks on the `workers.dev` address once you switch. To stop people landing there, turn it off by adding this at the top level of `wrangler.jsonc` and deploying again:

```jsonc
"workers_dev": false
```

You can also add the domain without editing config: Workers & Pages > `tidepool` > Settings > Domains & Routes > Add > Custom domain. The config route is better because it is kept in git.

## 10. Set up Resend so emails arrive

1. Sign in at <https://resend.com> > **Domains** > **Add Domain**.
2. Enter the domain you will send from. A subdomain such as `mail.ligma.example.com` keeps email reputation separate from the main site, but the main domain works too. For the region, **Tokyo (ap-northeast-1)** is the closest to Vietnam.
3. Resend shows DNS records to add (an MX and a TXT record for SPF, and a TXT record for DKIM at `resend._domainkey`). Since the domain is on Cloudflare, use Resend's **Auto configure** button to add them, or add them yourself in Cloudflare > your domain > **DNS** > **Records**. If you add MX/TXT records by hand, copy each value exactly, and leave the proxy toggle off (records of this type are DNS-only anyway).
4. Back in Resend, click **Verify DNS Records**. Wait until the domain shows **Verified** (usually minutes).
5. Recommended: add a DMARC record so Gmail and Outlook trust your mail. In Cloudflare DNS add a `TXT` record named `_dmarc` with the value `v=DMARC1; p=none;`.
6. Resend > **API Keys** > **Create API Key**, permission **Sending access**, limited to this domain. Copy it (it is shown once) and set it:

   ```sh
   bunx wrangler secret put RESEND_API_KEY
   ```

7. Make sure `EMAIL_FROM` in `wrangler.jsonc` uses the verified domain, for example `Ligma <hello@mail.ligma.example.com>`, then `bun run deploy`.

Secrets take effect immediately; `vars` changes need a deploy.

## 11. Optional: Google sign-in

Skip this unless you want a "Continue with Google" button. Email codes work without it.

1. Google Cloud Console > **APIs & Services** > **OAuth consent screen**: set it up (External, app name, support email, your domain).
2. **Credentials** > **Create credentials** > **OAuth client ID** > type **Web application**.
3. **Authorized JavaScript origins**: your `BETTER_AUTH_URL`, for example `https://ligma.example.com`.
4. **Authorized redirect URIs**: `https://ligma.example.com/api/auth/callback/google`.
5. Copy the client ID and secret, then:

   ```sh
   bunx wrangler secret put GOOGLE_CLIENT_ID
   bunx wrangler secret put GOOGLE_CLIENT_SECRET
   ```

The button turns on when both are set.

## 12. Optional: demo data

`scripts/seed.ts` creates a demo host and 30 daily reading sessions. This is sample content: skip it for a real launch.

```sh
mkdir -p .wrangler
bun scripts/seed.ts > .wrangler/seed.sql
bunx wrangler d1 execute tidepool --remote --file .wrangler/seed.sql
```

It is safe to run twice; existing rows are left alone.

## 13. Smoke test

Run through this after every first deploy and after any big change. Replace `https://ligma.example.com` with your address.

**From the terminal:**

```sh
# The site answers (expect 200)
curl -s -o /dev/null -w "%{http_code}\n" https://ligma.example.com/

# Auth is wired to the database and secret (expect {"ok":true})
curl -s https://ligma.example.com/api/auth/ok
```

**In a browser (use a private window):**

1. Open the home page. It loads, with no error page.
2. Sign in with your email. The 6-digit code arrives within a minute (check spam the first time). If you have not set up Resend yet, read the code from the live log instead:

   ```sh
   bunx wrangler tail
   ```

   and look for the line starting with `[email]`.
3. Finish onboarding, then create an event **with a cover image**. The image shows after saving (this proves R2 works).
4. Open the event page in another browser or private window and register. The registration shows up for the host.
5. Sign out and sign back in.

**Check the database:**

```sh
bunx wrangler d1 execute tidepool --remote --command "select count(*) as users from user"
bunx wrangler d1 execute tidepool --remote --command "select count(*) as events from event"
```

**Check for errors:** Cloudflare dashboard > Workers & Pages > `tidepool` > **Logs** (observability is on in `wrangler.jsonc`), or stream live with `bunx wrangler tail`.

## 14. Deploying updates

For every later change:

```sh
git pull
bun install
bun run lint && bun run typecheck && bun run test && bun run build
bun run db:migrate:remote     # only does something if drizzle/ has new migrations
bun run deploy
```

**Run migrations before deploying** new code, so the new code never meets an old database. Write migrations so the _previous_ version of the code still works with the new schema (add columns and tables; do not rename or drop them in the same release). That keeps rollback (step 15) safe.

### Deploying from GitHub

This is the recommended way to deploy, and the only one that needs no laptop. `.github/workflows/deploy.yml` runs `scripts/cf-deploy.ts`, which builds the app, creates the database and image bucket if they do not exist yet, applies migrations, sends secrets and deploys. It works for a brand-new Cloudflare account as well as for every later release, so steps 2 to 9 above are not needed on this path.

There are two targets, each a GitHub **environment** with its own Cloudflare credentials. They can be different Cloudflare accounts, for example the developer's for staging and the client's for production.

| Target       | Worker             | Database           | Bucket                   | Deployed                                                  |
| ------------ | ------------------ | ------------------ | ------------------------ | --------------------------------------------------------- |
| `staging`    | `tidepool-staging` | `tidepool-staging` | `tidepool-staging-media` | On every merge to `main`                                  |
| `production` | `tidepool`         | `tidepool`         | `tidepool-media`         | By hand: **Actions > Deploy > Run workflow > production** |

One-time setup per target:

1. **Create an account API token** in the Cloudflare account that will host it: profile icon > **Settings** > **Access management** > **Account API tokens** > **Create token**. Under **Permission policies** choose **Edit Cloudflare Workers**, then add **Account > D1 > Edit**. Scope it to that one account. Copy the token; it is shown once. An account token belongs to the account, not to a person, so deploys keep working when people come and go.
2. **Switch R2 on** once: open **R2 Object Storage** in the dashboard and accept the prompt. The deploy cannot create a bucket before that.
3. **Create the GitHub environment:** repo > **Settings** > **Environments** > **New environment**, named exactly `staging` or `production`. For `production`, add **Required reviewers** so a deploy waits for approval.
4. **Add its values** on the environment page:

   | Kind     | Name                    | Value                                                                                 |
   | -------- | ----------------------- | ------------------------------------------------------------------------------------- |
   | Secret   | `CLOUDFLARE_API_TOKEN`  | The token from step 1                                                                 |
   | Variable | `CLOUDFLARE_ACCOUNT_ID` | The account ID (dashboard > account home > **Account ID**, or `bunx wrangler whoami`) |
   | Variable | `APP_URL`               | The public address, e.g. `https://ligma.vn`. See below for a first deploy.            |
   | Variable | `EMAIL_FROM`            | e.g. `Ligma <hello@ligma.vn>`, on a domain verified in Resend (step 10)               |
   | Secret   | `RESEND_API_KEY`        | From Resend. Without it nobody receives a sign-in code.                               |
   | Variable | `GOOGLE_CLIENT_ID`      | Optional, for Google sign-in (step 11)                                                |
   | Secret   | `GOOGLE_CLIENT_SECRET`  | Optional, for Google sign-in                                                          |
| Variable | `TURNSTILE_SITE_KEY` | Optional bot check on sign-in: the site key of a Cloudflare Turnstile widget for this domain |
| Secret | `TURNSTILE_SECRET_KEY` | Optional, the widget's secret key. The check is on only when both are set |
| Secret | `ADMIN_EMAILS` | Emails of the people who review reports at `/admin`, comma-separated. Without it nobody can |
| Secret | `BETTER_AUTH_SECRET` | Optional. Left out, one is generated on the first deploy and kept. |
| Variable | `D1_LOCATION` | Optional. Where a new database and image bucket are placed; default `apac`. |

5. **Run it:** **Actions > Deploy > Run workflow**, pick the target.

`APP_URL` decides the address. A domain that is on the same Cloudflare account is attached to the Worker automatically. To try the app before the domain is ready, set `APP_URL` to the `https://tidepool.<subdomain>.workers.dev` address (the first deploy prints it), then change it to the real domain later and deploy again.

The same script runs from a laptop with the same variables exported, or after `bunx wrangler login`:

```sh
APP_URL=https://ligma.vn EMAIL_FROM='Ligma <hello@ligma.vn>' bun run deploy:production
```

Nothing in the repository names a Cloudflare account or a database ID; the script looks the database up by name in whichever account the token belongs to. Moving to another account means creating a token there and changing the values in step 4. The data itself does not move: export the old database with `bunx wrangler d1 export` and copy the bucket if you need to carry it over.

## 15. Rollback

**The code.** Cloudflare keeps your recent versions. To go back to the previous one:

```sh
bunx wrangler deployments list     # see recent deployments
bunx wrangler rollback             # back to the previous version
```

To pick a specific version, copy its version ID from `bunx wrangler versions list` and run `bunx wrangler rollback <version-id>`. You can also do this in the dashboard: Workers & Pages > `tidepool` > **Deployments**.

Rollback changes the code only. It does **not** undo database migrations, secrets, or R2 files.

**The database.** D1 Time Travel can restore the database to any minute in the last 30 days (7 days on the free plan). Note the time _before_ the bad change, in UTC:

```sh
# See which point in time you would restore to
bunx wrangler d1 time-travel info tidepool --timestamp=2026-12-11T08:00:00Z

# Restore (everything written after that time is lost)
bunx wrangler d1 time-travel restore tidepool --timestamp=2026-12-11T08:00:00Z
```

The restore command prints a bookmark for the state _before_ the restore, so you can undo the restore if needed. Before a risky migration, export a backup you keep yourself:

```sh
bunx wrangler d1 export tidepool --remote --output backup-$(date +%Y%m%d-%H%M).sql
```

Do not commit backup files: they contain user data.

## 16. Common errors

| What you see                                                                        | Cause                                                                                                                                                                      | Fix                                                                                            |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `bun run db:migrate:remote` fails with `database not found` or an ID error          | `database_id` in `wrangler.jsonc` is still the placeholder or is wrong                                                                                                     | Run `bunx wrangler d1 list`, copy the ID of `tidepool` into `wrangler.jsonc`                   |
| `wrangler deploy` says the R2 bucket does not exist                                 | Bucket not created, or name differs                                                                                                                                        | `bunx wrangler r2 bucket list`; create `tidepool-media` (step 4)                               |
| `Please enable R2 through the Cloudflare Dashboard`                                 | R2 not turned on for the account                                                                                                                                           | Dashboard > R2 > enable, then repeat step 4                                                    |
| Site shows **Internal Server Error**; log mentions `secret` or `BETTER_AUTH_SECRET` | Secret missing                                                                                                                                                             | `bunx wrangler secret list`; set it (step 7)                                                   |
| Sign-in fails with **Invalid origin** or a 403 from `/api/auth/...`                 | You opened the site at an address other than `BETTER_AUTH_URL` (for example `workers.dev` after switching to the custom domain, or `http` vs `https`, or a trailing slash) | Use the exact `BETTER_AUTH_URL` address; fix the value and redeploy                            |
| Local dev sign-in broke after step 5                                                | `vars` now hold the production URL                                                                                                                                         | Add `BETTER_AUTH_URL=http://localhost:3000` to `.dev.vars`                                     |
| No sign-in email; log shows `Resend failed: 403`                                    | `EMAIL_FROM` domain not verified in Resend, or API key limited to another domain                                                                                           | Verify the domain (step 10) and match `EMAIL_FROM` to it                                       |
| `Resend failed: 401`                                                                | Wrong or revoked API key                                                                                                                                                   | Create a new key, `bunx wrangler secret put RESEND_API_KEY`                                    |
| No sign-in email and no error                                                       | `RESEND_API_KEY` not set, so the code only went to the log                                                                                                                 | Set the key (step 10); meanwhile read it with `bunx wrangler tail`                             |
| Emails land in spam                                                                 | Missing DMARC or new domain                                                                                                                                                | Add the DMARC record (step 10); reputation improves with use                                   |
| `no such table: ...` in the log                                                     | Migrations not applied to production                                                                                                                                       | `bun run db:migrate:remote`                                                                    |
| Custom domain shows a Cloudflare error page or certificate warning                  | Domain not yet active on Cloudflare, or certificate still being issued                                                                                                     | Wait until the zone is **Active**; certificates usually take a few minutes                     |
| `Hostname ... already has externally managed DNS records`                           | An old A/CNAME record exists for that hostname                                                                                                                             | Delete that record in Cloudflare DNS, then deploy again                                        |
| Image upload fails with `TOO_LARGE`                                                 | Image over 3 MB                                                                                                                                                            | Use a smaller image (this is a deliberate limit)                                               |
| `Authentication error [code: 10000]` in CI                                          | API token missing a permission                                                                                                                                             | Recreate the token with Workers and D1 edit permissions (step 14)                              |
| `You are logged in to multiple accounts` / wrong account                            | Several Cloudflare accounts                                                                                                                                                | Set `CLOUDFLARE_ACCOUNT_ID=<id>` before the command, or add `"account_id"` to `wrangler.jsonc` |
| Google sign-in shows `redirect_uri_mismatch`                                        | Redirect URI in Google Console does not match                                                                                                                              | It must be exactly `<BETTER_AUTH_URL>/api/auth/callback/google`                                |

Still stuck? Stream the live log with `bunx wrangler tail`, reproduce the problem, and read the first error.
