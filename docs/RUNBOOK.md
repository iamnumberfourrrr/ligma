# Runbook

What to do when something needs attention in a deployed Ligma. Setup is in [DEPLOYMENT.md](./DEPLOYMENT.md); this page is for the days after.

Commands use the production names (`tidepool` Worker and database). For staging use `tidepool-staging`. Run them from the repository with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` set for the account in question, or after `bunx wrangler login`.

Run the `wrangler d1` commands from **outside** the repository folder (for example `cd ~` first). Inside it, wrangler reads the placeholder database ID in `wrangler.jsonc` and answers `database 00000000-… could not be found`; outside, it looks the database up by name.

## Where to look first

| Question         | Where                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- |
| Is it up?        | Open the site. The deploy workflow also loads the home page after each deploy.                                    |
| What went wrong? | Cloudflare dashboard, Workers & Pages, the Worker, **Logs**. Every error is one JSON line with `"level":"error"`. |
| Live view        | `bunx wrangler tail tidepool`                                                                                     |
| What changed?    | GitHub, **Actions**, the **Deploy** workflow runs.                                                                |

Error lines carry a `kind`:

| `kind`     | Meaning                                                                                                  |
| ---------- | -------------------------------------------------------------------------------------------------------- |
| `request`  | A request threw. `path` and `ray` (Cloudflare's request id) say which.                                   |
| `response` | A request answered 500 or above.                                                                         |
| `client`   | An uncaught error in someone's browser, with the page's path.                                            |
| `job`      | One of the scheduled jobs failed. `path` is the job: `reminders`, `emails`, `guestReminders` or `prune`. |

No third-party error service is wired in; the logs above are the record. To be told about problems instead of looking, check which alerts Cloudflare's **Notifications** offers for Workers on your plan, or point an uptime monitor at the home page.

## Roll back a bad deploy

The fastest way is Cloudflare's own rollback, which puts the previous code back without a build:

```sh
bunx wrangler deployments list --name tidepool   # find the version to return to
bunx wrangler rollback <version-id> --name tidepool
```

Cloudflare refuses a rollback past a change to a Durable Object class, such as the release that first added `ChatRoom`. For that one, deploy the old code again with an empty `ChatRoom` class and the same `migrations` entry added, or fix forward.

Then fix forward in git: revert the commit on `main`, and run the **Deploy** workflow for production again once CI is green.

A rollback changes code only. If the bad deploy also applied a database migration, the old code now runs against the new schema. Migrations here only add tables and columns, so old code keeps working; if one ever does not, restore the database too (next section).

## Restore the database

D1 keeps a point-in-time history (Time Travel): 30 days on the Workers Paid plan, 7 on the free plan.

```sh
# See what you would return to, without changing anything.
bunx wrangler d1 time-travel info tidepool --timestamp=2027-01-10T03:00:00Z

# Restore. Everything written after that moment is lost.
bunx wrangler d1 time-travel restore tidepool --timestamp=2027-01-10T03:00:00Z
```

Times are UTC (Vietnam time minus 7 hours). The restore command prints a bookmark for the state just before it ran; keep it, because restoring to that bookmark undoes the restore.

For a copy to keep elsewhere:

```sh
bunx wrangler d1 export tidepool --remote --output=backup.sql
```

The export does not list tables in dependency order, so importing it into an empty database can fail with `no such table`. For undoing a mistake, prefer Time Travel.

The file holds personal data. Store it accordingly and delete it when done.

## Scheduled jobs

A cron trigger runs every five minutes and does four things: writes reminders for events within a day, sends waiting notification emails, emails reminders to guests who registered without an account, and deletes expired rate-limit counters, sign-in codes and sessions.

- **Emails are not arriving.** Look for `"kind":"job"` errors with `"path":"emails"`. Usually the Resend key is wrong or the sending domain is not verified. A failed email is retried on the next two runs and then left; it is not sent late.
- **Check the backlog:**

  ```sh
  bunx wrangler d1 execute tidepool --remote --command \
    "select type, count(*) from notification where emailed_at is null and created_at > (unixepoch() - 86400) * 1000 group by type"
  ```

  Types such as `new_registration` are never emailed and always show here; the emailed ones are `registration_confirmed`, `slot_reserved`, `event_updated`, `event_cancelled`, `event_removed` and `event_reminder`.
- **Guests without an account** have no notifications. Their reminder is tracked on their registration instead: `reminder_emailed_at` is when it was sent or decided against, and `reminder_attempts` counts tries (three at most).
- **Nothing to restart.** Each run is independent and the next one starts within five minutes.

## Moderation

Reports are reviewed at `/admin` by the accounts whose email is in the `ADMIN_EMAILS` secret.

- **Add or remove a moderator:** change `ADMIN_EMAILS` (comma-separated) in the GitHub environment's secrets and run the Deploy workflow, or set it directly:

  ```sh
  bunx wrangler secret put ADMIN_EMAILS --name tidepool
  ```
- **Aim to look at new reports within a day.** Vietnamese rules for platforms with user content expect unlawful content to come down within 24 hours of a valid request.
- Removing content, suspending and dismissing are all recorded under "Recent activity" on the same screen, and in the `audit_log` table.
- A suspended person can still use a device that was already signed in for up to five minutes.
- **Undo a takedown** (there is no button for this yet):

  ```sh
  bunx wrangler d1 execute tidepool --remote --command "update event set status = 'published' where slug = '<slug>'"
  bunx wrangler d1 execute tidepool --remote --command "update club set removed_at = null where slug = '<slug>'"
  ```

  A deleted chat message cannot be brought back.

## Requests about personal data

People can do both of these themselves under **Account settings**: download their data, and delete their account. If someone writes in instead:

- **A copy of their data.** Ask them to sign in and use the download button. It is the only way to be sure the person asking owns the account.
- **Deletion.** Ask them to sign in and delete it under Account settings. Sign-in is a code sent to their email, so anyone who controls the address can do this, and someone who does not control it should not be able to delete the account. There is no command to delete an account by hand, on purpose: deletion also cancels their events and hands on their clubs, which the app does in the right order.
- **After a database restore**, accounts deleted since the restore point exist again. Check the log for deletions in that window and repeat them.

## Abuse and load

- **Sign-in codes are being requested in bulk.** Limits already apply: 3 a minute per IP address and 5 an hour per email. To add a bot check, create a Turnstile widget in the Cloudflare dashboard and set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`; the sign-in screen shows it once both are present.
- **One person is flooding.** Suspend them from `/admin`. Per-person limits are in `src/lib/limits.ts`.
- **Clear a limit for someone locked out by mistake:**

  ```sh
  bunx wrangler d1 execute tidepool --remote --command "delete from rate_limit where key like '%<user id or email>%'"
  ```

## Secrets

| Secret                 | If it leaks                                                        |
| ---------------------- | ------------------------------------------------------------------ |
| `BETTER_AUTH_SECRET`   | Replace it. Everyone is signed out and signs in again.             |
| `RESEND_API_KEY`       | Revoke it in Resend, create a new one, set it, redeploy.           |
| `GOOGLE_CLIENT_SECRET` | Rotate it in Google Cloud, set the new one.                        |
| `TURNSTILE_SECRET_KEY` | Rotate it in the Cloudflare dashboard, set the new one.            |
| Cloudflare API token   | Roll it in the dashboard and update the GitHub environment secret. |

Set a secret with `bunx wrangler secret put <NAME> --name tidepool`, or change it in the GitHub environment and run the Deploy workflow. Never send one by chat or plain email.

## Chat

Each conversation has a small object on Cloudflare that holds its open connections. Messages are in the database, not in that object.

- **Messages send but do not appear live for others.** They are saved; people see them on their next load. Look for `chat publish failed` in the logs.
- **Nothing to restart.** Screens reconnect on their own, and catch up from the database each time they do.

## Before each release

1. CI is green on `main`: lint, types, unit and database tests, build, and the browser tests.
2. Staging deployed from that commit and you clicked through sign-in, an event page and a chat.
3. Run the Deploy workflow for production.
4. Open the site, sign in, and watch the logs for a few minutes.
