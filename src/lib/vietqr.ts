/**
 * The text inside a VietQR code (NAPAS 247, EMVCo format): scanning it in a Vietnamese
 * banking app opens a transfer to the account with the amount and memo filled in.
 */

const field = (id: string, value: string) => `${id}${String(value.length).padStart(2, '0')}${value}`

/** CRC-16/CCITT-FALSE, as EMVCo asks for. */
function crc16(text: string): string {
  let crc = 0xffff
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

export function vietQrPayload(input: {
  /** The bank's 6-digit NAPAS BIN, e.g. 970436 for Vietcombank. */
  bankBin: string
  accountNumber: string
  /** Whole VND; left out of the code when 0, so the payer types it. */
  amountVnd?: number
  /** Transfer memo: ASCII only (see bankText in src/lib/format.ts), at most 50 characters. */
  memo?: string
}): string {
  const account = field('00', input.bankBin) + field('01', input.accountNumber)
  const merchant = field('00', 'A000000727') + field('01', account) + field('02', 'QRIBFTTA')
  const amount = Math.round(input.amountVnd ?? 0)
  const memo = (input.memo ?? '').replace(/[^\x20-\x7e]/g, '').slice(0, 50)
  const body =
    field('00', '01') +
    field('01', amount > 0 ? '12' : '11') +
    field('38', merchant) +
    field('53', '704') +
    (amount > 0 ? field('54', String(amount)) : '') +
    field('58', 'VN') +
    (memo ? field('62', field('08', memo)) : '') +
    '6304'
  return body + crc16(body)
}

/** The transfer memo for a registration: "LG <CODE> <NAME>", ASCII. */
export const transferMemo = (code: string, name: string): string =>
  `LG ${code} ${name}`.replace(/[^\x20-\x7e]/g, '').slice(0, 50)

/** Banks offered when a host enters where guests pay them. `bin` is the NAPAS BIN. */
export const BANKS = [
  { bin: '970436', name: 'Vietcombank' },
  { bin: '970415', name: 'VietinBank' },
  { bin: '970418', name: 'BIDV' },
  { bin: '970405', name: 'Agribank' },
  { bin: '970407', name: 'Techcombank' },
  { bin: '970422', name: 'MB Bank' },
  { bin: '970416', name: 'ACB' },
  { bin: '970432', name: 'VPBank' },
  { bin: '970423', name: 'TPBank' },
  { bin: '970403', name: 'Sacombank' },
  { bin: '970441', name: 'VIB' },
  { bin: '970437', name: 'HDBank' },
] as const
