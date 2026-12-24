const vi = {
  'challenge.title': 'Thử thách',
  'challenge.notFound': 'Không tìm thấy thử thách này.',
  'challenge.create': 'Tạo thử thách',
} as const

const en: Record<keyof typeof vi, string> = {
  'challenge.title': 'Challenge',
  'challenge.notFound': 'This challenge was not found.',
  'challenge.create': 'New challenge',
}

export default { vi, en }
