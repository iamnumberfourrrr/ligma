const vi = {
  'ticket.title': 'Vé của bạn',
  'ticket.notFound': 'Không tìm thấy vé này.',
} as const

const en: Record<keyof typeof vi, string> = {
  'ticket.title': 'Your ticket',
  'ticket.notFound': 'This ticket was not found.',
}

export default { vi, en }
