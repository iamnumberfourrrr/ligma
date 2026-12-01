import { env } from 'cloudflare:workers'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { magicLink } from 'better-auth/plugins'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { getDb, schema } from '#/db'
import { sendEmail } from './email'

function createAuth() {
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
      : undefined

  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), { provider: 'sqlite', schema }),
    socialProviders: google ? { google } : {},
    plugins: [
      magicLink({
        sendMagicLink: async ({ email, url }) => {
          await sendEmail({
            to: email,
            subject: 'Your Tidepool sign-in link',
            text: `Sign in to Tidepool: ${url}\n\nThis link expires in 5 minutes.`,
          })
        },
      }),
      // Must stay last: forwards Set-Cookie headers through TanStack Start.
      tanstackStartCookies(),
    ],
  })
}

let instance: ReturnType<typeof createAuth> | undefined

/** Better Auth instance, created on first use inside a request. */
export function getAuth() {
  instance ??= createAuth()
  return instance
}
