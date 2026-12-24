/**
 * Fixed reference data: genres, session formats, cover cloths, cities and badges, with
 * their Vietnamese and English names and the icon each wears (a name from
 * src/components/icons.tsx). Pure data, safe to import on the server and in the browser.
 */
import type { BADGE_IDS, FORMAT_IDS, GENRE_IDS, THEME_IDS } from '#/db/schema'
import type { Locale } from '#/i18n/messages'
import type { IconName } from './icon-names'

export type GenreId = (typeof GENRE_IDS)[number]
export type FormatId = (typeof FORMAT_IDS)[number]
export type ThemeId = (typeof THEME_IDS)[number]
export type BadgeId = (typeof BADGE_IDS)[number]

type Named = { vi: string; en: string }

export const GENRES: readonly ({ id: GenreId } & Named)[] = [
  { id: 'vn', vi: 'Văn học Việt', en: 'Vietnamese lit' },
  { id: 'world', vi: 'Văn học thế giới', en: 'World lit' },
  { id: 'sci', vi: 'Khoa học & lịch sử', en: 'Science & history' },
  { id: 'philo', vi: 'Tâm lý & triết học', en: 'Psychology & philosophy' },
  { id: 'biz', vi: 'Kinh doanh & kỹ năng', en: 'Business & skills' },
  { id: 'poetry', vi: 'Thơ', en: 'Poetry' },
  { id: 'kids', vi: 'Thiếu nhi', en: 'Children' },
  { id: 'eng', vi: 'Sách tiếng Anh', en: 'English books' },
]

export const FORMATS: readonly ({ id: FormatId; icon: IconName } & Named)[] = [
  { id: 'silent', vi: 'Đọc im lặng', en: 'Silent reading', icon: 'book' },
  { id: 'discuss', vi: 'Thảo luận sách', en: 'Book discussion', icon: 'messages' },
  { id: 'aloud', vi: 'Đọc to cùng nhau', en: 'Read-aloud', icon: 'microphone-2' },
  { id: 'author', vi: 'Gặp tác giả', en: 'Author talk', icon: 'feather' },
  { id: 'launch', vi: 'Ra mắt & ký tặng', en: 'Launch & signing', icon: 'confetti' },
  { id: 'swap', vi: 'Chợ đổi sách', en: 'Book swap', icon: 'arrows-exchange' },
  { id: 'write', vi: 'Viết cùng nhau', en: 'Write-in', icon: 'writing' },
  { id: 'kids', vi: 'Kể chuyện cho trẻ', en: 'Kids storytime', icon: 'mood-kid' },
  { id: 'eng', vi: 'Book club tiếng Anh', en: 'English book club', icon: 'language' },
  { id: 'slow', vi: 'Đọc chậm theo chương', en: 'Slow-read series', icon: 'bookmarks' },
]

/** The 12 cover cloths. The CSS class for one is `c-${id}`. */
export const THEMES: readonly ({ id: ThemeId } & Named)[] = [
  { id: 'oxblood', vi: 'Đỏ rượu vang', en: 'Oxblood' },
  { id: 'teal', vi: 'Xanh mòng két', en: 'Teal' },
  { id: 'mustard', vi: 'Mù tạt', en: 'Mustard' },
  { id: 'ink', vi: 'Mực', en: 'Ink' },
  { id: 'olive', vi: 'Ô liu', en: 'Olive' },
  { id: 'gilt', vi: 'Nhũ vàng', en: 'Gilt' },
  { id: 'forest', vi: 'Rừng', en: 'Forest' },
  { id: 'plum', vi: 'Mận', en: 'Plum' },
  { id: 'slate', vi: 'Đá phiến', en: 'Slate' },
  { id: 'rust', vi: 'Gỉ sắt', en: 'Rust' },
  { id: 'charcoal', vi: 'Than', en: 'Charcoal' },
  { id: 'paper', vi: 'Giấy', en: 'Paper' },
]

export const CITIES = ['TP.HCM', 'Hà Nội', 'Đà Nẵng'] as const
export type City = (typeof CITIES)[number]
/** The value of `city` on an online event or club. */
export const ONLINE = 'Online'

export const BADGES: readonly ({ id: BadgeId; icon: IconName } & Named)[] = [
  { id: 'first', icon: 'book', vi: 'Cuốn sách đầu tiên', en: 'First book' },
  { id: 'streak7', icon: 'flame', vi: 'Chuỗi 7 ngày', en: '7-day streak' },
  { id: 'host', icon: 'microphone-2', vi: 'Người dẫn buổi', en: 'Host' },
  { id: 'pages1000', icon: 'books', vi: 'Mọt sách 1.000 trang', en: '1,000 pages' },
  { id: 'lender', icon: 'arrows-exchange', vi: 'Người cho mượn', en: 'Lender' },
  { id: 'streak30', icon: 'flame', vi: 'Chuỗi 30 ngày', en: '30-day streak' },
  { id: 'books50', icon: 'trophy', vi: '50 cuốn', en: '50 books' },
  { id: 'genres5', icon: 'chart-pie', vi: 'Đọc 5 thể loại', en: '5 genres' },
  { id: 'quote10', icon: 'quote', vi: '10 trích dẫn', en: '10 quotes' },
]

/** Icon and tone of a notification row, by type. Unknown types wear a plain bell. */
export const NOTIFICATION_LOOK: Record<
  string,
  { icon: IconName; tone: 'ok' | 'warn' | 'hot' | 'pri' | 'gilt' | '' }
> = {
  pay: { icon: 'receipt', tone: 'warn' },
  reg: { icon: 'user-plus', tone: 'ok' },
  approve: { icon: 'user-check', tone: 'pri' },
  club: { icon: 'calendar-event', tone: 'pri' },
  remind: { icon: 'alarm', tone: 'warn' },
  review: { icon: 'star', tone: 'warn' },
  badge: { icon: 'award', tone: 'gilt' },
  swap: { icon: 'arrows-exchange', tone: 'gilt' },
  reply: { icon: 'messages', tone: 'pri' },
  poll: { icon: 'checkbox', tone: 'pri' },
  wait: { icon: 'list', tone: 'hot' },
  ok: { icon: 'circle-check', tone: 'ok' },
  ch: { icon: 'trophy', tone: 'gilt' },
  welcome: { icon: 'confetti', tone: 'gilt' },
  new_registration: { icon: 'user-plus', tone: 'ok' },
  registration_cancelled: { icon: 'user-plus', tone: '' },
  registration_confirmed: { icon: 'circle-check', tone: 'ok' },
  registration_waitlisted: { icon: 'list', tone: 'hot' },
  slot_reserved: { icon: 'ticket', tone: 'ok' },
  event_updated: { icon: 'calendar-event', tone: 'warn' },
  event_cancelled: { icon: 'calendar-off', tone: 'hot' },
  event_removed: { icon: 'calendar-off', tone: 'hot' },
  event_reminder: { icon: 'alarm', tone: 'warn' },
}

/** Icon of a swap kind and of a challenge kind. */
export const SWAP_KIND_LOOK = {
  lend: { icon: 'book', tone: 'gilt' },
  swap: { icon: 'arrows-exchange', tone: 'pri' },
  give: { icon: 'gift', tone: 'ok' },
} as const satisfies Record<string, { icon: IconName; tone: string }>
export const CHALLENGE_ICON = {
  books: 'trophy',
  streak: 'flame',
  finish: 'bookmark',
} as const satisfies Record<string, IconName>

/** Prompts handed to discussion groups (Manage > Groups). Content, so Vietnamese only. */
export const GROUP_PROMPTS = [
  'Đoạn nào khiến bạn dừng lại lâu nhất?',
  'Nhân vật nào bạn thấy giống mình nhất, vì sao?',
  'Nếu đổi tên cuốn sách, bạn sẽ đặt là gì?',
  'Câu nào bạn muốn chép vào sổ?',
  'Bạn có đồng ý với lựa chọn của nhân vật chính không?',
  'Cuốn này khác gì so với kỳ vọng ban đầu của bạn?',
  'Bạn sẽ giới thiệu cuốn này cho ai?',
] as const

const byId = <T extends { id: string }>(list: readonly T[], id: string | null | undefined) =>
  list.find((item) => item.id === id)

export const genreName = (id: string | null | undefined, locale: Locale): string =>
  byId(GENRES, id)?.[locale] ?? ''
export const formatName = (id: string | null | undefined, locale: Locale): string =>
  byId(FORMATS, id)?.[locale] ?? ''
export const formatIcon = (id: string | null | undefined): IconName =>
  byId(FORMATS, id)?.icon ?? 'book'
export const themeName = (id: string | null | undefined, locale: Locale): string =>
  byId(THEMES, id)?.[locale] ?? ''
export const badgeName = (id: string | null | undefined, locale: Locale): string =>
  byId(BADGES, id)?.[locale] ?? ''

/** A stable cloth for something that has none chosen (an old event, a club without a theme). */
export function themeFor(key: string): ThemeId {
  let hash = 0
  for (const char of key) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  return THEMES[hash % THEMES.length]?.id ?? 'oxblood'
}

/** A stable avatar colour (0-359) from a name, for people without a stored hue. */
export function hueFor(name: string): number {
  let hash = 2166136261
  for (const char of name) {
    hash ^= char.codePointAt(0) ?? 0
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) % 360
}

/** "MA" for "Minh Anh", "TH" for "Thiện": the last two words' initials, or two letters. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  const text =
    words.length > 1
      ? (words.at(-2)?.charAt(0) ?? '') + (words.at(-1)?.charAt(0) ?? '')
      : (words[0]?.slice(0, 2) ?? '')
  return text.toUpperCase()
}

/** "KK" for "Kim Kê Hội": the first two words' initials, as on a club tile. */
export function clubInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0))
    .slice(0, 2)
    .join('')
}
