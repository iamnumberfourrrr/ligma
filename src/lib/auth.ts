import { env } from 'cloudflare:workers'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { emailOTP } from 'better-auth/plugins'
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
    // The session comes from a signed cookie for 5 minutes instead of a D1 lookup on every request.
    // Code that edits the user row must call refreshSession() so the cookie is not stale.
    session: { cookieCache: { enabled: true, maxAge: 5 * 60 } },
    user: {
      additionalFields: {
        gender: { type: 'string', required: false },
        dateOfBirth: { type: 'string', required: false },
        bio: { type: 'string', required: false },
        facebookUrl: { type: 'string', required: false },
        instagramUrl: { type: 'string', required: false },
      },
    },
    plugins: [
      // One step for both sign-up and sign-in: a code sent to the address
      // proves the email, so a signed-in user always has a verified email.
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        sendVerificationOTP: async ({ email, otp }) => {
          await sendEmail({
            to: email,
            subject: `${otp} là mã đăng nhập Ligma / is your Ligma sign-in code`,
            text: `Mã đăng nhập Ligma của bạn: ${otp}\nMã hết hạn sau 10 phút.\n\nYour Ligma sign-in code: ${otp}\nIt expires in 10 minutes.`,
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
