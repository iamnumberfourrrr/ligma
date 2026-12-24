/**
 * Response headers that limit what a page can load and who can frame it. Kept as a pure
 * function so it is tested without a Worker; src/server.ts applies it to every response.
 */

/** Cloudflare Turnstile (the optional bot check on sign-in) loads a script and a frame. */
const TURNSTILE = 'https://challenges.cloudflare.com'

/**
 * Scripts may only come from this site and Turnstile. Inline scripts stay allowed because
 * the server-rendered page carries its data in one; moving to per-request nonces would
 * close that gap. Everything else is same-origin, images also from Google profile photos.
 */
export const contentSecurityPolicy = (host: string) =>
  [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${TURNSTILE}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.googleusercontent.com",
    "font-src 'self'",
    // Chat's WebSocket. Named outright because older Safari does not count wss: as 'self'.
    `connect-src 'self' wss://${host}`,
    `frame-src ${TURNSTILE}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ')

export type HeaderOptions = { https: boolean; csp: boolean; host: string }

export function securityHeaders(options: HeaderOptions): Record<string, string> {
  return {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'strict-origin-when-cross-origin',
    // The camera is for scanning tickets at the door (the host's Check-in tab).
    'permissions-policy': 'camera=(self), microphone=(), geolocation=(), payment=()',
    'cross-origin-opener-policy': 'same-origin',
    ...(options.csp ? { 'content-security-policy': contentSecurityPolicy(options.host) } : {}),
    // Only over HTTPS: on plain-HTTP localhost it would be ignored anyway.
    ...(options.https
      ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' }
      : {}),
  }
}

/** Adds the headers to a response, keeping any the route already set. */
export function withSecurityHeaders(response: Response, options: HeaderOptions): Response {
  // A WebSocket upgrade must be passed through untouched.
  if (response.status === 101) return response
  const headers = new Headers(response.headers)
  for (const [name, value] of Object.entries(securityHeaders(options))) {
    if (!headers.has(name)) headers.set(name, value)
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}
