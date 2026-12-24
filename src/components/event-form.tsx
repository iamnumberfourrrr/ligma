import { type ReactNode, useState } from 'react'
import { Cover, Form, Icon, Tag, Toggle, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { CITIES, FORMATS, formatName, THEMES, type ThemeId } from '#/lib/catalog'
import {
  type BankInput,
  costCheck,
  costCheckText,
  descriptionTemplate,
  type EventFormError,
  type EventFormErrors,
  type EventFormField,
  type EventFormInput,
  MAX_CAPACITY,
  MAX_COST_LINES,
  MAX_TICKET_TYPES,
  MIN_CAPACITY,
  parseEventForm,
} from '#/lib/event-form'
import { zonedTime } from '#/lib/events'
import { shortDate } from '#/lib/format'
import { BANKS } from '#/lib/vietqr'
import type { EventFormOptions, SaveEventResult } from '#/server/events'
import { NewBookButton, useBooksWithAdded } from './new-book'

const ERROR_TEXT: Record<EventFormField, Partial<Record<EventFormError, MessageKey>>> = {
  title: { required: 'create.event.errorTitle', tooLong: 'create.event.errorTitleLong' },
  date: {
    required: 'create.event.errorDate',
    invalidTime: 'create.event.errorDate',
    inPast: 'create.event.errorPast',
  },
  capacity: {
    invalidNumber: 'create.event.errorCapacity',
    belowConfirmed: 'create.event.errorCapacityBelow',
  },
  tickets: { required: 'create.event.errorTickets', invalidNumber: 'create.event.errorTickets' },
  cost: { invalidNumber: 'create.event.errorCost' },
  onlineUrl: { invalidUrl: 'create.event.errorUrl' },
  discount: { invalidNumber: 'create.event.errorDiscount' },
  bank: { required: 'create.event.errorBank', invalidNumber: 'create.event.errorBank' },
}
const FIELD_ORDER: EventFormField[] = [
  'title',
  'date',
  'onlineUrl',
  'capacity',
  'tickets',
  'discount',
  'cost',
  'bank',
]

function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed in as children.
    <label className="f">
      {label}
      {children}
    </label>
  )
}

/**
 * The session form, shared by the create and edit screens: a live cover preview, the
 * cloth, what and when and where, registration rules, tickets with their cost breakdown,
 * and the description. The screen supplies the starting values and what saving means.
 */
export function EventForm({
  initial,
  options,
  mode,
  submitLabel,
  note,
  keepStart,
  confirmed = 0,
  onSave,
}: {
  initial: EventFormInput
  options: EventFormOptions
  mode: 'create' | 'edit'
  submitLabel: string
  /** A line above the button, e.g. what guests will be told. */
  note?: string
  /** When editing: the saved start, which may stay in the past. */
  keepStart?: Date
  /** When editing: seats already confirmed, the floor for the capacity. */
  confirmed?: number
  /** Saves the form. Throwing shows the general "not saved" message. */
  onSave: (form: EventFormInput) => Promise<SaveEventResult>
}) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const [form, setForm] = useState<EventFormInput>(initial)
  const [errors, setErrors] = useState<EventFormErrors>({})
  const [busy, setBusy] = useState(false)
  // Bank details are asked for when a ticket has a price and none are saved yet.
  const [editBank, setEditBank] = useState(false)
  const [bank, setBank] = useState<BankInput>({
    bin: BANKS[0].bin,
    accountNumber: '',
    accountName: '',
  })

  const set = <K extends keyof EventFormInput>(key: K, value: EventFormInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }))
  const clear = (field: EventFormField) =>
    setErrors((current) => (field in current ? { ...current, [field]: undefined } : current))

  const [books, keepBook] = useBooksWithAdded(options.books, ({ id, title, pages }) => ({
    id,
    title,
    pages,
  }))
  const book = books.find((item) => item.id === form.bookId) ?? null
  const paid = form.tickets.some((ticket) => /[1-9]/.test(ticket.price))
  const needBank = paid && (!options.bank || editBank)
  const check = costCheck(form.cost, form.tickets)

  const title = form.title.trim() || t('create.event.previewTitle')
  const startsAt = /^\d{4}-\d{2}-\d{2}$/.test(form.date)
    ? zonedTime(
        form.date,
        /^\d{2}:\d{2}$/.test(form.start) ? form.start : '19:00',
        'Asia/Ho_Chi_Minh',
      )
    : null
  const errorText = (field: EventFormField) => {
    const code = errors[field]
    const key = code && ERROR_TEXT[field][code]
    return key ? t(key, { n: confirmed, min: MIN_CAPACITY, max: MAX_CAPACITY }) : null
  }
  const errorLine = (field: EventFormField) => {
    const text = errorText(field)
    return text ? (
      <p className="warnline" role="alert" id={`err-${field}`}>
        <Icon name="alert-triangle" />
        {text}
      </p>
    ) : null
  }

  function pickBook(chosen: { id: string; pages: number } | null) {
    setForm((current) => ({
      ...current,
      bookId: chosen?.id ?? null,
      pageFrom: '1',
      pageTo: chosen ? String(Math.round(chosen.pages / 2)) : current.pageTo,
      // A session about a book is a discussion unless the host says otherwise.
      format: chosen && current.format === 'silent' ? 'discuss' : current.format,
    }))
  }

  function fail(found: EventFormErrors) {
    setErrors(found)
    const first = FIELD_ORDER.find((field) => found[field])
    if (!first) return
    const code = found[first]
    const key = code && ERROR_TEXT[first][code]
    if (key) toast(t(key, { n: confirmed, min: MIN_CAPACITY, max: MAX_CAPACITY }))
    requestAnimationFrame(() =>
      document.getElementById(`err-${first}`)?.scrollIntoView({ block: 'center' }),
    )
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    const payload: EventFormInput = { ...form, bank: needBank ? bank : null }
    const parsed = parseEventForm(payload, new Date(), undefined, {
      keepStart,
      bookPages: book?.pages,
      hasBank: Boolean(options.bank),
    })
    if (!parsed.ok) return fail(parsed.errors)
    setErrors({})
    setBusy(true)
    try {
      const result = await onSave(payload)
      if (result.ok) return
      if (result.reason === 'invalid') fail(result.errors)
      else if (result.reason === 'belowConfirmed') fail({ capacity: 'belowConfirmed' })
      else toast(t('create.event.errorTicketInUse'))
    } catch (error) {
      const reason = error instanceof Error ? error.message : ''
      toast(
        t(
          reason.includes('RATE_LIMITED')
            ? 'create.event.errorLimit'
            : reason.includes('PROFILE_INCOMPLETE')
              ? 'create.event.errorProfile'
              : 'create.event.errorSave',
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="pvw">
        <Cover title={title} theme={form.theme as ThemeId} size="md" />
        <div>
          <p className="muted sm">{t('create.event.preview')}</p>
          <b>{title}</b>
          <p className="muted sm">
            {formatName(form.format, locale)}
            {book ? ` · ${book.title}` : ''}
          </p>
          <p className="muted sm">
            {startsAt && !Number.isNaN(startsAt.getTime())
              ? `${shortDate(startsAt, locale)} · ${form.start}–${form.end}`
              : ''}
          </p>
          <p className="muted sm">
            {form.online
              ? form.onlineKind === 'zoom'
                ? 'Zoom'
                : 'Google Meet'
              : form.venue || '—'}
          </p>
        </div>
      </div>

      <p className="f">{t('create.event.cloth')}</p>
      <div className="sws">
        {THEMES.map((theme) => (
          <button
            key={theme.id}
            type="button"
            className={`swt c-${theme.id}`}
            aria-pressed={form.theme === theme.id}
            title={theme[locale]}
            aria-label={theme[locale]}
            onClick={() => set('theme', theme.id)}
          />
        ))}
      </div>

      <Form onSubmit={submit} noValidate>
        <Field label={t('create.event.name')}>
          <input
            className="in"
            value={form.title}
            maxLength={120}
            required
            placeholder={t('create.event.namePlaceholder')}
            aria-invalid={errors.title ? true : undefined}
            onChange={(e) => {
              set('title', e.target.value)
              clear('title')
            }}
          />
        </Field>
        {errorLine('title')}

        <div className="g2">
          <Field label={t('label.format')}>
            <select
              className="in"
              value={form.format}
              onChange={(e) => set('format', e.target.value)}
            >
              {FORMATS.map((format) => (
                <option key={format.id} value={format.id}>
                  {format[locale]}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('create.event.book')}>
            <select
              className="in"
              value={form.bookId ?? ''}
              onChange={(e) => pickBook(books.find((item) => item.id === e.target.value) ?? null)}
            >
              <option value="">{t('create.event.noBook')}</option>
              {books.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <NewBookButton
          onDone={(added) => {
            keepBook(added)
            pickBook(added)
          }}
        />
        {book && (
          <>
            <div className="g2">
              <Field label={t('create.event.pageFrom')}>
                <input
                  className="in"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={book.pages}
                  value={form.pageFrom}
                  onChange={(e) => set('pageFrom', e.target.value)}
                />
              </Field>
              <Field
                label={
                  <>
                    {t('create.event.pageTo')} <span className="muted sm">/ {book.pages}</span>
                  </>
                }
              >
                <input
                  className="in"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={book.pages}
                  value={form.pageTo}
                  onChange={(e) => set('pageTo', e.target.value)}
                />
              </Field>
            </div>
            <p className="muted sm">{t('create.event.rangeHint')}</p>
          </>
        )}

        <div className="g3">
          <Field label={t('create.event.date')}>
            <input
              className="in"
              type="date"
              value={form.date}
              required
              aria-invalid={errors.date ? true : undefined}
              onChange={(e) => {
                set('date', e.target.value)
                clear('date')
              }}
            />
          </Field>
          <Field label={t('create.event.start')}>
            <input
              className="in"
              type="time"
              value={form.start}
              required
              onChange={(e) => {
                set('start', e.target.value)
                clear('date')
              }}
            />
          </Field>
          <Field label={t('create.event.end')}>
            <input
              className="in"
              type="time"
              value={form.end}
              onChange={(e) => set('end', e.target.value)}
            />
          </Field>
        </div>
        {errorLine('date')}

        <Field label={t('create.event.calendar')}>
          <select
            className="in"
            value={form.clubId ?? ''}
            onChange={(e) => set('clubId', e.target.value || null)}
          >
            <option value="">{t('create.event.myCalendar')}</option>
            {options.clubs.map((club) => (
              <option key={club.id} value={club.id}>
                {club.name}
              </option>
            ))}
          </select>
        </Field>

        <Toggle
          label={t('create.event.online')}
          hint={t('create.event.onlineHint')}
          checked={form.online}
          onChange={(value) => set('online', value)}
        />
        {form.online ? (
          <>
            <div className="g2">
              <Field label={t('create.event.platform')}>
                <select
                  className="in"
                  value={form.onlineKind}
                  onChange={(e) => set('onlineKind', e.target.value)}
                >
                  <option value="meet">Google Meet</option>
                  <option value="zoom">Zoom</option>
                </select>
              </Field>
              <Field label={t('create.event.link')}>
                <input
                  className="in"
                  type="url"
                  inputMode="url"
                  value={form.onlineUrl}
                  maxLength={300}
                  placeholder={form.onlineKind === 'zoom' ? 'zoom.us/j/…' : 'meet.google.com/…'}
                  aria-invalid={errors.onlineUrl ? true : undefined}
                  onChange={(e) => {
                    set('onlineUrl', e.target.value)
                    clear('onlineUrl')
                  }}
                />
              </Field>
            </div>
            <p className="muted sm">{t('create.event.linkHint')}</p>
            {errorLine('onlineUrl')}
          </>
        ) : (
          <>
            <div className="g2">
              <Field label={t('label.where')}>
                <input
                  className="in"
                  value={form.venue}
                  maxLength={120}
                  placeholder="Quán cà phê Gác Nhỏ"
                  onChange={(e) => set('venue', e.target.value)}
                />
              </Field>
              <Field label={t('create.event.city')}>
                <select
                  className="in"
                  value={form.city}
                  onChange={(e) => set('city', e.target.value)}
                >
                  {CITIES.map((city) => (
                    <option key={city}>{city}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label={t('create.event.address')}>
              <input
                className="in"
                value={form.address}
                maxLength={200}
                placeholder="102 Võ Văn Tần, Quận 3"
                onChange={(e) => set('address', e.target.value)}
              />
            </Field>
          </>
        )}

        <h3 className="fh">{t('create.event.registration')}</h3>
        <Field label={t('create.event.capacity')}>
          <input
            className="in"
            type="number"
            inputMode="numeric"
            min={MIN_CAPACITY}
            max={MAX_CAPACITY}
            value={form.capacity}
            aria-invalid={errors.capacity ? true : undefined}
            onChange={(e) => {
              set('capacity', e.target.value)
              clear('capacity')
            }}
          />
        </Field>
        {errorLine('capacity')}
        <Toggle
          label={t('create.event.approval')}
          hint={t('create.event.approvalHint')}
          checked={form.requiresApproval}
          onChange={(value) => set('requiresApproval', value)}
        />
        <Toggle
          label={t('create.event.waitlist')}
          hint={t('create.event.waitlistHint')}
          checked={form.waitlistEnabled}
          onChange={(value) => set('waitlistEnabled', value)}
        />
        <Toggle
          label={t('create.event.showGuests')}
          hint={t('create.event.showGuestsHint')}
          checked={form.showGuests}
          onChange={(value) => set('showGuests', value)}
        />

        <h3 className="fh">{t('create.event.tickets')}</h3>
        {form.tickets.map((ticket, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity but their place.
          <div className="tkrow" key={index}>
            <input
              className="in"
              value={ticket.name}
              maxLength={60}
              aria-label={t('create.event.ticketName')}
              onChange={(e) =>
                set(
                  'tickets',
                  form.tickets.map((row, i) =>
                    i === index ? { ...row, name: e.target.value } : row,
                  ),
                )
              }
            />
            <input
              className="in"
              type="number"
              inputMode="numeric"
              min={0}
              step={1000}
              value={ticket.price}
              aria-label={
                ticket.groupSize > 1 ? t('create.event.pairPrice') : t('create.event.ticketPrice')
              }
              onChange={(e) => {
                set(
                  'tickets',
                  form.tickets.map((row, i) =>
                    i === index ? { ...row, price: e.target.value } : row,
                  ),
                )
                clear('tickets')
              }}
            />
            <button
              type="button"
              className="ib"
              aria-label={t('create.event.removeTicket')}
              disabled={form.tickets.length < 2}
              onClick={() =>
                set(
                  'tickets',
                  form.tickets.filter((_, i) => i !== index),
                )
              }
            >
              <Icon name="trash" />
            </button>
          </div>
        ))}
        {form.tickets.some((ticket) => ticket.groupSize > 1) && (
          <p className="muted sm">{t('create.event.pairHint')}</p>
        )}
        {errorLine('tickets')}
        <div className="row">
          <button
            type="button"
            className="btn s line"
            disabled={form.tickets.length >= MAX_TICKET_TYPES}
            onClick={() =>
              set('tickets', [
                ...form.tickets,
                { name: t('create.event.ticketDefault'), price: '0', groupSize: 1 },
              ])
            }
          >
            <Icon name="plus" />
            {t('create.event.addTicket')}
          </button>
          <button
            type="button"
            className="btn s line"
            disabled={form.tickets.length >= MAX_TICKET_TYPES}
            onClick={() =>
              set('tickets', [
                ...form.tickets,
                { name: t('create.event.pairDefault'), price: '0', groupSize: 2 },
              ])
            }
          >
            <Icon name="users" />
            {t('create.event.addPair')}
          </button>
        </div>
        {mode === 'create' && (
          <>
            <div className="g2">
              <Field label={t('create.event.code')}>
                <input
                  className="in"
                  value={form.discountCode}
                  maxLength={24}
                  placeholder="BANMOI"
                  autoCapitalize="characters"
                  onChange={(e) => {
                    set('discountCode', e.target.value.toUpperCase())
                    clear('discount')
                  }}
                />
              </Field>
              <Field label={t('create.event.percent')}>
                <input
                  className="in"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={100}
                  value={form.discountPercent}
                  onChange={(e) => {
                    set('discountPercent', e.target.value)
                    clear('discount')
                  }}
                />
              </Field>
            </div>
            {errorLine('discount')}
          </>
        )}

        {paid &&
          (needBank ? (
            <>
              <h3 className="fh">{t('create.event.bankTitle')}</h3>
              <p className="muted sm">{t('create.event.bankHint')}</p>
              <div className="g2">
                <Field label={t('create.event.bank')}>
                  <select
                    className="in"
                    value={bank.bin}
                    onChange={(e) => setBank({ ...bank, bin: e.target.value })}
                  >
                    {BANKS.map((item) => (
                      <option key={item.bin} value={item.bin}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t('create.event.bankAccount')}>
                  <input
                    className="in"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={24}
                    value={bank.accountNumber}
                    aria-invalid={errors.bank ? true : undefined}
                    onChange={(e) => {
                      setBank({ ...bank, accountNumber: e.target.value })
                      clear('bank')
                    }}
                  />
                </Field>
              </div>
              <Field label={t('create.event.bankHolder')}>
                <input
                  className="in"
                  autoComplete="off"
                  maxLength={60}
                  placeholder="NGUYEN VAN A"
                  value={bank.accountName}
                  onChange={(e) => {
                    setBank({ ...bank, accountName: e.target.value })
                    clear('bank')
                  }}
                />
              </Field>
              {errorLine('bank')}
            </>
          ) : (
            options.bank && (
              <p className="note">
                <Icon name="qrcode" />{' '}
                {t('create.event.bankSaved', {
                  bank: options.bank.bankName,
                  ending: options.bank.accountEnding,
                })}{' '}
                <button type="button" className="lnk" onClick={() => setEditBank(true)}>
                  {t('create.event.bankChange')}
                </button>
              </p>
            )
          ))}

        <h3 className="fh">
          {t('label.costCovers')} <span className="muted sm">({t('create.event.costShown')})</span>
        </h3>
        {form.cost.map((line, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity but their place.
          <div className="tkrow" key={index}>
            <input
              className="in"
              value={line.label}
              maxLength={80}
              aria-label={t('create.event.costLabel')}
              placeholder={t('create.event.costPlaceholder')}
              onChange={(e) =>
                set(
                  'cost',
                  form.cost.map((row, i) =>
                    i === index ? { ...row, label: e.target.value } : row,
                  ),
                )
              }
            />
            <input
              className="in"
              type="number"
              inputMode="numeric"
              min={0}
              step={1000}
              value={line.amount}
              aria-label={t('create.event.costAmount')}
              onChange={(e) => {
                set(
                  'cost',
                  form.cost.map((row, i) =>
                    i === index ? { ...row, amount: e.target.value } : row,
                  ),
                )
                clear('cost')
              }}
            />
            <button
              type="button"
              className="ib"
              aria-label={t('create.event.removeCost')}
              onClick={() =>
                set(
                  'cost',
                  form.cost.filter((_, i) => i !== index),
                )
              }
            >
              <Icon name="trash" />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn s line"
          style={{ marginTop: 10 }}
          disabled={form.cost.length >= MAX_COST_LINES}
          onClick={() => set('cost', [...form.cost, { label: '', amount: '0' }])}
        >
          <Icon name="plus" />
          {t('create.event.addCost')}
        </button>
        <p className="sm" aria-live="polite">
          {check && (
            <Tag tone={check.ok ? 'ok' : 'warn'} icon={check.ok ? 'check' : 'alert-triangle'}>
              {costCheckText(check, locale)}
            </Tag>
          )}
        </p>
        {errorLine('cost')}

        <h3 className="fh">{t('create.event.detailsTitle')}</h3>
        <Field label={t('label.bring')}>
          <input
            className="in"
            value={form.bring}
            maxLength={200}
            onChange={(e) => set('bring', e.target.value)}
          />
        </Field>
        <Field label={t('label.cancellation')}>
          <input
            className="in"
            value={form.cancellationPolicy}
            maxLength={300}
            onChange={(e) => set('cancellationPolicy', e.target.value)}
          />
        </Field>
        <Field label={t('create.event.description')}>
          <textarea
            className="in"
            value={form.description}
            maxLength={4000}
            rows={6}
            placeholder={t('create.event.descriptionPlaceholder')}
            onChange={(e) => set('description', e.target.value)}
          />
        </Field>
        <button
          type="button"
          className="btn s line"
          onClick={() =>
            set(
              'description',
              descriptionTemplate(locale, {
                format: form.format,
                book,
                pageFrom: form.pageFrom,
                pageTo: form.pageTo,
              }),
            )
          }
        >
          <Icon name="sparkles" />
          {t('create.event.template')}
        </button>
        {note && <p className="muted sm">{note}</p>}
        <button type="submit" className={`btn wide big ${busy ? 'busy' : ''}`} disabled={busy}>
          <Icon name="send" />
          {busy ? t('create.event.saving') : submitLabel}
        </button>
      </Form>
    </>
  )
}
