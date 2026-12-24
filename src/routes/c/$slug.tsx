import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { Fragment, type ReactNode, useEffect, useState } from 'react'
import { AppFrame, Missing } from '#/components/app-frame'
import { NewBookButton } from '#/components/new-book'
import { OpenChatButton } from '#/components/open-chat-button'
import { ReportButton } from '#/components/report-button'
import {
  Avatar,
  Bar,
  BookCover,
  ChallengeCard,
  DayGroups,
  Form,
  Icon,
  QR,
  Section,
  Tabs,
  Tag,
  Upsell,
  useCopy,
  useSheet,
  useToast,
} from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { genreName, ONLINE } from '#/lib/catalog'
import { POLL_OPTIONS_MAX, POLL_QUESTION_MAX, POST_MAX } from '#/lib/club'
import { ago, bankText, money, num } from '#/lib/format'
import { uploadImage } from '#/lib/image-upload'
import { mediaUrl } from '#/lib/media'
import { clubMeta, missingMeta } from '#/lib/share-meta'
import { CLUB_TABS, type ClubTab, tabSearch } from '#/lib/tabs'
import { vietQrPayload } from '#/lib/vietqr'
import { listBooks } from '#/server/books'
import {
  addPollOption,
  answerJoinRequest,
  type ClubDetail,
  type ClubMemberVM,
  type ClubPostVM,
  closeClubPoll,
  createClubPost,
  deleteClubPost,
  followClub,
  getClub,
  joinClub,
  leaveClub,
  likeClubPost,
  openClubPoll,
  updateClubMember,
  voteClubPoll,
} from '#/server/clubs'

export const Route = createFileRoute('/c/$slug')({
  validateSearch: (search: Record<string, unknown>) => tabSearch(CLUB_TABS, search.tab),
  loader: ({ params }) => getClub({ data: { slug: params.slug } }),
  head: ({ loaderData, match }) => ({
    meta: loaderData ? clubMeta(loaderData, match.context) : missingMeta(),
  }),
  component: ClubPage,
})

const TAB_LABEL: Record<ClubTab, MessageKey> = {
  calendar: 'club.tabCalendar',
  book: 'club.tabBook',
  members: 'club.tabMembers',
  posts: 'club.tabPosts',
  leaderboard: 'club.tabLeaderboard',
  about: 'club.tabAbout',
}

const ERROR: Record<string, MessageKey> = {
  RATE_LIMITED: 'club.errorLimit',
  ADMIN_LIMIT: 'club.errorAdminLimit',
  POLL_OPEN: 'club.errorPollOpen',
  TOO_FEW_OPTIONS: 'club.errorPollOptions',
  NO_OPTIONS: 'club.errorNoOptions',
  NOT_MEMBER: 'club.errorNotMember',
  SUSPENDED: 'club.errorSuspended',
}

function ClubPage() {
  const club = Route.useLoaderData()
  const { t } = useI18n()
  if (!club) {
    return (
      <AppFrame back="/discover?tab=clubs" tab="discover" noAd>
        <Missing>{t('club.notFound')}</Missing>
      </AppFrame>
    )
  }
  return <ClubView club={club} />
}

/** Runs a club action, reloads the page data and reports a failure in a toast. */
function useAct() {
  const router = useRouter()
  const toast = useToast()
  const { t } = useI18n()
  return async function act<T>(run: () => Promise<T>, done?: string | ((result: T) => string)) {
    try {
      const result = await run()
      await router.invalidate()
      if (done) toast(typeof done === 'string' ? done : done(result))
      return true
    } catch (error) {
      const code = error instanceof Error ? error.message : ''
      toast(t(ERROR[code] ?? 'ui.error'))
      return false
    }
  }
}

/** Sends a signed-out visitor to sign in and back; returns true when they must. */
function useNeedSignIn() {
  const router = useRouter()
  const { user } = Route.useRouteContext()
  return () => {
    if (user) return false
    void router.navigate({ to: '/signin', search: { redirect: router.state.location.href } })
    return true
  }
}

function ClubView({ club }: { club: ClubDetail }) {
  const { t, locale } = useI18n()
  const navigate = Route.useNavigate()
  const { tab = 'calendar' } = Route.useSearch()
  const { user } = Route.useRouteContext()
  const sheet = useSheet()
  const copy = useCopy()
  const act = useAct()
  const needSignIn = useNeedSignIn()
  const [busy, setBusy] = useState(false)

  const isMember = club.my.status === 'active'
  const isAdmin = isMember && club.my.role === 'manager'
  const pending = club.my.status === 'pending'
  const paid = club.tiers.some((tier) => tier.priceVnd > 0)

  async function join(tierId: string | null) {
    setBusy(true)
    await act(
      () => joinClub({ data: { clubId: club.id, tierId } }),
      (result) => t(result.status === 'pending' ? 'club.requestSent' : 'club.welcome'),
    )
    setBusy(false)
  }

  function onJoin() {
    if (needSignIn()) return
    if (isMember || pending) {
      sheet.open(
        (close) => (
          <>
            <h2 className="sht">{club.name}</h2>
            <p className="muted">{t(pending ? 'club.youRequested' : 'club.youAreMember')}</p>
            <button
              type="button"
              className="btn danger wide"
              onClick={() => {
                close()
                void act(() => leaveClub({ data: { clubId: club.id } }))
              }}
            >
              {t(pending ? 'club.cancelRequest' : 'club.leave')}
            </button>
            <button type="button" className="btn line wide" onClick={close}>
              {t('ui.close')}
            </button>
          </>
        ),
        club.name,
      )
      return
    }
    if (!paid) {
      void join(club.tiers[0]?.id ?? null)
      return
    }
    sheet.open(
      (close) => (
        <JoinSheet
          club={club}
          memoName={user?.name ?? ''}
          onJoin={(tierId) => {
            close()
            void join(tierId)
          }}
        />
      ),
      t('club.joinTitle', { name: club.name }),
    )
  }

  function onFollow() {
    if (needSignIn()) return
    const follow = !club.my.following
    void act(
      () => followClub({ data: { clubId: club.id, follow } }),
      follow ? t('club.followed', { name: club.name }) : t('club.unfollowed'),
    )
  }

  return (
    <AppFrame
      back="/discover?tab=clubs"
      tab="discover"
      noAd
      right={
        <button
          type="button"
          className="lang"
          onClick={() => copy(`${window.location.origin}/c/${club.slug}`, t('club.linkCopied'))}
        >
          <Icon name="share" /> {t('ui.share')}
        </button>
      }
    >
      <div className={`cband c-${club.theme}`}>
        <span>{club.name}</span>
      </div>
      <h1 className="et">{club.name}</h1>
      <p className="meta">
        {club.city && (
          <span>
            <Icon name={club.city === ONLINE ? 'video' : 'map-pin'} />
            {club.city}
          </span>
        )}
        {club.genre && (
          <span>
            <Icon name="books" />
            {genreName(club.genre, locale)}
          </span>
        )}
        <span>
          <Icon name="users" />
          {t('ui.members', { n: num(club.members) })}
        </span>
      </p>
      <div className="rep">
        <span>
          <Icon name="star-filled" />
          {club.rating === null ? (
            t('club.noReviews')
          ) : (
            <>
              <b>{club.rating.toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US')}</b>{' '}
              {t('club.reviews', { n: club.reviews })}
            </>
          )}
        </span>
        {club.responseMinutes !== null && (
          <span>
            <Icon name="message" />
            {t('club.replyTime', { n: club.responseMinutes })}
          </span>
        )}
        {club.onTimePercent !== null && (
          <span>
            <Icon name="clock-check" />
            {t('club.onTime', { n: club.onTimePercent })}
          </span>
        )}
      </div>
      <div className="row">
        {!isAdmin && (
          <button
            type="button"
            className={isMember || pending ? 'btn sec2' : 'btn'}
            disabled={busy}
            onClick={onJoin}
          >
            <Icon name={isMember ? 'check' : pending ? 'hourglass' : 'user-plus'} />
            {t(isMember ? 'label.joined' : pending ? 'club.pending' : 'label.joinClub')}
          </button>
        )}
        <button
          type="button"
          className={club.my.following ? 'btn sec2' : 'btn line'}
          onClick={onFollow}
        >
          <Icon name={club.my.following ? 'check' : 'calendar-plus'} />
          {t(club.my.following ? 'label.following' : 'club.follow')}
        </button>
        {isMember && (
          <OpenChatButton
            target={{ kind: 'club', slug: club.slug }}
            label={t('club.chat')}
            className="btn line"
          />
        )}
      </div>

      {isAdmin && <AdminCard club={club} />}

      <Tabs
        label={t('club.tabsLabel')}
        items={CLUB_TABS.map((id) => ({ id, label: t(TAB_LABEL[id]) }))}
        value={tab}
        onChange={(id) =>
          navigate({ search: tabSearch(CLUB_TABS, id), replace: true, resetScroll: false })
        }
      />
      {tab === 'calendar' && <CalendarTab club={club} />}
      {tab === 'book' && <BookTab club={club} canVote={isMember} isAdmin={isAdmin} />}
      {tab === 'members' && <MembersTab club={club} isAdmin={isAdmin} />}
      {tab === 'posts' && <PostsTab club={club} canPost={isMember} />}
      {tab === 'leaderboard' && <LeaderboardTab club={club} />}
      {tab === 'about' && <AboutTab club={club} canReport={Boolean(user) && !isAdmin} />}
    </AppFrame>
  )
}

/** The tier-choice sheet of a club with a paid tier. */
function JoinSheet({
  club,
  memoName,
  onJoin,
}: {
  club: ClubDetail
  memoName: string
  onJoin: (tierId: string) => void
}) {
  const { t, locale } = useI18n()
  const [tierId, setTierId] = useState(club.tiers[0]?.id ?? '')
  const tier = club.tiers.find((item) => item.id === tierId)
  const perMonth = (price: number) => `${money(price, locale)}${t('club.perMonth')}`
  return (
    <>
      <h2 className="sht">{t('club.joinTitle', { name: club.name })}</h2>
      {club.tiers.map((item) => (
        <button
          key={item.id}
          type="button"
          className="opt2"
          aria-pressed={item.id === tierId}
          onClick={() => setTierId(item.id)}
        >
          <span className="grow">
            <b>{item.name}</b>
            {item.perks.length > 0 && <span className="muted sm"> · {item.perks.join(' · ')}</span>}
          </span>
          <b>{item.priceVnd ? perMonth(item.priceVnd) : t('ui.free')}</b>
        </button>
      ))}
      {tier && tier.priceVnd > 0 && (
        <div className="vqr">
          {club.payTo && (
            <QR
              size={120}
              label={t('club.payQr')}
              value={vietQrPayload({
                bankBin: club.payTo.bankBin,
                accountNumber: club.payTo.accountNumber,
                amountVnd: tier.priceVnd,
                memo: bankText(`CLB ${club.name} ${memoName}`),
              })}
            />
          )}
          {club.payTo ? (
            <dl>
              <dt>{t('club.payBank')}</dt>
              <dd>{club.payTo.bankName ?? club.payTo.bankBin}</dd>
              <dt>{t('club.payAccount')}</dt>
              <dd>
                {club.payTo.accountNumber}
                {club.payTo.accountName ? ` · ${club.payTo.accountName}` : ''}
              </dd>
              <dt>{t('club.payAmount')}</dt>
              <dd>
                <b>{perMonth(tier.priceVnd)}</b>
              </dd>
            </dl>
          ) : (
            <p className="sm">{t('club.payLater')}</p>
          )}
        </div>
      )}
      {tier && tier.priceVnd > 0 && club.payTo && <p className="muted sm">{t('club.payHint')}</p>}
      {club.joinApproval && <p className="muted sm">{t('club.approvalNote')}</p>}
      <button type="button" className="btn wide" disabled={!tier} onClick={() => onJoin(tierId)}>
        {tier && tier.priceVnd > 0 && club.payTo ? t('club.paidJoin') : t('label.joinClub')}
      </button>
    </>
  )
}

function AdminCard({ club }: { club: ClubDetail }) {
  const { t } = useI18n()
  const act = useAct()
  const answer = (userId: string, approve: boolean) =>
    act(
      () => answerJoinRequest({ data: { clubId: club.id, userId, approve } }),
      approve ? t('club.approved') : undefined,
    )
  return (
    <div className="card adm">
      <p>
        <Icon name="shield-check" />
        <b>{t('club.youAreAdmin')}</b>
      </p>
      {club.pending.length > 0 && (
        <>
          <p className="sm muted">
            {t('club.joinRequests')} ({club.pending.length})
          </p>
          {club.pending.map((person) => (
            <div className="li" key={person.id}>
              <Avatar name={person.name} hue={person.hue} image={person.image} />
              <div className="grow">
                <b>{person.name}</b>
                <p className="muted sm">{t('club.booksThisYear', { n: person.booksThisYear })}</p>
              </div>
              <button type="button" className="btn s" onClick={() => answer(person.id, true)}>
                {t('club.approve')}
              </button>
              <button
                type="button"
                className="ib"
                aria-label={t('club.decline')}
                onClick={() => answer(person.id, false)}
              >
                <Icon name="x" />
              </button>
            </div>
          ))}
        </>
      )}
      <div className="row">
        <Link to="/create/event" search={{ club: club.id }} className="btn s">
          <Icon name="circle-plus" />
          {t('club.newSession')}
        </Link>
        <a href={`/create/challenge?club=${encodeURIComponent(club.id)}`} className="btn s line">
          <Icon name="trophy" />
          {t('club.newChallenge')}
        </a>
        <Link to="/c/$slug/edit" params={{ slug: club.slug }} className="btn s line">
          <Icon name="pencil" />
          {t('club.edit')}
        </Link>
      </div>
    </div>
  )
}

function CalendarTab({ club }: { club: ClubDetail }) {
  const { t } = useI18n()
  return (
    <>
      {club.schedule && (
        <p className="card sm">
          <Icon name="repeat" /> <b>{t('club.schedule')}:</b> {club.schedule}
        </p>
      )}
      <DayGroups events={club.events} empty={t('club.noEvents')} />
      {club.challenges.map((challenge) => (
        <ChallengeCard key={challenge.id} challenge={challenge} />
      ))}
    </>
  )
}

function BookTab({
  club,
  canVote,
  isAdmin,
}: {
  club: ClubDetail
  canVote: boolean
  isAdmin: boolean
}) {
  const { t } = useI18n()
  const act = useAct()
  const book = club.currentBook
  const poll = club.poll
  const total = poll ? poll.options.reduce((sum, option) => sum + option.votes, 0) : 0
  return (
    <>
      {book && (
        <Link to="/b/$slug" params={{ slug: book.slug }} className="card curb">
          <BookCover book={book} size="md" />
          <span className="grow">
            <span className="muted sm">{t('club.readingTogether')}</span>
            <b className="disp">{book.title}</b>
            <span className="muted sm">
              {book.author} · {t('club.aboutPages', { n: book.pages })}
            </span>
            {book.myPage !== null && (
              <>
                <span className="sm">{t('club.yourPage', { n: book.myPage })}</span>
                <Bar value={book.myPage} max={book.pages} />
              </>
            )}
          </span>
        </Link>
      )}
      {poll ? (
        <Section title={poll.question}>
          {poll.options.map((option) => {
            const mine = poll.myOptionId === option.id
            return (
              <div key={option.id} className={mine ? 'pollr mine' : 'pollr'}>
                <BookCover book={option.book} size="xs" />
                <span className="grow">
                  <b>{option.book.title}</b>
                  <span className="muted sm">{option.book.author}</span>
                  <Bar value={option.votes} max={total} />
                </span>
                <span className="pv">
                  <b>{option.votes}</b>
                  {poll.open && canVote && (
                    <button
                      type="button"
                      className={mine ? 'btn s' : 'btn s line'}
                      aria-pressed={mine}
                      onClick={() => {
                        if (mine) return
                        void act(
                          () => voteClubPoll({ data: { optionId: option.id } }),
                          t('club.voteSaved'),
                        )
                      }}
                    >
                      {mine && <Icon name="check" />}
                      {t(mine ? 'club.voted' : 'club.vote')}
                    </button>
                  )}
                </span>
              </div>
            )
          })}
          {!canVote && <p className="muted sm">{t('club.joinToVote')}</p>}
          {isAdmin && poll.open && (
            <>
              {poll.options.length < POLL_OPTIONS_MAX && (
                <AddOption pollId={poll.id} taken={poll.options.map((o) => o.book.id)} />
              )}
              <button
                type="button"
                className="btn line wide"
                onClick={() =>
                  act(
                    () => closeClubPoll({ data: { pollId: poll.id } }),
                    (result) => t('club.pollWinner', { title: result.winner }),
                  )
                }
              >
                <Icon name="lock" />
                {t('club.closePoll')}
              </button>
            </>
          )}
          {!poll.open && (
            <p>
              <Tag tone="ok">{t('club.pollClosed')}</Tag>
            </p>
          )}
        </Section>
      ) : (
        <p className="muted">{t('club.noPoll')}</p>
      )}
      {isAdmin && !poll?.open && <NewPoll clubId={club.id} />}
    </>
  )
}

type BookChoice = { id: string; title: string; author: string }

/**
 * The catalogue, fetched when an admin form first needs it, and a way to keep a book
 * just added to it.
 */
function useBookChoices(enabled: boolean): [BookChoice[] | null, (book: BookChoice) => void] {
  const [books, setBooks] = useState<BookChoice[] | null>(null)
  useEffect(() => {
    if (!enabled || books) return
    let stale = false
    listBooks()
      .then((rows) => {
        if (!stale) setBooks(rows.map(({ id, title, author }) => ({ id, title, author })))
      })
      .catch(() => {})
    return () => {
      stale = true
    }
  }, [enabled, books])
  const keep = ({ id, title, author }: BookChoice) =>
    setBooks((list) => [{ id, title, author }, ...(list ?? []).filter((book) => book.id !== id)])
  return [books, keep]
}

/** An admin adds one more book to the open vote. */
function AddOption({ pollId, taken }: { pollId: string; taken: string[] }) {
  const { t } = useI18n()
  const act = useAct()
  const [open, setOpen] = useState(false)
  const [bookId, setBookId] = useState('')
  const [books, keepBook] = useBookChoices(open)
  if (!open) {
    return (
      <button type="button" className="btn s line" onClick={() => setOpen(true)}>
        <Icon name="plus" />
        {t('club.addOption')}
      </button>
    )
  }
  return (
    <Form
      className="row"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!bookId) return
        if (await act(() => addPollOption({ data: { pollId, bookId } }))) {
          setBookId('')
          setOpen(false)
        }
      }}
    >
      <select
        className="in grow"
        value={bookId}
        aria-label={t('club.addOption')}
        onChange={(e) => setBookId(e.target.value)}
      >
        <option value="">{books ? t('club.pickBook') : '…'}</option>
        {books
          ?.filter((book) => !taken.includes(book.id))
          .map((book) => (
            <option key={book.id} value={book.id}>
              {book.title}
            </option>
          ))}
      </select>
      <button type="submit" className="btn s" disabled={!bookId}>
        {t('club.add')}
      </button>
      <NewBookButton
        onDone={(book) => {
          keepBook(book)
          if (!taken.includes(book.id)) setBookId(book.id)
        }}
      />
    </Form>
  )
}

/** An admin opens a vote: a question and two to six books. */
function NewPoll({ clubId }: { clubId: string }) {
  const { t } = useI18n()
  const act = useAct()
  const [open, setOpen] = useState(false)
  const [question, setQuestion] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [books, keepBook] = useBookChoices(open)
  if (!open) {
    return (
      <button type="button" className="btn line wide pollnew" onClick={() => setOpen(true)}>
        <Icon name="checkbox" />
        {t('club.newPoll')}
      </button>
    )
  }
  const toggle = (id: string) =>
    setPicked((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : current.length < POLL_OPTIONS_MAX
          ? [...current, id]
          : current,
    )
  return (
    <Form
      className="card pollnew"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        const ok = await act(
          () =>
            openClubPoll({
              data: { clubId, question: question.trim() || t('club.pollDefault'), bookIds: picked },
            }),
          t('club.pollOpened'),
        )
        setBusy(false)
        if (ok) {
          setOpen(false)
          setPicked([])
          setQuestion('')
        }
      }}
    >
      <b>{t('club.newPoll')}</b>
      <label className="f">
        {t('club.pollQuestion')}
        <input
          className="in"
          maxLength={POLL_QUESTION_MAX}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={t('club.pollDefault')}
        />
      </label>
      <p className="muted sm">{t('club.pollPick', { n: POLL_OPTIONS_MAX })}</p>
      <div className="picks">
        {books === null ? (
          <p className="muted sm">…</p>
        ) : (
          books.map((book) => (
            <label key={book.id}>
              <input
                type="checkbox"
                checked={picked.includes(book.id)}
                onChange={() => toggle(book.id)}
              />
              <span>
                <b>{book.title}</b> <span className="muted sm">{book.author}</span>
              </span>
            </label>
          ))
        )}
      </div>
      <NewBookButton
        onDone={(book) => {
          keepBook(book)
          if (!picked.includes(book.id)) toggle(book.id)
        }}
      />
      <div className="row">
        <button type="submit" className="btn s" disabled={busy || picked.length < 2}>
          {t('club.openPoll')}
        </button>
        <button type="button" className="btn s line" onClick={() => setOpen(false)}>
          {t('report.cancel')}
        </button>
      </div>
    </Form>
  )
}

function MembersTab({ club, isAdmin }: { club: ClubDetail; isAdmin: boolean }) {
  const { t } = useI18n()
  const { user } = Route.useRouteContext()
  const sheet = useSheet()
  const act = useAct()

  const manage = (member: ClubMemberVM) =>
    sheet.open((close) => {
      const run = (action: 'promote' | 'demote' | 'remove', done: string) => {
        close()
        void act(
          () => updateClubMember({ data: { clubId: club.id, userId: member.id, action } }),
          done,
        )
      }
      const admin = member.role === 'manager'
      return (
        <>
          <h2 className="sht">{member.name}</h2>
          {!admin && (
            <>
              <button
                type="button"
                className="btn wide"
                disabled={club.admins.length >= club.adminLimit}
                onClick={() => run('promote', t('club.promoted', { name: member.name }))}
              >
                <Icon name="shield-check" />
                {t('club.makeAdmin')}
              </button>
              <p className="muted sm">
                {t('club.adminCount', { n: club.admins.length, max: club.adminLimit })}
                {club.admins.length >= club.adminLimit && club.adminLimit < 5
                  ? ` ${t('club.adminLimitHint')}`
                  : ''}
              </p>
            </>
          )}
          {admin && club.my.isOwner && (
            <button
              type="button"
              className="btn line wide"
              onClick={() => run('demote', t('ui.saved'))}
            >
              {t('club.removeAdmin')}
            </button>
          )}
          {(!admin || club.my.isOwner) && (
            <button
              type="button"
              className="btn danger wide"
              onClick={() => run('remove', t('club.removed', { name: member.name }))}
            >
              {t('club.removeMember')}
            </button>
          )}
          <button type="button" className="btn line wide" onClick={close}>
            {t('ui.close')}
          </button>
        </>
      )
    }, member.name)

  return (
    <>
      <p className="muted sm">
        {t('ui.members', { n: num(club.members) })}
        {club.people.length < club.members ? t('club.showing', { n: club.people.length }) : ''}
      </p>
      {club.people.map((member) => {
        const me = member.id === user?.id
        const canManage =
          isAdmin && !me && !member.isOwner && (member.role !== 'manager' || club.my.isOwner)
        return (
          <div className="li" key={member.id}>
            <Avatar name={member.name} hue={member.hue} image={member.image} />
            <div className="grow">
              <Link to="/u/$id" params={{ id: member.id }}>
                <b>{member.name}</b>
              </Link>
              {member.role === 'manager' && (
                <>
                  {' '}
                  <Tag tone="pri">{t('label.admin')}</Tag>
                </>
              )}
              {member.tierName && (
                <>
                  {' '}
                  <Tag tone="gilt">{member.tierName}</Tag>
                </>
              )}
              <p className="muted sm">
                {member.city ? `${member.city} · ` : ''}
                {t('club.booksThisYear', { n: member.booksThisYear })}
              </p>
            </div>
            {!me && (
              <OpenChatButton
                target={{ kind: 'people', userIds: [member.id] }}
                label={t('ui.message')}
                icon="message-circle"
                iconOnly
              />
            )}
            {canManage && (
              <button
                type="button"
                className="ib"
                aria-label={t('club.manageMember', { name: member.name })}
                onClick={() => manage(member)}
              >
                <Icon name="dots" />
              </button>
            )}
          </div>
        )
      })}
    </>
  )
}

function PostsTab({ club, canPost }: { club: ClubDetail; canPost: boolean }) {
  const { t } = useI18n()
  return (
    <>
      {canPost ? <PostComposer clubId={club.id} /> : <p className="note">{t('club.joinToPost')}</p>}
      {club.posts.length === 0 ? (
        <p className="muted">—</p>
      ) : (
        club.posts.map((post) => <PostCard key={post.id} post={post} />)
      )}
    </>
  )
}

function PostComposer({ clubId }: { clubId: string }) {
  const { t } = useI18n()
  const toast = useToast()
  const act = useAct()
  const [body, setBody] = useState('')
  const [photo, setPhoto] = useState<{ key: string; name: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)

  async function pick(file: File | undefined) {
    if (!file) return
    setUploading(true)
    try {
      setPhoto({ key: await uploadImage('photos', file), name: file.name })
    } catch (error) {
      const code = error instanceof Error ? error.message : ''
      toast(
        t(
          code === 'TOO_LARGE'
            ? 'upload.errorSize'
            : code === 'NOT_AN_IMAGE'
              ? 'upload.errorType'
              : 'upload.errorFailed',
        ),
      )
    } finally {
      setUploading(false)
    }
  }

  return (
    <Form
      className="card post"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!body.trim()) return
        setBusy(true)
        const ok = await act(
          () => createClubPost({ data: { clubId, body, photoKeys: photo ? [photo.key] : [] } }),
          t('club.posted'),
        )
        setBusy(false)
        if (ok) {
          setBody('')
          setPhoto(null)
        }
      }}
    >
      <textarea
        className="in"
        id="momtx"
        name="tx"
        required
        maxLength={POST_MAX}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={t('club.postPlaceholder')}
        aria-label={t('club.postPlaceholder')}
      />
      {photo && (
        <span className="postph">
          <img src={mediaUrl(photo.key)} alt="" />
        </span>
      )}
      <div className="row">
        <label className="btn s line file">
          <Icon name="photo" />
          {t('club.photo')}
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              void pick(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        <span className="muted sm grow one" id="momfile">
          {uploading ? t('upload.working') : (photo?.name ?? '')}
        </span>
        {photo && !uploading && (
          <button
            type="button"
            className="ib"
            aria-label={t('upload.remove')}
            onClick={() => setPhoto(null)}
          >
            <Icon name="x" />
          </button>
        )}
        <button type="submit" className="btn s" disabled={busy || uploading}>
          {t('ui.send')}
        </button>
      </div>
    </Form>
  )
}

function PostCard({ post }: { post: ClubPostVM }) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const act = useAct()
  const needSignIn = useNeedSignIn()
  // The heart answers at once; the server's count replaces this on the next load.
  const [like, setLike] = useState({ on: post.liked, n: post.likes })
  useEffect(() => setLike({ on: post.liked, n: post.likes }), [post.liked, post.likes])

  async function toggle() {
    if (needSignIn()) return
    const before = like
    const next = { on: !before.on, n: before.n + (before.on ? -1 : 1) }
    setLike(next)
    try {
      await likeClubPost({ data: { postId: post.id, like: next.on } })
    } catch {
      setLike(before)
      toast(t('ui.error'))
    }
  }

  return (
    <article className="card mom">
      <div className="hrow">
        <Avatar name={post.author.name} hue={post.author.hue} image={post.author.image} />
        <div className="grow">
          <b>{post.author.name}</b>
          <p className="muted sm">
            <time dateTime={post.createdAt.toISOString()}>{ago(post.createdAt, locale)}</time>
          </p>
        </div>
        {post.canDelete && (
          <button
            type="button"
            className="ib"
            aria-label={t('club.deletePost')}
            onClick={() => {
              if (window.confirm(t('club.deletePostConfirm'))) {
                void act(() => deleteClubPost({ data: { postId: post.id } }))
              }
            }}
          >
            <Icon name="trash" />
          </button>
        )}
      </div>
      <p className="whitespace-pre-line">{post.body}</p>
      {post.photo ? (
        <img src={mediaUrl(post.photo)} alt="" loading="lazy" />
      ) : (
        <div className={`pic c-${post.theme}`} aria-hidden="true">
          <Icon name="book" />
        </div>
      )}
      <button
        type="button"
        className={like.on ? 'like on' : 'like'}
        aria-pressed={like.on}
        aria-label={t('club.like')}
        onClick={toggle}
      >
        <Icon name={like.on ? 'heart-filled' : 'heart'} />
        {like.n}
      </button>
    </article>
  )
}

function LeaderboardTab({ club }: { club: ClubDetail }) {
  const { t } = useI18n()
  const locked = club.leaderboard.some((row) => row.locked)
  return (
    <>
      <p className="muted sm">{t('club.leaderboardHint')}</p>
      <ol className="lb">
        {club.leaderboard.map((row) => (
          <li
            key={row.rank}
            className={[row.locked ? 'blur' : '', row.me ? 'me' : ''].join(' ').trim() || undefined}
            aria-hidden={row.locked || undefined}
          >
            <b className="rk">{row.rank}</b>
            <Avatar name={row.name} hue={row.hue} image={row.image} />
            <span className="grow">
              {row.name}
              <small className="muted">
                {' '}
                · {row.books} {t('unit.books')}
              </small>
            </span>
            <b>{num(row.points)}</b>
          </li>
        ))}
      </ol>
      {locked && <Upsell>{t('club.leaderboardUpsell')}</Upsell>}
    </>
  )
}

function AboutTab({ club, canReport }: { club: ClubDetail; canReport: boolean }) {
  const { t, locale } = useI18n()
  const rows: [string, ReactNode][] = [
    [t('club.schedule'), club.schedule],
    [t('label.where'), club.venue],
    [t('club.rules'), club.rules],
    [t('label.admin'), club.admins.map((admin) => admin.name).join(', ')],
  ]
  return (
    <>
      {club.description && <p className="desc">{club.description}</p>}
      <dl className="det">
        {rows.map(([label, value]) =>
          value ? (
            <Fragment key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </Fragment>
          ) : null,
        )}
      </dl>
      <Section title={t('club.membership')}>
        {club.tiers.map((tier) => (
          <div className="card tier" key={tier.id}>
            <div className="grow">
              <b>{tier.name}</b>
              <ul>
                {tier.perks.map((perk) => (
                  <li key={perk}>
                    <Icon name="check" />
                    {perk}
                  </li>
                ))}
              </ul>
            </div>
            <b>
              {tier.priceVnd
                ? `${money(tier.priceVnd, locale)}${t('club.perMonth')}`
                : t('ui.free')}
            </b>
          </div>
        ))}
        {club.joinApproval && <p className="muted sm">{t('club.approvalNote')}</p>}
      </Section>
      {canReport && <ReportButton targetType="club" targetId={club.id} label={t('report.club')} />}
    </>
  )
}
