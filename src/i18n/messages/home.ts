const vi = {
  'home.title': 'Trang chủ',
  'home.mine': 'Sự kiện của bạn',
  'home.registered': 'Đã đăng ký',
  'home.hosting': 'Bạn tổ chức',
  'home.upcoming': 'Sắp diễn ra',
  'home.signedOutHint': 'Đăng nhập để xem những buổi bạn đã đăng ký.',
} as const

const en: Record<keyof typeof vi, string> = {
  'home.title': 'Home',
  'home.mine': 'Your events',
  'home.registered': 'Registered',
  'home.hosting': 'Hosting',
  'home.upcoming': 'Coming up',
  'home.signedOutHint': 'Sign in to see the sessions you registered for.',
}

export default { vi, en }
