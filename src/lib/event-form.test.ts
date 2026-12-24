import { describe, expect, it } from 'vitest'
import {
  costCheck,
  descriptionTemplate,
  type EventFormInput,
  eventToFormInput,
  newEventForm,
  parseEventForm,
  scheduleChanged,
  toLocalInput,
} from './event-form'

const now = new Date('2026-12-11T05:00:00Z')
const base: EventFormInput = {
  ...newEventForm({ now }),
  title: '  Đọc   sách cuối tuần ',
  date: '2026-12-20',
  start: '18:00',
  end: '20:00',
  venue: 'Quán cà phê',
  capacity: '',
}
const bank = { bin: '970436', accountNumber: '0123 456 789', accountName: 'Nguyễn Văn A' }

function parsed(input: EventFormInput, options = {}) {
  const result = parseEventForm(input, now, undefined, options)
  if (!result.ok) throw new Error(`expected a valid form: ${JSON.stringify(result.errors)}`)
  return result
}

describe('newEventForm', () => {
  it('starts three days out with a free seat and the defaults of the reference', () => {
    const form = newEventForm({ now })
    expect(form.date).toBe('2026-12-14')
    expect(form).toMatchObject({ start: '19:00', end: '21:00', capacity: '20', format: 'silent' })
    expect(form.tickets).toEqual([{ name: 'Chỗ ngồi', price: '0', groupSize: 1 }])
  })

  it('takes the club’s cloth, city and current book', () => {
    const form = newEventForm({
      now,
      city: 'Hà Nội',
      club: { id: 'c1', city: 'Đà Nẵng', theme: 'teal', currentBookId: 'b1' },
      clubBook: { id: 'b1', pages: 400 },
    })
    expect(form).toMatchObject({ clubId: 'c1', city: 'Đà Nẵng', theme: 'teal', bookId: 'b1' })
    expect(form.pageTo).toBe('120')
  })

  it('makes a discussion of half the book when a book is preselected', () => {
    const form = newEventForm({ now, book: { id: 'b2', pages: 301 } })
    expect(form).toMatchObject({ format: 'discuss', bookId: 'b2', pageFrom: '1', pageTo: '151' })
  })
})

describe('parseEventForm', () => {
  it('reads times in the Vietnam zone and defaults to free and unlimited', () => {
    const { value, tickets, paid } = parsed(base)
    expect(value.title).toBe('Đọc sách cuối tuần')
    expect(value.startsAt.toISOString()).toBe('2026-12-20T11:00:00.000Z')
    expect(value.endsAt?.toISOString()).toBe('2026-12-20T13:00:00.000Z')
    expect(value.priceVnd).toBe(0)
    expect(value.capacity).toBeNull()
    expect(value.locationAddress).toBeNull()
    expect(tickets).toHaveLength(1)
    expect(paid).toBe(false)
  })

  it('gives two hours when the end is missing or not after the start', () => {
    expect(parsed({ ...base, end: '' }).value.endsAt?.toISOString()).toBe(
      '2026-12-20T13:00:00.000Z',
    )
    expect(parsed({ ...base, end: '17:00' }).value.endsAt?.toISOString()).toBe(
      '2026-12-20T13:00:00.000Z',
    )
  })

  it('keeps the lowest and highest ticket price, and pair tickets', () => {
    const { value, tickets } = parsed(
      {
        ...base,
        tickets: [
          { name: 'Chỗ ngồi', price: '50.000', groupSize: 1 },
          { name: '', price: '90000', groupSize: 2 },
        ],
      },
      { hasBank: true },
    )
    expect([value.priceVnd, value.priceMaxVnd]).toEqual([50_000, 90_000])
    expect(tickets[1]).toEqual({ id: null, name: 'Vé', priceVnd: 90_000, groupSize: 2 })
  })

  it('needs bank details for a paid ticket unless the host has them', () => {
    const paidForm = { ...base, tickets: [{ name: 'Vé', price: '40000', groupSize: 1 }] }
    const missing = parseEventForm(paidForm, now)
    expect(missing.ok === false && missing.errors.bank).toBe('required')
    const bad = parseEventForm({ ...paidForm, bank: { ...bank, accountNumber: '12' } }, now)
    expect(bad.ok === false && bad.errors.bank).toBe('invalidNumber')
    expect(parsed(paidForm, { hasBank: true }).bank).toBeNull()
    expect(parsed({ ...paidForm, bank }).bank).toEqual({
      bankBin: '970436',
      bankName: 'Vietcombank',
      bankAccountNumber: '0123456789',
      bankAccountName: 'NGUYEN VAN A',
    })
    // A free event ignores bank details altogether.
    expect(parsed({ ...base, bank }).bank).toBeNull()
  })

  it('reports each invalid field', () => {
    const result = parseEventForm(
      {
        ...base,
        title: ' ',
        date: '2026-12-01',
        capacity: '1',
        tickets: [{ name: 'Vé', price: 'abc', groupSize: 1 }],
        cost: [{ label: 'Trà', amount: 'x' }],
        online: true,
        onlineUrl: 'not a url',
        discountCode: 'a b',
      },
      now,
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.errors).toEqual({
      title: 'required',
      date: 'inPast',
      capacity: 'invalidNumber',
      tickets: 'invalidNumber',
      cost: 'invalidNumber',
      onlineUrl: 'invalidUrl',
      discount: 'invalidNumber',
    })
  })

  it('clamps the page range to the book and drops it without one', () => {
    const withBook = parsed(
      { ...base, bookId: 'b1', pageFrom: '0', pageTo: '999' },
      { bookPages: 320 },
    ).value
    expect([withBook.pageFrom, withBook.pageTo]).toEqual([1, 320])
    const swapped = parsed({ ...base, bookId: 'b1', pageFrom: '80', pageTo: '20' }).value
    expect([swapped.pageFrom, swapped.pageTo]).toEqual([80, 80])
    const none = parsed({ ...base, bookId: null, pageFrom: '5', pageTo: '9' }).value
    expect([none.bookId, none.pageFrom, none.pageTo]).toEqual([null, null, null])
  })

  it('stores an online session with its platform, link and the Online city', () => {
    const { value } = parsed({
      ...base,
      online: true,
      onlineKind: 'zoom',
      onlineUrl: 'zoom.us/j/123',
      venue: 'ignored',
      address: 'ignored',
    })
    expect(value).toMatchObject({
      onlineKind: 'zoom',
      onlineUrl: 'https://zoom.us/j/123',
      locationName: 'Zoom',
      locationAddress: null,
      city: 'Online',
    })
    expect(parsed(base).value.onlineKind).toBeNull()
  })

  it('reads the discount code upper case and keeps cost lines with a label', () => {
    const result = parsed({
      ...base,
      discountCode: ' banmoi ',
      discountPercent: '15',
      cost: [
        { label: 'Đồ uống', amount: '30000' },
        { label: ' ', amount: '5000' },
      ],
    })
    expect(result.discount).toEqual({ code: 'BANMOI', percent: 15 })
    expect(result.value.costBreakdown).toEqual([{ label: 'Đồ uống', amountVnd: 30_000 }])
  })

  it('lets an event that has begun be saved without moving its start', () => {
    const started = parsed(base).value.startsAt
    const later = new Date(started.getTime() + 60_000)
    expect(parseEventForm(base, later).ok).toBe(false)
    expect(parseEventForm(base, later, undefined, { keepStart: started }).ok).toBe(true)
  })
})

describe('costCheck', () => {
  const tickets = [{ name: 'Vé', price: '40000', groupSize: 1 }]
  it('is silent with no costs', () => {
    expect(costCheck([], tickets)).toBeNull()
    expect(costCheck([{ label: 'x', amount: '' }], tickets)).toBeNull()
  })
  it('compares the sum with the first ticket price', () => {
    const cost = [
      { label: 'Đồ uống', amount: '30000' },
      { label: 'Phí', amount: '10.000' },
    ]
    expect(costCheck(cost, tickets)).toEqual({ ok: true, sum: 40_000, price: 40_000 })
    expect(costCheck(cost.slice(0, 1), tickets)).toEqual({ ok: false, sum: 30_000, price: 40_000 })
  })
})

describe('descriptionTemplate', () => {
  it('mentions the book and its range only when there is one', () => {
    const withBook = descriptionTemplate('en', {
      format: 'discuss',
      book: { title: 'Dune' },
      pageFrom: '1',
      pageTo: '120',
    })
    expect(withBook).toContain('Format: Book discussion.')
    expect(withBook).toContain('Book: Dune, pages 1–120.')
    const without = descriptionTemplate('vi', { format: 'silent' })
    expect(without).toContain('Hình thức: Đọc im lặng.')
    expect(without).not.toContain('Sách:')
  })
})

describe('eventToFormInput', () => {
  it('round-trips a saved event with its tickets', () => {
    const first = parsed(
      {
        ...base,
        capacity: '24',
        bookId: 'b1',
        pageFrom: '10',
        pageTo: '90',
        cost: [{ label: 'Trà', amount: '20000' }],
        tickets: [{ name: 'Chỗ ngồi', price: '20000', groupSize: 1 }],
      },
      { hasBank: true },
    )
    const form = eventToFormInput(first.value, [
      { id: 't1', name: 'Chỗ ngồi', priceVnd: 20_000, groupSize: 1 },
    ])
    expect(form).toMatchObject({ date: '2026-12-20', start: '18:00', end: '20:00', capacity: '24' })
    expect(form.tickets).toEqual([{ id: 't1', name: 'Chỗ ngồi', price: '20000', groupSize: 1 }])
    const again = parsed(form, { hasBank: true })
    expect(again.value).toEqual(first.value)
    expect(again.tickets[0]?.id).toBe('t1')
  })
})

describe('scheduleChanged and toLocalInput', () => {
  it('notices a new time or place only', () => {
    const before = parsed(base).value
    expect(scheduleChanged(before, { ...before })).toBe(false)
    expect(scheduleChanged(before, { ...before, locationName: 'Thư viện' })).toBe(true)
    expect(scheduleChanged(before, parsed({ ...base, start: '18:30' }).value)).toBe(true)
  })
  it('formats an instant for a datetime-local input in Vietnam time', () => {
    expect(toLocalInput(new Date('2026-12-20T11:00:00Z'))).toBe('2026-12-20T18:00')
  })
})
