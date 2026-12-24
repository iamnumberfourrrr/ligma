import { createFileRoute, redirect } from '@tanstack/react-router'

/** The old address of the new-club form. */
export const Route = createFileRoute('/clubs/new')({
  beforeLoad: () => {
    throw redirect({ to: '/create/club', replace: true })
  },
})
