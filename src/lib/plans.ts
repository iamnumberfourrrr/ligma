/** Plans: what each one costs and unlocks. Pure rules, shared by server and UI. */

export type Plan = 'free' | 'supporter'
export type OrgPlan = 'free' | 'pro'

type Planned = { plan?: Plan | null; orgPlan?: OrgPlan | null } | null | undefined

/** Supporter (reader plan): no banner ads, full leaderboards, genre/pace/time-of-day stats. */
export const isSupporter = (user: Planned): boolean => user?.plan === 'supporter'

/** Pro (organiser plan): custom URLs, API and Zapier, a higher blast quota, more club admins. */
export const isPro = (user: Planned): boolean => user?.orgPlan === 'pro'

/** Prices in VND, as shown on /plans. */
export const PLAN_PRICES = {
  supporter: { monthly: 49_000, yearly: 499_000 },
  /** Per month; `yearly` is the monthly price when billed for a year. */
  pro: { monthly: 1_490_000, yearly: 1_290_000 },
} as const

/** Blast sends a host may make in any 7 days. */
export const BLAST_QUOTA = { free: 15, pro: 5000 } as const
/**
 * Pro is still a free switch on /plans (there is no billing yet), so it must not unlock
 * more email: everyone keeps the free quota. Once Pro is paid for, return
 * BLAST_QUOTA.pro for `isPro(user)` here.
 */
export const blastQuota = (_user: Planned): number => BLAST_QUOTA.free

/** Managers a club may have, the owner included. */
export const clubAdminLimit = (user: Planned): number => (isPro(user) ? 5 : 3)

/** Rows of a leaderboard shown clear to people without Supporter; the rest are blurred. */
export const FREE_LEADERBOARD_ROWS = { club: 3, challenge: 5 } as const

/** Reader points given for each thing a reader does. */
export const POINTS = {
  /** Per 10 pages logged, rounded up. */
  pagesPer10: 1,
  finishBook: 50,
  feedback: 10,
  vote: 5,
  reply: 5,
  quote: 5,
  lend: 20,
  challengeDone: 100,
} as const

/** Replies a day that earn POINTS.reply; the rest are welcome and earn nothing. */
export const PAID_REPLIES_PER_DAY = 10
