/**
 * Prints SQL that seeds the demo: one host and one reading session every day,
 * 18:00 to 20:00 Vietnam time, for the next 30 days (HOME-04).
 *
 *   bun run db:seed:local
 *
 * Safe to run again: rows have fixed ids and existing ones are left alone.
 * Everything here is demonstration content, not real events.
 */
import { zonedTime } from '../src/lib/events'

const TZ = 'Asia/Ho_Chi_Minh'
const DAYS = 30
const HOST = { id: 'demo-host-thien', name: 'Thiện', email: 'thien@demo.ligma.invalid' }

const quote = (value: string) => `'${value.replace(/'/g, "''")}'`
const now = Date.now()
const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(now))

const lines: string[] = [
  `insert or ignore into user (id, name, email, email_verified, bio, created_at, updated_at) values (${quote(HOST.id)}, ${quote(HOST.name)}, ${quote(HOST.email)}, 1, ${quote('Người tổ chức mẫu cho bản demo.')}, ${now}, ${now});`,
]

for (let offset = 0; offset < DAYS; offset++) {
  const day = new Date(new Date(`${today}T00:00:00Z`).getTime() + offset * 86_400_000)
    .toISOString()
    .slice(0, 10)
  const starts = zonedTime(day, '18:00', TZ).getTime()
  const ends = zonedTime(day, '20:00', TZ).getTime()
  const values = [
    quote(`demo-doc-sach-${day}`),
    quote(HOST.id),
    quote(`doc-sach-cung-thien-${day}`),
    quote('Đọc sách cùng Thiện'),
    quote(
      'Hai tiếng đọc sách yên tĩnh cùng nhau. Mang theo cuốn bạn đang đọc; cuối buổi ai muốn thì chia sẻ vài dòng.\n\nĐây là sự kiện mẫu của bản demo: địa chỉ và thông tin chỉ để minh hoạ.',
    ),
    starts,
    ends,
    quote(TZ),
    quote('Quán cà phê mẫu'),
    quote('Địa chỉ minh hoạ, Quận 1, TP. Hồ Chí Minh'),
    30,
    now,
    now,
  ]
  lines.push(
    `insert or ignore into event (id, host_id, slug, title, description, starts_at, ends_at, timezone, location_name, location_address, capacity, created_at, updated_at) values (${values.join(', ')});`,
  )
}

console.log(lines.join('\n'))
