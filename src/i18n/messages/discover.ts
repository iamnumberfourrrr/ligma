const vi = {
  'discover.title': 'Khám phá',
  'discover.search': 'Tìm sự kiện',
  'discover.searchPlaceholder': 'Tên sự kiện, sách, địa điểm',
  'discover.clear': 'Xoá tìm kiếm',
  'discover.empty': 'Chưa có sự kiện sắp diễn ra.',
  'discover.noResults': 'Không tìm thấy sự kiện nào cho “{q}”.',
  'discover.noResultsHint': 'Thử một từ khác, hoặc xoá tìm kiếm để xem tất cả.',
  'discover.resultCount': '{n} sự kiện',
  'discover.sections': 'Mục khám phá',
  'discover.events': 'Sự kiện',
  'discover.clubs': 'Câu lạc bộ',
} as const

const en: Record<keyof typeof vi, string> = {
  'discover.title': 'Discover',
  'discover.search': 'Search events',
  'discover.searchPlaceholder': 'Event, book or place',
  'discover.clear': 'Clear search',
  'discover.empty': 'No upcoming events yet.',
  'discover.noResults': 'No events match “{q}”.',
  'discover.noResultsHint': 'Try another word, or clear the search to see everything.',
  'discover.resultCount': '{n} events',
  'discover.sections': 'Discovery sections',
  'discover.events': 'Events',
  'discover.clubs': 'Clubs',
}

export default { vi, en }
