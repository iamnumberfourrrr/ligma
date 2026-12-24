import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame, NeedSignIn } from '#/components/app-frame'
import { ChatHead } from '#/components/chat-head'
import { Chips, Empty, Icon, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { CHAT_FILTERS, type ChatFilter, givenName, matchesFilter } from '#/lib/chat'
import { ago } from '#/lib/format'
import { type ChatListItem, listChats, openChat } from '#/server/chat'

export const Route = createFileRoute('/chat/')({
  loader: () => listChats(),
  // Always fresh: unread counts change while the user is in a thread.
  staleTime: 0,
  component: ChatPage,
})

const FILTER_LABEL: Record<ChatFilter, MessageKey> = {
  all: 'chat.filterAll',
  event: 'chat.filterEvents',
  club: 'chat.filterClubs',
  direct: 'chat.filterDirect',
}

function ChatPage() {
  const chats = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const { t } = useI18n()
  const [filter, setFilter] = useState<ChatFilter>('all')
  const list = chats.filter((chat) => matchesFilter(chat.kind, filter))

  return (
    <AppFrame
      title={t('chat.title')}
      tab="chat"
      right={
        user ? (
          <Link to="/chat/new" className="ib" aria-label={t('chat.new')} title={t('chat.new')}>
            <Icon name="message-plus" />
          </Link>
        ) : undefined
      }
    >
      {!user ? (
        <NeedSignIn>{t('chat.signedOut')}</NeedSignIn>
      ) : (
        <>
          <Chips
            label={t('chat.filterLabel')}
            items={CHAT_FILTERS.map((id) => ({ id, label: t(FILTER_LABEL[id]) }))}
            value={filter}
            onChange={setFilter}
          />
          {list.length === 0 ? (
            <Empty icon="messages">{t(filter === 'all' ? 'chat.empty' : 'chat.emptyFilter')}</Empty>
          ) : (
            list.map((chat) => <ChatRow key={chat.id ?? `${chat.kind}:${chat.slug}`} chat={chat} />)
          )}
        </>
      )}
    </AppFrame>
  )
}

function ChatRow({ chat }: { chat: ChatListItem }) {
  const { t, locale } = useI18n()
  const router = useRouter()
  const toast = useToast()
  const [opening, setOpening] = useState(false)
  const shared = chat.kind !== 'direct'
  const body = (
    <>
      <ChatHead head={chat.head} />
      <span className="grow">
        <b className="one">{chat.title || t('chat.untitled')}</b>
        <span className="muted sm one">
          {chat.lastBody === null
            ? t('chat.noMessages')
            : `${shared && chat.lastSender ? `${givenName(chat.lastSender)}: ` : ''}${chat.lastBody}`}
        </span>
      </span>
      <span className="cr">
        {chat.lastMessageAt && (
          <time dateTime={chat.lastMessageAt.toISOString()} className="muted sm">
            {ago(chat.lastMessageAt, locale)}
          </time>
        )}
        {chat.unread > 0 && (
          <span className="cnt">
            {chat.unread > 99 ? '99+' : chat.unread}
            <span className="sr-only"> {t('chat.unread')}</span>
          </span>
        )}
      </span>
    </>
  )

  if (chat.id) {
    return (
      <Link to="/chat/$id" params={{ id: chat.id }} className="li chatrow">
        {body}
      </Link>
    )
  }
  // An event or club chat that nobody has opened yet is created on first tap.
  const { kind, slug } = chat
  return (
    <button
      type="button"
      disabled={opening}
      className="li chatrow"
      onClick={async () => {
        if (!slug || (kind !== 'event' && kind !== 'club')) return
        setOpening(true)
        try {
          const { id } = await openChat({ data: { kind, slug } })
          await router.navigate({ to: '/chat/$id', params: { id } })
        } catch {
          toast(t('chat.errorStart'))
        } finally {
          setOpening(false)
        }
      }}
    >
      {body}
    </button>
  )
}
