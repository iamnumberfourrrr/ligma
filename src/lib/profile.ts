/** A real calendar date (YYYY-MM-DD) that is in the past and within a human lifetime. */
export function isValidBirthDate(value: string, today: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false
  const year = date.getUTCFullYear()
  return date.getTime() < today.getTime() && year >= today.getUTCFullYear() - 120
}

/** Only same-site paths are followed after sign-in, never another origin. */
export function safeRedirect(target: unknown, fallback = '/'): string {
  if (typeof target !== 'string') return fallback
  if (!target.startsWith('/') || target.startsWith('//') || target.includes('\\')) return fallback
  return target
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
