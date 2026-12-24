import { env } from 'cloudflare:workers'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { APIError } from 'better-auth/api'
import { captcha, emailOTP } from 'better-auth/plugins'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { eq } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import { consume } from '#/server/rate-limit.server'
import { sendEmail } from './email'
import { OTP_PER_EMAIL } from './limits'
import { authUserUpdateAllowed } from './profile'

/** The request that emails a sign-in code: the one a bot would call to spam inboxes. */
const SEND_CODE_PATH = '/email-otp/send-verification-otp'

function createAuth() {
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
      : undefined

  const turnstile =
    env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY ? env.TURNSTILE_SECRET_KEY : undefined

  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), { provider: 'sqlite', schema }),
    socialProviders: google ? { google } : {},
    // The session comes from a signed cookie for 5 minutes instead of a D1 lookup on every request.
    // Code that edits the user row must call refreshSession() so the cookie is not stale.
    session: { cookieCache: { enabled: true, maxAge: 5 * 60 } },
    // Counted in D1: Workers run many short-lived isolates, so Better Auth's default
    // in-memory counter would limit nothing. Sign-in code requests get the plugin's
    // stricter rule (3 a minute per address).
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customStorage: {
        consume: async (key, rule) => {
          const result = await consume(getDb(), `auth:${key}`, rule)
          return { allowed: result.allowed, retryAfter: result.allowed ? null : result.retryAfter }
        },
      },
    },
    // Cloudflare sets this header itself and drops any value the client sent.
    advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } },
    user: {
      additionalFields: {
        // Written only by the app's server functions (src/server/profile.ts), which
        // validate them; update-user would store whatever it was sent.
        gender: { type: 'string', required: false, input: false },
        dateOfBirth: { type: 'string', required: false, input: false },
        bio: { type: 'string', required: false, input: false },
        facebookUrl: { type: 'string', required: false, input: false },
        instagramUrl: { type: 'string', required: false, input: false },
        // Set by moderators only; never accepted from the client.
        suspendedAt: { type: 'date', required: false, input: false },
        // Read into the session so every screen knows the plan and city without a query.
        // Changed only by server functions, which then call refreshSession().
        plan: { type: 'string', required: false, input: false },
        orgPlan: { type: 'string', required: false, input: false },
        city: { type: 'string', required: false, input: false },
        avatarHue: { type: 'number', required: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        update: {
          // The name and the picture are the two profile fields update-user still
          // accepts: they get the checks the profile form applies.
          before: async (data) => {
            if (!authUserUpdateAllowed(data)) {
              throw new APIError('BAD_REQUEST', { message: 'Invalid profile details.' })
            }
          },
        },
      },
      session: {
        create: {
          // A suspended account cannot start a new session. Its old ones are deleted
          // when it is suspended.
          before: async (session) => {
            const [row] = await getDb()
              .select({ suspendedAt: schema.user.suspendedAt })
              .from(schema.user)
              .where(eq(schema.user.id, session.userId))
              .limit(1)
            if (row?.suspendedAt) {
              throw new APIError('FORBIDDEN', { message: 'This account is suspended.' })
            }
          },
        },
      },
    },
    plugins: [
      // One step for both sign-up and sign-in: a code sent to the address
      // proves the email, so a signed-in user always has a verified email.
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        sendVerificationOTP: async ({ email, otp }) => {
          // Per address as well as per IP, so many machines cannot flood one inbox.
          const address = email.trim().toLowerCase()
          const sent = await consume(getDb(), `otp:${address}`, OTP_PER_EMAIL)
          if (!sent.allowed) {
            throw new APIError('TOO_MANY_REQUESTS', {
              message: 'Too many sign-in codes requested.',
            })
          }
          await sendEmail({
            to: email,
            subject: `${otp} là mã đăng nhập Ligma / is your Ligma sign-in code`,
            text: `Mã đăng nhập Ligma của bạn: ${otp}\nMã hết hạn sau 10 phút.\n\nYour Ligma sign-in code: ${otp}\nIt expires in 10 minutes.`,
          })
        },
      }),
      // Optional Cloudflare Turnstile check before a sign-in code is emailed. Off until
      // both keys are set; the sign-in screen shows the widget when it is on.
      ...(turnstile
        ? [
            captcha({
              provider: 'cloudflare-turnstile',
              secretKey: turnstile,
              endpoints: [SEND_CODE_PATH],
            }),
          ]
        : []),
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
