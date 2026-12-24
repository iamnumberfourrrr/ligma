import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { Section } from '#/components/ui'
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
  book: 'admin.typeBook',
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
      {queue ? <Queue queue={queue} /> : <p className="modnone">{t('admin.noAccess')}</p>}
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
    <div className="modq">
      <p role="alert" className="err">
        {failed ? t('admin.failed') : ''}
      </p>

      <Section title={t('admin.reports')}>
        {queue.reports.length === 0 ? (
          <p className="muted">{t('admin.reportsEmpty')}</p>
        ) : (
          <ul>
            {queue.reports.map((group) => (
              <li key={`${group.target.type}:${group.target.id}`} className="rq">
                <ReportCard group={group} act={act} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('admin.suspended')}>
        {queue.suspended.length === 0 ? (
          <p className="muted">{t('admin.suspendedEmpty')}</p>
        ) : (
          <ul>
            {queue.suspended.map((person) => (
              <li key={person.id} className="li">
                <span className="grow sus">
                  <Link to="/u/$id" params={{ id: person.id }}>
                    {person.name || person.email}
                  </Link>
                  <span className="muted sm">
                    {person.email} · {formatRelative(person.since, new Date(), locale)}
                  </span>
                </span>
                <button
                  type="button"
                  className="btn line s"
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
      </Section>

      <Section title={t('admin.log')}>
        {queue.audit.length === 0 ? (
          <p className="muted">{t('admin.logEmpty')}</p>
        ) : (
          <ul className="alog">
            {queue.audit.map((entry) => (
              <li key={entry.id}>
                <b>{entry.actorName ?? '?'}</b>
                <span>
                  {ACTION_LABEL[entry.action] ? t(ACTION_LABEL[entry.action]) : entry.action}
                </span>
                <span className="muted">
                  {entry.targetType} {entry.targetId}
                </span>
                <time dateTime={entry.at.toISOString()} className="muted">
                  {formatRelative(entry.at, new Date(), locale)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </Section>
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
      <p className="muted sm">
        {t(TYPE_LABEL[target.type])} · {t('admin.reportedBy', { n: group.count })}
      </p>
      {info ? (
        <>
          <h3>
            {info.title}{' '}
            {info.link &&
              (info.link.to === 'event' ? (
                <Link to="/e/$slug" params={{ slug: info.link.value }}>
                  {t('admin.view')}
                </Link>
              ) : info.link.to === 'club' ? (
                <Link to="/c/$slug" params={{ slug: info.link.value }}>
                  {t('admin.view')}
                </Link>
              ) : info.link.to === 'book' ? (
                <Link to="/b/$slug" params={{ slug: info.link.value }}>
                  {t('admin.view')}
                </Link>
              ) : (
                <Link to="/u/$id" params={{ id: info.link.value }}>
                  {t('admin.view')}
                </Link>
              ))}
          </h3>
          {target.type !== 'user' && (
            <p className="muted sm">
              <Link to="/u/$id" params={{ id: info.ownerId }}>
                {t('admin.owner', { name: info.ownerName })}
              </Link>
            </p>
          )}
        </>
      ) : (
        <h3>{t('admin.missing')}</h3>
      )}

      <ul className="why">
        {group.reports.map((report, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list rendered once per load.
          <li key={index}>
            <b>{t(REASON_LABEL[report.reason])}</b>
            <span className="muted">
              {' '}
              · {report.reporterName} · {formatRelative(report.at, new Date(), locale)}
            </span>
            {report.details && <span className="said">{report.details}</span>}
          </li>
        ))}
      </ul>

      {pending ? (
        <div className="row">
          <button
            type="button"
            disabled={busy}
            className="btn danger s"
            onClick={() => run(pending.action)}
          >
            {busy ? t('reg.working') : t('admin.confirm', { action: pending.label })}
          </button>
          <button
            type="button"
            disabled={busy}
            // biome-ignore lint/a11y/noAutofocus: the safe choice takes focus when the confirmation appears.
            autoFocus
            className="btn line s"
            onClick={() => setPending(null)}
          >
            {t('admin.back')}
          </button>
        </div>
      ) : (
        <div className="row">
          {removable &&
            info &&
            (info.removed ? (
              <span className="muted sm">{t('admin.alreadyRemoved')}</span>
            ) : (
              <button
                type="button"
                className="btn danger s"
                onClick={() => setPending({ action: 'remove', label: t('admin.remove') })}
              >
                {t('admin.remove')}
              </button>
            ))}
          {info &&
            (info.ownerSuspended ? (
              <span className="muted sm">{t('admin.alreadySuspended')}</span>
            ) : (
              <button
                type="button"
                className="btn danger s"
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
            className="btn line s"
            onClick={() => run('dismiss')}
          >
            {t('admin.dismiss')}
          </button>
        </div>
      )}
    </article>
  )
}
