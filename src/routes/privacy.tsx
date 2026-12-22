import { createFileRoute } from '@tanstack/react-router'
import { LegalPage } from '#/components/legal-page'
import { getContactEmail } from '#/server/account'

export const Route = createFileRoute('/privacy')({
  loader: () => getContactEmail(),
  component: Page,
})

function Page() {
  return <LegalPage kind="privacy" email={Route.useLoaderData()} />
}
