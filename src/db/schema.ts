import { sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID())
const createdAt = () =>
  integer('created_at', { mode: 'timestamp_ms' }).notNull().default(sql`(unixepoch() * 1000)`)
const updatedAt = () =>
  integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(sql`(unixepoch() * 1000)`)
    .$onUpdate(() => new Date())

// ---------------------------------------------------------------------------
// Fixed vocabularies. Names and icons for each live in src/lib/catalog.ts.
// ---------------------------------------------------------------------------

export const GENRE_IDS = ['vn', 'world', 'sci', 'philo', 'biz', 'poetry', 'kids', 'eng'] as const
export const FORMAT_IDS = [
  'silent',
  'discuss',
  'aloud',
  'author',
  'launch',
  'swap',
  'write',
  'kids',
  'eng',
  'slow',
] as const
export const THEME_IDS = [
  'oxblood',
  'teal',
  'mustard',
  'ink',
  'olive',
  'gilt',
  'forest',
  'plum',
  'slate',
  'rust',
  'charcoal',
  'paper',
] as const
export const BADGE_IDS = [
  'first',
  'streak7',
  'host',
  'pages1000',
  'lender',
  'streak30',
  'books50',
  'genres5',
  'quote10',
] as const
export const PLANS = ['free', 'supporter'] as const
export const ORG_PLANS = ['free', 'pro'] as const

// ---------------------------------------------------------------------------
// Better Auth core tables. Column names follow Better Auth's field names.
// ---------------------------------------------------------------------------

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  /** Collected at sign-up (AUTH-02). Null until onboarding is finished. */
  gender: text('gender', { enum: ['female', 'male', 'other'] }),
  /** ISO date, YYYY-MM-DD. */
  dateOfBirth: text('date_of_birth'),
  bio: text('bio'),
  facebookUrl: text('facebook_url'),
  instagramUrl: text('instagram_url'),
  /** Set by a moderator: the account can read but not post, register or sign in again. */
  suspendedAt: integer('suspended_at', { mode: 'timestamp_ms' }),
  /**
   * Set when the person deleted their account. The row stays, stripped of everything
   * personal, so events they hosted and chats they were in keep a consistent history.
   */
  deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
  /** Emails about events the person is part of. Sign-in codes are always sent. */
  emailNotifications: integer('email_notifications', { mode: 'boolean' }).notNull().default(true),
  /** The other channels a person can ask to be reached on (profile settings). */
  notifyPush: integer('notify_push', { mode: 'boolean' }).notNull().default(true),
  notifySms: integer('notify_sms', { mode: 'boolean' }).notNull().default(false),
  notifyZalo: integer('notify_zalo', { mode: 'boolean' }).notNull().default(false),
  /** Home city, one of CITIES in src/lib/catalog.ts. Null until chosen. */
  city: text('city'),
  /** Avatar colour (0-359) for people without a photo. Null: derived from the name. */
  avatarHue: integer('avatar_hue'),
  /** Books the person wants to finish this calendar year. */
  yearlyGoal: integer('yearly_goal').notNull().default(12),
  /** Reader points: only ever changed through src/server/points.server.ts. */
  readerPoints: integer('reader_points').notNull().default(0),
  /** Consecutive days with a reading log, and the last day (YYYY-MM-DD, Vietnam time) logged. */
  streak: integer('streak').notNull().default(0),
  lastLogDay: text('last_log_day'),
  /** Reader plan: Supporter hides ads and unlocks full leaderboards and stats. */
  plan: text('plan', { enum: PLANS }).notNull().default('free'),
  /** Organiser plan: Pro unlocks custom URLs, API, Zapier and a higher blast quota. */
  orgPlan: text('org_plan', { enum: ORG_PLANS }).notNull().default('free'),
  /** The home screen's intro band was closed. */
  guideDismissed: integer('guide_dismissed', { mode: 'boolean' }).notNull().default(false),
  /** Where guests pay this person as a host: VietQR needs the bank's BIN, account and name. */
  bankBin: text('bank_bin'),
  bankName: text('bank_name'),
  bankAccountNumber: text('bank_account_number'),
  bankAccountName: text('bank_account_name'),
  /** Host reputation that cannot be derived from other rows; null hides the figure. */
  hostResponseMinutes: integer('host_response_minutes'),
  hostOnTimePercent: integer('host_on_time_percent'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const session = sqliteTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    token: text('token').notNull().unique(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('session_user_id_idx').on(t.userId)],
)

export const account = sqliteTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
    refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
    scope: text('scope'),
    password: text('password'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('account_user_id_idx').on(t.userId)],
)

export const verification = sqliteTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('verification_identifier_idx').on(t.identifier)],
)

// ---------------------------------------------------------------------------
// Books and reading
// ---------------------------------------------------------------------------

/** The book catalogue. The first 17 rows come from a data migration (drizzle/0009). */
export const book = sqliteTable(
  'book',
  {
    id: id(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    author: text('author').notNull(),
    genre: text('genre', { enum: GENRE_IDS }).notNull(),
    /** Approximate page count; progress and page ranges are measured against it. */
    pages: integer('pages').notNull(),
    year: integer('year'),
    /** Cloth colour of the cover. */
    theme: text('theme', { enum: THEME_IDS }).notNull().default('oxblood'),
    description: text('description'),
    /** R2 key of an uploaded cover photo; null draws the title on the cloth. */
    coverKey: text('cover_key'),
    /** Who added it; null for the starting catalogue. */
    addedBy: text('added_by').references(() => user.id, { onDelete: 'set null' }),
    /**
     * Title and author folded to plain letters (bookMatchKey in src/lib/book-entry.ts), so
     * a book is in the catalogue once. Null once taken down, which frees it to be added again.
     */
    matchKey: text('match_key'),
    /** Set when a moderator takes it down: it can no longer be found or picked. */
    removedAt: integer('removed_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [index('book_genre_idx').on(t.genre), uniqueIndex('book_match_key_idx').on(t.matchKey)],
)

/** One book on one person's shelf. */
export const shelfEntry = sqliteTable(
  'shelf_entry',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    bookId: text('book_id')
      .notNull()
      .references(() => book.id, { onDelete: 'cascade' }),
    status: text('status', { enum: ['want', 'reading', 'done'] }).notNull(),
    /** The page the reader has reached; spoiler checks compare against it. */
    page: integer('page').notNull().default(0),
    /** 1-5, set once the book is done. */
    rating: integer('rating'),
    finishedAt: integer('finished_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('shelf_entry_user_book_idx').on(t.userId, t.bookId),
    index('shelf_entry_book_idx').on(t.bookId, t.status),
  ],
)

/** One "log reading" action. Streaks, pages per month and pace are computed from these. */
export const readingLog = sqliteTable(
  'reading_log',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    bookId: text('book_id')
      .notNull()
      .references(() => book.id, { onDelete: 'cascade' }),
    /** YYYY-MM-DD in Vietnam time. */
    day: text('day').notNull(),
    /** Pages read in this log (never negative). */
    pages: integer('pages').notNull().default(0),
    /** The page reached after this log. */
    pageReached: integer('page_reached').notNull().default(0),
    minutes: integer('minutes').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index('reading_log_user_day_idx').on(t.userId, t.day),
    index('reading_log_book_idx').on(t.bookId),
  ],
)

/** A discussion thread about one stretch of a book; hidden from readers not there yet. */
export const bookThread = sqliteTable(
  'book_thread',
  {
    id: id(),
    bookId: text('book_id')
      .notNull()
      .references(() => book.id, { onDelete: 'cascade' }),
    authorId: text('author_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    pageFrom: integer('page_from').notNull(),
    pageTo: integer('page_to').notNull(),
    /** Set when a moderator takes it down. */
    removedAt: integer('removed_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [index('book_thread_book_idx').on(t.bookId, t.pageFrom)],
)

export const threadReply = sqliteTable(
  'thread_reply',
  {
    id: id(),
    threadId: text('thread_id')
      .notNull()
      .references(() => bookThread.id, { onDelete: 'cascade' }),
    authorId: text('author_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    removedAt: integer('removed_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [index('thread_reply_thread_idx').on(t.threadId, t.createdAt)],
)

/** A short quotation from a book, with its page. */
export const quote = sqliteTable(
  'quote',
  {
    id: id(),
    bookId: text('book_id')
      .notNull()
      .references(() => book.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    page: integer('page').notNull(),
    body: text('body').notNull(),
    note: text('note'),
    removedAt: integer('removed_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [index('quote_book_idx').on(t.bookId, t.page), index('quote_user_idx').on(t.userId)],
)

export const quoteLike = sqliteTable(
  'quote_like',
  {
    id: id(),
    quoteId: text('quote_id')
      .notNull()
      .references(() => quote.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('quote_like_idx').on(t.quoteId, t.userId),
    index('quote_like_user_idx').on(t.userId),
  ],
)

/** Quotes a person keeps under Profile > Quotes. */
export const quoteSave = sqliteTable(
  'quote_save',
  {
    id: id(),
    quoteId: text('quote_id')
      .notNull()
      .references(() => quote.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('quote_save_idx').on(t.quoteId, t.userId),
    index('quote_save_user_idx').on(t.userId),
  ],
)

export const userBadge = sqliteTable(
  'user_badge',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    badge: text('badge', { enum: BADGE_IDS }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('user_badge_idx').on(t.userId, t.badge)],
)

// ---------------------------------------------------------------------------
// Ligma domain
// ---------------------------------------------------------------------------

export const club = sqliteTable(
  'club',
  {
    id: id(),
    /** The user who registered the club (CLB-01). */
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    description: text('description'),
    /** R2 keys for the round avatar and the wide cover (CLB-04). */
    avatarKey: text('avatar_key'),
    coverKey: text('cover_key'),
    genre: text('genre', { enum: GENRE_IDS }),
    /** One of CITIES, or 'Online'. */
    city: text('city'),
    /** Cloth colour of the club band and its initials tile. */
    theme: text('theme', { enum: THEME_IDS }).notNull().default('teal'),
    /** Free text: "Thứ Bảy tuần 2 và 4, 19:30". */
    schedule: text('schedule'),
    venue: text('venue'),
    rules: text('rules'),
    /** The book the club is reading together now. */
    currentBookId: text('current_book_id').references(() => book.id, { onDelete: 'set null' }),
    /** When on, joining creates a pending club_member row that a manager approves. */
    joinApproval: integer('join_approval', { mode: 'boolean' }).notNull().default(false),
    /** Reputation that cannot be derived (rating and review count come from event_feedback). */
    responseMinutes: integer('response_minutes'),
    onTimePercent: integer('on_time_percent'),
    /** Set when a moderator takes the club down; it then reads as missing. */
    removedAt: integer('removed_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('club_owner_idx').on(t.ownerId)],
)

/** A membership tier of a club: a free one and, optionally, paid monthly ones. */
export const clubTier = sqliteTable(
  'club_tier',
  {
    id: id(),
    clubId: text('club_id')
      .notNull()
      .references(() => club.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Per month, in VND; 0 is free. Paid straight to the club owner. */
    priceVnd: integer('price_vnd').notNull().default(0),
    /** JSON array of strings. */
    perks: text('perks', { mode: 'json' }).$type<string[]>().notNull().default([]),
    position: integer('position').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index('club_tier_club_idx').on(t.clubId, t.position)],
)

/** Following a club's calendar. Separate from membership: members usually follow too. */
export const clubFollow = sqliteTable(
  'club_follow',
  {
    id: id(),
    clubId: text('club_id')
      .notNull()
      .references(() => club.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('club_follow_idx').on(t.clubId, t.userId),
    index('club_follow_user_idx').on(t.userId),
  ],
)

export const clubMember = sqliteTable(
  'club_member',
  {
    id: id(),
    clubId: text('club_id')
      .notNull()
      .references(() => club.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** Managers post, upload photos and edit the club. */
    role: text('role', { enum: ['manager', 'member'] })
      .notNull()
      .default('member'),
    /** pending: a join request waiting for a manager. Only active rows count as members. */
    status: text('status', { enum: ['active', 'pending'] })
      .notNull()
      .default('active'),
    /** Membership tier; null is the club's free tier. */
    tierId: text('tier_id').references(() => clubTier.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('club_member_club_user_idx').on(t.clubId, t.userId),
    index('club_member_user_idx').on(t.userId),
  ],
)

export const clubPost = sqliteTable(
  'club_post',
  {
    id: id(),
    clubId: text('club_id')
      .notNull()
      .references(() => club.id, { onDelete: 'cascade' }),
    authorId: text('author_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    /** Cloth colour of the placeholder shown when the post has no photo (photos: club_photo). */
    theme: text('theme', { enum: THEME_IDS }),
    /** Set when a moderator takes the post down. */
    removedAt: integer('removed_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [index('club_post_club_idx').on(t.clubId, t.createdAt)],
)

export const clubPostLike = sqliteTable(
  'club_post_like',
  {
    id: id(),
    postId: text('post_id')
      .notNull()
      .references(() => clubPost.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('club_post_like_idx').on(t.postId, t.userId),
    index('club_post_like_user_idx').on(t.userId),
  ],
)

export const clubPhoto = sqliteTable(
  'club_photo',
  {
    id: id(),
    clubId: text('club_id')
      .notNull()
      .references(() => club.id, { onDelete: 'cascade' }),
    uploaderId: text('uploader_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** Set when the photo was published with a post (CLB-02). */
    postId: text('post_id').references(() => clubPost.id, { onDelete: 'cascade' }),
    imageKey: text('image_key').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('club_photo_club_idx').on(t.clubId, t.createdAt)],
)

export const event = sqliteTable(
  'event',
  {
    id: id(),
    /** The user who created and hosts the event (CRE-04). */
    hostId: text('host_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** Set when the host runs the event under a club they manage. */
    clubId: text('club_id').references(() => club.id, { onDelete: 'set null' }),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    description: text('description'),
    startsAt: integer('starts_at', { mode: 'timestamp_ms' }).notNull(),
    endsAt: integer('ends_at', { mode: 'timestamp_ms' }),
    /** IANA time zone the host scheduled in, e.g. "Asia/Ho_Chi_Minh". */
    timezone: text('timezone').notNull().default('Asia/Ho_Chi_Minh'),
    locationName: text('location_name'),
    locationAddress: text('location_address'),
    /** One of CITIES, or 'Online'. */
    city: text('city'),
    /** Session format (FORMATS in src/lib/catalog.ts). */
    format: text('format', { enum: FORMAT_IDS }).notNull().default('silent'),
    /** The book the session is about, and the pages it covers (spoiler range). */
    bookId: text('book_id').references(() => book.id, { onDelete: 'set null' }),
    pageFrom: integer('page_from'),
    pageTo: integer('page_to'),
    /** Set for online sessions; the link is shown to confirmed guests only. */
    onlineKind: text('online_kind', { enum: ['meet', 'zoom'] }),
    onlineUrl: text('online_url'),
    /** R2 object key for the cover image. */
    coverImageKey: text('cover_image_key'),
    /** Cloth colour of the cover when there is no image. Null: derived from the slug. */
    theme: text('theme', { enum: THEME_IDS }),
    /** Null means unlimited. */
    capacity: integer('capacity'),
    requiresApproval: integer('requires_approval', { mode: 'boolean' }).notNull().default(false),
    /** When full: join a waitlist (and be promoted when someone cancels) or be turned away. */
    waitlistEnabled: integer('waitlist_enabled', { mode: 'boolean' }).notNull().default(true),
    /** Show who is going on the public page. Hosts always see the list. */
    showGuests: integer('show_guests', { mode: 'boolean' }).notNull().default(true),
    /**
     * Lowest ticket price in VND; 0 means free (CRE-03). Kept equal to
     * min(ticket_type.price_vnd) by whoever writes ticket types, so lists need no join.
     */
    priceVnd: integer('price_vnd').notNull().default(0),
    /** Highest ticket price, for "40.000đ – 140.000đ". */
    priceMaxVnd: integer('price_max_vnd').notNull().default(0),
    /** What the price covers, shown on the page. */
    costBreakdown: text('cost_breakdown', { mode: 'json' })
      .$type<{ label: string; amountVnd: number }[]>()
      .notNull()
      .default([]),
    bring: text('bring'),
    cancellationPolicy: text('cancellation_policy'),
    /** Integration switches from Manage > Settings. zapier and api need the Pro plan. */
    integrations: text('integrations', { mode: 'json' })
      .$type<{ zoom?: boolean; meet?: boolean; zapier?: boolean; api?: boolean }>()
      .notNull()
      .default({}),
    /** Page views, all sources. Per-day, per-source counts are in event_view. */
    viewCount: integer('view_count').notNull().default(0),
    /** R2 object key for the host's bank QR image (CRE-02). */
    bankQrKey: text('bank_qr_key'),
    visibility: text('visibility', { enum: ['public', 'unlisted'] })
      .notNull()
      .default('public'),
    /** `removed` is a moderator's takedown: the event reads as missing to everyone. */
    status: text('status', { enum: ['draft', 'published', 'cancelled', 'removed'] })
      .notNull()
      .default('published'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('event_starts_idx').on(t.startsAt),
    index('event_host_idx').on(t.hostId),
    index('event_club_idx').on(t.clubId),
    index('event_book_idx').on(t.bookId),
  ],
)

export const ticketType = sqliteTable(
  'ticket_type',
  {
    id: id(),
    eventId: text('event_id')
      .notNull()
      .references(() => event.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    priceVnd: integer('price_vnd').notNull().default(0),
    /** People one ticket admits: 2 for a pair ticket. Quantity is fixed at 1 when above 1. */
    groupSize: integer('group_size').notNull().default(1),
    position: integer('position').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index('ticket_type_event_idx').on(t.eventId, t.position)],
)

export const discountCode = sqliteTable(
  'discount_code',
  {
    id: id(),
    eventId: text('event_id')
      .notNull()
      .references(() => event.id, { onDelete: 'cascade' }),
    /** Upper case. */
    code: text('code').notNull(),
    percent: integer('percent').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('discount_code_event_code_idx').on(t.eventId, t.code)],
)

export const PAYMENT_STATES = ['free', 'none', 'receipt', 'ok'] as const

export const registration = sqliteTable(
  'registration',
  {
    id: id(),
    eventId: text('event_id')
      .notNull()
      .references(() => event.id, { onDelete: 'cascade' }),
    /** Null for a guest who registered with a name and an email, without an account. */
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    guestName: text('guest_name'),
    /** Lower case. */
    guestEmail: text('guest_email'),
    /**
     * pending: waiting for the host's approval. confirmed: holds a slot ("going").
     * waitlisted: the event was full. cancelled: the guest withdrew or was declined.
     * Checked-in is confirmed with checkedInAt set; see guestState in src/lib/events.ts.
     */
    status: text('status', {
      enum: ['pending', 'confirmed', 'waitlisted', 'cancelled'],
    }).notNull(),
    ticketTypeId: text('ticket_type_id').references(() => ticketType.id, { onDelete: 'set null' }),
    /** Tickets of that type; seats taken are quantity x the type's groupSize. */
    quantity: integer('quantity').notNull().default(1),
    /**
     * free: nothing to pay. none: owes the host (cash at the door, or not paid yet).
     * receipt: a transfer receipt was uploaded and waits for the host. ok: the host confirmed.
     */
    paymentState: text('payment_state', { enum: PAYMENT_STATES }).notNull().default('free'),
    paymentMethod: text('payment_method', { enum: ['qr', 'cash'] }),
    /** R2 key of the uploaded transfer receipt. */
    receiptKey: text('receipt_key'),
    /** What the guest owes in total after the discount, in VND. */
    amountVnd: integer('amount_vnd').notNull().default(0),
    /** The discount code applied, copied so it survives the code's deletion. */
    discountCode: text('discount_code'),
    discountPercent: integer('discount_percent'),
    /** Where the guest came from: discover, link, club, zalo, facebook, email, invite. */
    source: text('source'),
    /** Secret in the ticket link (/t/$token) and in the ticket QR. */
    ticketToken: text('ticket_token').$defaultFn(() => crypto.randomUUID().replaceAll('-', '')),
    checkedInAt: integer('checked_in_at', { mode: 'timestamp_ms' }),
    /** Set by the host after the event ends (HST-02). */
    noShow: integer('no_show', { mode: 'boolean' }).notNull().default(false),
    /**
     * When a guest without an account was emailed their reminder, or it was decided
     * against. Accounts get theirs through the notification table instead.
     */
    reminderEmailedAt: integer('reminder_emailed_at', { mode: 'timestamp_ms' }),
    reminderAttempts: integer('reminder_attempts').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // SQLite treats nulls as distinct, so these hold for accounts and guests separately.
    uniqueIndex('registration_event_user_idx').on(t.eventId, t.userId),
    uniqueIndex('registration_event_guest_idx').on(t.eventId, t.guestEmail),
    uniqueIndex('registration_ticket_token_idx').on(t.ticketToken),
    index('registration_user_idx').on(t.userId),
  ],
)

/** A guest's review after a session they checked in to. Feeds the host's public rating. */
export const eventFeedback = sqliteTable(
  'event_feedback',
  {
    id: id(),
    eventId: text('event_id')
      .notNull()
      .references(() => event.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    stars: integer('stars').notNull(),
    body: text('body'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('event_feedback_event_user_idx').on(t.eventId, t.userId)],
)

export const BLAST_CHANNELS = ['email', 'push', 'sms', 'zalo'] as const
export const BLAST_AUDIENCES = [
  /** Everyone registered, whatever their state. */
  'all',
  'confirmed',
  'waitlisted',
  'pending',
  /** Confirmed guests whose shelf page is short of the session's range. */
  'behind',
  /** People following the event's club. */
  'followers',
] as const

/** A message a host sent to a group of guests. Counted against the weekly quota per sender. */
export const eventBlast = sqliteTable(
  'event_blast',
  {
    id: id(),
    eventId: text('event_id')
      .notNull()
      .references(() => event.id, { onDelete: 'cascade' }),
    senderId: text('sender_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    channels: text('channels', { mode: 'json' })
      .$type<(typeof BLAST_CHANNELS)[number][]>()
      .notNull(),
    audience: text('audience', { enum: BLAST_AUDIENCES }).notNull(),
    message: text('message').notNull(),
    /** People it reached. */
    sentCount: integer('sent_count').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index('event_blast_event_idx').on(t.eventId, t.createdAt),
    index('event_blast_sender_idx').on(t.senderId, t.createdAt),
  ],
)

/** A discussion group the host split confirmed guests into, with its prompt. */
export const eventGroup = sqliteTable(
  'event_group',
  {
    id: id(),
    eventId: text('event_id')
      .notNull()
      .references(() => event.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
    prompt: text('prompt').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('event_group_event_idx').on(t.eventId, t.position)],
)

/** Members are registrations, not users, so guests without an account can be grouped. */
export const eventGroupMember = sqliteTable(
  'event_group_member',
  {
    id: id(),
    groupId: text('group_id')
      .notNull()
      .references(() => eventGroup.id, { onDelete: 'cascade' }),
    registrationId: text('registration_id')
      .notNull()
      .references(() => registration.id, { onDelete: 'cascade' }),
  },
  (t) => [uniqueIndex('event_group_member_idx').on(t.groupId, t.registrationId)],
)

/** Page views of an event per day and source; one row is bumped per view. */
export const eventView = sqliteTable(
  'event_view',
  {
    id: id(),
    eventId: text('event_id')
      .notNull()
      .references(() => event.id, { onDelete: 'cascade' }),
    /** YYYY-MM-DD in Vietnam time. */
    day: text('day').notNull(),
    /** Same vocabulary as registration.source. */
    source: text('source').notNull().default('link'),
    count: integer('count').notNull().default(0),
  },
  (t) => [uniqueIndex('event_view_idx').on(t.eventId, t.day, t.source)],
)

/**
 * A next-book vote. A club has its vote on the club page (clubId set); an event not run
 * by a club has its own (eventId set). At most one open poll per club or event is shown.
 */
export const poll = sqliteTable(
  'poll',
  {
    id: id(),
    clubId: text('club_id').references(() => club.id, { onDelete: 'cascade' }),
    eventId: text('event_id').references(() => event.id, { onDelete: 'cascade' }),
    question: text('question').notNull(),
    open: integer('open', { mode: 'boolean' }).notNull().default(true),
    closedAt: integer('closed_at', { mode: 'timestamp_ms' }),
    /** The option with most votes when the poll was closed. */
    winnerBookId: text('winner_book_id').references(() => book.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('poll_club_idx').on(t.clubId, t.createdAt),
    index('poll_event_idx').on(t.eventId, t.createdAt),
  ],
)

export const pollOption = sqliteTable(
  'poll_option',
  {
    id: id(),
    pollId: text('poll_id')
      .notNull()
      .references(() => poll.id, { onDelete: 'cascade' }),
    bookId: text('book_id')
      .notNull()
      .references(() => book.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
  },
  (t) => [uniqueIndex('poll_option_idx').on(t.pollId, t.bookId)],
)

/** One vote per person per poll; changing a vote updates optionId. */
export const pollVote = sqliteTable(
  'poll_vote',
  {
    id: id(),
    pollId: text('poll_id')
      .notNull()
      .references(() => poll.id, { onDelete: 'cascade' }),
    optionId: text('option_id')
      .notNull()
      .references(() => pollOption.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('poll_vote_idx').on(t.pollId, t.userId),
    index('poll_vote_option_idx').on(t.optionId),
  ],
)

// ---------------------------------------------------------------------------
// Book swap and challenges
// ---------------------------------------------------------------------------

export const swapListing = sqliteTable(
  'swap_listing',
  {
    id: id(),
    bookId: text('book_id')
      .notNull()
      .references(() => book.id, { onDelete: 'cascade' }),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['lend', 'swap', 'give'] }).notNull(),
    condition: text('condition'),
    city: text('city'),
    note: text('note'),
    /** The session where the book changes hands; null: arranged by message. */
    pickupEventId: text('pickup_event_id').references(() => event.id, { onDelete: 'set null' }),
    /** open: on offer. lent: out with borrowerId until dueAt. given: swapped or given away. */
    status: text('status', { enum: ['open', 'lent', 'given'] })
      .notNull()
      .default('open'),
    borrowerId: text('borrower_id').references(() => user.id, { onDelete: 'set null' }),
    dueAt: integer('due_at', { mode: 'timestamp_ms' }),
    /** Set when a moderator takes it down. The owner removing a listing deletes the row. */
    removedAt: integer('removed_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('swap_listing_status_idx').on(t.status, t.createdAt),
    index('swap_listing_owner_idx').on(t.ownerId),
    index('swap_listing_book_idx').on(t.bookId),
  ],
)

export const swapRequest = sqliteTable(
  'swap_request',
  {
    id: id(),
    listingId: text('listing_id')
      .notNull()
      .references(() => swapListing.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** ok: the owner accepted this one. no: the owner accepted someone else. */
    status: text('status', { enum: ['pending', 'ok', 'no'] })
      .notNull()
      .default('pending'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('swap_request_idx').on(t.listingId, t.userId),
    index('swap_request_user_idx').on(t.userId),
  ],
)

export const challenge = sqliteTable(
  'challenge',
  {
    id: id(),
    creatorId: text('creator_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    /** books: books finished. streak: days in a row. finish: pages of one book. */
    kind: text('kind', { enum: ['books', 'streak', 'finish'] }).notNull(),
    /** Books, days or pages, by kind. */
    target: integer('target').notNull(),
    /** Set for kind finish. */
    bookId: text('book_id').references(() => book.id, { onDelete: 'set null' }),
    /** Set when a club runs it; null is open to everyone. */
    clubId: text('club_id').references(() => club.id, { onDelete: 'set null' }),
    startsAt: integer('starts_at', { mode: 'timestamp_ms' }).notNull(),
    endsAt: integer('ends_at', { mode: 'timestamp_ms' }).notNull(),
    theme: text('theme', { enum: THEME_IDS }).notNull().default('mustard'),
    description: text('description'),
    removedAt: integer('removed_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [index('challenge_ends_idx').on(t.endsAt), index('challenge_club_idx').on(t.clubId)],
)

export const challengeParticipant = sqliteTable(
  'challenge_participant',
  {
    id: id(),
    challengeId: text('challenge_id')
      .notNull()
      .references(() => challenge.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** In the challenge's unit; moved by src/server/points.server.ts when reading is logged. */
    progress: integer('progress').notNull().default(0),
    /** Set once when progress first reaches the target (badge and points are given then). */
    completedAt: integer('completed_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('challenge_participant_idx').on(t.challengeId, t.userId),
    index('challenge_participant_user_idx').on(t.userId),
    index('challenge_participant_rank_idx').on(t.challengeId, t.progress),
  ],
)

export const NOTIFICATION_TYPES = [
  /** System: sent once when sign-up is finished. */
  'welcome',
  /** To the host: someone registered, asked to join or joined the waitlist. */
  'new_registration',
  /** To the host: a guest withdrew. */
  'registration_cancelled',
  /** To a guest: the host confirmed their place. */
  'registration_confirmed',
  /** To a guest: the host moved them to the waitlist. */
  'registration_waitlisted',
  /** To a guest: the host reserved a place for them (HST-01). */
  'slot_reserved',
  /** To every guest: the host changed the time or the place. */
  'event_updated',
  /** To every guest: the host cancelled the event. */
  'event_cancelled',
  /** To the host and every guest: a moderator took the event down. */
  'event_removed',
  /** To a confirmed guest, a day before the event starts. */
  'event_reminder',
  // The types below carry their own text (body) and link instead of an event and an actor.
  /** Book swap: a request, or the owner's answer. */
  'swap',
  /** To a host: someone registered. */
  'reg',
  /** Approvals: requests waiting for a host, or a request sent. */
  'approve',
  /** A reply in a thread the person started or answered. */
  'reply',
  /** A club vote opened or closed. */
  'poll',
  /** A reminder about a session. */
  'remind',
  /** A request to review a session the person attended. */
  'review',
  /** A badge was earned, or a book finished. */
  'badge',
  /** News from a club the person follows or joined. */
  'club',
  /** Payment: a receipt to check, or the host's answer. */
  'pay',
  /** Waitlist: joined, or moved up. */
  'wait',
  /** Something went through: registered, approved, published. */
  'ok',
  /** Challenge news. */
  'ch',
] as const

export const notification = sqliteTable(
  'notification',
  {
    id: id(),
    /** Who receives it. */
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    type: text('type', { enum: NOTIFICATION_TYPES }).notNull(),
    /** The event it is about; null for system notifications. */
    eventId: text('event_id').references(() => event.id, { onDelete: 'cascade' }),
    /** The person whose action caused it; null for system notifications. */
    actorId: text('actor_id').references(() => user.id, { onDelete: 'cascade' }),
    /** Ready-to-show text, for the types that carry their own. Null: built from type + event. */
    body: text('body'),
    /** In-app path to open, e.g. "/e/some-slug/manage?tab=guests". */
    link: text('link'),
    readAt: integer('read_at', { mode: 'timestamp_ms' }),
    /**
     * When the email for this notification was sent, or decided against. Null means it
     * is still waiting for the scheduled job (src/server/jobs.server.ts), which makes
     * this table the email outbox: a notification is written with the change that
     * caused it, and the email follows even if the first send fails.
     */
    emailedAt: integer('emailed_at', { mode: 'timestamp_ms' }),
    emailAttempts: integer('email_attempts').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index('notification_user_idx').on(t.userId, t.createdAt),
    index('notification_email_idx').on(t.emailedAt, t.createdAt),
  ],
)

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

export const conversation = sqliteTable(
  'conversation',
  {
    id: id(),
    /**
     * direct: two people. group: people picked by whoever started it.
     * event and club: everyone registered for the event or in the club, checked when read.
     */
    kind: text('kind', { enum: ['direct', 'group', 'event', 'club'] }).notNull(),
    eventId: text('event_id').references(() => event.id, { onDelete: 'cascade' }),
    clubId: text('club_id').references(() => club.id, { onDelete: 'cascade' }),
    /** Both user ids of a direct chat, sorted and joined, so a pair has one conversation. */
    directKey: text('direct_key'),
    /** A note pinned at the top of the chat, e.g. the venue and how to find the room. */
    pinnedNote: text('pinned_note'),
    createdAt: createdAt(),
    lastMessageAt: integer('last_message_at', { mode: 'timestamp_ms' }),
  },
  (t) => [
    uniqueIndex('conversation_event_idx').on(t.eventId),
    uniqueIndex('conversation_club_idx').on(t.clubId),
    uniqueIndex('conversation_direct_idx').on(t.directKey),
  ],
)

export const conversationMember = sqliteTable(
  'conversation_member',
  {
    id: id(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversation.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** Messages after this are unread for the member. */
    lastReadAt: integer('last_read_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('conversation_member_idx').on(t.conversationId, t.userId),
    index('conversation_member_user_idx').on(t.userId),
  ],
)

export const message = sqliteTable(
  'message',
  {
    id: id(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversation.id, { onDelete: 'cascade' }),
    senderId: text('sender_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index('message_conversation_idx').on(t.conversationId, t.createdAt)],
)

/**
 * Fixed-window counters for abuse limits: sign-in requests by IP and by email, and
 * per-person caps on messages, uploads and new events. Written by one upsert per check
 * (src/server/rate-limit.server.ts); old rows are safe to delete at any time.
 */
export const rateLimit = sqliteTable('rate_limit', {
  key: text('key').primaryKey(),
  /** Start of the current window, in milliseconds. */
  windowStart: integer('window_start').notNull(),
  count: integer('count').notNull(),
})

// ---------------------------------------------------------------------------
// Moderation: reports from people, blocks between people, and a record of what
// moderators did.

export const REPORT_TARGETS = [
  'user',
  'event',
  'club',
  'club_post',
  'message',
  'book_thread',
  'thread_reply',
  'quote',
  'swap_listing',
  'challenge',
  'book',
] as const
export const REPORT_REASONS = ['spam', 'harassment', 'inappropriate', 'scam', 'other'] as const

export const report = sqliteTable(
  'report',
  {
    id: id(),
    reporterId: text('reporter_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    targetType: text('target_type', { enum: REPORT_TARGETS }).notNull(),
    /** Id of the reported row. Not a foreign key: it points at one of several tables. */
    targetId: text('target_id').notNull(),
    reason: text('reason', { enum: REPORT_REASONS }).notNull(),
    details: text('details'),
    /** `actioned`: content removed or account suspended. `dismissed`: nothing wrong. */
    status: text('status', { enum: ['open', 'actioned', 'dismissed'] })
      .notNull()
      .default('open'),
    resolvedBy: text('resolved_by').references(() => user.id, { onDelete: 'set null' }),
    resolvedAt: integer('resolved_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [
    // One report per person per thing; reporting again updates it.
    uniqueIndex('report_reporter_target_idx').on(t.reporterId, t.targetType, t.targetId),
    index('report_status_idx').on(t.status, t.createdAt),
    index('report_target_idx').on(t.targetType, t.targetId),
  ],
)

/** `blockerId` does not want to hear from `blockedId`. Neither can start a chat with the other. */
export const block = sqliteTable(
  'block',
  {
    id: id(),
    blockerId: text('blocker_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    blockedId: text('blocked_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('block_pair_idx').on(t.blockerId, t.blockedId),
    index('block_blocked_idx').on(t.blockedId),
  ],
)

/** What moderators did, kept even if the moderator's account is later deleted. */
export const auditLog = sqliteTable(
  'audit_log',
  {
    id: id(),
    actorId: text('actor_id').references(() => user.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    detail: text('detail'),
    createdAt: createdAt(),
  },
  (t) => [index('audit_log_created_idx').on(t.createdAt)],
)
