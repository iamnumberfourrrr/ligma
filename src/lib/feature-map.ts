/**
 * The feature map: every feature, where its idea came from, and the screen that shows it.
 * Rows point at seeded examples when those exist (looked up on the server), otherwise at
 * the general screen.
 */
import type { IconName } from './icon-names'
import type { BookTab, ClubTab, DiscoverTab, ManageTab, ProfileTab } from './tabs'

export type FeatureSource = 'Luma' | 'Reclub' | 'VN' | 'Ligma'

/** Slugs (ids for challenges) of the seeded examples that exist; null when one does not. */
export type Examples = {
  events: Record<string, string | null>
  /** Events whose manage screen the viewer may open. */
  manage: Record<string, string | null>
  books: Record<string, string | null>
  clubs: Record<string, string | null>
  challenges: Record<string, string | null>
}

export const EXAMPLE_IDS = {
  events: ['e2', 'e3', 'e10', 'e13', 'e14', 'e16'],
  manage: ['e2', 'e8'],
  books: ['b1', 'b5'],
  clubs: ['c1', 'c2'],
  challenges: ['ch1', 'ch2'],
} as const satisfies Record<keyof Examples, readonly string[]>

export const NO_EXAMPLES: Examples = {
  events: {},
  manage: {},
  books: {},
  clubs: {},
  challenges: {},
}

export type FeatureTarget =
  | { to: 'home' | 'chat' | 'create' | 'plans' }
  | { to: 'discover'; tab?: DiscoverTab; nosp?: boolean }
  | { to: 'profile'; tab?: ProfileTab }
  | { to: 'event'; ex: string }
  | { to: 'manage'; ex: string; tab?: ManageTab; filter?: 'pending' }
  | { to: 'book'; ex: string; tab?: BookTab }
  | { to: 'club'; ex: string; tab?: ClubTab }
  | { to: 'challenge'; ex: string }

const query = (params: Record<string, string | undefined>): string => {
  const pairs = Object.entries(params).filter((pair): pair is [string, string] => Boolean(pair[1]))
  return pairs.length ? `?${new URLSearchParams(pairs)}` : ''
}

/** The in-app path a feature row opens. `signedIn` gates presets that need an account. */
export function featureHref(target: FeatureTarget, examples: Examples, signedIn: boolean): string {
  switch (target.to) {
    case 'home':
      return '/'
    case 'chat':
      return '/chat'
    case 'create':
      return '/create'
    case 'plans':
      return '/plans'
    case 'discover':
      return `/discover${query({
        tab: target.tab === 'events' ? undefined : target.tab,
        nosp: target.nosp && signedIn ? '1' : undefined,
      })}`
    case 'profile':
      return `/profile${query({ tab: target.tab === 'shelf' ? undefined : target.tab })}`
    case 'event': {
      const slug = examples.events[target.ex]
      return slug ? `/e/${slug}` : '/discover'
    }
    case 'manage': {
      const slug = examples.manage[target.ex]
      return slug
        ? `/e/${slug}/manage${query({
            tab: target.tab === 'overview' ? undefined : target.tab,
            filter: target.filter,
          })}`
        : '/create'
    }
    case 'book': {
      const slug = examples.books[target.ex]
      return slug
        ? `/b/${slug}${query({ tab: target.tab === 'discussion' ? undefined : target.tab })}`
        : '/discover?tab=books'
    }
    case 'club': {
      const slug = examples.clubs[target.ex]
      return slug
        ? `/c/${slug}${query({ tab: target.tab === 'calendar' ? undefined : target.tab })}`
        : '/discover?tab=clubs'
    }
    case 'challenge': {
      const id = examples.challenges[target.ex]
      return id ? `/ch/${id}` : '/discover?tab=challenges'
    }
  }
}

export type FeatureRow = {
  source: FeatureSource
  icon: IconName
  /** Message key suffix: `features.row.<key>`. */
  key: string
  target: FeatureTarget
}

export const FEATURE_GROUPS: readonly { key: string; rows: readonly FeatureRow[] }[] = [
  {
    key: 'discover',
    rows: [
      {
        source: 'Luma',
        icon: 'search',
        key: 'discoverBy',
        target: { to: 'discover', tab: 'events' },
      },
      { source: 'Luma', icon: 'palette', key: 'covers', target: { to: 'event', ex: 'e2' } },
      { source: 'Luma', icon: 'users', key: 'whosGoing', target: { to: 'event', ex: 'e3' } },
      { source: 'Reclub', icon: 'list-details', key: 'details', target: { to: 'event', ex: 'e2' } },
    ],
  },
  {
    key: 'tickets',
    rows: [
      { source: 'Luma', icon: 'mail', key: 'guestRegister', target: { to: 'event', ex: 'e13' } },
      {
        source: 'Luma',
        icon: 'user-check',
        key: 'approve',
        target: { to: 'manage', ex: 'e8', tab: 'guests', filter: 'pending' },
      },
      { source: 'Reclub', icon: 'list', key: 'waitlist', target: { to: 'event', ex: 'e10' } },
      { source: 'Luma', icon: 'ticket', key: 'paid', target: { to: 'event', ex: 'e16' } },
      { source: 'VN', icon: 'qrcode', key: 'vietqr', target: { to: 'event', ex: 'e16' } },
      {
        source: 'Luma',
        icon: 'scan',
        key: 'checkin',
        target: { to: 'manage', ex: 'e2', tab: 'checkin' },
      },
    ],
  },
  {
    key: 'reading',
    rows: [
      { source: 'Ligma', icon: 'books', key: 'shelf', target: { to: 'profile', tab: 'shelf' } },
      { source: 'Ligma', icon: 'plus', key: 'log', target: { to: 'book', ex: 'b5' } },
      {
        source: 'Ligma',
        icon: 'shield-check',
        key: 'noSpoilers',
        target: { to: 'discover', tab: 'events', nosp: true },
      },
      {
        source: 'Ligma',
        icon: 'messages',
        key: 'threads',
        target: { to: 'book', ex: 'b5', tab: 'discussion' },
      },
      {
        source: 'Ligma',
        icon: 'quote',
        key: 'quotes',
        target: { to: 'book', ex: 'b1', tab: 'quotes' },
      },
      {
        source: 'Ligma',
        icon: 'checkbox',
        key: 'vote',
        target: { to: 'club', ex: 'c1', tab: 'book' },
      },
    ],
  },
  {
    key: 'clubs',
    rows: [
      { source: 'Luma', icon: 'calendar-plus', key: 'follow', target: { to: 'club', ex: 'c2' } },
      {
        source: 'Luma',
        icon: 'id-badge-2',
        key: 'tiers',
        target: { to: 'club', ex: 'c1', tab: 'about' },
      },
      {
        source: 'Reclub',
        icon: 'photo',
        key: 'posts',
        target: { to: 'club', ex: 'c1', tab: 'posts' },
      },
      { source: 'Luma', icon: 'message-circle', key: 'chat', target: { to: 'chat' } },
    ],
  },
  {
    key: 'challenges',
    rows: [
      {
        source: 'Reclub',
        icon: 'trophy',
        key: 'bookCount',
        target: { to: 'challenge', ex: 'ch1' },
      },
      { source: 'Reclub', icon: 'flame', key: 'streaks', target: { to: 'challenge', ex: 'ch2' } },
      { source: 'Reclub', icon: 'award', key: 'badges', target: { to: 'profile', tab: 'badges' } },
      {
        source: 'Reclub',
        icon: 'medal',
        key: 'leaderboard',
        target: { to: 'club', ex: 'c1', tab: 'leaderboard' },
      },
    ],
  },
  {
    key: 'swap',
    rows: [
      {
        source: 'Ligma',
        icon: 'arrows-exchange',
        key: 'lend',
        target: { to: 'discover', tab: 'swap' },
      },
      {
        source: 'Ligma',
        icon: 'map-pin',
        key: 'handover',
        target: { to: 'discover', tab: 'swap' },
      },
      { source: 'Ligma', icon: 'clock', key: 'due', target: { to: 'profile', tab: 'shelf' } },
    ],
  },
  {
    key: 'hosts',
    rows: [
      {
        source: 'Luma',
        icon: 'chart-bar',
        key: 'analytics',
        target: { to: 'manage', ex: 'e2', tab: 'overview' },
      },
      {
        source: 'Luma',
        icon: 'speakerphone',
        key: 'blasts',
        target: { to: 'manage', ex: 'e2', tab: 'blast' },
      },
      {
        source: 'Reclub',
        icon: 'users-group',
        key: 'groups',
        target: { to: 'manage', ex: 'e2', tab: 'groups' },
      },
      {
        source: 'Luma',
        icon: 'plug',
        key: 'integrations',
        target: { to: 'manage', ex: 'e2', tab: 'settings' },
      },
      { source: 'Reclub', icon: 'star', key: 'reputation', target: { to: 'event', ex: 'e14' } },
      { source: 'Luma', icon: 'circle-plus', key: 'create', target: { to: 'create' } },
    ],
  },
  {
    key: 'business',
    rows: [
      { source: 'Reclub', icon: 'crown', key: 'supporter', target: { to: 'plans' } },
      { source: 'Luma', icon: 'rosette', key: 'pro', target: { to: 'plans' } },
      { source: 'Reclub', icon: 'ad', key: 'ads', target: { to: 'home' } },
    ],
  },
]

/** The six steps of the loop on the home guide. */
export const LOOP_STEPS: readonly { key: string; target: FeatureTarget }[] = [
  { key: 'discover', target: { to: 'discover' } },
  { key: 'register', target: { to: 'event', ex: 'e2' } },
  { key: 'read', target: { to: 'book', ex: 'b5' } },
  { key: 'discuss', target: { to: 'book', ex: 'b5' } },
  { key: 'follow', target: { to: 'club', ex: 'c1' } },
  { key: 'return', target: { to: 'challenge', ex: 'ch2' } },
]
