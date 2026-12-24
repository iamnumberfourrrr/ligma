import { useRouter } from '@tanstack/react-router'
import { useCallback, useState } from 'react'
import { useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import type { ManageData } from '#/server/manage'

export type TabProps = { data: ManageData }

/** Confirmed guests, checked in or not: the people who hold a seat. */
export const seated = (data: ManageData) =>
  data.guests.filter((guest) => guest.status === 'confirmed')

export const SOURCE_KEYS: Record<string, MessageKey> = {
  discover: 'manage.src.discover',
  link: 'manage.src.link',
  share: 'manage.src.share',
  club: 'manage.src.club',
  zalo: 'manage.src.zalo',
  facebook: 'manage.src.facebook',
  email: 'manage.src.email',
  invite: 'manage.src.invite',
}

/**
 * Runs a write, then reloads the screen's data. `busy` is the key of the write in
 * flight, so only the control that started it shows as working. A failure becomes a
 * toast and `undefined`.
 */
export function useRun() {
  const router = useRouter()
  const toast = useToast()
  const { t } = useI18n()
  const [busy, setBusy] = useState<string | null>(null)
  const run = useCallback(
    async <T,>(key: string, action: () => Promise<T>): Promise<T | undefined> => {
      setBusy(key)
      try {
        const result = await action()
        await router.invalidate()
        return result
      } catch (error) {
        toast(t(String(error).includes('RATE_LIMITED') ? 'manage.slowDown' : 'manage.failed'))
        return undefined
      } finally {
        setBusy(null)
      }
    },
    [router, toast, t],
  )
  return { busy, run }
}
