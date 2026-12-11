import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { Avatar } from '#/components/avatar'
import { PencilIcon } from '#/components/icons'
import { useI18n } from '#/i18n'
import { formatRelative } from '#/lib/format'
import { type ChatListItem, listChats, openChat } from '#/server/chat'

export const Route = createFileRoute('/chat/')({
  loader: () => listChats(),
  component: ChatPage,
})

function ChatPage() {
  const { people, events, clubs } = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const { t } = useI18n()
  const empty = people.length + events.length + clubs.length === 0

  return (
    <AppFrame title={t('chat.title')} user={user}>
      {!user ? (
        <div className="px-4 pt-6">
          <p className="max-w-[45ch] text-lg leading-relaxed">{t('chat.signedOut')}</p>
          <Link to="/signin" search={{ redirect: '/chat' }} className="btn btn-primary mt-6">
            {t('account.signIn')}
          </Link>
        </div>
      ) : (
        <>
          <div className="px-4 pt-2">
            <Link to="/chat/new" className="btn btn-quiet w-full">
              <PencilIcon className="size-5" />
              {t('chat.new')}
            </Link>
          </div>
          {empty && <p className="mt-5 max-w-[45ch] px-4 text-ink-soft">{t('chat.empty')}</p>}
          <ChatSection title={t('chat.people')} items={people} />
          <ChatSection title={t('chat.events')} items={events} />
          <ChatSection title={t('chat.clubs')} items={clubs} />
        </>
      )}
    </AppFrame>
  )
}

function ChatSection({ title, items }: { title: string; items: ChatListItem[] }) {
  if (items.length === 0) return null
  return (
    <section className="mt-5">
      <h2 className="px-4 font-serif text-xl font-bold">{title}</h2>
      <ul className="mt-1">
        {items.map((item) => (
          <ChatRow key={item.id ?? `${item.kind}:${item.slug}`} item={item} />
        ))}
      </ul>
    </section>
  )
}

function ChatRow({ item }: { item: ChatListItem }) {
  const { t, locale } = useI18n()
  const router = useRouter()
  const [opening, setOpening] = useState(false)
  const className =
    'flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-left transition-colors hover:bg-sunken'
  const body = (
    <>
      <Avatar name={item.title || '?'} image={item.image} className="size-12 text-xl" />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={`min-w-0 flex-1 truncate ${item.unread ? 'font-bold' : 'font-medium'}`}>
            {item.title || t('chat.untitled')}
          </span>
          {item.lastMessageAt && (
            <time
              dateTime={item.lastMessageAt.toISOString()}
              className="shrink-0 text-xs text-ink-soft"
            >
              {Date.now() - item.lastMessageAt.getTime() < 60_000
                ? t('notif.justNow')
                : formatRelative(item.lastMessageAt, new Date(), locale)}
            </time>
          )}
        </span>
        <span className="flex items-center gap-2">
          <span
            className={`min-w-0 flex-1 truncate text-sm ${item.unread ? 'text-ink' : 'text-ink-soft'}`}
          >
            {opening ? t('reg.working') : (item.lastBody ?? t('chat.noMessages'))}
          </span>
          {item.unread && (
            <span className="size-2.5 shrink-0 rounded-full bg-accent">
              <span className="sr-only">{t('chat.unread')}</span>
            </span>
          )}
        </span>
      </span>
    </>
  )

  if (item.id) {
    return (
      <li>
        <Link to="/chat/$id" params={{ id: item.id }} className={className}>
          {body}
        </Link>
      </li>
    )
  }
  // An event or club chat that nobody has opened yet is created on first tap.
  const { kind, slug } = item
  return (
    <li>
      <button
        type="button"
        disabled={opening}
        className={className}
        onClick={async () => {
          if (!slug || (kind !== 'event' && kind !== 'club')) return
          setOpening(true)
          try {
            const { id } = await openChat({ data: { kind, slug } })
            await router.navigate({ to: '/chat/$id', params: { id } })
          } finally {
            setOpening(false)
          }
        }}
      >
        {body}
      </button>
    </li>
  )
}
