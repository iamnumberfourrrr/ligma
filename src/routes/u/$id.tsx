import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame, Missing } from '#/components/app-frame'
import { ReportButton } from '#/components/report-button'
import { Avatar, EventRow, Icon, Kpi, Kpis, Section, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { eventRowVM } from '#/lib/event-list'
import { openChat } from '#/server/chat'
import { setUserBlocked } from '#/server/moderation'
import { getProfile, type Profile } from '#/server/profile'

export const Route = createFileRoute('/u/$id')({
  loader: ({ params }) => getProfile({ data: { id: params.id } }),
  head: ({ loaderData }) => ({
    meta: loaderData ? [{ title: `${loaderData.name} · Ligma` }] : [],
  }),
  component: ProfilePage,
})

function ProfilePage() {
  const profile = Route.useLoaderData()
  const { t } = useI18n()
  if (!profile) {
    return (
      <AppFrame back tab="home" noAd>
        <Missing>{t('profile.notFound')}</Missing>
      </AppFrame>
    )
  }
  return <ProfileView profile={profile} />
}

function ProfileView({ profile }: { profile: Profile }) {
  const { t, locale } = useI18n()
  const router = useRouter()
  const toast = useToast()
  const { user } = Route.useRouteContext()
  const [busy, setBusy] = useState(false)
  const joined = new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(profile.joinedAt)
  const socials = [
    { label: 'Facebook', href: profile.facebookUrl },
    { label: 'Instagram', href: profile.instagramUrl },
  ].filter((s): s is { label: string; href: string } => Boolean(s.href))

  async function message() {
    if (busy) return
    setBusy(true)
    try {
      const { id } = await openChat({ data: { kind: 'people', userIds: [profile.id] } })
      await router.navigate({ to: '/chat/$id', params: { id } })
    } catch {
      toast(t('chat.errorStart'))
      setBusy(false)
    }
  }
  /** Blocking is undone with the same button, so it needs no confirmation. */
  async function toggleBlock() {
    if (busy) return
    setBusy(true)
    try {
      await setUserBlocked({ data: { userId: profile.id, blocked: !profile.blockedByMe } })
      await router.invalidate()
    } catch {
      toast(t('ui.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppFrame
      back
      tab="home"
      noAd
      right={
        profile.isMe ? (
          <Link to="/settings/profile" className="lang">
            <Icon name="pencil" /> {t('profile.edit')}
          </Link>
        ) : undefined
      }
    >
      <div className="prof">
        <Avatar name={profile.name} image={profile.image} size="xl" />
        <div>
          <h2>{profile.name}</h2>
          <p className="muted sm">{t('profile.joined', { date: joined })}</p>
        </div>
      </div>

      {profile.bio ? (
        <p className="desc">{profile.bio}</p>
      ) : (
        profile.isMe && (
          <p className="note">
            {t('profile.bioEmpty')} <Link to="/settings/profile">{t('profile.addBio')}</Link>
          </p>
        )
      )}

      {user && !profile.isMe && (
        <>
          <div className="row">
            {!profile.blockedByMe && (
              <button type="button" className="btn" disabled={busy} onClick={message}>
                <Icon name="message-circle" />
                {t('ui.message')}
              </button>
            )}
            <button
              type="button"
              className="btn line"
              disabled={busy}
              aria-pressed={profile.blockedByMe}
              onClick={toggleBlock}
            >
              {profile.blockedByMe ? t('block.undo') : t('block.do')}
            </button>
          </div>
          {profile.blockedByMe && <p className="muted sm">{t('block.note')}</p>}
        </>
      )}

      {socials.length > 0 && (
        <p className="tags">
          {socials.map(({ label, href }) => (
            <a
              key={label}
              href={href}
              target="_blank"
              rel="noreferrer noopener nofollow"
              className="chip"
            >
              {label}
            </a>
          ))}
        </p>
      )}

      <Kpis>
        <Kpi label={t('profile.attendedStat')} value={profile.attended.length} />
        <Kpi label={t('profile.hostedStat')} value={profile.hostedCount} />
      </Kpis>

      <Section title={t('profile.attended')}>
        {profile.attended.length === 0 ? (
          <p className="muted">{t('profile.attendedEmpty')}</p>
        ) : (
          profile.attended.map((event) => (
            // Past sessions: no seats-left tag.
            <EventRow key={event.id} event={eventRowVM({ ...event, capacity: null })} />
          ))
        )}
      </Section>
      {user && !profile.isMe && (
        <div className="center">
          <ReportButton targetType="user" targetId={profile.id} label={t('report.user')} />
        </div>
      )}
    </AppFrame>
  )
}
