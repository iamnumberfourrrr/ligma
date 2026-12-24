import { Link } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import { useSwapSheet } from '#/components/swap-sheet'
import { Chips, Icon, Section, SwapRow } from '#/components/ui'
import { useI18n } from '#/i18n'
import { CITIES, ONLINE } from '#/lib/catalog'
import { READING_CHANGED } from '#/lib/reading'
import { listSwaps, type SwapLists } from '#/server/swaps'

type Kind = 'all' | 'lend' | 'swap' | 'give'

// WIRE(discover): mount <SwapTab /> for /discover?tab=swap in src/routes/discover.tsx.
/**
 * Discover > Swap: list a book, filter by kind and city, your listings, your requests
 * and what is on offer. Fetches its own data; a row opens the listing's sheet.
 */
export function SwapTab() {
  const { t } = useI18n()
  const open = useSwapSheet()
  const [data, setData] = useState<SwapLists | null>(null)
  const [failed, setFailed] = useState(false)
  const [kind, setKind] = useState<Kind>('all')
  const [city, setCity] = useState('all')
  const load = useCallback(() => {
    listSwaps()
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

  const available = data?.available.filter(
    (swap) => (kind === 'all' || swap.kind === kind) && (city === 'all' || swap.city === city),
  )
  return (
    <>
      <Link to="/create/swap" className="btn line wide">
        <Icon name="circle-plus" />
        {t('swap.createCta')}
      </Link>
      <Chips
        label={t('swap.kindLabel')}
        value={kind}
        onChange={setKind}
        items={[
          { id: 'all', label: t('ui.all') },
          { id: 'lend', label: t('kind.lend') },
          { id: 'swap', label: t('kind.swap') },
          { id: 'give', label: t('kind.give') },
        ]}
      />
      <Chips
        label={t('swap.city')}
        value={city}
        onChange={setCity}
        items={[
          { id: 'all', label: t('ui.all'), icon: 'world' },
          ...CITIES.map((name) => ({ id: name as string, label: name, icon: 'map-pin' as const })),
          { id: ONLINE, label: ONLINE, icon: 'video' },
        ]}
      />
      {failed && !data ? (
        <p className="muted">{t('ui.error')}</p>
      ) : !data || !available ? (
        <p className="muted" aria-busy="true">
          {t('swap.loading')}
        </p>
      ) : (
        <>
          {data.mine.length > 0 && (
            <Section title={t('swap.yourListings')}>
              {data.mine.map((swap) => (
                <SwapRow key={swap.id} swap={swap} onOpen={open} />
              ))}
            </Section>
          )}
          {data.requested.length > 0 && (
            <Section title={t('swap.yourRequests')}>
              {data.requested.map((swap) => (
                <SwapRow key={swap.id} swap={swap} onOpen={open} />
              ))}
            </Section>
          )}
          <Section title={t('swap.available')}>
            {available.length === 0 ? (
              <p className="muted">{t('ui.none')}</p>
            ) : (
              available.map((swap) => <SwapRow key={swap.id} swap={swap} onOpen={open} />)
            )}
          </Section>
        </>
      )}
    </>
  )
}
