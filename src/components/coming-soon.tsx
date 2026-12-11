import { Link } from '@tanstack/react-router'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import type { SessionUser } from '#/server/session'
import { AppFrame } from './app-frame'

/** A tab whose feature lands in a later wave: says what will be here and offers a way on. */
export function ComingSoon({
  title,
  body,
  user,
}: {
  title: MessageKey
  body: MessageKey
  user: SessionUser | null
}) {
  const { t } = useI18n()
  return (
    <AppFrame title={t(title)} user={user}>
      <div className="px-4 pt-8">
        <p className="max-w-[45ch] text-lg leading-relaxed">{t(body)}</p>
        <Link to="/discover" className="btn btn-quiet mt-6">
          {t('soon.back')}
        </Link>
      </div>
    </AppFrame>
  )
}
