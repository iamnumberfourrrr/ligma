import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Avatar } from '#/components/avatar'
import { BackIcon, SearchIcon } from '#/components/icons'
import { useI18n } from '#/i18n'
import { MAX_GROUP_SIZE } from '#/lib/chat'
import { type ChatPerson, openChat, suggestPeople } from '#/server/chat'

export const Route = createFileRoute('/chat/new')({
  beforeLoad: ({ context }) => {
    if (!context.user) throw redirect({ to: '/signin', search: { redirect: '/chat/new' } })
  },
  loader: () => suggestPeople({ data: {} }),
  component: NewChat,
})

function NewChat() {
  const suggested = Route.useLoaderData()
  const { t } = useI18n()
  const router = useRouter()
  const [q, setQ] = useState('')
  const [people, setPeople] = useState<ChatPerson[]>(suggested)
  /** Picked people are kept whole, so they stay listed when the search changes. */
  const [picked, setPicked] = useState<ChatPerson[]>([])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const query = q.trim()
    if (!query) {
      setPeople(suggested)
      return
    }
    let stale = false
    const timer = setTimeout(() => {
      suggestPeople({ data: { q: query } })
        .then((result) => {
          if (!stale) setPeople(result)
        })
        .catch(() => {})
    }, 250)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [q, suggested])

  const isPicked = (id: string) => picked.some((p) => p.id === id)
  const toggle = (person: ChatPerson) =>
    setPicked((current) =>
      current.some((p) => p.id === person.id)
        ? current.filter((p) => p.id !== person.id)
        : current.length < MAX_GROUP_SIZE
          ? [...current, person]
          : current,
    )

  async function start() {
    setBusy(true)
    setFailed(false)
    try {
      const { id } = await openChat({
        data: { kind: 'people', userIds: picked.map((p) => p.id) },
      })
      await router.navigate({ to: '/chat/$id', params: { id }, replace: true })
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  const listed = [...picked.filter((p) => !people.some((x) => x.id === p.id)), ...people]

  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-[calc(6.5rem+env(safe-area-inset-bottom))]">
      <header className="flex items-center gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Link
          to="/chat"
          aria-label={t('event.back')}
          className="grid size-11 place-items-center rounded-full hover:bg-sunken"
        >
          <BackIcon />
        </Link>
        <h1 className="font-serif text-2xl leading-tight font-bold">{t('chat.new')}</h1>
      </header>

      <main>
        <search className="relative mx-4 mt-3 block">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-ink-soft" />
          <label htmlFor="people-q" className="sr-only">
            {t('chat.searchPeople')}
          </label>
          <input
            id="people-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('chat.searchPeople')}
            autoComplete="off"
            className="field-input pl-11"
          />
        </search>

        <p className="mt-4 px-4 text-sm text-ink-soft">
          {q.trim() ? t('chat.results') : t('chat.suggested')}
        </p>
        {listed.length === 0 ? (
          <p className="mt-2 max-w-[45ch] px-4">
            {q.trim() ? t('chat.noPeople', { q: q.trim() }) : t('chat.noSuggestions')}
          </p>
        ) : (
          <ul className="mt-1 px-2">
            {listed.map((person) => (
              <li key={person.id}>
                <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-sunken has-focus-visible:outline-3 has-focus-visible:outline-gilt">
                  <Avatar name={person.name} image={person.image} className="size-11 text-lg" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{person.name}</span>
                    {person.shared && (
                      <span className="block text-sm text-ink-soft">{t('chat.sharedEvent')}</span>
                    )}
                  </span>
                  <input
                    type="checkbox"
                    checked={isPicked(person.id)}
                    onChange={() => toggle(person)}
                    className="size-5 shrink-0"
                  />
                </label>
              </li>
            ))}
          </ul>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-xl px-4 py-3">
          <button
            type="button"
            disabled={busy || picked.length === 0}
            aria-disabled={picked.length === 0 || undefined}
            onClick={start}
            className="btn btn-primary w-full disabled:cursor-not-allowed"
          >
            {busy
              ? t('reg.working')
              : picked.length === 0
                ? t('chat.pickSomeone')
                : picked.length === 1
                  ? t('chat.startDirect', { name: picked[0]?.name ?? '' })
                  : t('chat.startGroup', { n: picked.length })}
          </button>
          <p role="alert" className="text-sm font-medium text-danger">
            {failed ? t('chat.errorStart') : ''}
          </p>
        </div>
      </div>
    </div>
  )
}
