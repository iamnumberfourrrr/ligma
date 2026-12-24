/** Pure rules of the registration sheet, shared by the browser and the server. */

export const MAX_QUANTITY = 4

/** Where a guest came from: the vocabulary of registration.source and event_view.source. */
export const SOURCES = ['discover', 'link', 'club', 'zalo', 'facebook', 'email', 'invite'] as const
export type Source = (typeof SOURCES)[number]

/** A `?src=` value as a known source; anything else counts as a plain link. */
export const sourceOf = (value: unknown): Source =>
  SOURCES.find((source) => source === value) ?? 'link'

/** 1 to 4 tickets; a pair (or any group) ticket is always bought one at a time. */
export function clampQuantity(quantity: unknown, groupSize = 1): number {
  if (groupSize > 1) return 1
  const n = Math.round(Number(quantity))
  return Number.isFinite(n) ? Math.max(1, Math.min(MAX_QUANTITY, n)) : 1
}

/**
 * What a guest owes: the ticket price times the quantity (a pair ticket's price already
 * covers the pair), less the discount rounded to the dong.
 */
export function orderTotal(input: {
  priceVnd: number
  groupSize?: number
  quantity?: number
  discountPercent?: number | null
}): { subtotal: number; discount: number; total: number; quantity: number; seats: number } {
  const groupSize = Math.max(1, input.groupSize ?? 1)
  const quantity = clampQuantity(input.quantity ?? 1, groupSize)
  const subtotal = Math.max(0, input.priceVnd) * quantity
  const percent = Math.max(0, Math.min(100, input.discountPercent ?? 0))
  const discount = Math.round((subtotal * percent) / 100)
  return { subtotal, discount, total: subtotal - discount, quantity, seats: quantity * groupSize }
}

/** A discount code as stored: trimmed, upper case, at most 24 characters. */
export const normalizeCode = (value: unknown): string =>
  String(value ?? '')
    .trim()
    .toUpperCase()
    .slice(0, 24)

/**
 * A code a host may create: normalised the way a guest's entry is (normalizeCode), so
 * what is stored is what registration looks up. Letters, digits, `-` and `_`, 2 to 24 of
 * them; null when unusable.
 */
export function parseDiscountCode(value: unknown): string | null {
  const code = normalizeCode(value)
  return /^[A-Z0-9_-]{2,24}$/.test(code) ? code : null
}

/** A guest's name and email for a registration without an account, or null when unusable. */
export function parseGuest(input: unknown): { name: string; email: string } | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as { name?: unknown; email?: unknown }
  const name = String(raw.name ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 80)
  const email = String(raw.email ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 254)
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  return { name, email }
}

/** What a new confirmed registration's payment starts as. */
export function initialPayment(
  total: number,
  method: 'qr' | 'cash' | null,
  hasReceipt: boolean,
): { paymentState: 'free' | 'none' | 'receipt'; paymentMethod: 'qr' | 'cash' | null } {
  if (total <= 0) return { paymentState: 'free', paymentMethod: null }
  if (method === 'qr' && hasReceipt) return { paymentState: 'receipt', paymentMethod: 'qr' }
  return { paymentState: 'none', paymentMethod: method }
}
