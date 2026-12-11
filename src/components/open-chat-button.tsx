import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { useI18n } from '#/i18n'
import { openChat } from '#/server/chat'
import { ChatIcon } from './icons'

type Target =
  | { kind: 'event'; slug: string }
  | { kind: 'club'; slug: string }
  | { kind: 'people'; userIds: string[] }

/** Opens (creating it if needed) the chat for an event, a club or a person. */
export function OpenChatButton({
  target,
  label,
  className = 'btn btn-quiet',
}: {
  target: Target
  label: string
  className?: string
}) {
  const { t } = useI18n()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        disabled={busy}
        className={className}
        onClick={async () => {
          setBusy(true)
          setFailed(false)
          try {
            const { id } = await openChat({ data: target })
            await router.navigate({ to: '/chat/$id', params: { id } })
          } catch {
            setFailed(true)
          } finally {
            setBusy(false)
          }
        }}
      >
        <ChatIcon className="size-5" />
        {busy ? t('reg.working') : label}
      </button>
      <span role="alert" className="text-sm font-medium text-danger">
        {failed ? t('chat.errorStart') : ''}
      </span>
    </span>
  )
}
