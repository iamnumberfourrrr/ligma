import type { CSSProperties } from 'react'
import { hueFor, initials } from '#/lib/catalog'

/** A person: their photo, or their initials on a colour of their own. Sizes 30/40/52/76px. */
export function Avatar({
  name,
  hue,
  image,
  size,
  className = '',
}: {
  name: string
  /** 0-359; derived from the name when absent. */
  hue?: number | null
  image?: string | null
  size?: 'sm' | 'lg' | 'xl'
  className?: string
}) {
  return (
    <span
      className={`av ${size ?? ''} ${className}`}
      style={{ '--h': hue ?? hueFor(name) } as CSSProperties}
      title={name}
    >
      {image ? <img src={image} alt="" loading="lazy" decoding="async" /> : initials(name)}
    </span>
  )
}

/** Overlapping avatars: the first `max` people of a list. */
export function AvatarStack({
  people,
  max = 7,
}: {
  people: { id: string; name: string; hue?: number | null; image?: string | null }[]
  max?: number
}) {
  return (
    <span className="avs">
      {people.slice(0, max).map((person) => (
        <Avatar key={person.id} name={person.name} hue={person.hue} image={person.image} />
      ))}
    </span>
  )
}
