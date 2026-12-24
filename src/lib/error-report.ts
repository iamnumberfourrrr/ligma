/**
 * Error reports, written as one JSON line each to the Worker's log. Cloudflare keeps
 * and indexes those lines (observability is on in wrangler.jsonc), so they can be
 * searched and alerted on from the dashboard without another service.
 */

export type ErrorReport = {
  level: 'error'
  /** Where it happened: a request that threw, a 5xx response, or the browser. */
  kind: 'request' | 'response' | 'client' | 'job'
  message: string
  name?: string
  stack?: string
  method?: string
  path?: string
  status?: number
  /** Cloudflare's id for the request, to find it in the dashboard. */
  ray?: string
}

const clip = (value: unknown, max: number): string | undefined => {
  if (typeof value !== 'string' || !value) return undefined
  return value.length > max ? `${value.slice(0, max)}…` : value
}

/** The useful parts of anything that was thrown. */
export function describeError(error: unknown): Pick<ErrorReport, 'message' | 'name' | 'stack'> {
  if (error instanceof Error) {
    return {
      message: clip(error.message, 500) ?? error.name,
      name: error.name,
      stack: clip(error.stack, 2000),
    }
  }
  return { message: clip(String(error), 500) ?? 'Unknown error' }
}

/**
 * True when a request stopped only because the visitor left the page, for example by
 * tapping a link before it loaded. Cloudflare reports that as this AbortError. It is
 * normal, and logging it would bury the real errors.
 */
export function isClientDisconnect(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.name === 'AbortError' &&
    error.message.includes('client has disconnected')
  )
}

/**
 * A browser's report, cut down to what is safe to log: short strings only, and the
 * page's path without its query, which could hold something personal.
 */
export function clientReport(input: unknown): ErrorReport | null {
  if (!input || typeof input !== 'object') return null
  const body = input as Record<string, unknown>
  const message = clip(body.message, 500)
  if (!message) return null
  const path = clip(body.path, 200)?.split(/[?#]/)[0]
  return {
    level: 'error',
    kind: 'client',
    message,
    name: clip(body.name, 100),
    stack: clip(body.stack, 2000),
    path,
  }
}

export function logError(report: ErrorReport): void {
  console.error(JSON.stringify(report))
}
