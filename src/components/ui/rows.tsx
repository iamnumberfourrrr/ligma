import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Icon } from '#/components/icons'
import { useI18n } from '#/i18n'
import {
  CHALLENGE_ICON,
  clubInitials,
  formatIcon,
  formatName,
  genreName,
  ONLINE,
  SWAP_KIND_LOOK,
} from '#/lib/catalog'
import { fits, pagesToGo, spotsState } from '#/lib/events'
import { dayLabel, dmy, hm, num, pct, priceText, zoned } from '#/lib/format'
import { mediaUrl } from '#/lib/media'
import type {
  BookRowVM,
  ChallengeCardVM,
  ClubRowVM,
  EventRowVM,
  ProgressVM,
  SwapRowVM,
} from '#/lib/view-models'
import { Bar, Empty, Tag } from './atoms'
import { BookCover, EventCover } from './cover'

/** The viewer's registration as a tag: checked in, confirmed, payment check, pending, waitlist. */
export function StatusTag({ my }: { my: NonNullable<EventRowVM['my']> }) {
  const { t } = useI18n()
  if (my.state === 'in')
    return (
      <Tag tone="ok" icon="circle-check">
        {t('status.checkedIn')}
      </Tag>
    )
  if (my.state === 'going') {
    return my.paymentState === 'receipt' ? (
      <Tag tone="warn" icon="receipt">
        {t('status.paymentCheck')}
      </Tag>
    ) : (
      <Tag tone="ok" icon="check">
        {t('status.confirmed')}
      </Tag>
    )
  }
  if (my.state === 'pending')
    return (
      <Tag tone="warn" icon="hourglass">
        {t('status.pending')}
      </Tag>
    )
  return (
    <Tag tone="hot" icon="list">
      {my.waitlistPosition
        ? t('status.waitlistAt', { n: my.waitlistPosition })
        : t('status.waitlist')}
    </Tag>
  )
}

/** "Full · 2 waiting" or "3 left"; nothing while plenty of seats remain. */
export function SpotsTag({
  capacity,
  taken,
  waiting = 0,
}: {
  capacity: number | null
  taken: number
  waiting?: number
}) {
  const { t } = useI18n()
  const state = spotsState(capacity, taken)
  if (!state) return null
  if (state.kind === 'full') {
    return (
      <Tag tone="hot">{waiting ? t('status.fullWaiting', { n: waiting }) : t('status.full')}</Tag>
    )
  }
  return <Tag tone="warn">{t('status.left', { n: state.left })}</Tag>
}

/** Whether a session's page range is safe for the viewer. Nothing when signed out. */
export function SpoilerTag({ spoiler }: { spoiler: EventRowVM['spoiler'] }) {
  const { t } = useI18n()
  if (!spoiler || spoiler.myPage === undefined) return null
  const ok = fits(spoiler.pageTo, spoiler.myPage)
  if (ok === null) return <Tag icon="bookmark">{t('spoiler.notOnShelf')}</Tag>
  if (ok)
    return (
      <Tag tone="ok" icon="shield-check">
        {t('spoiler.none')}
      </Tag>
    )
  return (
    <Tag tone="warn" icon="eye-off">
      {t('spoiler.pagesToGo', { n: pagesToGo(spoiler.pageTo, spoiler.myPage ?? 0) })}
    </Tag>
  )
}

/** One session in a list: cover, host, title, time and place, tags. Links to /e/$slug. */
export function EventRow({ event }: { event: EventRowVM }) {
  const { locale } = useI18n()
  const paid = event.priceMaxVnd > 0
  return (
    <Link to="/e/$slug" params={{ slug: event.slug }} className="ev">
      <EventCover event={event} size="sm" />
      <div className="grow">
        <p className="host">{event.hostLabel}</p>
        <h3>{event.title}</h3>
        <p className="meta">
          <span>
            <Icon name="clock" />
            {hm(event.startsAt, event.timezone)}
            {event.endsAt ? ` – ${hm(event.endsAt, event.timezone)}` : ''}
          </span>
          {event.venue && (
            <span>
              <Icon name={event.online ? 'video' : 'map-pin'} />
              {event.venue}
            </span>
          )}
        </p>
        <p className="tags">
          <Tag icon={formatIcon(event.format)}>{formatName(event.format, locale)}</Tag>
          {paid && <Tag>{priceText(event.priceMinVnd, event.priceMaxVnd, locale)}</Tag>}
          {event.my ? (
            <StatusTag my={event.my} />
          ) : (
            <SpotsTag capacity={event.capacity} taken={event.taken} waiting={event.waiting} />
          )}
          <SpoilerTag spoiler={event.spoiler} />
        </p>
      </div>
    </Link>
  )
}

/**
 * Sessions (already sorted by start) under day headings: "Hôm nay / Thứ Bảy". Shows the
 * empty state when the list is empty. `after` renders beside each row (a Manage button).
 */
export function DayGroups({
  events,
  empty,
}: {
  events: EventRowVM[]
  /** Replaces the default "nothing matches" sentence. */
  empty?: ReactNode
}) {
  const { locale, t } = useI18n()
  if (events.length === 0) {
    return <Empty icon="calendar-event">{empty ?? t('ui.noMatches')}</Empty>
  }
  const groups: { key: string; events: EventRowVM[] }[] = []
  for (const event of events) {
    const key = zoned(event.startsAt, event.timezone).key
    const last = groups.at(-1)
    if (last && last.key === key) last.events.push(event)
    else groups.push({ key, events: [event] })
  }
  return (
    <>
      {groups.map((group) => {
        const first = group.events[0]
        if (!first) return null
        const [label, weekday] = dayLabel(first.startsAt, locale, first.timezone)
        return (
          <section className="dg" key={group.key}>
            <h2 className="day">
              {label} <span>/ {weekday}</span>
            </h2>
            {group.events.map((event) => (
              <EventRow key={event.slug} event={event} />
            ))}
          </section>
        )
      })}
    </>
  )
}

/** A club's initials on its cloth (or its picture). Sizes 44 / 56 / 110px. */
export function ClubTile({
  club,
  size,
}: {
  club: Pick<ClubRowVM, 'name' | 'theme' | 'avatarKey'>
  size?: 'sm' | 'big'
}) {
  return (
    <span className={`cb c-${club.theme} ${size ?? ''}`} aria-hidden="true">
      {club.avatarKey ? (
        <img src={mediaUrl(club.avatarKey)} alt="" loading="lazy" decoding="async" />
      ) : (
        clubInitials(club.name)
      )}
    </span>
  )
}

/** One club in a list. Links to /c/$slug. */
export function ClubRow({ club }: { club: ClubRowVM }) {
  const { t } = useI18n()
  return (
    <Link to="/c/$slug" params={{ slug: club.slug }} className="club">
      <ClubTile club={club} />
      <div className="grow">
        <h3>{club.name}</h3>
        {club.description && <p className="muted sm line-clamp-2">{club.description}</p>}
        <p className="meta">
          <span>{t('ui.members', { n: num(club.members) })}</span>
          {club.city && (
            <span>
              <Icon name={club.city === ONLINE ? 'video' : 'map-pin'} />
              {club.city}
            </span>
          )}
          {club.currentBookTitle && (
            <span>
              <Icon name="book" />
              {club.currentBookTitle}
            </span>
          )}
          {club.my === 'admin' ? (
            <Tag tone="pri">{t('label.admin')}</Tag>
          ) : club.my === 'member' ? (
            <Tag tone="ok">{t('label.joined')}</Tag>
          ) : club.my === 'following' ? (
            <Tag>{t('label.following')}</Tag>
          ) : null}
        </p>
      </div>
    </Link>
  )
}

/** One book in a list, with who is reading it and the viewer's shelf state. Links to /b/$slug. */
export function BookRow({ book }: { book: BookRowVM }) {
  const { t, locale } = useI18n()
  const shelf = book.shelf
  return (
    <Link to="/b/$slug" params={{ slug: book.slug }} className="ev">
      <BookCover book={book} size="sm" />
      <div className="grow">
        <p className="host">
          {book.author}
          {book.year ? ` · ${book.year}` : ''}
        </p>
        <h3>{book.title}</h3>
        <p className="meta">
          <span>{genreName(book.genre, locale)}</span>
          <span>{t('bookrow.reading', { n: book.readers })}</span>
          {book.upcomingEvents > 0 && (
            <span>{t('bookrow.upcoming', { n: book.upcomingEvents })}</span>
          )}
        </p>
        {shelf && (
          <p className="tags">
            <Tag tone={shelf.status === 'done' ? 'ok' : shelf.status === 'reading' ? 'pri' : ''}>
              {t(`shelf.${shelf.status}`)}
              {shelf.status === 'reading' ? ` · ${Math.round(pct(shelf.page, book.pages))}%` : ''}
            </Tag>
          </p>
        )}
      </div>
    </Link>
  )
}

/** A challenge in a list, with the viewer's progress bar when they joined. Links to /ch/$id. */
export function ChallengeCard({ challenge }: { challenge: ChallengeCardVM }) {
  const { t, locale } = useI18n()
  const unit = t(
    challenge.kind === 'books'
      ? 'unit.books'
      : challenge.kind === 'streak'
        ? 'unit.days'
        : 'unit.pages',
  )
  return (
    <Link to="/ch/$id" params={{ id: challenge.id }} className="card chc">
      <span className={`chb c-${challenge.theme}`}>
        <Icon name={CHALLENGE_ICON[challenge.kind]} />
      </span>
      <span className="grow">
        <b>{challenge.title}</b>
        <span className="muted sm">
          {challenge.clubName ? `${challenge.clubName} · ` : ''}
          {t('chcard.joined', { n: num(challenge.participants) })} ·{' '}
          {t('chcard.until', { date: dmy(challenge.endsAt, locale) })}
        </span>
        {challenge.myProgress != null && (
          <>
            <Bar value={challenge.myProgress} max={challenge.target} />
            <span className="sm">
              <b>
                {num(challenge.myProgress)}/{num(challenge.target)}
              </b>{' '}
              {unit}
            </span>
          </>
        )}
      </span>
    </Link>
  )
}

/** A book on offer. A button: the page opens the listing's sheet in `onOpen`. */
export function SwapRow({ swap, onOpen }: { swap: SwapRowVM; onOpen: (id: string) => void }) {
  const { t, locale } = useI18n()
  const look = SWAP_KIND_LOOK[swap.kind]
  return (
    <button type="button" className="ev swap" onClick={() => onOpen(swap.id)}>
      <BookCover book={swap.book} size="sm" />
      <span className="grow">
        <span className="host">
          {swap.ownerName}
          {swap.city ? ` · ${swap.city}` : ''}
        </span>
        <h3>{swap.book.title}</h3>
        <span className="meta">
          <span>{swap.book.author}</span>
          {swap.condition && <span>{swap.condition}</span>}
        </span>
        <span className="tags">
          <Tag tone={look.tone} icon={look.icon}>
            {t(`kind.${swap.kind}`)}
          </Tag>
          {swap.status === 'lent' && (
            <Tag tone="warn">
              {t('swaprow.lent', {
                name: swap.borrowerName ?? '',
                date: swap.dueAt ? dmy(swap.dueAt, locale) : '',
              })}
            </Tag>
          )}
          {swap.status === 'given' && <Tag>{t('swaprow.given')}</Tag>}
          {swap.pendingRequests ? (
            <Tag tone="hot">{t('swaprow.requests', { n: swap.pendingRequests })}</Tag>
          ) : null}
          {swap.myRequest && swap.myRequest !== 'no' && (
            <Tag tone={swap.myRequest === 'ok' ? 'ok' : 'warn'}>
              {t(swap.myRequest === 'ok' ? 'swaprow.accepted' : 'swaprow.requested')}
            </Tag>
          )}
        </span>
      </span>
    </button>
  )
}

/** A book being read: cover, page x of y, bar and a Log button (`onLog` opens the log sheet). */
export function ProgressCard({
  progress,
  onLog,
}: {
  progress: ProgressVM
  onLog?: (bookId: string) => void
}) {
  const { t } = useI18n()
  const { book, page } = progress
  return (
    <div className="rcard">
      <BookCover book={book} size="xs" />
      <div className="grow">
        <Link to="/b/$slug" params={{ slug: book.slug }}>
          <b>{book.title}</b>
        </Link>
        <p className="muted sm">
          {t('ui.pageOf', { page, pages: book.pages })} · {Math.round(pct(page, book.pages))}%
        </p>
        <Bar value={page} max={book.pages} />
      </div>
      {onLog && (
        <button type="button" className="btn s line" onClick={() => onLog(book.id)}>
          <Icon name="plus" />
          {t('ui.log')}
        </button>
      )}
    </div>
  )
}
