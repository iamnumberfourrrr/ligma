import type { ChatHead as Head } from '#/server/chat'
import { Avatar } from './ui/avatar'
import { EventCover } from './ui/cover'
import { ClubTile } from './ui/rows'

/** What a chat wears in the list: the person's avatar, the event's cover or the club's tile. */
export function ChatHead({ head }: { head: Head }) {
  if (head.kind === 'person') return <Avatar name={head.name} hue={head.hue} image={head.image} />
  if (head.kind === 'event') return <EventCover event={head} size="xs" />
  return <ClubTile club={head} size="sm" />
}
