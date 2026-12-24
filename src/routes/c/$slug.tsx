import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { Avatar } from '#/components/avatar'
import { EventRow } from '#/components/event-list'
import { BackIcon, PencilIcon } from '#/components/icons'
import { OpenChatButton } from '#/components/open-chat-button'
import { PhotoPicker } from '#/components/photo-picker'
import { ReportButton } from '#/components/report-button'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { spineFor } from '#/lib/events'
import { formatRelative } from '#/lib/format'
import { mediaUrl } from '#/lib/media'
import {
  addClubPhotos,
  type ClubDetail,
  createClubPost,
  getClub,
  joinClub,
  leaveClub,
} from '#/server/clubs'

const TABS = ['home', 'events', 'members', 'photos'] as const
type Tab = (typeof TABS)[number]
const TAB_LABEL: Record<Tab, MessageKey> = {
  home: 'club.tabHome',
  events: 'club.tabEvents',
  members: 'club.tabMembers',
  photos: 'club.tabPhotos',
}

export const Route = createFileRoute('/c/$slug')({
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } => {
    const tab = TABS.find((name) => name === search.tab)
    return tab && tab !== 'home' ? { tab } : {}
  },
  loader: ({ params }) => getClub({ data: { slug: params.slug } }),
  head: ({ loaderData }) => ({
    meta: loaderData ? [{ title: `${loaderData.name} · Ligma` }] : [],
  }),
  component: ClubPage,
})

function ClubPage() {
  const club = Route.useLoaderData()
  const { t } = useI18n()
  if (!club) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
        <h1 className="font-serif text-2xl font-bold">{t('club.notFound')}</h1>
        <Link to="/discover" search={{ tab: 'clubs' }} className="btn btn-primary mt-6 self-start">
          {t('club.browse')}
        </Link>
      </main>
    )
  }
  return <ClubView club={club} />
}

function ClubView({ club }: { club: ClubDetail }) {
  const { t } = useI18n()
  const router = useRouter()
  const { user } = Route.useRouteContext()
  const { tab = 'home' } = Route.useSearch()
  const [busy, setBusy] = useState(false)
  const isManager = club.myRole === 'manager'

  async function toggleMembership() {
    setBusy(true)
    try {
      await (club.myRole ? leaveClub : joinClub)({ data: { clubId: club.id } })
      await router.invalidate()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-10">
      <div className="relative">
        {club.coverKey ? (
          <img
            src={mediaUrl(club.coverKey)}
            alt=""
            className="aspect-[5/2] w-full bg-sunken object-cover"
          />
        ) : (
          <div
            data-cloth={spineFor(club.slug)}
            className="cover aspect-[5/2] w-full rounded-none shadow-none"
          />
        )}
        <Link
          to="/discover"
          search={{ tab: 'clubs' }}
          aria-label={t('event.back')}
          className="absolute top-[max(0.5rem,env(safe-area-inset-top))] left-2 grid size-11 place-items-center rounded-full bg-surface text-ink shadow-sm"
        >
          <BackIcon />
        </Link>
      </div>

      <header className="px-4">
        <div className="-mt-10 flex items-end justify-between gap-3 [&>:last-child]:translate-y-4">
          <Avatar
            name={club.name}
            image={club.avatarKey ? mediaUrl(club.avatarKey) : null}
            className="relative size-20 text-3xl ring-4 ring-ground"
          />
          {isManager ? (
            <Link to="/c/$slug/edit" params={{ slug: club.slug }} className="btn btn-quiet">
              <PencilIcon className="size-5" />
              {t('club.edit')}
            </Link>
          ) : user ? (
            <button
              type="button"
              disabled={busy}
              onClick={toggleMembership}
              className={`btn ${club.myRole ? 'btn-quiet' : 'btn-primary'}`}
            >
              {busy ? t('reg.working') : club.myRole ? t('club.leave') : t('club.join')}
            </button>
          ) : (
            <Link to="/signin" search={{ redirect: `/c/${club.slug}` }} className="btn btn-primary">
              {t('club.join')}
            </Link>
          )}
        </div>
        <h1 className="mt-6 font-serif text-2xl leading-tight font-bold [overflow-wrap:anywhere]">
          {club.name}
        </h1>
        <p className="mt-1 text-sm text-ink-soft tabular-nums">
          {t('club.memberCount', { n: club.members.length })}
          {club.myRole === 'member' && ` · ${t('club.youAreMember')}`}
          {isManager && ` · ${t('club.youManage')}`}
        </p>
        {club.description && (
          <p className="mt-3 max-w-[60ch] leading-relaxed whitespace-pre-line">
            {club.description}
          </p>
        )}
        {club.myRole && (
          <div className="mt-3">
            <OpenChatButton target={{ kind: 'club', slug: club.slug }} label={t('chat.openClub')} />
          </div>
        )}
        {user && !isManager && (
          <ReportButton targetType="club" targetId={club.id} label={t('report.club')} />
        )}
      </header>

      <nav
        aria-label={t('club.tabsLabel')}
        className="mt-4 flex gap-5 overflow-x-auto border-b border-line px-4"
      >
        {TABS.map((name) => (
          <Link
            key={name}
            to="/c/$slug"
            params={{ slug: club.slug }}
            search={name === 'home' ? {} : { tab: name }}
            replace
            resetScroll={false}
            aria-current={tab === name ? 'page' : undefined}
            className={`flex min-h-11 shrink-0 items-center border-b-2 px-1 font-bold transition-colors ${
              tab === name
                ? 'border-accent text-ink'
                : 'border-transparent text-ink-soft hover:text-ink'
            }`}
          >
            {t(TAB_LABEL[name])}
          </Link>
        ))}
      </nav>

      <main className="pt-4">
        {tab === 'home' && <HomeTab club={club} canPost={isManager} />}
        {tab === 'events' && <EventsTab club={club} canCreate={isManager} />}
        {tab === 'members' && <MembersTab club={club} />}
        {tab === 'photos' && <PhotosTab club={club} canUpload={isManager} />}
      </main>
    </div>
  )
}

function HomeTab({ club, canPost }: { club: ClubDetail; canPost: boolean }) {
  const { t, locale } = useI18n()
  return (
    <div className="px-4">
      {canPost && <PostComposer club={club} />}
      {club.posts.length === 0 ? (
        <p className="mt-2 text-ink-soft">{t(canPost ? 'club.noPostsManager' : 'club.noPosts')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {club.posts.map((post) => (
            <li key={post.id} className="py-4">
              <p className="text-sm text-ink-soft">
                <span className="font-bold text-ink">{post.authorName}</span>
                {' · '}
                <time dateTime={post.createdAt.toISOString()}>
                  {Date.now() - post.createdAt.getTime() < 60_000
                    ? t('notif.justNow')
                    : formatRelative(post.createdAt, new Date(), locale)}
                </time>
              </p>
              <p className="mt-1.5 max-w-[65ch] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">
                {post.body}
              </p>
              {post.photos.length > 0 && (
                <ul
                  className={`mt-3 grid gap-1.5 ${post.photos.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}
                >
                  {post.photos.map((key, index) => (
                    <li key={key}>
                      <img
                        src={mediaUrl(key)}
                        alt={t('club.postPhotoAlt', { n: index + 1, name: club.name })}
                        loading="lazy"
                        className={`w-full rounded-md bg-sunken object-cover ${post.photos.length === 1 ? 'max-h-96' : 'aspect-square'}`}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function PostComposer({ club }: { club: ClubDetail }) {
  const { t } = useI18n()
  const router = useRouter()
  const [body, setBody] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)

  async function submit() {
    if (!body.trim()) {
      setError('club.errorPostEmpty')
      document.getElementById('post-body')?.focus()
      return
    }
    setBusy(true)
    setError(null)
    try {
      await createClubPost({ data: { clubId: club.id, body, photoKeys: photos } })
      setBody('')
      setPhotos([])
      await router.invalidate()
    } catch {
      setError('club.errorPost')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      noValidate
      className="mb-2 rounded-lg border border-line bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <label htmlFor="post-body" className="block font-bold">
        {t('club.newPost')}
      </label>
      <textarea
        id="post-body"
        maxLength={4000}
        value={body}
        onChange={(e) => {
          setBody(e.target.value)
          setError(null)
        }}
        placeholder={t('club.postPlaceholder')}
        aria-invalid={error === 'club.errorPostEmpty' ? true : undefined}
        aria-describedby="post-error"
        className="field-input mt-2"
      />
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <PhotoPicker
          value={photos}
          onChange={setPhotos}
          onBusyChange={setUploading}
          max={6}
          label={t('club.addPhotos')}
        />
        <button type="submit" disabled={busy || uploading} className="btn btn-primary">
          {busy ? t('create.publishing') : t('club.post')}
        </button>
      </div>
      <p id="post-error" role="alert" className="text-sm text-danger">
        {error ? t(error) : ''}
      </p>
    </form>
  )
}

function EventsTab({ club, canCreate }: { club: ClubDetail; canCreate: boolean }) {
  const { t } = useI18n()
  const none = club.upcoming.length === 0 && club.past.length === 0
  return (
    <div>
      {canCreate && (
        <div className="px-4 pb-3">
          <Link to="/create/event" search={{ club: club.id }} className="btn btn-quiet w-full">
            {t('club.createEvent')}
          </Link>
        </div>
      )}
      {none && <p className="px-4 text-ink-soft">{t('club.noEvents')}</p>}
      {club.upcoming.length > 0 && (
        <section>
          <h2 className="px-4 font-serif text-xl font-bold">{t('home.upcoming')}</h2>
          <ul className="mt-1">
            {club.upcoming.map((event) => (
              <ClubEventRow key={event.id} event={event} />
            ))}
          </ul>
        </section>
      )}
      {club.past.length > 0 && (
        <section className="mt-4">
          <h2 className="px-4 font-serif text-xl font-bold">{t('club.pastEvents')}</h2>
          <ul className="mt-1">
            {club.past.map((event) => (
              <ClubEventRow key={event.id} event={event} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function ClubEventRow({ event }: { event: ClubDetail['upcoming'][number] }) {
  const { locale } = useI18n()
  return (
    <EventRow
      event={event}
      note={new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: event.timezone,
      }).format(event.startsAt)}
    />
  )
}

function MembersTab({ club }: { club: ClubDetail }) {
  const { t } = useI18n()
  return (
    <ul className="px-2">
      {club.members.map((member) => (
        <li key={member.id}>
          <Link
            to="/u/$id"
            params={{ id: member.id }}
            className="flex min-h-14 items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-sunken"
          >
            <Avatar name={member.name} image={member.image} className="size-11 text-lg" />
            <span className="min-w-0 flex-1 truncate font-bold">{member.name}</span>
            {member.role === 'manager' && (
              <span className="shrink-0 rounded-sm bg-notice px-1.5 py-0.5 text-xs font-bold text-notice-ink">
                {t('club.manager')}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  )
}

function PhotosTab({ club, canUpload }: { club: ClubDetail; canUpload: boolean }) {
  const { t } = useI18n()
  const router = useRouter()
  const [failed, setFailed] = useState(false)

  async function add(keys: string[]) {
    if (keys.length === 0) return
    setFailed(false)
    try {
      await addClubPhotos({ data: { clubId: club.id, photoKeys: keys } })
      await router.invalidate()
    } catch {
      setFailed(true)
    }
  }

  return (
    <div className="px-4">
      {canUpload && (
        <div className="mb-3">
          {/* Nothing is held back for review here: each chosen photo goes straight to the library. */}
          <PhotoPicker value={[]} onChange={add} max={12} label={t('club.uploadPhotos')} />
          <p role="alert" className="text-sm text-danger">
            {failed ? t('club.errorPhotos') : ''}
          </p>
        </div>
      )}
      {club.photos.length === 0 ? (
        <p className="text-ink-soft">{t(canUpload ? 'club.noPhotosManager' : 'club.noPhotos')}</p>
      ) : (
        <ul className="grid grid-cols-3 gap-1.5">
          {club.photos.map((photo, index) => (
            <li key={photo.id}>
              <a href={mediaUrl(photo.imageKey)} target="_blank" rel="noreferrer">
                <img
                  src={mediaUrl(photo.imageKey)}
                  alt={t('club.photoAlt', { n: index + 1, name: club.name })}
                  loading="lazy"
                  className="aspect-square w-full rounded-md bg-sunken object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
