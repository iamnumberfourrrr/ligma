const vi = {
  'swap.title': 'Trao đổi sách',
  'swap.create': 'Đăng sách trao đổi',
} as const

const en: Record<keyof typeof vi, string> = {
  'swap.title': 'Book swap',
  'swap.create': 'List a book',
}

export default { vi, en }
