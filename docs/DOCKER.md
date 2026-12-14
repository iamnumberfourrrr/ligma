# Running Ligma with Docker

The same app that runs on Cloudflare Workers can run as one Docker container on any machine: a VPS, a home server, or your laptop. The Cloudflare deployment is unchanged; see [DEPLOYMENT.md](DEPLOYMENT.md) for that.

| What            | On Cloudflare | In Docker                                                   |
| --------------- | ------------- | ----------------------------------------------------------- |
| Web app and API | Worker        | Bun server in the `app` container                           |
| Database        | D1            | A SQLite file on the `ligma-data` volume (`/data/ligma.db`) |
| Uploaded images | R2            | A folder on the same volume, or any S3-compatible bucket    |
| Sign-in emails  | Resend        | Resend (unchanged)                                          |
| Settings        | wrangler      | Environment variables in `.env`                             |

## Quick start

You need Docker with Compose v2.20 or newer (`docker compose version`).

```sh
cp .env.example .env
# Put a secret in .env: BETTER_AUTH_SECRET=<output of `openssl rand -base64 32`>
docker compose up -d --build
```

Open http://localhost:3000. On first start the container creates the database and applies every migration in `drizzle/`. Later starts apply only new ones.

Without `RESEND_API_KEY`, sign-in codes are not emailed. Read them from the log:

```sh
docker compose logs -f app
```

Optional demo data (one host and 30 daily reading sessions; safe to run again):

```sh
docker compose exec app sh -c 'bun scripts/seed.ts | bun docker/seed.ts'
```

## Settings

All settings are environment variables, read from `.env` by Compose.

| Variable                                   | Required | What it is                                                                                          |
| ------------------------------------------ | -------- | --------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_URL`                          | yes      | The address people open in the browser, for example `https://ligma.example.com`. No trailing slash. |
| `BETTER_AUTH_SECRET`                       | yes      | 32+ random characters. Changing it signs everyone out.                                              |
| `PORT`                                     | no       | Port on the host. Default `3000`.                                                                   |
| `EMAIL_FROM`                               | no       | Sender of sign-in emails. Must be on a domain verified in Resend.                                   |
| `RESEND_API_KEY`                           | no       | Without it, codes go to the container log.                                                          |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | no       | Turns on Google sign-in. Redirect URI: `<BETTER_AUTH_URL>/api/auth/callback/google`.                |
| `S3_BUCKET` and the other `S3_*`           | no       | Keep images in a bucket instead of on the volume. See below.                                        |

After changing `.env`, run `docker compose up -d` again.

## Where images are stored

**Default: on the volume.** Images are files under `/data/media`, next to the database. Nothing to set up, and one volume to back up.

**S3-compatible bucket.** Set the `S3_*` variables in `.env` and the app stores images there instead. It works with any service that speaks the S3 API with path-style addresses.

- A bundled storage server ([SeaweedFS](https://github.com/seaweedfs/seaweedfs)) is included. Uncomment the `S3_*` lines in `.env`, change the password, and start with the `s3` profile. It creates the bucket itself and is reachable only from inside Docker.

  ```sh
  docker compose --profile s3 up -d --build
  ```

- For an outside service, set the endpoint and keys and start without the profile:

  | Service       | `S3_ENDPOINT`                                   | `S3_REGION`         |
  | ------------- | ----------------------------------------------- | ------------------- |
  | AWS S3        | `https://s3.ap-southeast-1.amazonaws.com`       | the bucket's region |
  | Cloudflare R2 | `https://<account-id>.r2.cloudflarestorage.com` | `auto`              |

The bucket stays private in both cases. Browsers always load images through the app at `/api/media/...`.

Switching between the volume and a bucket does not move existing images. Copy them across first (the file names under `/data/media` are the bucket keys; skip the `.json` files).

## Putting it on the internet

The container speaks plain HTTP on port 3000. Put a reverse proxy that handles HTTPS in front of it (Caddy, nginx, Traefik, or a Cloudflare Tunnel), and set `BETTER_AUTH_URL` to the public `https://` address. Sign-in fails if that address and the one in the browser differ.

A minimal Caddyfile:

```
ligma.example.com {
    reverse_proxy localhost:3000
}
```

`GET /healthz` returns `ok` for uptime checks. Compose uses it for the container's health status.

## Updating

```sh
git pull
docker compose up -d --build
```

New migrations are applied when the container starts. If one fails, the container stops with the error and the database is left as it was before that migration.

## Backups

Everything lives in the `ligma-data` volume: the database and, unless you use a bucket, the images.

```sh
# A consistent copy of the database, taken while the app runs
docker compose exec app bun -e "new (require('node:sqlite').DatabaseSync)('/data/ligma.db').exec(\"vacuum into '/data/backup.db'\")"
docker compose cp app:/data/backup.db ./ligma-backup.db

# Images (when stored on the volume)
docker compose cp app:/data/media ./ligma-media
```

To restore, stop the app, copy the files back to `/data/ligma.db` and `/data/media`, and start it again.

`docker compose down` keeps the volume. `docker compose down -v` deletes it and all your data.

## Running without Compose

```sh
docker build -t ligma .
docker run -d --name ligma -p 3000:3000 -v ligma-data:/data \
  -e BETTER_AUTH_URL=http://localhost:3000 \
  -e BETTER_AUTH_SECRET="$(openssl rand -base64 32)" \
  ligma
```

Or with no container at all, on a machine with Bun:

```sh
bun install
bun run build:docker
BETTER_AUTH_URL=http://localhost:3000 BETTER_AUTH_SECRET=... bun run start:docker
```

This keeps data in `./data`. Note that `bun run build` and `bun run build:docker` both write to `dist/`, so run the one you need last.

## Limits to know about

- **One container.** SQLite is a single file, so run one `app` container, not several behind a load balancer. One container handles a lot of traffic for this kind of app; moving to several would mean moving the database to Postgres.
- **No built-in HTTPS or CDN.** On Cloudflare you get both for free. Here the reverse proxy provides HTTPS, and static files are served by the app with long cache headers.
- **Background jobs.** Reminders and waitlist promotion are planned on Cloudflare Queues and Cron Triggers and are not built yet. When they are, the Docker build will need its own scheduler.

## How it works

App code never imports `cloudflare:workers` directly. It imports `#/platform/runtime`, which has two implementations of the same small interface (`src/platform/types.ts`):

- `src/platform/runtime.ts`: Cloudflare bindings (D1, R2, wrangler vars). Used by `bun run dev`, `bun run build` and `bun run deploy`.
- `src/platform/runtime.docker.ts`: environment variables, a SQLite file opened with `node:sqlite` and wrapped to look like D1 (`sqlite-d1.ts`), and the folder or S3 image store (`media-stores.ts`). `DEPLOY_TARGET=docker` makes Vite swap this file in and leave out the Cloudflare plugin.

Because the SQLite file sits behind the D1 interface, Drizzle, Better Auth and every query are the same code on both targets. `docker/server.ts` is the container's entry point: it runs migrations, serves the built client files, and passes everything else to the app.

When you add a binding or a secret, add it to `src/platform/types.ts` and to both runtime files; the type check fails until both have it.
