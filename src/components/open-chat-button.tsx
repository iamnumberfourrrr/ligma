import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { useI18n } from '#/i18n'
import { openChat } from '#/server/chat'
import { Icon, type IconName } from './icons'
import { useToast } from './ui/overlay'

type Target =
  | { kind: 'event'; slug: string }
  | { kind: 'club'; slug: string }
  | { kind: 'people'; userIds: string[] }

/**
 * Opens (creating it if needed) the chat for an event, a club or a person. With
 * `iconOnly` it is a round icon button whose label is read out but not shown.
 */
export function OpenChatButton({
  target,
  label,
  className,
  icon = 'messages',
  iconOnly = false,
}: {
  target: Target
  label: string
  className?: string
  icon?: IconName
  iconOnly?: boolean
}) {
  const { t } = useI18n()
  const router = useRouter()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      className={className ?? (iconOnly ? 'ib' : 'btn line')}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      onClick={async () => {
        setBusy(true)
        try {
          const { id } = await openChat({ data: target })
          await router.navigate({ to: '/chat/$id', params: { id } })
        } catch (error) {
          const code = error instanceof Error ? error.message : ''
          toast(
            code === 'UNAUTHENTICATED'
              ? t('ui.signInNeeded')
              : code === 'BLOCKED'
                ? t('chat.errorBlocked')
                : code === 'NO_ACCESS'
                  ? t('chat.errorNoAccess')
                  : t('chat.errorStart'),
          )
        } finally {
          setBusy(false)
        }
      }}
    >
      <Icon name={icon} />
      {!iconOnly && label}
    </button>
  )
}
