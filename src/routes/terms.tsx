import { createFileRoute } from '@tanstack/react-router'
import { LegalPage } from '#/components/legal-page'
import { getContactEmail } from '#/server/account'

export const Route = createFileRoute('/terms')({
  loader: () => getContactEmail(),
  component: Page,
})

function Page() {
  return <LegalPage kind="terms" email={Route.useLoaderData()} />
}
