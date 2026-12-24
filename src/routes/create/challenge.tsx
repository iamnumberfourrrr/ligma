import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { NewBookButton, useBooksWithAdded } from '#/components/new-book'
import { Form, Icon, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { THEMES, type ThemeId, themeName } from '#/lib/catalog'
import { todayKey } from '#/lib/format'
import { announceReadingChanged } from '#/lib/reading'
import { createChallenge } from '#/server/challenges'
import { listManagedClubs } from '#/server/clubs'
import { listBookOptions } from '#/server/shelf'

export const Route = createFileRoute('/create/challenge')({
  validateSearch: (search: Record<string, unknown>): { club?: string } =>
    typeof search.club === 'string' && search.club ? { club: search.club.slice(0, 64) } : {},
  beforeLoad: ({ context }) => {
    if (!context.user) throw redirect({ to: '/signin', search: { redirect: '/create/challenge' } })
  },
  loader: async () => {
    const [books, clubs] = await Promise.all([listBookOptions(), listManagedClubs()])
    return { books, clubs }
  },
  component: NewChallenge,
})

type Kind = 'books' | 'streak' | 'finish'

/** The day `days` after today (Vietnam time) as YYYY-MM-DD, for the date field. */
function dayAhead(days: number): string {
  const at = new Date(`${todayKey()}T00:00:00Z`).getTime() + days * 86_400_000
  return new Date(at).toISOString().slice(0, 10)
}

function NewChallenge() {
  const { t, locale } = useI18n()
  const { books: catalogue, clubs } = Route.useLoaderData()
  const [books, keepBook] = useBooksWithAdded(catalogue, (book) => ({
    ...book,
    done: false,
    myPage: null,
  }))
  const search = Route.useSearch()
  const router = useRouter()
  const toast = useToast()
  const [theme, setTheme] = useState<ThemeId>('mustard')
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<Kind>('books')
  const [target, setTarget] = useState('12')
  const [bookId, setBookId] = useState(books[0]?.id ?? '')
  const [clubId, setClubId] = useState(clubs.some((c) => c.id === search.club) ? search.club : '')
  const [endDay, setEndDay] = useState(() => dayAhead(60))
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (!title.trim() || busy) return
    setBusy(true)
    try {
      const { id } = await createChallenge({
        data: {
          title,
          kind,
          target: Number(target) || 1,
          bookId: kind === 'finish' ? bookId : null,
          clubId: clubId || null,
          endDay,
          theme,
          description,
        },
      })
      toast(t('create.challenge.launched'))
      announceReadingChanged()
      await router.invalidate()
      await router.navigate({ to: '/ch/$id', params: { id } })
    } catch (error) {
      toast(
        error instanceof Error && error.message.includes('INVALID_END')
          ? t('create.challenge.errorEnd')
          : error instanceof Error && error.message.includes('RATE_LIMITED')
            ? t('create.challenge.errorLimit')
            : t('ui.error'),
      )
      setBusy(false)
    }
  }

  return (
    <AppFrame title={t('challenge.create')} back="/create" tab="create" noAd>
      {/* biome-ignore lint/a11y/useSemanticElements: a row of swatches, styled as one control. */}
      <div className="sws" role="group" aria-label={t('create.challenge.theme')}>
        {THEMES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`swt c-${item.id}`}
            aria-pressed={theme === item.id}
            aria-label={themeName(item.id, locale)}
            onClick={() => setTheme(item.id)}
          />
        ))}
      </div>
      <Form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <label className="f">
          {t('create.challenge.name')}
          <input
            className="in"
            required
            maxLength={100}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('create.challenge.namePlaceholder')}
          />
        </label>
        <label className="f">
          {t('create.challenge.type')}
          <select className="in" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            <option value="books">{t('create.challenge.kindBooks')}</option>
            <option value="streak">{t('create.challenge.kindStreak')}</option>
            <option value="finish">{t('create.challenge.kindFinish')}</option>
          </select>
        </label>
        {kind === 'finish' ? (
          <>
            <label className="f">
              {t('create.challenge.book')}
              <select className="in" value={bookId} onChange={(e) => setBookId(e.target.value)}>
                {books.map((book) => (
                  <option key={book.id} value={book.id}>
                    {book.title}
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
          </>
        ) : (
          <label className="f">
            {t('create.challenge.target')} ({t(kind === 'books' ? 'unit.books' : 'unit.days')})
            <input
              className="in"
              type="number"
              inputMode="numeric"
              min={1}
              max={kind === 'streak' ? 366 : 1000}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          </label>
        )}
        <div className="g2">
          <label className="f">
            {t('create.challenge.ends')}
            <input
              className="in"
              type="date"
              min={dayAhead(1)}
              value={endDay}
              onChange={(e) => setEndDay(e.target.value)}
            />
          </label>
          <label className="f">
            {t('noun.clubs')}
            <select className="in" value={clubId} onChange={(e) => setClubId(e.target.value)}>
              <option value="">{t('create.challenge.open')}</option>
              {clubs.map((club) => (
                <option key={club.id} value={club.id}>
                  {club.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="f">
          {t('create.challenge.description')}
          <textarea
            className="in"
            maxLength={1000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <button type="submit" className="btn wide big" disabled={busy}>
          <Icon name="trophy" />
          {t('create.challenge.launch')}
        </button>
      </Form>
    </AppFrame>
  )
}
