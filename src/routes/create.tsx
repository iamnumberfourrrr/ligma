import { createFileRoute } from '@tanstack/react-router'
import { ComingSoon } from '#/components/coming-soon'

export const Route = createFileRoute('/create')({ component: Page })

function Page() {
  const { user } = Route.useRouteContext()
  return <ComingSoon title="soon.create.title" body="soon.create.body" user={user} />
}
