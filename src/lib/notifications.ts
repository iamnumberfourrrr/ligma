/** Pure rules of the notifications screen: where a row leads and how rows are grouped. */

type Linked = {
  type: string
  link: string | null
  event: { slug: string } | null
}

/** Notifications a host receives open the guest list; the rest open the event. */
const FOR_HOST: ReadonlySet<string> = new Set(['new_registration', 'registration_cancelled'])

/**
 * Where a notification leads: its own in-app link (the newer, free-text kind), or the
 * event it is about (the older, typed kind). Null when there is nowhere to go; links
 * that leave the app are never followed.
 */
export function notificationLink(item: Linked): string | null {
  if (item.link?.startsWith('/') && !item.link.startsWith('//')) return item.link
  if (item.event && item.type !== 'event_removed') {
    return FOR_HOST.has(item.type)
      ? `/e/${item.event.slug}/manage?tab=guests`
      : `/e/${item.event.slug}`
  }
  return null
}

/** Unread rows under "New", read ones under "Earlier"; the order within each is kept. */
export function splitNotifications<T extends { read: boolean }>(
  items: readonly T[],
): { fresh: T[]; earlier: T[] } {
  return { fresh: items.filter((item) => !item.read), earlier: items.filter((item) => item.read) }
}
