import type { ThemeId } from '#/lib/catalog'
import { themeFor } from '#/lib/catalog'
import { mediaUrl } from '#/lib/media'

export type CoverSize = 'xs' | 'sm' | 'md' | 'lg' | 'hero'

/**
 * A cloth-bound cover with the title blocked on it: the thumbnail of every book and
 * session. xs 40x56 (no text), sm 64x90, md 96x136, lg fills its column, hero for the
 * top of a page. With `image` (a URL) the photo is shown in the same bound shape.
 */
export function Cover({
  title,
  theme,
  size = 'sm',
  sub,
  image,
  className = '',
}: {
  title: string
  theme: ThemeId
  size?: CoverSize
  /** Second line under the title: a book's author. */
  sub?: string | null
  image?: string | null
  className?: string
}) {
  return (
    <span className={`bk c-${theme} ${size} ${className}`} aria-hidden="true">
      {image ? (
        <img src={image} alt="" loading="lazy" decoding="async" />
      ) : (
        <span className="bf">
          <span className="bt">{title}</span>
          {sub ? <span className="ba">{sub}</span> : null}
        </span>
      )}
    </span>
  )
}

export function BookCover({
  book,
  size,
  className,
}: {
  book: { title: string; author?: string | null; theme: ThemeId; coverKey: string | null }
  size?: CoverSize
  className?: string
}) {
  return (
    <Cover
      title={book.title}
      theme={book.theme}
      sub={book.author}
      image={book.coverKey ? mediaUrl(book.coverKey) : null}
      size={size}
      className={className}
    />
  )
}

export function EventCover({
  event,
  size,
  className,
}: {
  event: { title: string; slug: string; theme?: ThemeId | null; coverImageKey?: string | null }
  size?: CoverSize
  className?: string
}) {
  return (
    <Cover
      title={event.title}
      theme={event.theme ?? themeFor(event.slug)}
      image={event.coverImageKey ? mediaUrl(event.coverImageKey) : null}
      size={size}
      className={className}
    />
  )
}
