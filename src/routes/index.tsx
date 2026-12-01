import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/')({ component: Home })

// Placeholder until the real landing page is designed (see /impeccable).
function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-4 px-6">
      <h1 className="text-4xl font-semibold tracking-tight">Tidepool</h1>
      <p className="text-lg text-muted-foreground">
        Events for your community. The app is being built.
      </p>
    </main>
  )
}
