import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { Avatar, Icon, useToast } from '#/components/ui'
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
  const toast = useToast()
  const [q, setQ] = useState('')
  const [people, setPeople] = useState<ChatPerson[]>(suggested)
  /** Picked people are kept whole, so they stay listed when the search changes. */
  const [picked, setPicked] = useState<ChatPerson[]>([])
  const [busy, setBusy] = useState(false)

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
    try {
      const { id } = await openChat({
        data: { kind: 'people', userIds: picked.map((p) => p.id) },
      })
      await router.navigate({ to: '/chat/$id', params: { id }, replace: true })
    } catch (error) {
      toast(
        t(
          error instanceof Error && error.message === 'BLOCKED'
            ? 'chat.errorBlocked'
            : 'chat.errorStart',
        ),
      )
      setBusy(false)
    }
  }

  const listed = [...picked.filter((p) => !people.some((x) => x.id === p.id)), ...people]

  return (
    <AppFrame title={t('chat.new')} back="/chat" tab="chat" hideNav noAd>
      <search className="search">
        <Icon name="search" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('chat.searchPeople')}
          aria-label={t('chat.searchPeople')}
          autoComplete="off"
        />
      </search>
      <p className="muted sm">{q.trim() ? t('chat.results') : t('chat.suggested')}</p>
      {listed.length === 0 ? (
        <p className="muted">
          {q.trim() ? t('chat.noPeople', { q: q.trim() }) : t('chat.noSuggestions')}
        </p>
      ) : (
        listed.map((person) => (
          <label key={person.id} className="li pick">
            <Avatar name={person.name} image={person.image} />
            <span className="grow">
              <b>{person.name}</b>
              {person.shared && <p className="muted sm">{t('chat.sharedEvent')}</p>}
            </span>
            <input type="checkbox" checked={isPicked(person.id)} onChange={() => toggle(person)} />
          </label>
        ))
      )}
      <div className="compose">
        <button
          type="button"
          className="btn wide"
          disabled={busy || picked.length === 0}
          onClick={start}
        >
          <Icon name="message-plus" />
          {picked.length === 0
            ? t('chat.pickSomeone')
            : picked.length === 1
              ? t('chat.startDirect', { name: picked[0]?.name ?? '' })
              : t('chat.startGroup', { n: picked.length })}
        </button>
      </div>
    </AppFrame>
  )
}
