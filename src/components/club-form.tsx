import { useState } from 'react'
import { Form } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { CITIES, clubInitials, GENRES, genreName, ONLINE, THEMES, themeName } from '#/lib/catalog'
import { CLUB_LINE_MAX, CLUB_NAME_MAX, CLUB_TEXT_MAX, type ClubInput, parsePerks } from '#/lib/club'
import { Icon } from './icons'
import { NewBookButton, useBooksWithAdded } from './new-book'
import { Toggle } from './ui/atoms'
import { useToast } from './ui/overlay'

const ERROR: Record<string, MessageKey> = {
  INVALID_NAME: 'club.form.errorName',
  INVALID_PRICE: 'club.form.errorPrice',
  RATE_LIMITED: 'club.form.errorLimit',
  PROFILE_INCOMPLETE: 'club.form.errorProfile',
}

/**
 * The club form of the reference: a live preview of the club's tile on its cloth, the
 * cloth swatches, then name, genre, city, book, description, schedule, venue, rules,
 * the paid tier and whether joining needs approval. Shared by create and edit.
 */
export function ClubForm({
  initial,
  books,
  mode,
  onSubmit,
}: {
  initial: ClubInput
  books: readonly { id: string; title: string }[]
  mode: 'create' | 'edit'
  onSubmit: (club: ClubInput) => Promise<void>
}) {
  const { t, locale } = useI18n()
  const [choices, keepBook] = useBooksWithAdded(books, ({ id, title }) => ({ id, title }))
  const toast = useToast()
  const [form, setForm] = useState(initial)
  const [perksText, setPerksText] = useState(initial.perks.join('\n'))
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof ClubInput>(key: K, value: ClubInput[K]) =>
    setForm((current) => ({ ...current, [key]: value }))

  async function submit() {
    if (!form.name.trim()) {
      document.getElementById('cl-name')?.focus()
      return
    }
    setBusy(true)
    try {
      await onSubmit({ ...form, perks: parsePerks(perksText) })
    } catch (error) {
      const code = error instanceof Error ? error.message : ''
      toast(t(ERROR[code] ?? 'ui.error'))
      setBusy(false)
    }
  }

  return (
    <>
      <div className="pvw">
        <span className={`cb big c-${form.theme}`} aria-hidden="true">
          {clubInitials(form.name || t('club.form.previewInitials'))}
        </span>
        <div>
          <p className="muted sm">{t('club.form.preview')}</p>
          <b>{form.name || t('club.form.previewName')}</b>
          <p className="muted sm">
            {form.city} · {genreName(form.genre, locale)}
          </p>
        </div>
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: a row of swatches, not a form group with a legend. */}
      <div className="sws" role="group" aria-label={t('club.form.cloth')}>
        {THEMES.map((theme) => (
          <button
            key={theme.id}
            type="button"
            className={`swt c-${theme.id}`}
            aria-pressed={form.theme === theme.id}
            aria-label={themeName(theme.id, locale)}
            title={themeName(theme.id, locale)}
            onClick={() => set('theme', theme.id)}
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
          {t('club.form.name')}
          <input
            className="in"
            id="cl-name"
            required
            maxLength={CLUB_NAME_MAX}
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="Hội Đọc Sáng Sớm"
          />
        </label>
        <div className="g2">
          <label className="f">
            {t('club.form.genre')}
            <select
              className="in"
              value={form.genre}
              onChange={(e) =>
                set('genre', GENRES.find((g) => g.id === e.target.value)?.id ?? form.genre)
              }
            >
              {GENRES.map((genre) => (
                <option key={genre.id} value={genre.id}>
                  {genreName(genre.id, locale)}
                </option>
              ))}
            </select>
          </label>
          <label className="f">
            {t('club.form.city')}
            <select className="in" value={form.city} onChange={(e) => set('city', e.target.value)}>
              {[...CITIES, ONLINE].map((city) => (
                <option key={city}>{city}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="f">
          {t(mode === 'create' ? 'club.form.firstBook' : 'club.form.currentBook')}
          <select
            className="in"
            value={form.currentBookId ?? ''}
            onChange={(e) => set('currentBookId', e.target.value || null)}
          >
            <option value="">{t('club.form.chooseLater')}</option>
            {choices.map((book) => (
              <option key={book.id} value={book.id}>
                {book.title}
              </option>
            ))}
          </select>
        </label>
        <NewBookButton
          onDone={(book) => {
            keepBook(book)
            set('currentBookId', book.id)
          }}
        />
        <label className="f">
          {t('club.form.about')}
          <textarea
            className="in"
            maxLength={CLUB_TEXT_MAX}
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
          />
        </label>
        <label className="f">
          {t('club.form.schedule')}
          <input
            className="in"
            maxLength={CLUB_LINE_MAX}
            value={form.schedule}
            onChange={(e) => set('schedule', e.target.value)}
            placeholder="Thứ Bảy tuần 2 và 4, 19:30"
          />
        </label>
        <label className="f">
          {t('club.form.venue')}
          <input
            className="in"
            maxLength={CLUB_LINE_MAX}
            value={form.venue}
            onChange={(e) => set('venue', e.target.value)}
          />
        </label>
        <label className="f">
          {t('club.form.rules')}
          <input
            className="in"
            maxLength={CLUB_LINE_MAX * 2}
            value={form.rules}
            onChange={(e) => set('rules', e.target.value)}
            placeholder="Muốn nói về đoạn sau thì báo spoiler"
          />
        </label>
        <Toggle
          label={t('club.form.paid')}
          hint={t('club.form.paidHint')}
          checked={form.paid}
          onChange={(paid) => set('paid', paid)}
        />
        {form.paid && (
          <>
            <label className="f">
              {t('club.form.price')}
              <input
                className="in"
                type="number"
                inputMode="numeric"
                min={10000}
                step={10000}
                value={form.priceVnd || ''}
                onChange={(e) => set('priceVnd', Number(e.target.value) || 0)}
              />
            </label>
            <label className="f">
              {t('club.form.perks')}
              <textarea
                className="in"
                value={perksText}
                onChange={(e) => setPerksText(e.target.value)}
              />
            </label>
          </>
        )}
        <Toggle
          label={t('club.form.approval')}
          hint={t('club.form.approvalHint')}
          checked={form.joinApproval}
          onChange={(joinApproval) => set('joinApproval', joinApproval)}
        />
        <button type="submit" className="btn wide big" disabled={busy}>
          <Icon name={mode === 'create' ? 'users-group' : 'check'} />
          {t(mode === 'create' ? 'label.createClub' : 'club.form.save')}
        </button>
      </Form>
    </>
  )
}
