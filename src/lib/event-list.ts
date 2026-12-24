import type { FormatId, ThemeId } from './catalog'
import type { EventRowVM } from './view-models'

/** Turns a row of the event list queries (EventListItem) into what <EventRow> draws. */
export function eventRowVM(item: {
  slug: string
  title: string
  hostName: string
  clubName?: string | null
  startsAt: Date
  endsAt: Date | null
  timezone: string
  locationName: string | null
  onlineKind?: 'meet' | 'zoom' | null
  format?: FormatId
  theme?: ThemeId | null
  coverImageKey?: string | null
  priceVnd: number
  priceMaxVnd?: number
  capacity: number | null
  taken: number
}): EventRowVM {
  return {
    slug: item.slug,
    title: item.title,
    hostLabel: item.clubName ?? item.hostName,
    startsAt: item.startsAt,
    endsAt: item.endsAt,
    timezone: item.timezone,
    venue:
      item.locationName ??
      (item.onlineKind === 'zoom' ? 'Zoom' : item.onlineKind ? 'Google Meet' : null),
    online: Boolean(item.onlineKind),
    format: item.format ?? 'silent',
    theme: item.theme ?? null,
    coverImageKey: item.coverImageKey,
    priceMinVnd: item.priceVnd,
    priceMaxVnd: Math.max(item.priceVnd, item.priceMaxVnd ?? 0),
    capacity: item.capacity,
    taken: item.taken,
  }
}
