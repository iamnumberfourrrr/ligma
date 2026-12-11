import { Link } from '@tanstack/react-router'
import { useI18n } from '#/i18n'
import { mediaUrl } from '#/lib/media'
import type { ClubListItem } from '#/server/clubs'
import { Avatar } from './avatar'

export function ClubRow({ club }: { club: ClubListItem }) {
  const { t } = useI18n()
  return (
    <li>
      <Link
        to="/c/$slug"
        params={{ slug: club.slug }}
        className="flex items-center gap-3.5 rounded-lg px-4 py-3 transition-colors hover:bg-sunken"
      >
        <Avatar
          name={club.name}
          image={club.avatarKey ? mediaUrl(club.avatarKey) : null}
          className="size-14 text-2xl"
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg leading-snug font-bold">{club.name}</span>
          {club.description && (
            <span className="line-clamp-1 text-sm text-ink-soft">{club.description}</span>
          )}
          <span className="block text-sm text-ink-soft tabular-nums">
            {t('club.memberCount', { n: club.members })}
          </span>
        </span>
      </Link>
    </li>
  )
}

/** The two halves of Discovery: events and clubs. */
export function DiscoverTabs({ active }: { active: 'events' | 'clubs' }) {
  const { t } = useI18n()
  const tab = (isActive: boolean) =>
    `flex min-h-11 items-center border-b-2 px-1 font-bold transition-colors ${
      isActive ? 'border-accent text-ink' : 'border-transparent text-ink-soft hover:text-ink'
    }`
  return (
    <nav aria-label={t('discover.sections')} className="flex gap-5 border-b border-line px-4">
      <Link
        to="/discover"
        aria-current={active === 'events' ? 'page' : undefined}
        className={tab(active === 'events')}
      >
        {t('discover.events')}
      </Link>
      <Link
        to="/discover/clubs"
        aria-current={active === 'clubs' ? 'page' : undefined}
        className={tab(active === 'clubs')}
      >
        {t('discover.clubs')}
      </Link>
    </nav>
  )
}
