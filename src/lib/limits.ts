/**
 * How often one person may do something that costs money, sends email or reaches other
 * people. `max` actions per `window` seconds; accounts younger than a day get `maxNew`,
 * because sign-up is open and a fresh account is the cheapest way to spam.
 */
export type LimitRule = { window: number; max: number; maxNew: number }

const MINUTE = 60
const HOUR = 3600
const DAY = 86_400

export const LIMITS = {
  message: { window: MINUTE, max: 30, maxNew: 10 },
  messageDaily: { window: DAY, max: 1500, maxNew: 150 },
  openChat: { window: HOUR, max: 30, maxNew: 5 },
  upload: { window: HOUR, max: 40, maxNew: 10 },
  createEvent: { window: DAY, max: 10, maxNew: 2 },
  createClub: { window: DAY, max: 3, maxNew: 1 },
  clubPost: { window: DAY, max: 20, maxNew: 5 },
  /** Light club writes: join, follow, like, vote, answer a request, edit a pinned note. */
  clubAction: { window: MINUTE, max: 60, maxNew: 20 },
  clubPoll: { window: DAY, max: 10, maxNew: 3 },
  /** Books added to the shared catalogue. Finding a duplicate does not count. */
  addBook: { window: DAY, max: 10, maxNew: 3 },
  register: { window: HOUR, max: 30, maxNew: 10 },
  reserveSlot: { window: HOUR, max: 30, maxNew: 5 },
  searchPeople: { window: MINUTE, max: 40, maxNew: 20 },
} as const satisfies Record<string, LimitRule>

export type LimitedAction = keyof typeof LIMITS

/** Sign-in codes sent to one address, whoever asks: stops using the app to flood an inbox. */
export const OTP_PER_EMAIL = { window: HOUR, max: 5 }

/**
 * Emails sent to one address somebody typed (a host's invitation, a guest's ticket link),
 * whoever asks: the same guard as OTP_PER_EMAIL, for mail that is not a sign-in code.
 */
export const EMAIL_PER_ADDRESS = { window: HOUR, max: 5 }

export const NEW_ACCOUNT_MS = DAY * 1000

export function limitFor(action: LimitedAction, isNew: boolean): { window: number; max: number } {
  const rule = LIMITS[action]
  return { window: rule.window, max: isNew ? rule.maxNew : rule.max }
}
