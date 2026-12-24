/** Pure chat rules shared by server and UI. */

export const MAX_MESSAGE_LENGTH = 2000
export const MAX_GROUP_SIZE = 20

/** One conversation per pair: the two ids in a stable order. */
export function directKey(a: string, b: string): string {
  return [a, b].sort().join(':')
}

/**
 * Orders people for the "new chat" list by the event they last shared with the user
 * (CHAT-04): events that already happened come first, most recent first, then people
 * only met through an upcoming event, soonest first.
 */
export function rankByRecentSharedEvent(
  shared: { userId: string; startsAt: Date }[],
  now: Date = new Date(),
): string[] {
  const best = new Map<string, { past: number | null; upcoming: number | null }>()
  for (const { userId, startsAt } of shared) {
    const time = startsAt.getTime()
    const entry = best.get(userId) ?? { past: null, upcoming: null }
    if (time <= now.getTime()) entry.past = Math.max(entry.past ?? time, time)
    else entry.upcoming = Math.min(entry.upcoming ?? time, time)
    best.set(userId, entry)
  }
  return [...best.entries()]
    .sort(([, a], [, b]) => {
      if (a.past !== null || b.past !== null) {
        if (a.past === null) return 1
        if (b.past === null) return -1
        if (a.past !== b.past) return b.past - a.past
      }
      return (a.upcoming ?? Number.POSITIVE_INFINITY) - (b.upcoming ?? Number.POSITIVE_INFINITY)
    })
    .map(([userId]) => userId)
}

export const MAX_PIN_LENGTH = 200

/** The note an event chat starts with: "Venue, address", or nothing for an online event. */
export function defaultPin(
  venue: string | null | undefined,
  address: string | null | undefined,
): string | null {
  const text = [venue, address]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(', ')
  return text ? text.slice(0, MAX_PIN_LENGTH) : null
}

/** The chips above the chat list. Group chats sit with the direct ones. */
export const CHAT_FILTERS = ['all', 'event', 'club', 'direct'] as const
export type ChatFilter = (typeof CHAT_FILTERS)[number]

export function matchesFilter(
  kind: 'direct' | 'group' | 'event' | 'club',
  filter: ChatFilter,
): boolean {
  if (filter === 'all') return true
  return filter === 'direct' ? kind === 'direct' || kind === 'group' : kind === filter
}

/** Newest message first; chats nobody has written in yet go last, by title. */
export function sortChats<T extends { lastMessageAt: Date | null; title: string }>(
  chats: readonly T[],
): T[] {
  return [...chats].sort((a, b) => {
    const at = (b.lastMessageAt?.getTime() ?? 0) - (a.lastMessageAt?.getTime() ?? 0)
    return at || a.title.localeCompare(b.title, 'vi')
  })
}

/** The last word of a name: how Vietnamese given names are said ("Nguyễn Minh Anh" → "Anh"). */
export const givenName = (name: string): string => name.trim().split(/\s+/).pop() ?? ''

/** The quick replies above the composer (the reference's wording). */
export const QUICK_REPLIES = {
  direct: {
    vi: ['Sách còn không ạ?', 'Mình đến trễ 10 phút', 'Cảm ơn bạn!'],
    en: ['Is the book still available?', "I'll be 10 minutes late", 'Thanks!'],
  },
  shared: {
    vi: ['Mình đang tới', 'Mọi người đọc tới trang nào rồi?'],
    en: ['On my way', 'Which page are you on?'],
  },
} as const

/**
 * Splits messages (oldest first) into runs by calendar day in `timeZone`, for the day
 * separators of a thread. `key` is YYYY-MM-DD.
 */
export function groupByDay<T extends { at: number }>(
  messages: readonly T[],
  dayKey: (at: number) => string,
): { key: string; at: number; messages: T[] }[] {
  const groups: { key: string; at: number; messages: T[] }[] = []
  for (const message of messages) {
    const key = dayKey(message.at)
    const last = groups.at(-1)
    if (last && last.key === key) last.messages.push(message)
    else groups.push({ key, at: message.at, messages: [message] })
  }
  return groups
}
