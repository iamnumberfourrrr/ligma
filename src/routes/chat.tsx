import { createFileRoute } from '@tanstack/react-router'
import { ComingSoon } from '#/components/coming-soon'

export const Route = createFileRoute('/chat')({ component: Page })

function Page() {
  const { user } = Route.useRouteContext()
  return <ComingSoon title="soon.chat.title" body="soon.chat.body" user={user} />
}
