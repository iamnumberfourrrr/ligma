/** The `tab` search-param values of the tabbed screens, in display order. */
export const DISCOVER_TABS = ['events', 'clubs', 'books', 'challenges', 'swap'] as const
export const MANAGE_TABS = [
  'overview',
  'guests',
  'checkin',
  'blast',
  'groups',
  'vote',
  'feedback',
  'settings',
] as const
export const BOOK_TABS = ['discussion', 'quotes', 'swap', 'reviews'] as const
export const PROFILE_TABS = ['shelf', 'stats', 'quotes', 'badges', 'settings'] as const
export const CLUB_TABS = ['calendar', 'book', 'members', 'posts', 'leaderboard', 'about'] as const

export type DiscoverTab = (typeof DISCOVER_TABS)[number]
export type ManageTab = (typeof MANAGE_TABS)[number]
export type BookTab = (typeof BOOK_TABS)[number]
export type ProfileTab = (typeof PROFILE_TABS)[number]
export type ClubTab = (typeof CLUB_TABS)[number]

/**
 * For a route's validateSearch: `{ tab }` when the value is a known tab other than the
 * first (the default stays out of the URL), otherwise `{}`.
 */
export function tabSearch<T extends string>(tabs: readonly T[], value: unknown): { tab?: T } {
  const tab = tabs.find((name) => name === value)
  return tab && tab !== tabs[0] ? { tab } : {}
}
