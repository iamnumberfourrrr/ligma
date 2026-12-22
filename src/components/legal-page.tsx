import { Link } from '@tanstack/react-router'
import { BackIcon } from '#/components/icons'
import { useI18n } from '#/i18n'
import { LEGAL_UPDATED, type LegalKind, legalDoc } from '#/lib/legal'

/** The privacy notice or the terms: a plain reading page, one column at a readable measure. */
export function LegalPage({ kind, email }: { kind: LegalKind; email: string }) {
  const { t, locale } = useI18n()
  const doc = legalDoc(kind, locale)
  const fill = (text: string) => text.replaceAll('{email}', email)
  const updated = new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${LEGAL_UPDATED}T00:00:00Z`))
  const other = kind === 'privacy' ? 'terms' : 'privacy'

  return (
    <div className="mx-auto min-h-dvh max-w-xl px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-12">
      <Link
        to="/"
        aria-label={t('event.back')}
        className="-ml-2 grid size-11 place-items-center rounded-full hover:bg-sunken"
      >
        <BackIcon />
      </Link>
      <main className="mt-4 max-w-[65ch]">
        <h1 className="font-serif text-3xl leading-[1.1] font-bold">{doc.title}</h1>
        <p className="mt-2 text-sm text-ink-soft">{t('legal.updated', { date: updated })}</p>
        <p className="mt-4 text-lg leading-relaxed">{doc.intro}</p>
        {doc.sections.map((section) => (
          <section key={section.heading} className="mt-7">
            <h2 className="font-serif text-xl font-bold">{section.heading}</h2>
            {section.paragraphs?.map((paragraph) => (
              <p key={paragraph} className="mt-2 leading-relaxed">
                {fill(paragraph)}
              </p>
            ))}
            {section.items && (
              <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed marker:text-ink-soft">
                {section.items.map((item) => (
                  <li key={item}>{fill(item)}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
        <p className="mt-8 border-t border-line pt-4">
          <Link
            to={other === 'terms' ? '/terms' : '/privacy'}
            className="font-bold text-accent underline"
          >
            {t(other === 'terms' ? 'legal.terms' : 'legal.privacy')}
          </Link>
        </p>
      </main>
    </div>
  )
}
