/**
 * Prints SQL that seeds the demo world: 28 readers, 7 clubs, 18 events placed around
 * today, shelves, threads, quotes, swaps, challenges, chats and notifications.
 *
 *   bun run db:seed:local
 *
 * The demo account is Minh Anh <minhanh@example.com>. Sign in with that address; the
 * code is printed in the server log when no mail key is set.
 *
 * Safe to run again: rows have fixed ids and existing ones are left alone, and every
 * date that is relative to today (event times, challenge windows, the reading streak)
 * is moved to match the day the script runs. Everything here is demonstration
 * content, not real people or events. The 17 books come from a migration, not from here.
 */
import type { BADGE_IDS, FORMAT_IDS, GENRE_IDS, THEME_IDS } from '../src/db/schema'
import { zonedTime } from '../src/lib/events'
import { slugify } from '../src/lib/slug'

type Theme = (typeof THEME_IDS)[number]
type Format = (typeof FORMAT_IDS)[number]
type Genre = (typeof GENRE_IDS)[number]
type Badge = (typeof BADGE_IDS)[number]
type Value = string | number | null | boolean | object

const TZ = 'Asia/Ho_Chi_Minh'
const DAY = 86_400_000
const HOUR = 3_600_000
const MIN = 60_000
const now = Date.now()
const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(now))

/** The calendar day `offset` days from today, as YYYY-MM-DD. */
const dayKey = (offset: number) =>
  new Date(new Date(`${today}T00:00:00Z`).getTime() + offset * DAY).toISOString().slice(0, 10)
/** A Vietnam wall-clock time `offset` days from today, in epoch milliseconds. */
const at = (offset: number, time: string) => zonedTime(dayKey(offset), time, TZ).getTime()

/** Small seeded generator, so the same world comes out on every run. */
function rng(seed: number) {
  let a = seed
  return () => {
    a += 0x6d2b79f5
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const R = rng(11)

const lines: string[] = []
const sqlValue = (value: Value): string => {
  if (value === null) return 'null'
  if (typeof value === 'number') return String(value)
  if (typeof value === 'boolean') return value ? '1' : '0'
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return `'${text.replace(/'/g, "''")}'`
}
function insert(table: string, row: Record<string, Value>, mode = 'ignore') {
  const columns = Object.keys(row)
  lines.push(
    `insert or ${mode} into ${table} (${columns.join(', ')}) values (${columns.map((c) => sqlValue(row[c])).join(', ')});`,
  )
}
function update(table: string, id: string, row: Record<string, Value>) {
  const sets = Object.entries(row).map(([column, value]) => `${column} = ${sqlValue(value)}`)
  lines.push(`update ${table} set ${sets.join(', ')} where id = ${sqlValue(id)};`)
}

/* ---------- people ---------- */

const PEOPLE: [string, number, string][] = [
  ['Minh Anh', 220, 'TP.HCM'],
  ['Lan Phạm', 340, 'TP.HCM'],
  ['Huy Trần', 20, 'TP.HCM'],
  ['Thảo Nguyễn', 160, 'TP.HCM'],
  ['Quốc Bảo', 260, 'TP.HCM'],
  ['Ngọc Hân', 300, 'TP.HCM'],
  ['Tuấn Lê', 40, 'Hà Nội'],
  ['Mai Đỗ', 190, 'TP.HCM'],
  ['Khoa Vũ', 100, 'TP.HCM'],
  ['Vy Hoàng', 320, 'TP.HCM'],
  ['Đức Anh', 210, 'Hà Nội'],
  ['Trang Bùi', 0, 'Hà Nội'],
  ['Phúc Lâm', 130, 'TP.HCM'],
  ['Hà My', 280, 'TP.HCM'],
  ['Long Đặng', 60, 'Hà Nội'],
  ['Thiện', 30, 'TP.HCM'],
  ['Kim Ngân', 350, 'Đà Nẵng'],
  ['Sơn Hà', 180, 'Đà Nẵng'],
  ['Linh Chi', 310, 'TP.HCM'],
  ['Nam Phong', 230, 'TP.HCM'],
  ['Bảo Ngọc', 10, 'TP.HCM'],
  ['Gia Huy', 150, 'TP.HCM'],
  ['An Nhiên', 270, 'Hà Nội'],
  ['Tiến Dũng', 80, 'TP.HCM'],
  ['Quỳnh Như', 330, 'TP.HCM'],
  ['Hoàng Long', 200, 'Đà Nẵng'],
  ['Thu Hà', 290, 'Hà Nội'],
  ['Đăng Khoa', 120, 'TP.HCM'],
]
/** `u(3)` is the row id of person 3. Person 0 is the demo account. */
const u = (index: number) => `demo-u${index}`
const ME = u(0)
const OTHERS = PEOPLE.map((_, index) => u(index)).slice(1)
/** `count` different people other than the demo account and anyone in `not`. */
function pick(count: number, not: string[] = []) {
  const pool = OTHERS.filter((id) => !not.includes(id))
  const out: string[] = []
  while (out.length < count && pool.length) {
    out.push(pool.splice(Math.floor(R() * pool.length), 1)[0])
  }
  return out
}

/** Sample bank details, so paid sessions can show a transfer QR. Not real accounts. */
const BANK: Record<number, [string, string, string, string]> = {
  0: ['970436', 'Vietcombank', '0123456789', 'NGUYEN MINH ANH'],
  6: ['970407', 'Techcombank', '1903000000011', 'LE TUAN'],
  13: ['970422', 'MB Bank', '0900000000013', 'HA MY'],
  18: ['970418', 'BIDV', '3100000000018', 'LINH CHI'],
}

PEOPLE.forEach(([name, hue, city], index) => {
  const me = index === 0
  const bank = BANK[index]
  insert('user', {
    id: u(index),
    name,
    email: me ? 'minhanh@example.com' : `reader${index}@demo.ligma.invalid`,
    email_verified: true,
    gender: me ? 'female' : null,
    date_of_birth: me ? '1996-04-12' : null,
    bio: me ? 'Đọc chậm, ghi chú nhiều. Đang ở Macondo.' : 'Bạn đọc mẫu của bản demo.',
    city,
    avatar_hue: hue,
    yearly_goal: me ? 24 : 12,
    reader_points: me ? 1280 : 500 + ((index * 137) % 1100),
    streak: me ? 12 : (index * 3) % 19,
    last_log_day: dayKey(-1),
    plan: 'free',
    org_plan: 'free',
    email_notifications: true,
    notify_push: true,
    notify_sms: false,
    notify_zalo: me,
    bank_bin: bank?.[0] ?? null,
    bank_name: bank?.[1] ?? null,
    bank_account_number: bank?.[2] ?? null,
    bank_account_name: bank?.[3] ?? null,
    created_at: now - (200 - index) * DAY,
    updated_at: now,
  })
  // The streak ends yesterday whenever the seed runs.
  update('user', u(index), { last_log_day: dayKey(-1) })
})

/* ---------- clubs ---------- */

type Club = {
  n: number
  name: string
  genre: Genre
  city: string
  theme: Theme
  description: string
  admins: number[]
  response: number
  onTime: number
  schedule: string
  venue: string
  rules: string
  book: string
  tier?: [number, string[]]
  pending?: number[]
  poll?: { question: string; options: [string, number][] }
}
const CLUBS: Club[] = [
  {
    n: 1,
    name: 'Kim Kê Hội',
    genre: 'world',
    city: 'TP.HCM',
    theme: 'oxblood',
    description:
      'Hội đọc sách chia sẻ lối sống phê pha. Mỗi tháng một cuốn, hai buổi thảo luận, không ai bị chấm điểm.',
    admins: [0, 2],
    response: 30,
    onTime: 98,
    schedule: 'Thứ Bảy tuần 2 và 4, 19:30',
    venue: 'Nhà sách Cũ Mới, Quận 3',
    rules: 'Đọc trước phần được hẹn. Muốn nói về đoạn sau thì báo spoiler.',
    book: 'b5',
    tier: [100_000, ['Giữ chỗ trước 24 giờ', 'Mượn sách từ tủ sách CLB', 'Giảm 20% đồ uống']],
    pending: [21, 22],
    poll: {
      question: 'Tháng 1 đọc gì?',
      options: [
        ['b6', 11],
        ['b16', 8],
        ['b2', 6],
      ],
    },
  },
  {
    n: 2,
    name: 'Hội Đọc Chậm',
    genre: 'vn',
    city: 'TP.HCM',
    theme: 'paper',
    description:
      'Đọc chậm từng phần, mỗi buổi một chặng. Hợp với người bận rộn muốn đọc hết những cuốn dày.',
    admins: [13],
    response: 45,
    onTime: 97,
    schedule: 'Thứ Tư 19:00',
    venue: 'Quán cà phê Gác Nhỏ, Quận 3',
    rules: 'Mỗi buổi chỉ bàn trong phạm vi trang đã hẹn.',
    book: 'b3',
    poll: {
      question: 'Chặng tiếp theo?',
      options: [
        ['b17', 14],
        ['b2', 10],
      ],
    },
  },
  {
    n: 3,
    name: 'Mọt Sách Sài Gòn',
    genre: 'vn',
    city: 'TP.HCM',
    theme: 'mustard',
    description: 'Đọc im lặng, chợ đổi sách và tủ sách cho mượn chung của cả hội.',
    admins: [8],
    response: 60,
    onTime: 95,
    schedule: 'Thứ Bảy 9:00',
    venue: 'Công viên Tao Đàn, Quận 3',
    rules: 'Sách mượn trả trong 3 tuần.',
    book: 'b4',
    tier: [50_000, ['Mượn sách tủ chung không giới hạn']],
  },
  {
    n: 4,
    name: 'Hội Thơ Hồ Gươm',
    genre: 'poetry',
    city: 'Hà Nội',
    theme: 'teal',
    description: 'Đọc to thơ và truyện thơ, chậm rãi, có trà.',
    admins: [6],
    response: 90,
    onTime: 96,
    schedule: 'Chủ Nhật 7:00 và tối thứ Năm',
    venue: 'Hoàn Kiếm, Hà Nội',
    rules: 'Ai cũng được đọc, không cần hay.',
    book: 'b1',
  },
  {
    n: 5,
    name: 'English Book Club Saigon',
    genre: 'eng',
    city: 'TP.HCM',
    theme: 'charcoal',
    description: 'Read in English, talk in English. Mọi trình độ tiếng Anh đều chào đón.',
    admins: [18],
    response: 120,
    onTime: 94,
    schedule: 'Thứ Ba 19:00',
    venue: 'Quán Mây, Quận 3',
    rules: 'English only during discussion.',
    book: 'b12',
  },
  {
    n: 6,
    name: 'Đà Nẵng Đọc',
    genre: 'kids',
    city: 'Đà Nẵng',
    theme: 'olive',
    description: 'Giờ kể chuyện cho trẻ và buổi đọc cho cả nhà bên sông Hàn.',
    admins: [17],
    response: 60,
    onTime: 97,
    schedule: 'Chủ Nhật 9:00',
    venue: 'Hải Châu, Đà Nẵng',
    rules: 'Trẻ dưới 8 tuổi đi cùng phụ huynh.',
    book: 'b14',
  },
  {
    n: 7,
    name: 'Builders Đọc Sách',
    genre: 'sci',
    city: 'Online',
    theme: 'ink',
    description: 'Người làm sản phẩm đọc sách phi hư cấu cùng nhau, online mỗi tối thứ Hai.',
    admins: [9],
    response: 75,
    onTime: 96,
    schedule: 'Thứ Hai 20:00, Google Meet',
    venue: 'Online',
    rules: 'Bật camera nếu được.',
    book: 'b9',
    tier: [99_000, ['Bản ghi các buổi đọc', 'Kênh hỏi đáp riêng']],
  },
]
const c = (n: number) => `demo-c${n}`
const clubSlug: Record<number, string> = {}
/** The demo account follows these clubs and belongs to these (it manages club 1). */
const MY_FOLLOWS = [2, 3, 7]
const MY_CLUBS = [1, 3]

for (const club of CLUBS) {
  const id = c(club.n)
  clubSlug[club.n] = slugify(club.name)
  const created = now - (120 - club.n) * DAY
  insert('club', {
    id,
    owner_id: u(club.admins[0]),
    slug: clubSlug[club.n],
    name: club.name,
    description: club.description,
    genre: club.genre,
    city: club.city,
    theme: club.theme,
    schedule: club.schedule,
    venue: club.venue,
    rules: club.rules,
    current_book_id: club.book,
    join_approval: Boolean(club.pending?.length),
    response_minutes: club.response,
    on_time_percent: club.onTime,
    created_at: created,
    updated_at: created,
  })
  insert('club_tier', {
    id: `${id}-free`,
    club_id: id,
    name: 'Bạn đọc',
    price_vnd: 0,
    perks: ['Xem lịch CLB', 'Đăng ký buổi đọc', 'Nhóm chat chung'],
    position: 0,
  })
  if (club.tier) {
    insert('club_tier', {
      id: `${id}-plus`,
      club_id: id,
      name: 'Hội viên tháng',
      price_vnd: club.tier[0],
      perks: club.tier[1],
      position: 1,
    })
  }
  const admins = club.admins.map(u)
  const members = pick(12, [...admins, ...(club.pending ?? []).map(u)])
  if (MY_CLUBS.includes(club.n) && !admins.includes(ME)) members.push(ME)
  const member = (userId: string, role: string, status: string, index: number) =>
    insert('club_member', {
      id: `${id}-m-${userId}`,
      club_id: id,
      user_id: userId,
      role,
      status,
      // Every fourth member pays for the monthly tier where the club has one.
      tier_id: club.tier && status === 'active' && index % 4 === 1 ? `${id}-plus` : `${id}-free`,
      created_at: created + index * DAY,
    })
  admins.forEach((userId, index) => {
    member(userId, 'manager', 'active', index)
  })
  members.forEach((userId, index) => {
    member(userId, 'member', 'active', index + 2)
  })
  for (const index of club.pending ?? []) member(u(index), 'member', 'pending', 20)

  const followers = pick(8)
  if (MY_FOLLOWS.includes(club.n)) followers.push(ME)
  for (const userId of followers) {
    insert('club_follow', { id: `${id}-f-${userId}`, club_id: id, user_id: userId })
  }

  if (club.poll) {
    const pollId = `${id}-poll`
    insert('poll', {
      id: pollId,
      club_id: id,
      question: club.poll.question,
      open: true,
      created_at: now - 2 * DAY,
    })
    // One vote a person: the voters are dealt out across the options.
    const voters = pick(OTHERS.length)
    club.poll.options.forEach(([bookId, votes], position) => {
      const optionId = `${pollId}-o${position}`
      insert('poll_option', { id: optionId, poll_id: pollId, book_id: bookId, position })
      for (const userId of voters.splice(0, votes)) {
        insert('poll_vote', {
          id: `${pollId}-v-${userId}`,
          poll_id: pollId,
          option_id: optionId,
          user_id: userId,
        })
      }
    })
  }
}

const POSTS: [string, number, number, string, Theme, number, number][] = [
  [
    'm1',
    1,
    2,
    'Buổi thứ Bảy vừa rồi cãi nhau vui về Melquíades tới tận 22:00. Hẹn chặng sau!',
    'gilt',
    18,
    2,
  ],
  [
    'm2',
    1,
    1,
    'Mẹo của mình: vẽ cây gia phả nhà Buendía ra một tờ giấy và kẹp làm bookmark.',
    'paper',
    26,
    5,
  ],
  ['m3', 3, 8, 'Tủ sách chung vừa có thêm 40 cuốn sau chợ đổi sách tháng trước.', 'mustard', 27, 1],
  [
    'm4',
    2,
    13,
    'Chặng 2 của Nỗi buồn chiến tranh: trang 81–160. Ai đọc chậm cứ thong thả.',
    'olive',
    12,
    3,
  ],
]
for (const [key, club, author, body, theme, likes, daysAgo] of POSTS) {
  const id = `demo-${key}`
  insert('club_post', {
    id,
    club_id: c(club),
    author_id: u(author),
    body,
    theme,
    created_at: now - daysAgo * DAY,
  })
  for (const userId of pick(likes)) {
    insert('club_post_like', { id: `${id}-l-${userId}`, post_id: id, user_id: userId })
  }
}

/* ---------- events ---------- */

type Ticket = [name: string, priceVnd: number, groupSize?: number]
type Session = {
  n: number
  title: string
  club?: number
  host: number
  format: Format
  day: number
  from: string
  to: string
  city: string
  venue: string
  address: string
  capacity: number
  theme: Theme
  description: string
  /** How many confirmed guests to fill in. */
  going: number
  book?: string
  range?: [number, number]
  online?: 'meet' | 'zoom'
  approval?: boolean
  tickets?: Ticket[]
  codes?: [string, number][]
  cost?: [string, number][]
  bring?: string
}
const QUIET =
  'Hai tiếng đọc sách yên tĩnh cùng nhau. Mang theo cuốn bạn đang đọc; cuối buổi ai muốn thì chia sẻ vài dòng.'
const EVENTS: Session[] = [
  {
    n: 1,
    title: 'Đọc sách cùng Thiện',
    host: 15,
    format: 'silent',
    day: 1,
    from: '18:00',
    to: '20:00',
    city: 'TP.HCM',
    venue: 'Quán cà phê Gác Nhỏ',
    address: '102 Võ Văn Tần, Quận 3',
    capacity: 30,
    theme: 'ink',
    description: QUIET,
    going: 14,
  },
  {
    n: 2,
    title: 'Thảo luận "Trăm năm cô đơn": trang 1–240',
    club: 1,
    host: 0,
    format: 'discuss',
    book: 'b5',
    range: [1, 240],
    day: 3,
    from: '19:30',
    to: '21:30',
    city: 'TP.HCM',
    venue: 'Nhà sách Cũ Mới',
    address: '15 Trần Quốc Thảo, Quận 3',
    capacity: 16,
    tickets: [['Chỗ ngồi kèm đồ uống', 40_000]],
    codes: [['KIMKE10', 10]],
    cost: [
      ['Một đồ uống', 30_000],
      ['Phí không gian', 10_000],
    ],
    theme: 'gilt',
    description:
      'Chặng một của tháng: từ ngày lập làng Macondo tới hết chương 9. Mỗi người mang một đoạn mình thích nhất và một câu hỏi. Ai chưa đọc tới trang 240 vẫn có thể đến nghe, nhưng sẽ có spoiler.',
    going: 11,
  },
  {
    n: 3,
    title: 'Gặp tác giả: viết tiểu thuyết đầu tay',
    club: 2,
    host: 4,
    format: 'author',
    approval: true,
    day: 4,
    from: '15:00',
    to: '17:00',
    city: 'TP.HCM',
    venue: 'Đường Sách',
    address: 'Đường Nguyễn Văn Bình, Quận 1',
    capacity: 60,
    theme: 'plum',
    bring: 'Câu hỏi cho tác giả',
    description:
      'Trò chuyện với một nhà văn trẻ về hành trình viết và xuất bản cuốn đầu tiên (khách mời là nhân vật mẫu của bản demo). Ban tổ chức duyệt đăng ký để giữ không khí thân mật.',
    going: 20,
  },
  {
    n: 4,
    title: 'Chợ đổi sách cuối tuần',
    club: 3,
    host: 8,
    format: 'swap',
    day: 3,
    from: '09:00',
    to: '12:00',
    city: 'TP.HCM',
    venue: 'Công viên Tao Đàn',
    address: 'Đường Trương Định, Quận 3',
    capacity: 80,
    theme: 'mustard',
    bring: 'Sách muốn đổi, túi vải',
    description:
      'Mang sách bạn đã đọc xong, đổi lấy cuốn mới. Sách đăng trước trên mục Trao đổi sẽ được giữ cho người hẹn nhận.',
    going: 26,
  },
  {
    n: 5,
    title: 'Đọc to Truyện Kiều: đoạn lầu Ngưng Bích',
    club: 4,
    host: 6,
    format: 'aloud',
    book: 'b1',
    range: [60, 90],
    day: 2,
    from: '19:00',
    to: '20:30',
    city: 'Hà Nội',
    venue: 'Quán trà Phố Cổ',
    address: '8 Hàng Bè, Hoàn Kiếm',
    capacity: 25,
    theme: 'oxblood',
    bring: 'Bản Truyện Kiều bất kỳ',
    description: 'Mỗi người đọc to một đoạn, sau đó cùng bàn về cách Nguyễn Du tả cảnh để tả tình.',
    going: 13,
  },
  {
    n: 6,
    title: 'Đọc chậm Sapiens online, phần 1',
    club: 7,
    host: 9,
    format: 'slow',
    book: 'b9',
    range: [1, 120],
    online: 'meet',
    day: 5,
    from: '20:00',
    to: '21:30',
    city: 'Online',
    venue: 'Google Meet',
    address: 'Link gửi sau khi đăng ký',
    capacity: 100,
    theme: 'ink',
    description: 'Phần 1: Cách mạng nhận thức. 20 phút tóm tắt, 60 phút thảo luận theo nhóm nhỏ.',
    going: 22,
  },
  {
    n: 7,
    title: 'English book club: Atomic Habits',
    club: 5,
    host: 18,
    format: 'eng',
    book: 'b12',
    range: [1, 320],
    day: 6,
    from: '19:00',
    to: '21:00',
    city: 'TP.HCM',
    venue: 'Quán Mây',
    address: '9 Phạm Ngọc Thạch, Quận 3',
    capacity: 12,
    tickets: [['Seat + drink', 60_000]],
    cost: [
      ['Một đồ uống', 45_000],
      ['Phí phòng', 15_000],
    ],
    theme: 'charcoal',
    description: 'Whole-book discussion in English. Bring one habit you tried from the book.',
    going: 7,
  },
  {
    n: 8,
    title: 'Write-in tối thứ Sáu',
    host: 0,
    format: 'write',
    day: 2,
    from: '19:00',
    to: '21:30',
    city: 'TP.HCM',
    venue: 'Xưởng Viết',
    address: '27 Kỳ Đồng, Quận 3',
    capacity: 20,
    approval: true,
    tickets: [['Chỗ ngồi kèm trà', 50_000]],
    cost: [
      ['Phí không gian', 30_000],
      ['Trà và bánh', 20_000],
    ],
    theme: 'rust',
    bring: 'Laptop hoặc sổ tay',
    description:
      'Hai hiệp viết 45 phút, nghỉ 15 phút ở giữa. Không đọc bài của nhau trừ khi bạn muốn.',
    going: 9,
  },
  {
    n: 9,
    title: 'Giờ kể chuyện: Dế Mèn phiêu lưu ký',
    club: 6,
    host: 17,
    format: 'kids',
    book: 'b14',
    day: 4,
    from: '09:00',
    to: '10:30',
    city: 'Đà Nẵng',
    venue: 'Góc đọc Bạch Đằng',
    address: 'Đường Bạch Đằng, Hải Châu',
    capacity: 30,
    theme: 'olive',
    bring: 'Gối ngồi cho bé',
    description: 'Kể chuyện, vẽ tranh nhân vật và đọc cùng con. Dành cho trẻ 5–10 tuổi.',
    going: 17,
  },
  {
    n: 10,
    title: 'Thảo luận "Rừng Na Uy" toàn tập',
    club: 2,
    host: 13,
    format: 'discuss',
    book: 'b6',
    range: [1, 480],
    day: 7,
    from: '19:00',
    to: '21:00',
    city: 'TP.HCM',
    venue: 'Quán cà phê Gác Nhỏ',
    address: '102 Võ Văn Tần, Quận 3',
    capacity: 12,
    tickets: [['Chỗ ngồi kèm đồ uống', 50_000]],
    cost: [
      ['Một đồ uống', 40_000],
      ['Phí không gian', 10_000],
    ],
    theme: 'forest',
    description: 'Bàn toàn bộ cuốn sách. Nhóm nhỏ 12 người để ai cũng có lượt nói.',
    going: 12,
  },
  {
    n: 11,
    title: 'Ra mắt tập truyện ngắn mới & ký tặng',
    host: 10,
    format: 'launch',
    day: 10,
    from: '18:00',
    to: '20:00',
    city: 'Hà Nội',
    venue: 'Không gian Sách Phố',
    address: '19 Lý Thường Kiệt, Hoàn Kiếm',
    capacity: 100,
    theme: 'paper',
    bring: '',
    description:
      'Buổi ra mắt và ký tặng của một tác giả trẻ (dữ liệu mẫu). Có đọc trích đoạn và giao lưu.',
    going: 26,
  },
  {
    n: 12,
    title: 'Đọc chậm "Nỗi buồn chiến tranh", buổi 2',
    club: 2,
    host: 13,
    format: 'slow',
    book: 'b3',
    range: [81, 160],
    day: 9,
    from: '19:00',
    to: '21:00',
    city: 'TP.HCM',
    venue: 'Quán cà phê Gác Nhỏ',
    address: '102 Võ Văn Tần, Quận 3',
    capacity: 20,
    theme: 'olive',
    description: 'Chặng 2: trang 81–160. Mỗi buổi một chặng, đọc ở nhà, gặp nhau để nói.',
    going: 10,
  },
  {
    n: 13,
    title: 'Đọc im lặng sáng Chủ Nhật ở Hồ Gươm',
    club: 4,
    host: 11,
    format: 'silent',
    day: 4,
    from: '07:00',
    to: '09:00',
    city: 'Hà Nội',
    venue: 'Ghế đá bờ hồ phía Tràng Tiền',
    address: 'Đinh Tiên Hoàng, Hoàn Kiếm',
    capacity: 40,
    theme: 'teal',
    description: 'Ngồi đọc cùng nhau bên hồ. Ai đến cứ đọc, không cần nói chuyện.',
    going: 16,
  },
  {
    n: 14,
    title: 'Thảo luận "Nhà giả kim"',
    club: 1,
    host: 2,
    format: 'discuss',
    book: 'b8',
    range: [1, 228],
    day: -5,
    from: '19:30',
    to: '21:30',
    city: 'TP.HCM',
    venue: 'Nhà sách Cũ Mới',
    address: '15 Trần Quốc Thảo, Quận 3',
    capacity: 16,
    theme: 'mustard',
    description: 'Bàn toàn bộ cuốn sách.',
    going: 13,
  },
  {
    n: 15,
    title: 'Đọc to "Hoàng tử bé" cùng nhau',
    club: 3,
    host: 8,
    format: 'aloud',
    book: 'b13',
    day: -9,
    from: '18:30',
    to: '20:00',
    city: 'TP.HCM',
    venue: 'Quán cà phê Gác Nhỏ',
    address: '102 Võ Văn Tần, Quận 3',
    capacity: 20,
    theme: 'teal',
    description: 'Mỗi người đọc một chương.',
    going: 12,
  },
  {
    n: 16,
    title: 'Đêm thơ cuối năm: Lửa thiêng và Thơ mới',
    club: 4,
    host: 6,
    format: 'aloud',
    book: 'b15',
    day: 12,
    from: '19:30',
    to: '21:30',
    city: 'Hà Nội',
    venue: 'Quán trà Phố Cổ',
    address: '8 Hàng Bè, Hoàn Kiếm',
    capacity: 40,
    tickets: [
      ['Vé kèm trà', 80_000],
      ['Vé đôi', 140_000, 2],
    ],
    codes: [['THOMOI', 15]],
    cost: [
      ['Trà và mứt', 50_000],
      ['Thuê không gian', 30_000],
    ],
    theme: 'oxblood',
    bring: 'Một bài thơ bạn thích',
    description: 'Đọc thơ Thơ mới dưới ánh nến. Ai muốn đọc thì đăng ký lượt ở cửa.',
    going: 21,
  },
  {
    n: 17,
    title: 'Đọc sách cùng Thiện',
    host: 15,
    format: 'silent',
    day: 8,
    from: '18:00',
    to: '20:00',
    city: 'TP.HCM',
    venue: 'Quán cà phê Gác Nhỏ',
    address: '102 Võ Văn Tần, Quận 3',
    capacity: 30,
    theme: 'ink',
    description: QUIET,
    going: 5,
  },
  {
    n: 18,
    title: 'Book club online: Người đua diều',
    host: 20,
    format: 'discuss',
    book: 'b16',
    range: [1, 215],
    online: 'zoom',
    day: 11,
    from: '20:30',
    to: '22:00',
    city: 'Online',
    venue: 'Zoom',
    address: 'Link gửi sau khi đăng ký',
    capacity: 50,
    theme: 'slate',
    description: 'Nửa đầu cuốn sách. Thảo luận theo nhóm nhỏ 6 người.',
    going: 19,
  },
]
const e = (n: number) => `demo-e${n}`
const eventSlug: Record<number, string> = {}
const SOURCES = ['discover', 'share', 'club', 'zalo', 'facebook', 'email']

type Guest = {
  userId: string
  status: 'confirmed' | 'pending' | 'waitlisted'
  pay?: 'free' | 'none' | 'receipt' | 'ok'
}
/** What the demo account has booked. Past sessions are checked in further down. */
const MINE: Record<number, Guest> = {
  1: { userId: ME, status: 'confirmed' },
  3: { userId: ME, status: 'pending' },
  7: { userId: ME, status: 'confirmed', pay: 'receipt' },
  10: { userId: ME, status: 'waitlisted', pay: 'none' },
  14: { userId: ME, status: 'confirmed' },
  15: { userId: ME, status: 'confirmed' },
}
/** Extra guests who are not confirmed: people waiting for approval or for a seat. */
const EXTRA: Record<number, [number, Guest['status']]> = {
  3: [5, 'pending'],
  8: [3, 'pending'],
  10: [2, 'waitlisted'],
}

for (const event of EVENTS) {
  const id = e(event.n)
  // Two sessions share a title, so the number keeps the links apart.
  eventSlug[event.n] = `${slugify(event.title, 50)}-${event.n}`
  const past = event.day < 0
  const starts = at(event.day, event.from)
  const ends = at(event.day, event.to)
  const tickets: Ticket[] = event.tickets ?? [['Chỗ ngồi', 0]]
  const prices = tickets.map((ticket) => ticket[1])
  const paid = prices[0] > 0
  const host = u(event.host)
  const created = Math.min(starts, now) - 12 * DAY

  const guests: Guest[] = pick(event.going, [host]).map((userId) => ({
    userId,
    status: 'confirmed',
  }))
  const extra = EXTRA[event.n]
  if (extra) {
    for (const userId of pick(extra[0], [host, ...guests.map((guest) => guest.userId)])) {
      guests.push({ userId, status: extra[1] })
    }
  }
  if (MINE[event.n]) guests.push(MINE[event.n])

  const views = Math.round(guests.length * (6 + R() * 6)) + 30
  insert('event', {
    id,
    host_id: host,
    club_id: event.club ? c(event.club) : null,
    slug: eventSlug[event.n],
    title: event.title,
    description: `${event.description}\n\nĐây là sự kiện mẫu của bản demo: địa chỉ và thông tin chỉ để minh hoạ.`,
    starts_at: starts,
    ends_at: ends,
    timezone: TZ,
    location_name: event.venue,
    location_address: event.address,
    city: event.city,
    format: event.format,
    book_id: event.book ?? null,
    page_from: event.range?.[0] ?? null,
    page_to: event.range?.[1] ?? null,
    online_kind: event.online ?? null,
    online_url: event.online ? `https://example.com/demo-${event.online}-${event.n}` : null,
    theme: event.theme,
    capacity: event.capacity,
    requires_approval: Boolean(event.approval),
    waitlist_enabled: true,
    show_guests: true,
    price_vnd: Math.min(...prices),
    price_max_vnd: Math.max(...prices),
    cost_breakdown: (event.cost ?? []).map(([label, amountVnd]) => ({ label, amountVnd })),
    bring: event.bring ?? 'Cuốn sách bạn đang đọc',
    cancellation_policy: 'Hủy trước 12 giờ để nhường chỗ cho người khác.',
    integrations: event.online ? { [event.online]: true } : {},
    view_count: views,
    visibility: 'public',
    status: 'published',
    created_at: created,
    updated_at: created,
  })
  // Keep the session the same number of days from whichever day the seed last ran.
  update('event', id, { starts_at: starts, ends_at: ends })

  tickets.forEach(([name, priceVnd, groupSize], position) => {
    insert('ticket_type', {
      id: `${id}-t${position + 1}`,
      event_id: id,
      name,
      price_vnd: priceVnd,
      group_size: groupSize ?? 1,
      position,
    })
  })
  for (const [code, percent] of event.codes ?? []) {
    insert('discount_code', { id: `${id}-code-${code}`, event_id: id, code, percent })
  }

  guests.forEach((guest, index) => {
    const mine = guest.userId === ME
    const pay =
      guest.pay ??
      (!paid ? 'free' : guest.status !== 'confirmed' ? 'none' : R() < 0.75 ? 'ok' : 'receipt')
    const booked = mine
      ? now - 2 * DAY
      : Math.min(starts, now) - Math.floor(R() * 10) * DAY - Math.floor(R() * 20) * HOUR - HOUR
    insert('registration', {
      id: `${id}-r-${guest.userId}`,
      event_id: id,
      user_id: guest.userId,
      status: guest.status,
      ticket_type_id: `${id}-t1`,
      quantity: 1,
      payment_state: pay,
      payment_method: pay === 'free' ? null : 'qr',
      // No receipt image is seeded: a key here would point at a file that is not in R2.
      receipt_key: null,
      amount_vnd: prices[0],
      source: mine ? 'discover' : SOURCES[Math.floor(R() * SOURCES.length)],
      ticket_token: `demo${String(event.n).padStart(2, '0')}${String(index).padStart(2, '0')}${'0'.repeat(24)}`,
      // Everyone on the list of a finished session came and was scanned at the door.
      checked_in_at: past && guest.status === 'confirmed' ? starts + 5 * MIN : null,
      created_at: booked,
      updated_at: booked,
    })
  })
  if (past) {
    lines.push(
      `update registration set checked_in_at = ${starts + 5 * MIN} where event_id = ${sqlValue(id)} and status = 'confirmed' and id like 'demo-%';`,
    )
  }

  // Views by day and by source for the host's dashboard; they add up to view_count.
  let left = views
  for (let back = 6; back >= 0 && left > 0; back--) {
    const source = SOURCES[back % SOURCES.length]
    const count = back === 0 ? left : Math.min(left, Math.ceil(views / 7))
    left -= count
    insert(
      'event_view',
      {
        id: `${id}-view-${back}`,
        event_id: id,
        day: dayKey(Math.min(event.day, 0) - back),
        source,
        count,
      },
      'replace',
    )
  }
}

const FEEDBACK: [number, number, number, string][] = [
  [15, 0, 5, 'Đọc to cùng nhau dễ thương hơn mình nghĩ.'],
  [15, 3, 5, 'Người dẫn rất khéo.'],
  [14, 1, 5, 'Câu hỏi thảo luận hay, ai cũng được nói.'],
  [14, 7, 4, 'Hơi ồn vì quán đông.'],
]
for (const [event, person, stars, body] of FEEDBACK) {
  // Only someone who came can review, so make sure they are on the list.
  insert('registration', {
    id: `${e(event)}-r-${u(person)}`,
    event_id: e(event),
    user_id: u(person),
    status: 'confirmed',
    ticket_type_id: `${e(event)}-t1`,
    payment_state: 'free',
    source: 'club',
    ticket_token: `demofb${String(event).padStart(2, '0')}${String(person).padStart(2, '0')}${'0'.repeat(22)}`,
    checked_in_at: at(EVENTS[event - 1].day, EVENTS[event - 1].from) + 5 * MIN,
  })
  insert('event_feedback', {
    id: `${e(event)}-fb-${u(person)}`,
    event_id: e(event),
    user_id: u(person),
    stars,
    body,
    created_at: now - 3 * DAY,
  })
}

insert('event_blast', {
  id: 'demo-blast-1',
  event_id: e(2),
  sender_id: ME,
  channels: ['push', 'email'],
  audience: 'confirmed',
  message: 'Nhắc lịch: thứ Bảy 19:30 ở Nhà sách Cũ Mới. Nhớ mang đoạn bạn thích nhất nhé.',
  sent_count: 11,
  created_at: now - 5 * HOUR,
})
insert('poll', {
  id: 'demo-e8-poll',
  event_id: e(8),
  question: 'Chủ đề hiệp viết sau?',
  open: true,
  created_at: now - DAY,
})

/* ---------- shelves and reading ---------- */

const PAGES: Record<string, number> = {
  b1: 180,
  b2: 248,
  b3: 320,
  b4: 220,
  b5: 520,
  b6: 480,
  b7: 460,
  b8: 228,
  b9: 560,
  b10: 610,
  b11: 320,
  b12: 320,
  b13: 100,
  b14: 140,
  b15: 120,
  b16: 430,
  b17: 300,
}
const BOOK_IDS = Object.keys(PAGES)
const shelved = new Set<string>()
function shelf(
  userId: string,
  bookId: string,
  status: 'want' | 'reading' | 'done',
  page: number,
  rating: number | null = null,
  finishedDaysAgo: number | null = null,
) {
  const key = `${userId}:${bookId}`
  if (shelved.has(key)) return
  shelved.add(key)
  insert('shelf_entry', {
    id: `demo-sh-${userId}-${bookId}`,
    user_id: userId,
    book_id: bookId,
    status,
    page,
    rating,
    finished_at: finishedDaysAgo === null ? null : now - finishedDaysAgo * DAY,
    created_at: now - 90 * DAY,
    updated_at: now - (finishedDaysAgo ?? 1) * DAY,
  })
}
shelf(ME, 'b5', 'reading', 212)
shelf(ME, 'b9', 'reading', 140)
shelf(ME, 'b1', 'reading', 88)
shelf(ME, 'b6', 'want', 0)
shelf(ME, 'b10', 'want', 0)
shelf(ME, 'b3', 'want', 0)
shelf(ME, 'b8', 'done', 228, 5, 6)
shelf(ME, 'b13', 'done', 100, 5, 10)
shelf(ME, 'b11', 'done', 320, 3, 40)
shelf(ME, 'b4', 'done', 220, 4, 75)

// Who else is reading what, for the "also reading" strip on book pages.
for (const bookId of BOOK_IDS) {
  for (const userId of pick(3 + Math.floor(R() * 9))) {
    shelf(userId, bookId, 'reading', Math.max(1, Math.round(R() * PAGES[bookId] * 0.9)))
  }
}
// Finished books this year, which is what the leaderboards count.
OTHERS.forEach((userId, index) => {
  const count = 2 + ((index * 5) % 7)
  for (let k = 0; k < count; k++) {
    const bookId = BOOK_IDS[(index * 3 + k * 5) % BOOK_IDS.length]
    shelf(
      userId,
      bookId,
      'done',
      PAGES[bookId],
      3 + ((index + k) % 3),
      5 + ((index * 7 + k * 23) % 200),
    )
  }
})

// The demo account's reading log: a twelve-day streak ending yesterday, and six
// months of pages for the stats chart.
const MONTHS = [820, 960, 1100, 740, 1310, 1240]
const READING = ['b5', 'b9', 'b1']
let logIndex = 0
const logged: Record<string, number> = {}
function log(day: string, pages: number) {
  const bookId = READING[logIndex % READING.length]
  logged[day.slice(0, 7)] = (logged[day.slice(0, 7)] ?? 0) + pages
  insert(
    'reading_log',
    {
      id: `demo-log-${logIndex++}`,
      user_id: ME,
      book_id: bookId,
      day,
      pages,
      minutes: Math.round(pages * 1.2),
      created_at: zonedTime(day, '21:30', TZ).getTime(),
    },
    'replace',
  )
}
for (let back = 12; back >= 1; back--) log(dayKey(-back), 40)
MONTHS.forEach((total, index) => {
  const monthsBack = MONTHS.length - 1 - index
  const [year, month] = today.split('-').map(Number)
  const first = new Date(Date.UTC(year, month - 1 - monthsBack, 1))
  const key = first.toISOString().slice(0, 7)
  // Only days before the streak window, so the streak stays exactly twelve days.
  const days: string[] = []
  for (let d = 0; d < 28 && days.length < 5; d += 5) {
    const day = new Date(first.getTime() + d * DAY).toISOString().slice(0, 10)
    if (day < dayKey(-13)) days.push(day)
  }
  const rest = total - (logged[key] ?? 0)
  if (rest <= 0 || days.length === 0) return
  days.forEach((day, k) => {
    const share = Math.floor(rest / days.length) + (k === 0 ? rest % days.length : 0)
    log(day, share)
  })
})

const MY_BADGES: Badge[] = ['first', 'streak7', 'host', 'pages1000', 'lender']
MY_BADGES.forEach((badge, index) => {
  insert('user_badge', {
    id: `demo-badge-${badge}`,
    user_id: ME,
    badge,
    created_at: now - (60 - index * 12) * DAY,
  })
})

/* ---------- threads and quotes ---------- */

type Reply = [person: number, body: string, minutesAgo: number]
const THREADS: [string, string, [number, number], string, number, number, Reply[]][] = [
  [
    'th1',
    'b5',
    [1, 60],
    'Vì sao José Arcadio Buendía mê các phát minh của Melquíades đến vậy?',
    1,
    4 * DAY,
    [
      [2, 'Mình nghĩ đó là khát khao thoát khỏi sự cô lập của Macondo.', 5000],
      [7, 'Và cũng là mầm mống của "cô đơn" trong cả dòng họ.', 4800],
    ],
  ],
  [
    'th2',
    'b5',
    [60, 180],
    'Mẹo nhớ tên các nhân vật trùng tên nhau?',
    3,
    3 * DAY,
    [
      [0, 'Mình vẽ cây gia phả, đánh số đời bên cạnh từng tên.', 4000],
      [12, 'Mình ghi chú tên + một đặc điểm vào bookmark.', 3600],
      [1, 'Tên Aureliano thường trầm tư, tên José Arcadio thường bốc đồng, nhớ vậy là đỡ.', 3000],
    ],
  ],
  [
    'th3',
    'b5',
    [180, 300],
    'Bạn nghĩ gì về con đường của đại tá Aureliano Buendía?',
    2,
    DAY,
    [[4, 'Ba mươi hai cuộc khởi nghĩa và cái kết làm mình buồn mãi.', 1300]],
  ],
  [
    'th4',
    'b5',
    [300, 520],
    'Cái kết của Macondo: vòng lặp hay lời tiên tri?',
    12,
    6 * HOUR,
    [[19, 'Đọc lại trang cuối mới thấy mọi thứ được báo trước từ đầu.', 300]],
  ],
  [
    'th5',
    'b9',
    [1, 120],
    'Những "câu chuyện hư cấu chung" giúp con người hợp tác thế nào?',
    9,
    2 * DAY,
    [[4, 'Tiền, quốc gia, công ty: đều chỉ tồn tại vì nhiều người cùng tin.', 2000]],
  ],
  [
    'th6',
    'b1',
    [1, 20],
    'Bốn câu mở đầu nói gì về "tài" và "mệnh"?',
    6,
    5 * DAY,
    [[10, 'Nguyễn Du đặt cả cuốn truyện vào thế giằng co đó ngay từ đầu.', 6000]],
  ],
  ['th7', 'b6', [1, 120], 'Bài hát mở đầu và tâm trạng của Toru', 13, 2 * DAY, []],
]
for (const [key, bookId, range, title, author, age, replies] of THREADS) {
  const id = `demo-${key}`
  insert('book_thread', {
    id,
    book_id: bookId,
    author_id: u(author),
    title,
    page_from: range[0],
    page_to: range[1],
    created_at: now - age,
  })
  replies.forEach(([person, body, minutesAgo], index) => {
    insert('thread_reply', {
      id: `${id}-r${index}`,
      thread_id: id,
      author_id: u(person),
      body,
      created_at: now - minutesAgo * MIN,
    })
  })
}

// Quotes come only from works in the public domain.
const QUOTES: [string, string, number, string, number, number, number, string | null][] = [
  [
    'q1',
    'b1',
    1,
    'Trăm năm trong cõi người ta,\nChữ tài chữ mệnh khéo là ghét nhau.',
    6,
    26,
    6,
    null,
  ],
  [
    'q2',
    'b1',
    3,
    'Cỏ non xanh tận chân trời,\nCành lê trắng điểm một vài bông hoa.',
    11,
    19,
    3,
    null,
  ],
  [
    'q3',
    'b7',
    1,
    'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.',
    18,
    23,
    2,
    'Nguyên tác tiếng Anh',
  ],
]
for (const [key, bookId, page, body, author, likes, daysAgo, note] of QUOTES) {
  const id = `demo-${key}`
  insert('quote', {
    id,
    book_id: bookId,
    user_id: u(author),
    page,
    body,
    note,
    created_at: now - daysAgo * DAY,
  })
  for (const userId of pick(likes, [u(author)])) {
    insert('quote_like', { id: `${id}-l-${userId}`, quote_id: id, user_id: userId })
  }
}
insert('quote_save', { id: 'demo-q1-s-me', quote_id: 'demo-q1', user_id: ME })

/* ---------- swaps ---------- */

type Swap = {
  key: string
  book: string
  owner: number
  kind: 'lend' | 'swap' | 'give'
  condition: string
  city: string
  note: string
  pickup?: number
  age: number
  lentTo?: number
  requests?: [number, number][]
}
const SWAPS: Swap[] = [
  {
    key: 's1',
    book: 'b6',
    owner: 8,
    kind: 'lend',
    condition: 'Tốt, có vài nếp gấp',
    city: 'TP.HCM',
    note: 'Cho mượn 3 tuần.',
    pickup: 1,
    age: DAY,
  },
  {
    key: 's2',
    book: 'b3',
    owner: 1,
    kind: 'swap',
    condition: 'Như mới',
    city: 'TP.HCM',
    note: 'Muốn đổi lấy một cuốn phi hư cấu.',
    pickup: 4,
    age: 2 * DAY,
    requests: [[0, 5 * HOUR]],
  },
  {
    key: 's3',
    book: 'b10',
    owner: 2,
    kind: 'give',
    condition: 'Có ghi chú bút chì',
    city: 'TP.HCM',
    note: 'Tặng ai cần, nhận ở chợ đổi sách.',
    pickup: 4,
    age: 3 * DAY,
  },
  {
    key: 's4',
    book: 'b14',
    owner: 7,
    kind: 'lend',
    condition: 'Bìa hơi cũ',
    city: 'Hà Nội',
    note: 'Cho bé mượn đọc.',
    age: 4 * DAY,
  },
  {
    key: 's5',
    book: 'b8',
    owner: 0,
    kind: 'lend',
    condition: 'Tốt',
    city: 'TP.HCM',
    note: 'Cho mượn 2 tuần.',
    pickup: 1,
    age: 9 * DAY,
    lentTo: 3,
  },
  {
    key: 's6',
    book: 'b11',
    owner: 0,
    kind: 'give',
    condition: 'Như mới',
    city: 'TP.HCM',
    note: 'Đọc xong rồi, tặng lại.',
    pickup: 4,
    age: DAY,
    requests: [[21, 3 * HOUR]],
  },
  {
    key: 's7',
    book: 'b16',
    owner: 19,
    kind: 'swap',
    condition: 'Tốt',
    city: 'TP.HCM',
    note: 'Đổi lấy sách văn học Việt.',
    pickup: 4,
    age: 6 * HOUR,
  },
]
for (const swap of SWAPS) {
  const id = `demo-${swap.key}`
  const due = at(12, '12:00')
  insert('swap_listing', {
    id,
    book_id: swap.book,
    owner_id: u(swap.owner),
    kind: swap.kind,
    condition: swap.condition,
    city: swap.city,
    note: swap.note,
    pickup_event_id: swap.pickup ? e(swap.pickup) : null,
    status: swap.lentTo === undefined ? 'open' : 'lent',
    borrower_id: swap.lentTo === undefined ? null : u(swap.lentTo),
    due_at: swap.lentTo === undefined ? null : due,
    created_at: now - swap.age,
    updated_at: now - swap.age,
  })
  if (swap.lentTo !== undefined) {
    update('swap_listing', id, { due_at: due })
    insert('swap_request', {
      id: `${id}-q-${u(swap.lentTo)}`,
      listing_id: id,
      user_id: u(swap.lentTo),
      status: 'ok',
      created_at: now - swap.age + HOUR,
    })
  }
  for (const [person, age] of swap.requests ?? []) {
    insert('swap_request', {
      id: `${id}-q-${u(person)}`,
      listing_id: id,
      user_id: u(person),
      status: 'pending',
      created_at: now - age,
    })
  }
}

/* ---------- challenges ---------- */

type Challenge = {
  n: number
  title: string
  kind: 'books' | 'streak' | 'finish'
  target: number
  creator: number
  club?: number
  book?: string
  from: number
  to: number
  theme: Theme
  description: string
  joined: number
  max: number
  mine?: number
}
const CHALLENGES: Challenge[] = [
  {
    n: 1,
    title: `Thử thách đọc ${today.slice(0, 4)}: 24 cuốn`,
    kind: 'books',
    target: 24,
    creator: 8,
    from: -349,
    to: 15,
    theme: 'oxblood',
    description: 'Đọc 24 cuốn trong năm. Mỗi cuốn đánh dấu Đã đọc trong tủ sách được tính tự động.',
    joined: 18,
    max: 30,
    mine: 18,
  },
  {
    n: 2,
    title: 'Mùa đông đọc mỗi ngày: 30 ngày',
    kind: 'streak',
    target: 30,
    creator: 9,
    from: -11,
    to: 19,
    theme: 'teal',
    description:
      'Mỗi ngày đọc ít nhất 20 phút và ghi nhận trong app. Giữ chuỗi 30 ngày để nhận huy hiệu.',
    joined: 16,
    max: 12,
    mine: 12,
  },
  {
    n: 3,
    title: 'Đọc xong "Trăm năm cô đơn" trong tháng này',
    kind: 'finish',
    target: 520,
    creator: 2,
    club: 1,
    book: 'b5',
    from: -16,
    to: 15,
    theme: 'gilt',
    description:
      'Thử thách của Kim Kê Hội cho sách tháng này. Tiến độ tính theo trang trong tủ sách.',
    joined: 12,
    max: 520,
    mine: 212,
  },
  {
    n: 4,
    title: 'Mùa văn học Việt: 5 cuốn trong 3 tháng',
    kind: 'books',
    target: 5,
    creator: 13,
    club: 2,
    from: -10,
    to: 80,
    theme: 'paper',
    description:
      'Chọn 5 cuốn văn học Việt bất kỳ. Tính sách đánh dấu Đã đọc trong thời gian thử thách.',
    joined: 14,
    max: 3,
  },
]
for (const challenge of CHALLENGES) {
  const id = `demo-ch${challenge.n}`
  const span = { starts_at: at(challenge.from, '00:00'), ends_at: at(challenge.to, '23:59') }
  insert('challenge', {
    id,
    creator_id: u(challenge.creator),
    title: challenge.title,
    kind: challenge.kind,
    target: challenge.target,
    book_id: challenge.book ?? null,
    club_id: challenge.club ? c(challenge.club) : null,
    ...span,
    theme: challenge.theme,
    description: challenge.description,
    created_at: span.starts_at,
  })
  update('challenge', id, span)
  const joined: [string, number][] = pick(challenge.joined).map((userId) => [
    userId,
    Math.min(challenge.target, Math.max(1, Math.round(R() * challenge.max))),
  ])
  if (challenge.mine !== undefined) joined.push([ME, challenge.mine])
  for (const [userId, progress] of joined) {
    insert('challenge_participant', {
      id: `${id}-p-${userId}`,
      challenge_id: id,
      user_id: userId,
      progress,
      completed_at: progress >= challenge.target ? now - DAY : null,
      created_at: span.starts_at + DAY,
    })
  }
}

/* ---------- chats ---------- */

type Chat = {
  key: string
  kind: 'event' | 'club' | 'direct'
  ref: number
  pin?: string
  /** How many of the newest messages the demo account has not read. */
  unread: number
  messages: [person: number, body: string, minutesAgo: number][]
}
const CHATS: Chat[] = [
  {
    key: 'g-e2',
    kind: 'event',
    ref: 2,
    pin: 'Nhà sách Cũ Mới, 15 Trần Quốc Thảo. Lên tầng 2.',
    unread: 1,
    messages: [
      [2, 'Mình in sẵn cây gia phả cho mọi người nhé', 200],
      [1, 'Chuyển khoản rồi, biên lai tải lên app rồi ạ', 120],
      [0, 'Đã nhận, cảm ơn Lan!', 118],
      [12, 'Mình mới tới trang 200, đến nghe được không?', 35],
    ],
  },
  {
    key: 'g-c1',
    kind: 'club',
    ref: 1,
    unread: 2,
    messages: [
      [2, 'Bình chọn sách tháng 1 đang mở, mọi người vote nhé', 600],
      [7, 'Vote Rừng Na Uy!', 560],
      [19, 'Ai cho mượn Trăm năm cô đơn không, mình làm mất cuốn rồi', 80],
    ],
  },
  {
    key: 'g-e7',
    kind: 'event',
    ref: 7,
    unread: 0,
    messages: [[18, 'Welcome! Pick one habit to share on Tuesday.', 900]],
  },
  {
    key: 'dm-u1',
    kind: 'direct',
    ref: 1,
    unread: 1,
    messages: [
      [0, 'Chào Lan, mình muốn đổi cuốn Nỗi buồn chiến tranh, mình có Sapiens', 300],
      [1, 'Ok luôn! Hẹn ở chợ đổi sách thứ Bảy nha', 280],
    ],
  },
  {
    key: 'dm-u15',
    kind: 'direct',
    ref: 15,
    unread: 0,
    messages: [
      [15, 'Mai bạn đến đọc không? Mình giữ bàn gần cửa sổ', 1500],
      [0, 'Có nha, cảm ơn Thiện!', 1480],
    ],
  },
]
for (const chat of CHATS) {
  const id = `demo-${chat.key}`
  const times = chat.messages.map((message) => now - message[2] * MIN)
  const last = Math.max(...times)
  const firstUnread = chat.unread ? times[times.length - chat.unread] : null
  insert('conversation', {
    id,
    kind: chat.kind,
    event_id: chat.kind === 'event' ? e(chat.ref) : null,
    club_id: chat.kind === 'club' ? c(chat.ref) : null,
    direct_key: chat.kind === 'direct' ? [ME, u(chat.ref)].sort().join(':') : null,
    pinned_note: chat.pin ?? null,
    last_message_at: last,
    created_at: Math.min(...times) - HOUR,
  })
  insert('conversation_member', {
    id: `${id}-me`,
    conversation_id: id,
    user_id: ME,
    last_read_at: firstUnread === null ? now : firstUnread - 1000,
  })
  if (chat.kind === 'direct') {
    insert('conversation_member', {
      id: `${id}-them`,
      conversation_id: id,
      user_id: u(chat.ref),
      last_read_at: last,
    })
  }
  chat.messages.forEach(([person, body], index) => {
    insert('message', {
      id: `${id}-m${index}`,
      conversation_id: id,
      sender_id: u(person),
      body,
      created_at: times[index],
    })
  })
}

/* ---------- notifications ---------- */

const NOTES: [string, string, string, number, boolean][] = [
  ['swap', 'Gia Huy muốn nhận cuốn Đắc nhân tâm bạn đang tặng.', '/discover?tab=swap', 15, false],
  [
    'reg',
    'Lan Phạm vừa đăng ký buổi thảo luận "Trăm năm cô đơn" của bạn.',
    `/e/${eventSlug[2]}/manage?tab=guests`,
    70,
    false,
  ],
  [
    'approve',
    '3 người đang chờ bạn duyệt cho Write-in tối thứ Sáu.',
    `/e/${eventSlug[8]}/manage?tab=guests`,
    130,
    false,
  ],
  [
    'reply',
    'Lan Phạm trả lời trong chủ đề "Mẹo nhớ tên các nhân vật…".',
    '/b/tram-nam-co-don',
    200,
    false,
  ],
  [
    'poll',
    'Kim Kê Hội đang bình chọn sách tháng 1. Bạn chưa bình chọn.',
    `/c/${clubSlug[1]}?tab=book`,
    400,
    false,
  ],
  ['remind', 'Nhắc lịch: ngày mai 18:00, Đọc sách cùng Thiện.', `/e/${eventSlug[1]}`, 600, true],
  [
    'review',
    'Buổi thảo luận "Nhà giả kim" thế nào? Đánh giá để giúp người tổ chức.',
    `/e/${eventSlug[14]}`,
    1500,
    true,
  ],
  ['badge', 'Bạn nhận huy hiệu "Mọt sách 1.000 trang".', '/profile?tab=badges', 3000, true],
  [
    'club',
    'Hội Đọc Chậm có buổi mới: Đọc chậm "Nỗi buồn chiến tranh", buổi 2.',
    `/e/${eventSlug[12]}`,
    4200,
    true,
  ],
]
NOTES.forEach(([type, body, link, minutesAgo, read], index) => {
  const created = now - minutesAgo * MIN
  insert('notification', {
    id: `demo-n${index}`,
    user_id: ME,
    type,
    body,
    link,
    read_at: read ? created + HOUR : null,
    // These are in-app only: marking them as mailed keeps them out of the mail queue.
    emailed_at: created,
    created_at: created,
  })
})

console.log(lines.join('\n'))
