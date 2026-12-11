import { createRouter as createTanStackRouter } from '@tanstack/react-router'
import { clearAppContext } from '#/lib/app-context'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: 'intent',
    // Long enough that a hover/touch preload is reused by the click that follows.
    defaultPreloadStaleTime: 30_000,
  })

  // Anything that invalidates the router (sign-in/out, locale, edits) also drops the cached app context.
  const invalidate = router.invalidate.bind(router)
  router.invalidate = (opts) => {
    clearAppContext()
    return invalidate(opts)
  }

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
