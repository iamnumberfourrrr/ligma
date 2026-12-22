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
    /** Set when a moderator takes the club down; it then reads as missing. */
    removedAt: integer('removed_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('club_owner_idx').on(t.ownerId)],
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
    /** Set when a moderator takes the post down. */
    removedAt: integer('removed_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [index('club_post_club_idx').on(t.clubId, t.createdAt)],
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
    /** R2 object key for the cover image. */
    coverImageKey: text('cover_image_key'),
    /** Null means unlimited. */
    capacity: integer('capacity'),
    requiresApproval: integer('requires_approval', { mode: 'boolean' }).notNull().default(false),
    /** Price in VND; 0 means free (CRE-03). */
    priceVnd: integer('price_vnd').notNull().default(0),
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
  ],
)

export const registration = sqliteTable(
  'registration',
  {
    id: id(),
    eventId: text('event_id')
      .notNull()
      .references(() => event.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /**
     * pending: waiting for the host's approval. confirmed: holds a slot.
     * waitlisted: the event was full. cancelled: the guest withdrew.
     */
    status: text('status', {
      enum: ['pending', 'confirmed', 'waitlisted', 'cancelled'],
    }).notNull(),
    /** Set by the host after the event ends (HST-02). */
    noShow: integer('no_show', { mode: 'boolean' }).notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('registration_event_user_idx').on(t.eventId, t.userId),
    index('registration_user_idx').on(t.userId),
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

export const REPORT_TARGETS = ['user', 'event', 'club', 'club_post', 'message'] as const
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
