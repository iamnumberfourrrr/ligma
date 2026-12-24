/**
 * What Zalo, Facebook, Messenger and X show when someone shares a link to an event, a
 * club or a book. Those crawlers do not run JavaScript, so the routes' `head` puts these
 * tags in the server-rendered page. Pure functions: the text and the picture are decided
 * here and tested without a server.
 */
import type { Locale } from '#/i18n/messages'
import { translate } from '#/i18n/messages'
import { genreName, ONLINE, type ThemeId, themeFor } from './catalog'
import { fullDate, hm } from './format'
import { isMediaKey, type MediaKind, mediaUrl } from './media'

/** Size of the cloth pictures in public/share, drawn by scripts/share-images.ts. */
export const SHARE_IMAGE = { width: 1200, height: 630 }

const SITE = 'Ligma'
const OG_LOCALE: Record<Locale, string> = { vi: 'vi_VN', en: 'en_US' }
/** Chat apps show two or three lines; anything longer is cut there anyway. */
const MAX_DESCRIPTION = 200

export type ShareContext = {
  locale: Locale
  /** The site's address: crawlers need full URLs. */
  origin: string
}

type MetaTag = { title: string } | { name: string; content: string } | Property
type Property = { property: string; content: string }
type Picture = { path: string; large: boolean; width?: number; height?: number }

const NO_INDEX = { name: 'robots', content: 'noindex' }

/** One line of plain text, cut at a word when it is too long. */
export function excerpt(text: string, max: number = MAX_DESCRIPTION): string {
  const line = text.replace(/\s+/g, ' ').trim()
  if (line.length <= max) return line
  // By code point, so an emoji is never split in half.
  const cut = Array.from(line)
    .slice(0, max - 1)
    .join('')
  const space = cut.lastIndexOf(' ')
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:·–-]+$/, '')}…`
}

const cloth = (theme: ThemeId): Picture => ({
  path: `/share/${theme}.png`,
  large: true,
  ...SHARE_IMAGE,
})

/** An uploaded picture of the expected kind, so a private one (a bank QR) can never be used. */
const uploaded = (key: string | null, kind: MediaKind, large: boolean): Picture | null =>
  isMediaKey(key, kind) ? { path: mediaUrl(key), large } : null

const joined = (parts: (string | null | undefined)[], separator: string): string =>
  parts.filter(Boolean).join(separator)

function tags(
  page: { tabTitle: string; title: string; description: string; path: string; picture: Picture },
  { locale, origin }: ShareContext,
): MetaTag[] {
  const { picture } = page
  const description = excerpt(page.description)
  const image = `${origin}${picture.path}`
  return [
    { title: page.tabTitle },
    { name: 'description', content: description },
    { property: 'og:type', content: 'website' },
    { property: 'og:site_name', content: SITE },
    { property: 'og:locale', content: OG_LOCALE[locale] },
    { property: 'og:url', content: `${origin}${page.path}` },
    { property: 'og:title', content: page.title },
    { property: 'og:description', content: description },
    { property: 'og:image', content: image },
    ...(picture.width && picture.height
      ? [
          { property: 'og:image:width', content: String(picture.width) },
          { property: 'og:image:height', content: String(picture.height) },
        ]
      : []),
    { property: 'og:image:alt', content: page.title },
    { name: 'twitter:card', content: picture.large ? 'summary_large_image' : 'summary' },
    { name: 'twitter:title', content: page.title },
    { name: 'twitter:description', content: description },
    { name: 'twitter:image', content: image },
  ]
}

/** For a page that does not exist, or no longer does: nothing to preview or index. */
export const missingMeta = (): MetaTag[] => [NO_INDEX]

/**
 * Whether an event's details may appear in a preview. A preview is copied to other
 * companies' servers and shown to everyone in the chat, so only events anyone could find
 * in the public lists qualify: not unlisted ones, drafts, takedowns or a suspended host's.
 * A cancelled event keeps its preview, which then says it was cancelled.
 */
export const eventPreviewable = (event: {
  visibility: string
  status: string
  hostSuspended: boolean
}): boolean =>
  event.visibility === 'public' &&
  (event.status === 'published' || event.status === 'cancelled') &&
  !event.hostSuspended

export type ShareEvent = {
  slug: string
  title: string
  description: string | null
  startsAt: Date
  timezone: string
  locationName: string | null
  city: string | null
  onlineKind: string | null
  coverImageKey: string | null
  theme: ThemeId | null
  status: string
  previewable: boolean
}

/** `source` keeps the `?src=` of the shared link, so visits from it are still counted. */
export function eventMeta(event: ShareEvent, context: ShareContext, source?: string): MetaTag[] {
  const { locale } = context
  const path = `/e/${event.slug}${source ? `?src=${encodeURIComponent(source)}` : ''}`
  const tabTitle = `${event.title} · ${SITE}`
  if (!event.previewable) {
    return [
      ...tags(
        {
          tabTitle,
          title: translate(locale, 'event.sharePrivateTitle'),
          description: translate(locale, 'event.sharePrivateText'),
          path,
          picture: cloth('oxblood'),
        },
        context,
      ),
      NO_INDEX,
    ]
  }
  const when = `${fullDate(event.startsAt, locale, event.timezone)}, ${hm(event.startsAt, event.timezone)}`
  const city = event.city === event.locationName ? null : event.city
  const where = event.onlineKind
    ? ONLINE
    : joined([event.locationName, city], ', ') || translate(locale, 'event.venueTba')
  return tags(
    {
      tabTitle,
      title: event.title,
      description: joined(
        [
          event.status === 'cancelled' ? translate(locale, 'event.cancelled') : null,
          when,
          where,
          event.description,
        ],
        ' · ',
      ),
      path,
      picture:
        uploaded(event.coverImageKey, 'covers', true) ?? cloth(event.theme ?? themeFor(event.slug)),
    },
    context,
  )
}

export type ShareClub = {
  slug: string
  name: string
  description: string | null
  avatarKey: string | null
  theme: ThemeId
  city: string | null
  schedule: string | null
  members: number
}

export function clubMeta(club: ShareClub, context: ShareContext): MetaTag[] {
  return tags(
    {
      tabTitle: `${club.name} · ${SITE}`,
      title: club.name,
      description: joined(
        [
          club.city,
          club.schedule,
          translate(context.locale, 'club.memberCount', { n: club.members }),
          club.description,
        ],
        ' · ',
      ),
      path: `/c/${club.slug}`,
      // The avatar is a small square, so it gets the compact card.
      picture: uploaded(club.avatarKey, 'avatars', false) ?? cloth(club.theme),
    },
    context,
  )
}

export type ShareBook = {
  slug: string
  title: string
  author: string
  genre: string
  description: string | null
  theme: ThemeId
}

export function bookMeta(book: ShareBook, context: ShareContext): MetaTag[] {
  return tags(
    {
      tabTitle: `${book.title} · ${SITE}`,
      title: `${book.title} – ${book.author}`,
      description: joined([genreName(book.genre, context.locale), book.description], ' · '),
      path: `/b/${book.slug}`,
      picture: cloth(book.theme),
    },
    context,
  )
}
