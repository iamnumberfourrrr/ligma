import { Link, useHydrated } from '@tanstack/react-router'
import type { ComponentProps, ReactNode } from 'react'
import { Icon, type IconName } from '#/components/icons'
import { useI18n } from '#/i18n'
import { pct } from '#/lib/format'

export type Tone = 'ok' | 'warn' | 'hot' | 'pri' | 'gilt'

/** A small pill: status, format, price. `tone` colours it; none is the quiet grey. */
export function Tag({
  tone,
  icon,
  children,
  className = '',
}: {
  tone?: Tone | '' | null
  icon?: IconName
  children: ReactNode
  className?: string
}) {
  return (
    <span className={`tag ${tone ?? ''} ${className}`}>
      {icon && <Icon name={icon} />}
      {children}
    </span>
  )
}

/** A filter pill that is on or off. Put several in a `.chips` row (see Chips). */
export function Chip({
  pressed,
  onClick,
  icon,
  children,
  type = 'button',
}: {
  pressed?: boolean
  onClick?: () => void
  icon?: IconName
  children: ReactNode
  type?: 'button' | 'submit'
}) {
  return (
    <button type={type} className="chip" aria-pressed={pressed} onClick={onClick}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  )
}

/**
 * One row of chips where exactly one is chosen (a city, a genre, a format). Scrolls
 * sideways on a phone; `mini` wraps instead, for use inside cards and sheets.
 */
export function Chips<T extends string>({
  items,
  value,
  onChange,
  mini,
  label,
}: {
  items: readonly { id: T; label: ReactNode; icon?: IconName }[]
  value: T
  onChange: (id: T) => void
  mini?: boolean
  /** Accessible name of the group. */
  label?: string
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot scroll sideways as a flex row in Safari.
    <div className={mini ? 'chips mini' : 'chips'} role="group" aria-label={label}>
      {items.map((item) => (
        <Chip
          key={item.id}
          icon={item.icon}
          pressed={item.id === value}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </Chip>
      ))}
    </div>
  )
}

/**
 * The underlined tab strip under a page header. The page owns the state: usually a
 * `tab` search param, changed with navigate({ search }) in `onChange`.
 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: readonly { id: T; label: ReactNode; count?: number | null; alert?: number | null }[]
  value: T
  onChange: (id: T) => void
  label?: string
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={item.id === value}
          onClick={() => onChange(item.id)}
        >
          {item.label}
          {item.count ? <small>{item.count}</small> : null}
          {item.alert ? <span className="cnt">{item.alert}</span> : null}
        </button>
      ))}
    </div>
  )
}

/** A segmented control for two to four exclusive choices. `wide` fills the row. */
export function Seg<T extends string>({
  items,
  value,
  onChange,
  wide,
  label,
}: {
  items: readonly { id: T; label: ReactNode }[]
  /** Null: nothing chosen yet. */
  value: T | null
  onChange: (id: T) => void
  wide?: boolean
  label?: string
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: styled as one control, not a form group.
    <div className={wide ? 'seg wide' : 'seg'} role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={item.id === value}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

/** A thin progress bar: `value` out of `max`. */
export function Bar({
  value,
  max,
  className = '',
}: {
  value: number
  max: number
  className?: string
}) {
  return (
    <span className={`bar ${className}`}>
      <i style={{ width: `${pct(value, max)}%` }} />
    </span>
  )
}

/** Five stars showing a rating (rounded to whole stars). */
export function Stars({ value }: { value: number }) {
  const { t } = useI18n()
  const shown = Math.round(value)
  return (
    <span className="stars" role="img" aria-label={t('ui.stars', { n: shown })}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Icon key={i} name={i <= shown ? 'star-filled' : 'star'} />
      ))}
    </span>
  )
}

/**
 * Stars to tap. `form`: radio inputs named `name` inside a form (large, for reviews).
 * Otherwise a row of buttons calling `onChange` (for rating a finished book).
 */
export function StarPicker({
  value,
  onChange,
  name,
}: {
  value: number
  onChange: (stars: number) => void
  /** Set to render radio inputs that submit with a form. */
  name?: string
}) {
  const { t } = useI18n()
  if (name) {
    return (
      <div className="starpick" role="radiogroup">
        {[5, 4, 3, 2, 1].map((i) => (
          <label key={i}>
            <input
              type="radio"
              name={name}
              value={i}
              checked={value === i}
              onChange={() => onChange(i)}
              aria-label={t('ui.stars', { n: i })}
            />
            <span>
              <Icon name="star-filled" />
            </span>
          </label>
        ))}
      </div>
    )
  }
  return (
    <span className="row0">
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          className={`ib star ${i <= value ? 'on' : ''}`}
          aria-label={t('ui.stars', { n: i })}
          aria-pressed={i === value}
          onClick={() => onChange(i)}
        >
          <Icon name={i <= value ? 'star-filled' : 'star'} />
        </button>
      ))}
    </span>
  )
}

/** A titled block of a page, with an optional link on the right ("See all"). */
export function Section({
  title,
  link,
  children,
  className = '',
}: {
  title: ReactNode
  /** Usually a <Link>. */
  link?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`sec ${className}`}>
      <div className="sh">
        <h2>{title}</h2>
        {link}
      </div>
      {children}
    </section>
  )
}

/** What a list shows when it has nothing: an icon, a sentence and, optionally, a way on. */
export function Empty({
  icon,
  children,
  action,
}: {
  icon: IconName
  /** The sentence. */
  children: ReactNode
  /** Usually a `.btn` link. */
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <p>{children}</p>
      {action}
    </div>
  )
}

/** One figure with its label. Put two or four inside <Kpis>. */
export function Kpi({
  label,
  value,
  icon,
}: {
  label: ReactNode
  value: ReactNode
  icon?: IconName
}) {
  return (
    <div className="kpi">
      <span>{label}</span>
      <b>
        {icon && <Icon name={icon} />}
        {value}
      </b>
    </div>
  )
}
export function Kpis({ children }: { children: ReactNode }) {
  return <div className="kpis">{children}</div>
}

/** The card that leads to /plans from a feature the viewer's plan does not include. */
export function Upsell({
  children,
  icon = 'crown',
  showPrice = true,
}: {
  /** What upgrading unlocks, e.g. "See the full leaderboard". */
  children: ReactNode
  icon?: IconName
  /** Adds "· Supporter 49.000đ/tháng"; turn off for Pro features. */
  showPrice?: boolean
}) {
  const { t } = useI18n()
  return (
    <Link to="/plans" className="card upsell">
      <Icon name={icon} />
      <span className="grow">
        <b>{children}</b>
        {showPrice && <span className="muted sm"> · {t('upsell.price')}</span>}
      </span>
      <Icon name="chevron-right" />
    </Link>
  )
}

/** A row of the facts block at the top of an event page: icon tile, small label, content. */
export function InfoRow({
  icon,
  label,
  children,
}: {
  icon: IconName
  label: ReactNode
  /** Use <b> for the main line and <span> for the secondary one. */
  children: ReactNode
}) {
  return (
    <div className="ir">
      <span className="ni">
        <Icon name={icon} />
      </span>
      <div>
        <span className="lb">{label}</span>
        {children}
      </div>
    </div>
  )
}

/** A switch row: bold label, optional explanation, toggle on the right. */
export function Toggle({
  label,
  hint,
  checked,
  onChange,
  disabled,
  badge,
}: {
  label: string
  hint?: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  /** Shown after the label, e.g. a "Pro" tag. */
  badge?: ReactNode
}) {
  return (
    <div className="sw">
      <div>
        <b>{label}</b> {badge}
        {hint && <p className="muted sm">{hint}</p>}
      </div>
      <input
        type="checkbox"
        className="tg"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(e.target.checked)}
      />
    </div>
  )
}

/**
 * A form that stays disabled until the page's script has loaded. The server sends the
 * form before that, and anything typed or submitted in between would be lost: React
 * starts from empty fields, and the browser would submit the fields into the address.
 */
export function Form({ children, ...props }: ComponentProps<'form'>) {
  const ready = useHydrated()
  return (
    <form {...props}>
      <fieldset disabled={!ready} className="contents">
        {children}
      </fieldset>
    </form>
  )
}
