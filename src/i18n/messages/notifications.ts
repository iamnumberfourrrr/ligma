const vi = {
  'notif.title': 'Thông báo',
  'notif.signedOut': 'Đăng nhập để xem thông báo từ những sự kiện bạn tham gia hoặc tổ chức.',
  'notif.empty':
    'Chưa có thông báo. Khi có người đăng ký sự kiện của bạn, hoặc chỗ của bạn thay đổi, bạn sẽ thấy ở đây.',
  'notif.new': 'Mới:',
  'notif.justNow': 'Vừa xong',
  'notif.unread': '{n} thông báo chưa đọc',
  'notif.welcome': 'Chào mừng bạn đến Ligma. Tìm một buổi đọc sách gần bạn.',
  'notif.newRegistration': '{name} đã đăng ký “{event}”.',
  'notif.registrationCancelled': '{name} đã huỷ đăng ký “{event}”.',
  'notif.registrationConfirmed': '{name} đã xác nhận chỗ của bạn tại “{event}”.',
  'notif.registrationWaitlisted': '{name} đã chuyển bạn sang danh sách chờ của “{event}”.',
  'notif.slotReserved': '{name} đã giữ một chỗ cho bạn tại “{event}”.',
  'notif.eventUpdated': '{name} đã đổi thời gian hoặc địa điểm của “{event}”.',
  'notif.eventCancelled': '{name} đã huỷ “{event}”.',
  'notif.eventRemoved': 'Sự kiện “{event}” đã bị gỡ vì vi phạm quy định của Ligma.',
  'notif.eventReminder': '“{event}” sẽ diễn ra trong vòng một ngày tới.',
  'notif.groupNew': 'Mới',
  'notif.groupEarlier': 'Trước đó',
  'notif.readAll': 'Đánh dấu đã đọc',
} as const

const en: Record<keyof typeof vi, string> = {
  'notif.title': 'Notifications',
  'notif.signedOut': 'Sign in to see notifications from events you join or host.',
  'notif.empty':
    'No notifications yet. When someone registers for your event, or your place changes, it shows here.',
  'notif.new': 'New:',
  'notif.justNow': 'Just now',
  'notif.unread': '{n} unread notifications',
  'notif.welcome': 'Welcome to Ligma. Find a reading session near you.',
  'notif.newRegistration': '{name} registered for “{event}”.',
  'notif.registrationCancelled': '{name} cancelled their registration for “{event}”.',
  'notif.registrationConfirmed': '{name} confirmed your place at “{event}”.',
  'notif.registrationWaitlisted': '{name} moved you to the waitlist for “{event}”.',
  'notif.slotReserved': '{name} reserved a place for you at “{event}”.',
  'notif.eventUpdated': '{name} changed the time or place of “{event}”.',
  'notif.eventCancelled': '{name} cancelled “{event}”.',
  'notif.eventRemoved': '“{event}” was taken down for breaking Ligma’s rules.',
  'notif.eventReminder': '“{event}” starts within a day.',
  'notif.groupNew': 'New',
  'notif.groupEarlier': 'Earlier',
  'notif.readAll': 'Mark all read',
}

export default { vi, en }
