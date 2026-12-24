import { Link } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import { ChallengeCard, Icon, Section } from '#/components/ui'
import { useI18n } from '#/i18n'
import { READING_CHANGED } from '#/lib/reading'
import type { ChallengeCardVM } from '#/lib/view-models'
import { listChallenges } from '#/server/challenges'

// WIRE(discover): mount <ChallengesTab /> for /discover?tab=challenges in src/routes/discover.tsx.
/** Discover > Challenges: create, the ones you joined, and all the rest. Fetches its own data. */
export function ChallengesTab() {
  const { t } = useI18n()
  const [data, setData] = useState<{ joined: ChallengeCardVM[]; others: ChallengeCardVM[] } | null>(
    null,
  )
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => {
    listChallenges()
      .then((value) => {
        setData(value)
        setFailed(false)
      })
      .catch(() => setFailed(true))
  }, [])
  useEffect(() => {
    load()
    window.addEventListener(READING_CHANGED, load)
    return () => window.removeEventListener(READING_CHANGED, load)
  }, [load])

  return (
    <>
      <Link to="/create/challenge" className="btn line wide">
        <Icon name="circle-plus" />
        {t('challenge.createCta')}
      </Link>
      {failed && !data ? (
        <p className="muted">{t('ui.error')}</p>
      ) : !data ? (
        <p className="muted" aria-busy="true">
          {t('challenge.loading')}
        </p>
      ) : (
        <>
          {data.joined.length > 0 && (
            <Section title={t('challenge.youJoined')}>
              {data.joined.map((challenge) => (
                <ChallengeCard key={challenge.id} challenge={challenge} />
              ))}
            </Section>
          )}
          <Section title={t('challenge.all')}>
            {data.others.length === 0 ? (
              <p className="muted">{t('ui.none')}</p>
            ) : (
              data.others.map((challenge) => (
                <ChallengeCard key={challenge.id} challenge={challenge} />
              ))
            )}
          </Section>
        </>
      )}
    </>
  )
}
