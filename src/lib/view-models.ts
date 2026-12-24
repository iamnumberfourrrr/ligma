/**
 * Plain shapes the shared list components (src/components/ui/rows.tsx) draw. A server
 * function builds these from its query; a component never needs a database row.
 * Dates are Date objects (server functions serialise them).
 */
import type { FormatId, GenreId, ThemeId } from './catalog'
import type { GuestState } from './events'

export type PaymentState = 'free' | 'none' | 'receipt' | 'ok'

export type PersonVM = {
  id: string
  name: string
  /** Avatar colour 0-359; left out, it is derived from the name. */
  hue?: number | null
  /** A full image URL (see mediaUrl in src/lib/media.ts), if the person has a photo. */
  image?: string | null
}

export type BookVM = {
  id: string
  slug: string
  title: string
  author: string
  genre: GenreId
  pages: number
  year: number | null
  theme: ThemeId
  /** R2 key of a cover photo; shown instead of the cloth. */
  coverKey: string | null
}

/** The signed-in reader's shelf entry for a book. */
export type ShelfVM = { status: 'want' | 'reading' | 'done'; page: number; rating?: number | null }

export type EventRowVM = {
  slug: string
  title: string
  /** The club's name when a club runs it, otherwise the host's. */
  hostLabel: string
  startsAt: Date
  endsAt: Date | null
  timezone: string
  /** Venue name, or "Google Meet" / "Zoom" online. */
  venue: string | null
  online: boolean
  format: FormatId
  /** Null: a cloth is derived from the slug. */
  theme: ThemeId | null
  /** R2 key of an uploaded cover; shown instead of the cloth. */
  coverImageKey?: string | null
  priceMinVnd: number
  priceMaxVnd: number
  /** Null: unlimited. */
  capacity: number | null
  /** Seats held by confirmed guests (goingCount in src/lib/events.ts). */
  taken: number
  /** People on the waitlist. */
  waiting?: number
  /** The viewer's own registration, if any. */
  my?: { state: GuestState; paymentState: PaymentState; waitlistPosition?: number } | null
  /**
   * Set when the session covers a book up to a page. `myPage`: the viewer's page in that
   * book; null when it is not on their shelf; undefined when signed out (no tag is shown).
   */
  spoiler?: { pageTo: number; myPage: number | null | undefined } | null
}

export type ClubRowVM = {
  slug: string
  name: string
  description: string | null
  theme: ThemeId
  /** R2 key of the club's picture; shown instead of the initials tile. */
  avatarKey?: string | null
  members: number
  /** One of CITIES or "Online". */
  city: string | null
  currentBookTitle?: string | null
  /** The viewer's tie to the club. */
  my?: 'admin' | 'member' | 'following' | null
}

export type BookRowVM = BookVM & {
  /** People with the book on their shelf as "reading". */
  readers: number
  upcomingEvents: number
  shelf?: ShelfVM | null
}

export type ChallengeCardVM = {
  id: string
  title: string
  kind: 'books' | 'streak' | 'finish'
  target: number
  theme: ThemeId
  clubName?: string | null
  participants: number
  endsAt: Date
  /** The viewer's progress when they joined; null or undefined otherwise. */
  myProgress?: number | null
}

export type SwapRowVM = {
  id: string
  kind: 'lend' | 'swap' | 'give'
  status: 'open' | 'lent' | 'given'
  book: Pick<BookVM, 'slug' | 'title' | 'author' | 'theme' | 'coverKey'>
  ownerName: string
  city: string | null
  condition: string | null
  borrowerName?: string | null
  dueAt?: Date | null
  /** Shown to the owner: requests still waiting for an answer. */
  pendingRequests?: number
  /** The viewer's own request on someone else's listing. */
  myRequest?: 'pending' | 'ok' | 'no' | null
}

export type ProgressVM = {
  book: Pick<BookVM, 'id' | 'slug' | 'title' | 'author' | 'theme' | 'pages' | 'coverKey'>
  page: number
}
