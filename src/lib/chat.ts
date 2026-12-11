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
