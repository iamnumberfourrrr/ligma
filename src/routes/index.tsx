import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { HrefLink } from '#/components/href-link'
import {
  DayGroups,
  EventCover,
  EventRow,
  Icon,
  ProgressCard,
  Section,
  Stars,
  useToast,
} from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { formatName } from '#/lib/catalog'
import { featureHref, LOOP_STEPS } from '#/lib/feature-map'
import { hm, shortDate } from '#/lib/format'
import { dismissGuide, getHome, type HomeData } from '#/server/home'

export const Route = createFileRoute('/')({
  loader: () => getHome(),
  component: Home,
})

/** Where a visitor's choice to hide the guide is kept; a reader's is on their account. */
const GUIDE_KEY = 'ligma-guide-dismissed'

/** The deep red band that introduces the app: the six-step loop and the feature map. */
function Guide({ examples, signedIn }: { examples: HomeData['examples']; signedIn: boolean }) {
  const { t } = useI18n()
  const router = useRouter()
  const toast = useToast()
  const [hidden, setHidden] = useState(false)
  // A visitor's choice lives in this browser, so it is only known after hydration.
  useEffect(() => {
    if (signedIn) return
    try {
      if (localStorage.getItem(GUIDE_KEY)) setHidden(true)
    } catch {}
  }, [signedIn])
  if (hidden) return null

  function hide() {
    setHidden(true)
    if (!signedIn) {
      try {
        localStorage.setItem(GUIDE_KEY, '1')
      } catch {}
      return
    }
    dismissGuide()
      .then(() => router.invalidate())
      .catch(() => {
        setHidden(false)
        toast(t('home.guideFailed'))
      })
  }

  return (
    <section className="guide">
      <button type="button" className="ib x" aria-label={t('home.guideHide')} onClick={hide}>
        <Icon name="x" />
      </button>
      <h2>{t('home.guideTitle')}</h2>
      <p>{t('home.guideBody')}</p>
      <ol className="loop" aria-label={t('home.guideSteps')}>
        {LOOP_STEPS.map((step, index) => (
          <li key={step.key}>
            <HrefLink href={featureHref(step.target, examples, signedIn)}>
              <b>{index + 1}</b>
              {t(`home.step.${step.key}` as MessageKey)}
            </HrefLink>
          </li>
        ))}
      </ol>
      <Link to="/features" className="btn gilt s">
        <Icon name="list-details" />
        {t('nav.featureMap')}
      </Link>
    </section>
  )
}

function Home() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const { user } = Route.useRouteContext()
  const { near, upcoming, mine, examples } = Route.useLoaderData()

  // WIRE(book): replace with `const openLog = useLogSheet()` from '#/components/log-sheet'
  // (returns `(bookId?: string) => void`). Until then the button opens the book's page.
  const openLog = (bookId: string) => {
    const slug = mine?.reading.find((entry) => entry.book.id === bookId)?.book.slug
    if (slug) void navigate({ to: '/b/$slug', params: { slug } })
  }

  return (
    <AppFrame title={t('home.title')} tab="home">
      {!user && (
        <p className="note">
          {t('home.signedOutHint')}{' '}
          <Link to="/signin" search={{ redirect: '/' }}>
            {t('nav.signIn')}
          </Link>
        </p>
      )}
      {!mine?.guideDismissed && <Guide examples={examples} signedIn={Boolean(user)} />}
      {mine && (
        <Section title={t('shelf.reading')} link={<Link to="/profile">{t('noun.shelf')}</Link>}>
          <p className="streak">
            <Icon name="flame" />
            <b>{t('home.streak', { n: mine.streak })}</b>
            <span className="muted sm">
              · {t('home.booksYear', { done: mine.booksThisYear, goal: mine.yearlyGoal })}
            </span>
          </p>
          {mine.reading.length === 0 ? (
            <p className="muted">{t('home.nothingReading')}</p>
          ) : (
            mine.reading.map((entry) => (
              <ProgressCard key={entry.book.id} progress={entry} onLog={openLog} />
            ))
          )}
        </Section>
      )}
      <Section title={t('home.near')} link={<Link to="/discover">{t('ui.seeAll')}</Link>}>
        {near.length === 0 ? (
          <p className="muted">{t('home.nearEmpty')}</p>
        ) : (
          <div className="rail">
            {near.map((event) => (
              <Link key={event.slug} to="/e/$slug" params={{ slug: event.slug }} className="feat">
                <EventCover event={event} size="lg" />
                <span className="fm">
                  <b>
                    {shortDate(event.startsAt, locale, event.timezone)} ·{' '}
                    {hm(event.startsAt, event.timezone)}
                  </b>
                  <span>
                    {formatName(event.format, locale)} ·{' '}
                    {event.capacity === null
                      ? t('ui.spotsUnlimited', { taken: event.taken })
                      : t('ui.spots', { taken: event.taken, total: event.capacity })}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </Section>
      {mine && mine.tickets.length > 0 && (
        <Section title={t('home.tickets')}>
          {mine.tickets.map((event) => (
            <EventRow key={event.slug} event={event} />
          ))}
        </Section>
      )}
      {mine && mine.hosting.length > 0 && (
        <Section title={t('home.hosting')}>
          {mine.hosting.map(({ row, pending }) => (
            <div className="hostrow" key={row.slug}>
              <EventRow event={row} />
              <Link to="/e/$slug/manage" params={{ slug: row.slug }} className="btn s line">
                <Icon name="adjustments" />
                {t('ui.manage')}
                {pending > 0 && (
                  <span className="cnt">
                    {pending}
                    <span className="sr-only">
                      {' '}
                      {t('home.pendingGuests', { n: pending }).replace(/^\d+\s*/, '')}
                    </span>
                  </span>
                )}
              </Link>
            </div>
          ))}
        </Section>
      )}
      {mine && mine.toReview.length > 0 && (
        <Section title={t('home.toReview')}>
          {mine.toReview.map((event) => (
            <Link key={event.slug} to="/e/$slug" params={{ slug: event.slug }} className="card rv">
              <EventCover event={event} size="xs" />
              <div className="grow">
                <b>{event.title}</b>
                <p className="muted sm">
                  {event.hostLabel} · {shortDate(event.startsAt, locale, event.timezone)}
                </p>
              </div>
              <Stars value={0} />
            </Link>
          ))}
        </Section>
      )}
      {mine && mine.followed.length > 0 && (
        <Section title={t('home.followed')}>
          {mine.followed.map((event) => (
            <EventRow key={event.slug} event={event} />
          ))}
        </Section>
      )}
      <Section title={t('ui.upcoming')}>
        <DayGroups events={upcoming} />
      </Section>
    </AppFrame>
  )
}
