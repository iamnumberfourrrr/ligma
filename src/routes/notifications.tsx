import { createFileRoute } from '@tanstack/react-router'
import { ComingSoon } from '#/components/coming-soon'

export const Route = createFileRoute('/notifications')({ component: Page })

function Page() {
  const { user } = Route.useRouteContext()
  return <ComingSoon title="soon.notifications.title" body="soon.notifications.body" user={user} />
}
