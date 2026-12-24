const vi = {
  'book.title': 'Sách',
  'book.notFound': 'Không tìm thấy cuốn sách này.',
} as const

const en: Record<keyof typeof vi, string> = {
  'book.title': 'Book',
  'book.notFound': 'This book was not found.',
}

export default { vi, en }
