import { env } from 'cloudflare:workers'

type Email = { to: string; subject: string; text: string; html?: string }

/**
 * Sends through Resend's HTTP API. Without RESEND_API_KEY (local dev), the
 * message is logged instead so sign-in codes still work.
 */
export async function sendEmail(message: Email) {
  if (!env.RESEND_API_KEY) {
    console.log(`[email] to=${message.to} subject=${message.subject}\n${message.text}`)
    return
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: env.EMAIL_FROM, ...message }),
  })
  if (!res.ok) {
    throw new Error(`Resend failed: ${res.status} ${await res.text()}`)
  }
}
