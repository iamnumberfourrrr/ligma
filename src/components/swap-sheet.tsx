import { Link, useRouteContext, useRouter } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import { ReportButton } from '#/components/report-button'
import { Avatar, BookCover, Icon, Tag, useSheet, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { SWAP_KIND_LOOK } from '#/lib/catalog'
import { ago, dmy, shortDate } from '#/lib/format'
import { openChat, sendMessage } from '#/server/chat'
import {
  acceptSwapRequest,
  cancelSwapRequest,
  deleteSwap,
  getSwap,
  requestSwap,
  returnSwap,
  type SwapDetail,
} from '#/server/swaps'
import { useReadingRefresh } from './log-sheet'

/**
 * Opens a listing's sheet: ask for the book, withdraw, or (for the owner) accept a
 * request, mark it returned, remove the listing.
 *
 *   const openSwap = useSwapSheet()
 *   <SwapRow swap={row} onOpen={openSwap} />
 */
export function useSwapSheet(): (id: string) => void {
  const sheet = useSheet()
  const { t } = useI18n()
  return useCallback(
    (id: string) => sheet.open((close) => <SwapSheet id={id} close={close} />, t('swap.title')),
    [sheet, t],
  )
}

function SwapSheet({ id, close }: { id: string; close: () => void }) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const router = useRouter()
  const refresh = useReadingRefresh()
  const { user } = useRouteContext({ from: '__root__' })
  const [swap, setSwap] = useState<SwapDetail | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)

  const load = useCallback(
    () =>
      getSwap({ data: { id } })
        .then(setSwap)
        .catch(() => setSwap(null)),
    [id],
  )
  useEffect(() => {
    void load()
  }, [load])

  if (swap === undefined) {
    return (
      <p className="muted" aria-busy="true">
        {t('book.loading')}
      </p>
    )
  }
  if (swap === null) {
    return (
      <>
        <h2 className="sht">{t('swap.title')}</h2>
        <p className="muted">{t('swap.gone')}</p>
        <button type="button" className="btn wide" onClick={close}>
          {t('ui.close')}
        </button>
      </>
    )
  }
  const look = SWAP_KIND_LOOK[swap.kind]

  /** Runs one action, then shows the listing's new state here and in the lists behind. */
  async function act(run: () => Promise<unknown>, done?: string, thenClose = false) {
    if (busy) return
    setBusy(true)
    try {
      await run()
      if (done) toast(done)
      refresh()
      if (thenClose) close()
      else await load()
    } catch {
      toast(t('ui.error'))
    } finally {
      setBusy(false)
    }
  }

  async function message(userId: string) {
    if (!user) return
    try {
      const chat = await openChat({ data: { kind: 'people', userIds: [userId] } })
      close()
      await router.navigate({ to: '/chat/$id', params: { id: chat.id } })
    } catch {
      toast(t('swap.chatFailed'))
    }
  }

  async function request() {
    if (!user) {
      close()
      await router.navigate({ to: '/signin', search: { redirect: router.state.location.href } })
      return
    }
    await act(async () => {
      const sent = await requestSwap({ data: { id } })
      // A first message to the owner, so the hand-over can be arranged. The request
      // stands even when the chat cannot be opened (a block, a limit).
      try {
        const chat = await openChat({ data: { kind: 'people', userIds: [sent.ownerId] } })
        await sendMessage({
          data: { id: chat.id, body: t(`swap.hello.${sent.kind}`, { title: sent.title }) },
        })
      } catch {}
    }, t('swap.requestSent'))
  }

  return (
    <>
      <div className="shead">
        <BookCover book={swap.book} size="md" />
        <div className="grow">
          <Tag tone={look.tone}>{t(`kind.${swap.kind}`)}</Tag>
          <h2 className="sht">{swap.book.title}</h2>
          <p className="muted sm">{swap.book.author}</p>
          <p className="hrow sm">
            <Avatar
              name={swap.owner.name}
              hue={swap.owner.hue}
              image={swap.owner.image}
              size="sm"
            />
            {swap.owner.name}
            {swap.city ? ` · ${swap.city}` : ''}
          </p>
        </div>
      </div>
      <dl className="det">
        <dt>{t('swap.condition')}</dt>
        <dd>{swap.condition || t('ui.none')}</dd>
        <dt>{t('swap.note')}</dt>
        <dd>{swap.note || t('ui.none')}</dd>
        <dt>{t('swap.handover')}</dt>
        <dd>
          {swap.pickup ? (
            <>
              <Link to="/e/$slug" params={{ slug: swap.pickup.slug }} onClick={close}>
                {swap.pickup.title}
              </Link>{' '}
              · {shortDate(swap.pickup.startsAt, locale, swap.pickup.timezone)}
            </>
          ) : (
            t('swap.byMessage')
          )}
        </dd>
      </dl>

      {swap.isMine ? (
        <>
          {swap.status === 'lent' && (
            <>
              <p className="note">
                {t('swap.lentTo', {
                  name: swap.borrower?.name ?? '',
                  date: swap.dueAt ? dmy(swap.dueAt, locale) : '',
                })}
              </p>
              <button
                type="button"
                className="btn wide"
                disabled={busy}
                onClick={() => act(() => returnSwap({ data: { id } }), t('swap.returned'))}
              >
                <Icon name="check" />
                {t('swap.gotBack')}
              </button>
            </>
          )}
          {swap.status === 'given' && (
            <p className="note">{t('swap.givenTo', { name: swap.borrowerName ?? '' })}</p>
          )}
          {swap.requests.length > 0 ? (
            <>
              <p className="f">{t('swap.requests')}</p>
              {swap.requests.map((request) => (
                <div className="li" key={request.user.id}>
                  <Avatar
                    name={request.user.name}
                    hue={request.user.hue}
                    image={request.user.image}
                  />
                  <div className="grow">
                    <b>{request.user.name}</b>
                    <p className="muted sm">{ago(request.at, locale)}</p>
                  </div>
                  <button
                    type="button"
                    className="btn s"
                    disabled={busy}
                    onClick={() =>
                      act(
                        () => acceptSwapRequest({ data: { id, userId: request.user.id } }),
                        t('swap.acceptedToast', { name: request.user.name }),
                      )
                    }
                  >
                    {t('swap.accept')}
                  </button>
                  <button
                    type="button"
                    className="ib"
                    aria-label={t('swap.messageTo', { name: request.user.name })}
                    onClick={() => message(request.user.id)}
                  >
                    <Icon name="message-circle" />
                  </button>
                </div>
              ))}
            </>
          ) : (
            swap.status === 'open' && <p className="muted sm">{t('swap.noRequests')}</p>
          )}
          <button
            type="button"
            className="btn line wide"
            disabled={busy}
            onClick={() => act(() => deleteSwap({ data: { id } }), t('swap.removed'), true)}
          >
            <Icon name="trash" />
            {t('swap.remove')}
          </button>
        </>
      ) : swap.myRequest ? (
        <>
          <p className="tags">
            <Tag tone={swap.myRequest === 'ok' ? 'ok' : swap.myRequest === 'no' ? '' : 'warn'}>
              {t(
                swap.myRequest === 'ok'
                  ? 'swap.stateAccepted'
                  : swap.myRequest === 'no'
                    ? 'swap.stateDeclined'
                    : 'swap.stateWaiting',
              )}
            </Tag>
            {swap.myRequest === 'ok' && swap.status === 'lent' && swap.dueAt && (
              <Tag>{t('swap.dueBack', { date: dmy(swap.dueAt, locale) })}</Tag>
            )}
          </p>
          <div className="row">
            <button type="button" className="btn" onClick={() => message(swap.owner.id)}>
              <Icon name="message-circle" />
              {t('ui.message')}
            </button>
            {swap.myRequest === 'pending' && (
              <button
                type="button"
                className="btn line"
                disabled={busy}
                onClick={() => act(() => cancelSwapRequest({ data: { id } }))}
              >
                {t('swap.withdraw')}
              </button>
            )}
          </div>
        </>
      ) : swap.status === 'open' ? (
        <button type="button" className="btn wide" disabled={busy} onClick={request}>
          <Icon name="hand-finger" />
          {t(`swap.ask.${swap.kind}`)}
        </button>
      ) : null}

      <Link
        to="/b/$slug"
        params={{ slug: swap.book.slug }}
        className="btn line wide"
        onClick={close}
      >
        <Icon name="book" />
        {t('swap.bookPage')}
      </Link>
      {user && !swap.isMine && (
        <div className="center">
          <ReportButton targetType="swap_listing" targetId={swap.id} label={t('swap.report')} />
        </div>
      )}
    </>
  )
}
