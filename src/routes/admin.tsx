import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { formatRelative } from '#/lib/format'
import type { ReportReason, ReportTarget } from '#/lib/moderation'
import {
  getModerationQueue,
  type ModerationAction,
  type ModerationQueue,
  moderate,
  type ReportGroup,
} from '#/server/moderation'

export const Route = createFileRoute('/admin')({
  loader: () => getModerationQueue(),
  head: () => ({ meta: [{ name: 'robots', content: 'noindex' }] }),
  component: AdminPage,
})

const TYPE_LABEL: Record<ReportTarget, MessageKey> = {
  user: 'admin.typeUser',
  event: 'admin.typeEvent',
  club: 'admin.typeClub',
  club_post: 'admin.typePost',
  message: 'admin.typeMessage',
  book_thread: 'admin.typeThread',
  thread_reply: 'admin.typeReply',
  quote: 'admin.typeQuote',
  swap_listing: 'admin.typeSwap',
  challenge: 'admin.typeChallenge',
}

const REASON_LABEL: Record<ReportReason, MessageKey> = {
  spam: 'report.reasonSpam',
  harassment: 'report.reasonHarassment',
  inappropriate: 'report.reasonInappropriate',
  scam: 'report.reasonScam',
  other: 'report.reasonOther',
}

const ACTION_LABEL: Record<string, MessageKey> = {
  dismiss: 'admin.actDismiss',
  remove: 'admin.actRemove',
  suspend: 'admin.actSuspend',
  unsuspend: 'admin.actUnsuspend',
}

function AdminPage() {
  const queue = Route.useLoaderData()
  const { t } = useI18n()
  return (
    <AppFrame title={t('admin.title')} back="/profile" noAd>
      <div className="-mx-4">
        {queue ? (
          <Queue queue={queue} />
        ) : (
          <p className="max-w-[45ch] px-4 pt-6 text-lg leading-relaxed">{t('admin.noAccess')}</p>
        )}
      </div>
    </AppFrame>
  )
}

function Queue({ queue }: { queue: ModerationQueue }) {
  const { t, locale } = useI18n()
  const router = useRouter()
  const [failed, setFailed] = useState(false)

  async function act(input: {
    action: ModerationAction
    targetType: ReportTarget
    targetId: string
    userId?: string
  }) {
    setFailed(false)
    try {
      await moderate({ data: input })
    } catch {
      setFailed(true)
    }
    await router.invalidate()
  }

  return (
    <div className="px-4 pb-10">
      <p role="alert" className="min-h-5 pt-2 text-sm font-medium text-danger">
        {failed ? t('admin.failed') : ''}
      </p>

      <section>
        <h2 className="font-serif text-xl font-bold">{t('admin.reports')}</h2>
        {queue.reports.length === 0 ? (
          <p className="mt-2 text-ink-soft">{t('admin.reportsEmpty')}</p>
        ) : (
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {queue.reports.map((group) => (
              <li key={`${group.target.type}:${group.target.id}`} className="py-4">
                <ReportCard group={group} act={act} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="font-serif text-xl font-bold">{t('admin.suspended')}</h2>
        {queue.suspended.length === 0 ? (
          <p className="mt-2 text-ink-soft">{t('admin.suspendedEmpty')}</p>
        ) : (
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {queue.suspended.map((person) => (
              <li key={person.id} className="flex items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <Link
                    to="/u/$id"
                    params={{ id: person.id }}
                    className="block truncate font-bold underline"
                  >
                    {person.name || person.email}
                  </Link>
                  <span className="block truncate text-sm text-ink-soft">
                    {person.email} · {formatRelative(person.since, new Date(), locale)}
                  </span>
                </span>
                <button
                  type="button"
                  className="btn btn-quiet shrink-0"
                  onClick={() =>
                    act({
                      action: 'unsuspend',
                      targetType: 'user',
                      targetId: person.id,
                      userId: person.id,
                    })
                  }
                >
                  {t('admin.unsuspend')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="font-serif text-xl font-bold">{t('admin.log')}</h2>
        {queue.audit.length === 0 ? (
          <p className="mt-2 text-ink-soft">{t('admin.logEmpty')}</p>
        ) : (
          <ul className="mt-2 text-sm">
            {queue.audit.map((entry) => (
              <li key={entry.id} className="flex flex-wrap gap-x-2 py-1.5">
                <span className="font-bold">{entry.actorName ?? '?'}</span>
                <span>
                  {ACTION_LABEL[entry.action] ? t(ACTION_LABEL[entry.action]) : entry.action}
                </span>
                <span className="text-ink-soft [overflow-wrap:anywhere]">
                  {entry.targetType} {entry.targetId}
                </span>
                <time dateTime={entry.at.toISOString()} className="text-ink-soft">
                  {formatRelative(entry.at, new Date(), locale)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

type Pending = { action: ModerationAction; label: string }

function ReportCard({
  group,
  act,
}: {
  group: ReportGroup
  act: (input: {
    action: ModerationAction
    targetType: ReportTarget
    targetId: string
    userId?: string
  }) => Promise<void>
}) {
  const { t, locale } = useI18n()
  const [pending, setPending] = useState<Pending | null>(null)
  const [busy, setBusy] = useState(false)
  const { target, info } = group
  const removable = target.type !== 'user'

  async function run(action: ModerationAction) {
    setBusy(true)
    await act({
      action,
      targetType: target.type,
      targetId: target.id,
      userId: info?.ownerId,
    })
    setBusy(false)
    setPending(null)
  }

  return (
    <article>
      <p className="text-sm text-ink-soft">
        {t(TYPE_LABEL[target.type])} · {t('admin.reportedBy', { n: group.count })}
      </p>
      {info ? (
        <>
          <h3 className="mt-0.5 font-bold [overflow-wrap:anywhere]">
            {info.title}{' '}
            {info.link &&
              (info.link.to === 'event' ? (
                <Link
                  to="/e/$slug"
                  params={{ slug: info.link.value }}
                  className="text-accent underline"
                >
                  {t('admin.view')}
                </Link>
              ) : info.link.to === 'club' ? (
                <Link
                  to="/c/$slug"
                  params={{ slug: info.link.value }}
                  className="text-accent underline"
                >
                  {t('admin.view')}
                </Link>
              ) : (
                <Link
                  to="/u/$id"
                  params={{ id: info.link.value }}
                  className="text-accent underline"
                >
                  {t('admin.view')}
                </Link>
              ))}
          </h3>
          {target.type !== 'user' && (
            <p className="text-sm text-ink-soft">
              <Link to="/u/$id" params={{ id: info.ownerId }} className="underline">
                {t('admin.owner', { name: info.ownerName })}
              </Link>
            </p>
          )}
        </>
      ) : (
        <p className="mt-0.5 font-bold">{t('admin.missing')}</p>
      )}

      <ul className="mt-2 space-y-1 text-sm">
        {group.reports.map((report, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list rendered once per load.
          <li key={index}>
            <span className="font-bold">{t(REASON_LABEL[report.reason])}</span>
            <span className="text-ink-soft">
              {' '}
              · {report.reporterName} · {formatRelative(report.at, new Date(), locale)}
            </span>
            {report.details && (
              <span className="block whitespace-pre-line [overflow-wrap:anywhere]">
                {report.details}
              </span>
            )}
          </li>
        ))}
      </ul>

      {pending ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            className="btn btn-danger"
            onClick={() => run(pending.action)}
          >
            {busy ? t('reg.working') : t('admin.confirm', { action: pending.label })}
          </button>
          <button
            type="button"
            disabled={busy}
            // biome-ignore lint/a11y/noAutofocus: the safe choice takes focus when the confirmation appears.
            autoFocus
            className="btn btn-quiet"
            onClick={() => setPending(null)}
          >
            {t('admin.back')}
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {removable &&
            info &&
            (info.removed ? (
              <span className="self-center text-sm text-ink-soft">{t('admin.alreadyRemoved')}</span>
            ) : (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setPending({ action: 'remove', label: t('admin.remove') })}
              >
                {t('admin.remove')}
              </button>
            ))}
          {info &&
            (info.ownerSuspended ? (
              <span className="self-center text-sm text-ink-soft">
                {t('admin.alreadySuspended')}
              </span>
            ) : (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() =>
                  setPending({
                    action: 'suspend',
                    label: t('admin.suspend', { name: info.ownerName }),
                  })
                }
              >
                {t('admin.suspend', { name: info.ownerName })}
              </button>
            ))}
          <button
            type="button"
            disabled={busy}
            className="btn btn-quiet"
            onClick={() => run('dismiss')}
          >
            {t('admin.dismiss')}
          </button>
        </div>
      )}
    </article>
  )
}
