import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { AppFrame, NeedSignIn } from '#/components/app-frame'
import { Avatar, Empty, Icon, Seg, Tabs, Tag } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { clearAppContext } from '#/lib/app-context'
import { authClient } from '#/lib/auth-client'
import { isPro, isSupporter } from '#/lib/plans'
import { PROFILE_TABS, type ProfileTab, tabSearch } from '#/lib/tabs'

export const Route = createFileRoute('/profile')({
  validateSearch: (search: Record<string, unknown>): { tab?: ProfileTab } =>
    tabSearch(PROFILE_TABS, search.tab),
  component: ProfilePage,
})

const TAB_LABEL: Record<ProfileTab, MessageKey> = {
  shelf: 'noun.shelf',
  stats: 'noun.stats',
  quotes: 'noun.quotes',
  badges: 'noun.badges',
  settings: 'noun.settings',
}

/**
 * TODO(profile): the reference's profile (V.profile, lines 1294-1330): the four figures
 * (books this year, pages this month, streak, reader points) and the Shelf, Stats,
 * Quotes and Badges tabs; in Settings: home city, yearly goal and the four notification
 * switches. The Settings tab below already carries what the old account menu offered.
 */
function ProfilePage() {
  const { t, locale } = useI18n()
  const { user } = Route.useRouteContext()
  const { tab = 'shelf' } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const router = useRouter()
  if (!user) {
    return (
      <AppFrame title={t('nav.profile')} back tab="home" noAd>
        <NeedSignIn>{t('profile.signedOut')}</NeedSignIn>
      </AppFrame>
    )
  }
  const setLocale = (next: string) => {
    // biome-ignore lint/suspicious/noDocumentCookie: Cookie Store API is not in Safari yet.
    document.cookie = `lang=${next}; path=/; max-age=31536000; samesite=lax`
    clearAppContext()
    void router.invalidate()
  }
  return (
    <AppFrame title={t('nav.profile')} back tab="home" noAd>
      <div className="prof">
        <Avatar name={user.name || user.email} hue={user.hue} image={user.image} size="xl" />
        <div>
          <h2>{user.name}</h2>
          <p className="muted sm">
            {user.email}
            {user.city ? ` · ${user.city}` : ''}
          </p>
          <p className="tags">
            {isSupporter(user) && (
              <Tag tone="gilt" icon="crown">
                Supporter
              </Tag>
            )}
            {isPro(user) && (
              <Tag tone="pri" icon="rosette">
                Pro
              </Tag>
            )}
          </p>
        </div>
      </div>
      <Tabs
        items={PROFILE_TABS.map((id) => ({ id, label: t(TAB_LABEL[id]) }))}
        value={tab}
        onChange={(id) => void navigate({ search: tabSearch(PROFILE_TABS, id) })}
      />
      {tab !== 'settings' ? (
        <Empty icon="books">{t('ui.comingSoon')}</Empty>
      ) : (
        <>
          <Link to="/plans" className="li">
            <span className="ni gilt">
              <Icon name="crown" />
            </span>
            <span className="grow">
              <b>{t('nav.plans')}</b>
            </span>
            <Icon name="chevron-right" />
          </Link>
          <Link to="/u/$id" params={{ id: user.id }} className="li">
            <span className="ni">
              <Icon name="user" />
            </span>
            <span className="grow">{t('profile.publicProfile')}</span>
            <Icon name="chevron-right" />
          </Link>
          <Link to="/settings/profile" className="li">
            <span className="ni">
              <Icon name="pencil" />
            </span>
            <span className="grow">{t('profile.editProfile')}</span>
            <Icon name="chevron-right" />
          </Link>
          <Link to="/settings/account" className="li">
            <span className="ni">
              <Icon name="settings" />
            </span>
            <span className="grow">{t('profile.accountSettings')}</span>
            <Icon name="chevron-right" />
          </Link>
          {user.isAdmin && (
            <Link to="/admin" className="li">
              <span className="ni pri">
                <Icon name="shield-check" />
              </span>
              <span className="grow">{t('profile.moderation')}</span>
              <Icon name="chevron-right" />
            </Link>
          )}
          <div className="sw">
            <b>{t('profile.language')}</b>
            <Seg
              label={t('profile.language')}
              items={[
                { id: 'vi', label: 'Tiếng Việt' },
                { id: 'en', label: 'English' },
              ]}
              value={locale}
              onChange={setLocale}
            />
          </div>
          <div className="row top">
            <button
              type="button"
              className="btn line"
              onClick={async () => {
                await authClient.signOut()
                clearAppContext()
                await router.invalidate()
                await router.navigate({ to: '/' })
              }}
            >
              <Icon name="logout" />
              {t('nav.signOut')}
            </button>
          </div>
        </>
      )}
    </AppFrame>
  )
}
