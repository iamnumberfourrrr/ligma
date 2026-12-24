import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '#/i18n'

/**
 * A bottom sheet (a centred dialog on wide screens). Declarative: keep `open` in the
 * page's state and render the sheet's content as children; it stays mounted while open,
 * so multi-step flows keep their own state inside.
 *
 * Closes on Escape, on a tap outside and when `onClose` is called by the content.
 */
export function Sheet({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean
  onClose: () => void
  /** Accessible name of the dialog; usually the same words as its heading. */
  label?: string
  children: ReactNode
}) {
  // `mounted` keeps the sheet in the page while it slides away.
  const [mounted, setMounted] = useState(open)
  const [shown, setShown] = useState(false)
  const sheet = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    if (open) {
      setMounted(true)
      const frame = requestAnimationFrame(() => setShown(true))
      return () => cancelAnimationFrame(frame)
    }
    setShown(false)
    const timer = setTimeout(() => setMounted(false), 220)
    return () => clearTimeout(timer)
  }, [open])

  useEffect(() => {
    if (!open) return
    const before = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    sheet.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current()
      if (event.key !== 'Tab' || !sheet.current) return
      // Keep Tab inside the sheet.
      const items = sheet.current.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      )
      const first = items[0]
      const last = items[items.length - 1]
      if (!first || !last) return
      if (
        event.shiftKey &&
        (document.activeElement === first || document.activeElement === sheet.current)
      ) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      before?.focus?.()
    }
  }, [open])

  if (!mounted || typeof document === 'undefined') return null
  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop closes on a tap; Escape does the same from the keyboard.
    <div
      className={shown ? 'ov on' : 'ov'}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        ref={sheet}
      >
        <div className="grab" />
        {children}
      </div>
    </div>,
    document.body,
  )
}

type Ui = {
  toast: (message: string) => void
  openSheet: (render: (close: () => void) => ReactNode, label?: string) => void
  closeSheet: () => void
}

const UiContext = createContext<Ui | null>(null)

/**
 * Mounted once in the root route. Owns the toast and one imperative sheet, so any
 * component can call `useToast()` or `useSheet()`.
 */
export function UiProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('')
  const [visible, setVisible] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [sheet, setSheet] = useState<{
    render: (close: () => void) => ReactNode
    label?: string
  } | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)

  const toast = useCallback((text: string) => {
    setMessage(text)
    setVisible(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setVisible(false), 2800)
  }, [])
  const closeSheet = useCallback(() => setSheetOpen(false), [])
  const openSheet = useCallback((render: (close: () => void) => ReactNode, label?: string) => {
    setSheet({ render, label })
    setSheetOpen(true)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])

  const value = useMemo(() => ({ toast, openSheet, closeSheet }), [toast, openSheet, closeSheet])
  return (
    <UiContext.Provider value={value}>
      {children}
      <Sheet open={sheetOpen} onClose={closeSheet} label={sheet?.label}>
        {sheet?.render(closeSheet)}
      </Sheet>
      <div className={visible ? 'toast on' : 'toast'} role="status" aria-live="polite">
        {message}
      </div>
    </UiContext.Provider>
  )
}

function useUi(): Ui {
  const value = useContext(UiContext)
  if (!value) throw new Error('useToast and useSheet must be used inside UiProvider')
  return value
}

/** `const toast = useToast(); toast('Đã lưu')`: a short message that fades after 2.8s. */
export function useToast(): (message: string) => void {
  return useUi().toast
}

/**
 * For a sheet with no state of its own to keep in the page (a guest list, a ticket):
 * `const sheet = useSheet(); sheet.open((close) => <GuestList onDone={close} />)`.
 * Opening another replaces it. For flows with steps, prefer the <Sheet> component.
 */
export function useSheet(): {
  open: (render: (close: () => void) => ReactNode, label?: string) => void
  close: () => void
} {
  const { openSheet, closeSheet } = useUi()
  return useMemo(() => ({ open: openSheet, close: closeSheet }), [openSheet, closeSheet])
}

/**
 * Copies text and confirms with a toast; when the browser refuses, opens a sheet with
 * the text selected-ready instead. `const copy = useCopy(); copy(url, t('ui.linkCopied'))`.
 */
export function useCopy(): (text: string, done?: string) => void {
  const { toast, openSheet } = useUi()
  const { t } = useI18n()
  return useCallback(
    (text: string, done?: string) => {
      const fallback = () =>
        openSheet(
          (close) => (
            <>
              <h2 className="sht">{t('ui.copy')}</h2>
              <p className="muted sm">{t('ui.copyBlocked')}</p>
              <textarea
                className="in"
                readOnly
                defaultValue={text}
                onFocus={(e) => e.target.select()}
              />
              <button type="button" className="btn wide" onClick={close}>
                {t('ui.close')}
              </button>
            </>
          ),
          t('ui.copy'),
        )
      try {
        navigator.clipboard.writeText(text).then(() => toast(done ?? t('ui.copied')), fallback)
      } catch {
        fallback()
      }
    },
    [toast, openSheet, t],
  )
}
