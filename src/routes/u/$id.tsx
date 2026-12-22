import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { Avatar } from '#/components/avatar'
import { EventRow } from '#/components/event-list'
import { BackIcon, PencilIcon } from '#/components/icons'
import { OpenChatButton } from '#/components/open-chat-button'
import { ReportButton } from '#/components/report-button'
import { useI18n } from '#/i18n'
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
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
        <h1 className="font-serif text-2xl font-bold">{t('profile.notFound')}</h1>
        <Link to="/discover" className="btn btn-primary mt-6 self-start">
          {t('event.browse')}
        </Link>
      </main>
    )
  }
  return <ProfileView profile={profile} />
}

function ProfileView({ profile }: { profile: Profile }) {
  const { t, locale } = useI18n()
  const router = useRouter()
  const { user } = Route.useRouteContext()
  const joined = new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(profile.joinedAt)
  const socials = [
    { label: 'Facebook', href: profile.facebookUrl },
    { label: 'Instagram', href: profile.instagramUrl },
  ].filter((s): s is { label: string; href: string } => Boolean(s.href))

  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-10">
      <header className="flex items-center justify-between px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button
          type="button"
          aria-label={t('event.back')}
          onClick={() =>
            router.history.canGoBack() ? router.history.back() : router.navigate({ to: '/' })
          }
          className="grid size-11 place-items-center rounded-full hover:bg-sunken"
        >
          <BackIcon />
        </button>
        {profile.isMe && (
          <Link
            to="/settings/profile"
            className="flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-bold hover:bg-sunken"
          >
            <PencilIcon className="size-5" />
            {t('profile.edit')}
          </Link>
        )}
      </header>

      <main className="px-4">
        <div className="mt-2 flex items-center gap-4">
          <Avatar name={profile.name} image={profile.image} className="size-20 text-3xl" />
          <div className="min-w-0">
            <h1 className="font-serif text-2xl leading-tight font-bold [overflow-wrap:anywhere]">
              {profile.name}
            </h1>
            <p className="mt-1 text-sm text-ink-soft">{t('profile.joined', { date: joined })}</p>
          </div>
        </div>

        {profile.bio ? (
          <p className="mt-4 max-w-[60ch] leading-relaxed">{profile.bio}</p>
        ) : (
          profile.isMe && (
            <p className="mt-4 text-ink-soft">
              {t('profile.bioEmpty')}{' '}
              <Link to="/settings/profile" className="font-bold text-accent underline">
                {t('profile.addBio')}
              </Link>
            </p>
          )
        )}

        {user && !profile.isMe && (
          <>
            <div className="mt-4 flex flex-wrap gap-2">
              {!profile.blockedByMe && (
                <OpenChatButton
                  target={{ kind: 'people', userIds: [profile.id] }}
                  label={t('chat.message')}
                  className="btn btn-primary"
                />
              )}
              <BlockButton userId={profile.id} blocked={profile.blockedByMe} />
            </div>
            {profile.blockedByMe && (
              <p className="mt-2 max-w-[45ch] text-sm text-ink-soft">{t('block.note')}</p>
            )}
          </>
        )}

        {socials.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {socials.map(({ label, href }) => (
              <li key={label}>
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer noopener nofollow"
                  className="flex min-h-11 items-center rounded-full border-[1.5px] border-line bg-surface px-4 text-sm font-bold transition-colors hover:border-ink-soft"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        )}

        <dl className="mt-5 grid grid-cols-2 divide-x divide-line border-y border-line py-3 text-center">
          <div>
            <dd className="font-serif text-2xl font-bold tabular-nums">
              {profile.attended.length}
            </dd>
            <dt className="text-sm text-ink-soft">{t('profile.attendedStat')}</dt>
          </div>
          <div>
            <dd className="font-serif text-2xl font-bold tabular-nums">{profile.hostedCount}</dd>
            <dt className="text-sm text-ink-soft">{t('profile.hostedStat')}</dt>
          </div>
        </dl>
      </main>

      <section className="mt-6">
        <h2 className="px-4 font-serif text-xl font-bold">{t('profile.attended')}</h2>
        {profile.attended.length === 0 ? (
          <p className="mt-2 px-4 text-ink-soft">{t('profile.attendedEmpty')}</p>
        ) : (
          <ul className="mt-1">
            {profile.attended.map((event) => (
              <EventRow
                key={event.id}
                event={event}
                note={new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                  timeZone: event.timezone,
                }).format(event.startsAt)}
              />
            ))}
          </ul>
        )}
      </section>
      {user && !profile.isMe && (
        <div className="mt-6 px-4">
          <ReportButton targetType="user" targetId={profile.id} label={t('report.user')} />
        </div>
      )}
    </div>
  )
}

/** Blocks or unblocks this person. Blocking is undone with the same button, so it needs no confirmation. */
function BlockButton({ userId, blocked }: { userId: string; blocked: boolean }) {
  const { t } = useI18n()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      aria-pressed={blocked}
      className="btn btn-quiet"
      onClick={async () => {
        setBusy(true)
        try {
          await setUserBlocked({ data: { userId, blocked: !blocked } })
          await router.invalidate()
        } finally {
          setBusy(false)
        }
      }}
    >
      {busy ? t('reg.working') : blocked ? t('block.undo') : t('block.do')}
    </button>
  )
}
