import { getCookie, getRequest, setCookie } from '@tanstack/react-start/server'

/**
 * Guests without an account are recognised by the secret tokens of their tickets, kept in
 * an http-only cookie on the browser they registered from. The event page reads it to
 * show "you are registered"; the same token is in the link emailed to them (/t/$token).
 */
const COOKIE = 'lg_tickets'
const MAX_TOKENS = 12
const TOKEN = /^[0-9a-z]{16,64}$/

export function rememberedTickets(): string[] {
  return (getCookie(COOKIE) ?? '').split('.').filter((token) => TOKEN.test(token))
}

export function rememberTicket(token: string): void {
  if (!TOKEN.test(token)) return
  const tokens = [token, ...rememberedTickets().filter((other) => other !== token)]
  setCookie(COOKIE, tokens.slice(0, MAX_TOKENS).join('.'), {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: new URL(getRequest().url).protocol === 'https:',
    maxAge: 60 * 60 * 24 * 120,
  })
}

/** The caller's address, for limits on actions that need no account. */
export function clientIp(): string {
  return getRequest().headers.get('cf-connecting-ip') ?? 'unknown'
}

/** The site's own address, for links in emails. */
export function siteOrigin(): string {
  return new URL(getRequest().url).origin
}
