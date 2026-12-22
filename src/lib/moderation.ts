import { REPORT_REASONS, REPORT_TARGETS } from '#/db/schema'

export type ReportTarget = (typeof REPORT_TARGETS)[number]
export type ReportReason = (typeof REPORT_REASONS)[number]

export { REPORT_REASONS, REPORT_TARGETS }

export const MAX_REPORT_DETAILS = 1000

export function isReportTarget(value: unknown): value is ReportTarget {
  return REPORT_TARGETS.some((t) => t === value)
}

export function isReportReason(value: unknown): value is ReportReason {
  return REPORT_REASONS.some((r) => r === value)
}

/**
 * Moderators are the accounts whose email is listed in ADMIN_EMAILS (commas or spaces
 * between addresses). Sign-in proves the email, so the list is all the setup there is.
 */
export function isAdminEmail(email: string, list: string | undefined): boolean {
  const mine = email.trim().toLowerCase()
  if (!mine || !list) return false
  return list
    .split(/[\s,;]+/)
    .map((entry) => entry.trim().toLowerCase())
    .some((entry) => entry === mine)
}
