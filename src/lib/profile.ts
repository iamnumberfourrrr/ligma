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
