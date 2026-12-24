import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { NewBookButton, useBooksWithAdded } from '#/components/new-book'
import { BookCover, Form, Icon, Seg, Tag, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { CITIES, type City, SWAP_KIND_LOOK } from '#/lib/catalog'
import { shortDate } from '#/lib/format'
import { announceReadingChanged } from '#/lib/reading'
import { createSwap, getSwapFormOptions } from '#/server/swaps'

export const Route = createFileRoute('/create/swap')({
  validateSearch: (search: Record<string, unknown>): { book?: string } =>
    typeof search.book === 'string' && search.book ? { book: search.book.slice(0, 120) } : {},
  beforeLoad: ({ context }) => {
    if (!context.user) throw redirect({ to: '/signin', search: { redirect: '/create/swap' } })
  },
  loader: () => getSwapFormOptions(),
  component: NewSwap,
})

type Kind = 'lend' | 'swap' | 'give'

function NewSwap() {
  const { t, locale } = useI18n()
  const options = Route.useLoaderData()
  const search = Route.useSearch()
  const router = useRouter()
  const toast = useToast()
  const [books, keepBook] = useBooksWithAdded(options.books, (book) => ({ ...book, done: false }))
  // ?book= takes an id or a slug; otherwise a book the person has finished comes first.
  const initial =
    books.find((b) => b.id === search.book || b.slug === search.book) ??
    books.find((b) => b.done) ??
    books[0]
  const [bookId, setBookId] = useState(initial?.id ?? '')
  const [kind, setKind] = useState<Kind>('lend')
  const [condition, setCondition] = useState(t('create.swap.conditionDefault'))
  const [city, setCity] = useState<City>(CITIES.find((c) => c === options.city) ?? CITIES[0])
  const [pickup, setPickup] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const book = books.find((b) => b.id === bookId) ?? initial
  const events = options.events.filter((event) => event.city === city).slice(0, 8)

  async function submit() {
    if (!book || busy) return
    setBusy(true)
    try {
      await createSwap({
        data: {
          bookId: book.id,
          kind,
          condition,
          city,
          note,
          pickupEventId: events.some((event) => event.id === pickup) ? pickup : null,
        },
      })
      toast(t('create.swap.listed'))
      announceReadingChanged()
      await router.invalidate()
      await router.navigate({ to: '/discover', search: { tab: 'swap' } })
    } catch (error) {
      toast(
        error instanceof Error && error.message.includes('RATE_LIMITED')
          ? t('create.swap.errorLimit')
          : t('ui.error'),
      )
      setBusy(false)
    }
  }

  if (!book) {
    return (
      <AppFrame title={t('swap.create')} back="/create" tab="create" noAd>
        <p className="muted">{t('ui.none')}</p>
      </AppFrame>
    )
  }
  return (
    <AppFrame title={t('swap.create')} back="/create" tab="create" noAd>
      <div className="pvw">
        <BookCover book={book} size="md" />
        <div>
          <p className="muted sm">{t('create.swap.preview')}</p>
          <b>{book.title}</b>
          <p className="muted sm">{book.author}</p>
          <p className="tags">
            <Tag tone={SWAP_KIND_LOOK[kind].tone}>{t(`kind.${kind}`)}</Tag>
          </p>
        </div>
      </div>
      <Form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <label className="f">
          {t('create.swap.book')}
          <select className="in" value={book.id} onChange={(e) => setBookId(e.target.value)}>
            {books.map((option) => (
              <option key={option.id} value={option.id}>
                {option.title}
                {option.done ? ' ✓' : ''}
              </option>
            ))}
          </select>
        </label>
        <NewBookButton
          onDone={(added) => {
            keepBook(added)
            setBookId(added.id)
          }}
        />
        <Seg
          wide
          label={t('swap.kindLabel')}
          value={kind}
          onChange={setKind}
          items={[
            { id: 'lend', label: t('kind.lend') },
            { id: 'swap', label: t('kind.swap') },
            { id: 'give', label: t('kind.give') },
          ]}
        />
        <div className="g2">
          <label className="f">
            {t('swap.condition')}
            <input
              className="in"
              maxLength={80}
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
            />
          </label>
          <label className="f">
            {t('swap.city')}
            <select
              className="in"
              value={city}
              onChange={(e) => {
                setCity(CITIES.find((c) => c === e.target.value) ?? CITIES[0])
                setPickup('')
              }}
            >
              {CITIES.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="f">
          {t('create.swap.pickup')}
          <select className="in" value={pickup} onChange={(e) => setPickup(e.target.value)}>
            <option value="">{t('swap.byMessage')}</option>
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {shortDate(event.startsAt, locale, event.timezone)} · {event.title}
              </option>
            ))}
          </select>
        </label>
        <label className="f">
          {t('swap.note')}
          <input
            className="in"
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t(`create.swap.notePlaceholder.${kind}`)}
          />
        </label>
        <button type="submit" className="btn wide big" disabled={busy}>
          <Icon name="arrows-exchange" />
          {t('create.swap.submit')}
        </button>
      </Form>
    </AppFrame>
  )
}
