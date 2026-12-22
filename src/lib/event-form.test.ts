import { describe, expect, it } from 'vitest'
import {
  type EventFormInput,
  eventToFormInput,
  parseEventForm,
  scheduleChanged,
  toLocalInput,
} from './event-form'

const now = new Date('2026-12-11T05:00:00Z')
const base: EventFormInput = {
  title: '  Đọc   sách cuối tuần ',
  startsAt: '2026-12-20T18:00',
  endsAt: '2026-12-20T20:00',
  locationName: 'Quán cà phê',
  locationAddress: '',
  description: '',
  requiresApproval: false,
  price: '',
  capacity: '',
  visibility: 'public',
  coverImageKey: null,
  bankQrKey: null,
  clubId: null,
}
const qr = 'qr/123e4567-e89b-42d3-a456-426614174000'

describe('parseEventForm', () => {
  it('reads times in the Vietnam zone and defaults to free and unlimited', () => {
    const result = parseEventForm(base, now)
    if (!result.ok) throw new Error('expected a valid form')
    expect(result.value.title).toBe('Đọc sách cuối tuần')
    expect(result.value.startsAt.toISOString()).toBe('2026-12-20T11:00:00.000Z')
    expect(result.value.endsAt?.toISOString()).toBe('2026-12-20T13:00:00.000Z')
    expect(result.value.priceVnd).toBe(0)
    expect(result.value.capacity).toBeNull()
    expect(result.value.locationAddress).toBeNull()
  })

  it('accepts prices written with separators', () => {
    const result = parseEventForm({ ...base, price: '50.000', capacity: '30' }, now)
    expect(result.ok && result.value.priceVnd).toBe(50000)
    expect(result.ok && result.value.capacity).toBe(30)
  })

  it('keeps the bank QR only on paid events', () => {
    const free = parseEventForm({ ...base, bankQrKey: qr }, now)
    const paid = parseEventForm({ ...base, price: '50000', bankQrKey: qr }, now)
    expect(free.ok && free.value.bankQrKey).toBeNull()
    expect(paid.ok && paid.value.bankQrKey).toBe(qr)
  })

  it('drops image keys of the wrong kind', () => {
    const result = parseEventForm({ ...base, coverImageKey: qr }, now)
    expect(result.ok && result.value.coverImageKey).toBeNull()
  })

  it('reports each problem on its field', () => {
    const result = parseEventForm(
      {
        ...base,
        title: ' ',
        startsAt: '2026-12-01T18:00',
        endsAt: '2026-12-01T17:00',
        price: 'abc',
        capacity: '0',
      },
      now,
    )
    expect(result).toEqual({
      ok: false,
      errors: {
        title: 'required',
        startsAt: 'inPast',
        endsAt: 'endBeforeStart',
        price: 'invalidNumber',
        capacity: 'invalidNumber',
      },
    })
  })
})

describe('editing an event', () => {
  const saved = parseEventForm({ ...base, price: '50.000', capacity: '12' }, now)
  if (!saved.ok) throw new Error('fixture must parse')

  it('turns a saved event back into the same form values', () => {
    const form = eventToFormInput(saved.value)
    expect(form).toMatchObject({
      startsAt: '2026-12-20T18:00',
      endsAt: '2026-12-20T20:00',
      price: '50000',
      capacity: '12',
    })
    const again = parseEventForm(form, now)
    expect(again.ok && again.value).toEqual(saved.value)
  })

  it('formats a date in the event time zone, not the server one', () => {
    expect(toLocalInput(new Date('2026-12-20T17:30:00Z'))).toBe('2026-12-21T00:30')
  })

  it('lets a started event keep its start, but not move to another past time', () => {
    const later = new Date(saved.value.startsAt.getTime() + 3_600_000)
    const form = eventToFormInput(saved.value)
    expect(parseEventForm(form, later).ok).toBe(false)
    expect(parseEventForm(form, later, undefined, { keepStart: saved.value.startsAt }).ok).toBe(
      true,
    )
    const moved = parseEventForm({ ...form, startsAt: '2026-12-20T18:30' }, later, undefined, {
      keepStart: saved.value.startsAt,
    })
    expect(moved.ok).toBe(false)
  })

  it('counts a new time or place as a change guests must hear about, and nothing else', () => {
    const event = saved.value
    expect(scheduleChanged(event, { ...event, title: 'New', capacity: 5 })).toBe(false)
    expect(scheduleChanged(event, { ...event, locationName: 'Elsewhere' })).toBe(true)
    expect(scheduleChanged(event, { ...event, endsAt: null })).toBe(true)
    expect(
      scheduleChanged(event, { ...event, startsAt: new Date(event.startsAt.getTime() + 1) }),
    ).toBe(true)
  })
})
