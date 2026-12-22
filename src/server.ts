import {
  createServerEntry,
  createStartHandler,
  defaultStreamHandler,
} from '@tanstack/react-start/server'
import { withSecurityHeaders } from '#/lib/security-headers'

const handle = createStartHandler(defaultStreamHandler)

/**
 * The Worker's entry. Every page, server function and API route passes through here, so
 * this is where the security headers are added. Files in public/ are served by
 * Cloudflare before the Worker runs; public/_headers covers those.
 */
export default createServerEntry({
  fetch: async (request, ...rest) => {
    const response = await handle(request, ...rest)
    return withSecurityHeaders(response, {
      https: new URL(request.url).protocol === 'https:',
      // The dev server injects its own scripts and a live-reload socket; the policy is
      // for built code.
      csp: !import.meta.env.DEV,
    })
  },
})
