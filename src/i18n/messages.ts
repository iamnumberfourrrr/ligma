/**
 * Every string of the interface, in Vietnamese and English. Each feature area keeps its
 * own file in ./messages/ and this module merges them, so two people working on
 * different areas never edit the same file.
 *
 * To add a string: put the key in BOTH `vi` and `en` of the area's file (TypeScript
 * fails the build if `en` misses a key, and messages.test.ts checks placeholders match),
 * then use it with `t('area.key', { name })`. Keys start with the area's prefix and must
 * be unique across files. Strings used on many screens go in ./messages/common.ts.
 */
import admin from './messages/admin'
import auth from './messages/auth'
import book from './messages/book'
import challenge from './messages/challenge'
import chat from './messages/chat'
import club from './messages/club'
import common from './messages/common'
import create from './messages/create'
import discover from './messages/discover'
import event from './messages/event'
import features from './messages/features'
import home from './messages/home'
import legal from './messages/legal'
import manage from './messages/manage'
import notifications from './messages/notifications'
import plans from './messages/plans'
import profile from './messages/profile'
import swap from './messages/swap'
import ticket from './messages/ticket'

export const LOCALES = ['vi', 'en'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'vi'

const vi = {
  ...common.vi,
  ...home.vi,
  ...discover.vi,
  ...event.vi,
  ...ticket.vi,
  ...manage.vi,
  ...book.vi,
  ...profile.vi,
  ...challenge.vi,
  ...swap.vi,
  ...club.vi,
  ...chat.vi,
  ...notifications.vi,
  ...plans.vi,
  ...features.vi,
  ...create.vi,
  ...auth.vi,
  ...legal.vi,
  ...admin.vi,
} as const

export type MessageKey = keyof typeof vi

const en: Record<MessageKey, string> = {
  ...common.en,
  ...home.en,
  ...discover.en,
  ...event.en,
  ...ticket.en,
  ...manage.en,
  ...book.en,
  ...profile.en,
  ...challenge.en,
  ...swap.en,
  ...club.en,
  ...chat.en,
  ...notifications.en,
  ...plans.en,
  ...features.en,
  ...create.en,
  ...auth.en,
  ...legal.en,
  ...admin.en,
}

export const messages: Record<Locale, Record<MessageKey, string>> = { vi, en }

export function isLocale(value: unknown): value is Locale {
  return LOCALES.includes(value as Locale)
}

/** Looks up a message and fills `{name}` placeholders. */
export function translate(
  locale: Locale,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  const template = messages[locale][key]
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  )
}
