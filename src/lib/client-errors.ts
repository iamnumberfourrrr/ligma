/** How many reports one page load may send: a loop of errors must not become a flood. */
const MAX_REPORTS = 5

let installed = false
let sent = 0

function report(error: unknown, fallback: string): void {
  if (sent >= MAX_REPORTS) return
  sent += 1
  const known = error instanceof Error ? error : undefined
  const body = JSON.stringify({
    message: known?.message || fallback,
    name: known?.name,
    stack: known?.stack,
    path: location.pathname,
  })
  // sendBeacon survives the page closing; errors here are never shown to the person.
  try {
    navigator.sendBeacon('/api/client-error', new Blob([body], { type: 'application/json' }))
  } catch {
    // Nothing useful to do if reporting itself fails.
  }
}

/** Sends uncaught errors in the browser to the server's log. Safe to call more than once. */
export function installClientErrorReporting(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('error', (event) => report(event.error, event.message))
  window.addEventListener('unhandledrejection', (event) =>
    report(event.reason, String(event.reason ?? 'Unhandled rejection')),
  )
}
