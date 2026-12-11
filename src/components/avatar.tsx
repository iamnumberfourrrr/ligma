/** A person's picture, or their initial on a quiet ground when they have none. */
export function Avatar({
  name,
  image,
  className = 'size-12 text-xl',
}: {
  name: string
  image: string | null
  className?: string
}) {
  if (image) {
    return (
      <img
        src={image}
        alt=""
        loading="lazy"
        decoding="async"
        className={`shrink-0 rounded-full bg-sunken object-cover ${className}`}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full bg-sunken font-serif font-bold ${className}`}
    >
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  )
}
