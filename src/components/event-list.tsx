import { Link } from '@tanstack/react-router'
import { useI18n } from '#/i18n'
import { capacityState, dayKey, groupByDay, slotsLeft, spineFor } from '#/lib/events'
import { formatDay, formatTimeRange } from '#/lib/format'
import { mediaUrl } from '#/lib/media'
import type { EventListItem } from '#/server/events'
import { ClockIcon, PinIcon } from './icons'

/** An event's cover: its photo, or a cloth-bound volume when the host gave none. */
export function Cover({
  slug,
  title,
  imageKey,
  className = '',
}: {
  slug: string
  title: string
  imageKey?: string | null
  className?: string
}) {
  if (imageKey) {
    return (
      <img
        src={mediaUrl(imageKey)}
        alt=""
        loading="lazy"
        decoding="async"
        className={`cover-photo ${className}`}
      />
    )
  }
  return (
    <span aria-hidden="true" data-cloth={spineFor(slug)} className={`cover ${className}`}>
      <span className="line-clamp-3 px-[14%] pl-[20%] text-center font-serif leading-[1.15] font-bold [overflow-wrap:anywhere]">
        {title}
      </span>
    </span>
  )
}

export function CapacityBadge({ taken, total }: { taken: number; total: number | null }) {
  const { t } = useI18n()
  const state = capacityState({ taken, total })
  if (state !== 'almost-full' && state !== 'full') return null
  return (
    <span className="shrink-0 rounded-sm bg-notice px-1.5 py-0.5 text-xs font-bold whitespace-nowrap text-notice-ink">
      {state === 'full'
        ? t('event.full')
        : t('event.almostFull', { left: slotsLeft({ taken, total }) ?? 0 })}
    </span>
  )
}

export function EventRow({ event, note }: { event: EventListItem; note?: string }) {
  const { locale } = useI18n()
  return (
    <li>
      <Link
        to="/e/$slug"
        params={{ slug: event.slug }}
        className="flex gap-3.5 rounded-lg px-4 py-3 transition-colors hover:bg-sunken"
      >
        <Cover
          slug={event.slug}
          title={event.title}
          imageKey={event.coverImageKey}
          className="h-[5.25rem] w-16 shrink-0 text-[0.5625rem]"
        />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-xs text-ink-soft">
            <span className="truncate">{event.hostName}</span>
            <CapacityBadge taken={event.taken} total={event.capacity} />
          </p>
          <h3 className="mt-0.5 line-clamp-2 text-lg leading-snug font-bold">{event.title}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-ink-soft">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <ClockIcon className="size-4" />
              {formatTimeRange(event.startsAt, event.endsAt, event.timezone, locale)}
            </span>
            {event.locationName && (
              <span className="inline-flex min-w-0 items-center gap-1">
                <PinIcon className="size-4 shrink-0" />
                <span className="truncate">{event.locationName}</span>
              </span>
            )}
          </p>
          {note && <p className="mt-1 text-sm font-medium text-accent">{note}</p>}
        </div>
      </Link>
    </li>
  )
}

/** Events grouped under day headings, the way Discovery lists them (DISC-02). */
export function EventDayList({ events }: { events: EventListItem[] }) {
  const { locale, t } = useI18n()
  const now = new Date()
  return (
    <div className="flex flex-col gap-5">
      {groupByDay(events).map(({ day, events: dayEvents }) => {
        const zone = dayEvents[0]?.timezone ?? 'Asia/Ho_Chi_Minh'
        const { date, weekday } = formatDay(day, locale)
        const today = dayKey(now, zone)
        const tomorrow = dayKey(new Date(now.getTime() + 86_400_000), zone)
        const lead = day === today ? t('day.today') : day === tomorrow ? t('day.tomorrow') : date
        return (
          <section key={day} aria-label={`${lead}, ${weekday}`}>
            <h2 className="px-4 pb-1 text-base">
              <span className="font-bold">{lead}</span>
              <span className="text-ink-soft"> / {weekday}</span>
            </h2>
            <ul>
              {dayEvents.map((event) => (
                <EventRow key={event.id} event={event} />
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
