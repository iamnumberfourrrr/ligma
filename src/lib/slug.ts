/** URL-safe slug from a title: "Sunset Swim @ Ocean Beach!" -> "sunset-swim-ocean-beach". */
export function slugify(input: string, maxLength = 60): string {
  return (
    input
      .normalize('NFKD')
      // "đ" has no decomposed form, so NFKD leaves it; without this "đọc" would lose its first letter.
      .replace(/[đĐ]/g, 'd')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, maxLength)
      .replace(/-+$/g, '')
  )
}
