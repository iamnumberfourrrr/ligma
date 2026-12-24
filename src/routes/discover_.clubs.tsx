import { createFileRoute, redirect } from '@tanstack/react-router'

/** The old address of the clubs list; it is now a tab of Discover. */
export const Route = createFileRoute('/discover_/clubs')({
  beforeLoad: () => {
    throw redirect({ to: '/discover', search: { tab: 'clubs' }, replace: true })
  },
})
