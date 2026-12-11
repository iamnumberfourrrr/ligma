import { type AppContext, getAppContext } from '#/server/session'

/** How long the browser reuses the root context (user, locale) between navigations. */
const TTL_MS = 60_000

let cached: { at: number; value: Promise<AppContext> } | undefined

/**
 * Root-route context. On the server it is always read fresh. In the browser it is reused for a
 * minute so a navigation needs one server call (its loader) instead of two in sequence.
 * Sign-in/out, locale changes and edits call router.invalidate(), which clears it.
 */
export function loadAppContext(): Promise<AppContext> {
  if (import.meta.env.SSR) return getAppContext()
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value
  const value = getAppContext()
  cached = { at: Date.now(), value }
  value.catch(() => {
    if (cached?.value === value) cached = undefined
  })
  return value
}

export function clearAppContext(): void {
  cached = undefined
}
