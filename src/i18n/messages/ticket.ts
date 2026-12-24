const vi = {
  'ticket.title': 'Vé của bạn',
  'ticket.notFound': 'Không tìm thấy vé này.',
  'ticket.show': 'Đưa mã này cho người tổ chức khi đến',
  'ticket.qrLabel': 'Mã QR của vé',
  'ticket.pendingNote': 'Vé sẽ có mã QR khi người tổ chức duyệt yêu cầu của bạn.',
  'ticket.waitNote': 'Bạn đang ở danh sách chờ. Vé sẽ có mã QR khi bạn được đưa lên.',
  'ticket.cancelledNote': 'Đăng ký này đã được hủy.',
  'ticket.payNow': 'Chuyển khoản cho người tổ chức',
  'ticket.receiptSent': 'Đã gửi biên lai. Người tổ chức sẽ đối soát.',
  'ticket.join': 'Vào buổi đọc online',
  'ticket.eventPage': 'Xem trang sự kiện',
  'ticket.cancelYes': 'Hủy đăng ký của tôi',
  'ticket.keep': 'Giữ chỗ',
  'ticket.private': 'Ai có liên kết này đều xem và hủy được vé. Đừng chia sẻ nó.',
} as const

const en: Record<keyof typeof vi, string> = {
  'ticket.title': 'Your ticket',
  'ticket.notFound': 'This ticket was not found.',
  'ticket.show': 'Show this at the door',
  'ticket.qrLabel': 'Ticket QR code',
  'ticket.pendingNote': 'The QR code appears once the host approves your request.',
  'ticket.waitNote': 'You are on the waitlist. The QR code appears when you move up.',
  'ticket.cancelledNote': 'This registration was cancelled.',
  'ticket.payNow': 'Pay the host by transfer',
  'ticket.receiptSent': 'Receipt sent. The host will check it.',
  'ticket.join': 'Join the online session',
  'ticket.eventPage': 'Open the event page',
  'ticket.cancelYes': 'Cancel my registration',
  'ticket.keep': 'Keep my spot',
  'ticket.private': 'Anyone with this link can see and cancel the ticket. Keep it to yourself.',
}

export default { vi, en }
