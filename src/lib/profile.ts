import { isMediaKey } from './media'

/** A real calendar date (YYYY-MM-DD) that is in the past and within a human lifetime. */
export function isValidBirthDate(value: string, today: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false
  const year = date.getUTCFullYear()
  return date.getTime() < today.getTime() && year >= today.getUTCFullYear() - 120
}

/** True when the text holds a tab, a line break or any other control character. */
const hasControlCharacter = (text: string): boolean =>
  [...text].some((char) => {
    const code = char.charCodeAt(0)
    return code < 0x20 || code === 0x7f
  })

/**
 * Only same-site paths are followed after sign-in, never another origin. Browsers drop
 * tabs and line breaks from a URL and read `\` as `/`, so "/\t/evil.example" would
 * leave the site: any control character or backslash is refused.
 */
export function safeRedirect(target: unknown, fallback = '/'): string {
  if (typeof target !== 'string') return fallback
  if (!target.startsWith('/') || target.startsWith('//')) return fallback
  if (target.includes('\\') || hasControlCharacter(target)) return fallback
  return target
}

export const MAX_NAME = 80

/**
 * Whether Better Auth may write these values to a user through its own endpoints
 * (update-user). The app's forms go through server functions with their own checks; this
 * holds the same line for a request sent straight to the auth API. A name is 1 to
 * MAX_NAME characters with no control characters; a picture is one this app stored as an
 * avatar, or the one a Google account came with.
 */
export function authUserUpdateAllowed(data: { name?: unknown; image?: unknown }): boolean {
  if (data.name !== undefined) {
    if (typeof data.name !== 'string') return false
    const name = data.name.trim()
    if (!name || name.length > MAX_NAME || hasControlCharacter(name)) return false
  }
  if (data.image !== undefined && data.image !== null) {
    if (typeof data.image !== 'string') return false
    const key = data.image.startsWith('/api/media/') ? data.image.slice('/api/media/'.length) : ''
    const google = /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\/[\w\-./=~%]{1,400}$/
    if (!isMediaKey(key, 'avatars') && !google.test(data.image)) return false
  }
  return true
}

const SOCIAL = {
  facebook: { hosts: ['facebook.com', 'fb.com', 'fb.me'], base: 'https://www.facebook.com/' },
  instagram: { hosts: ['instagram.com'], base: 'https://www.instagram.com/' },
} as const
export type SocialNetwork = keyof typeof SOCIAL

/**
 * Turns what people type for a social link (a handle, "@handle" or a full link) into an
 * https link on that network. Returns null for empty input and undefined when the input
 * is not a handle or a link to that network.
 */
export function normalizeSocial(network: SocialNetwork, input: string): string | null | undefined {
  const text = String(input ?? '').trim()
  if (!text) return null
  const { hosts, base } = SOCIAL[network]
  const handle = /^@?([A-Za-z0-9._]{1,50})$/.exec(text)
  if (handle?.[1] && !text.includes('.com')) return `${base}${handle[1]}`
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return undefined
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|mbasic)\./, '')
  if (!hosts.some((h) => h === host)) return undefined
  if (url.pathname === '/' && !url.search) return undefined
  return `https://${url.hostname.toLowerCase()}${url.pathname}${url.search}`.slice(0, 300)
}
