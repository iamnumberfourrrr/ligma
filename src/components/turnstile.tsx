import { type Ref, useEffect, useImperativeHandle, useRef } from 'react'

type TurnstileApi = {
  render: (
    el: HTMLElement,
    options: {
      sitekey: string
      language?: string
      theme?: 'light' | 'dark' | 'auto'
      callback: (token: string) => void
      'expired-callback': () => void
      'error-callback': () => void
    },
  ) => string
  reset: (id: string) => void
  remove: (id: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let loading: Promise<void> | undefined

function loadScript(): Promise<void> {
  loading ??= new Promise((resolve, reject) => {
    const tag = document.createElement('script')
    tag.src = SCRIPT
    tag.async = true
    tag.onload = () => resolve()
    tag.onerror = () => {
      loading = undefined
      reject(new Error('TURNSTILE_LOAD'))
    }
    document.head.appendChild(tag)
  })
  return loading
}

export type TurnstileHandle = {
  /** The current token, used once: taking it asks the widget for a fresh one. */
  take: () => string | null
}

/**
 * Cloudflare Turnstile bot check. Usually it passes with no interaction and shows a
 * small status box; it only asks the person to tick it when it is unsure.
 */
export function Turnstile({
  siteKey,
  locale,
  onReady,
  ref,
}: {
  siteKey: string
  locale: string
  onReady: (ready: boolean) => void
  ref: Ref<TurnstileHandle>
}) {
  const box = useRef<HTMLDivElement>(null)
  const widget = useRef<string | null>(null)
  const token = useRef<string | null>(null)
  const ready = useRef(onReady)
  ready.current = onReady

  useImperativeHandle(ref, () => ({
    take: () => {
      const value = token.current
      token.current = null
      ready.current(false)
      if (widget.current) window.turnstile?.reset(widget.current)
      return value
    },
  }))

  useEffect(() => {
    let gone = false
    const clear = () => {
      token.current = null
      ready.current(false)
    }
    loadScript()
      .then(() => {
        if (gone || !box.current || !window.turnstile) return
        widget.current = window.turnstile.render(box.current, {
          sitekey: siteKey,
          language: locale,
          theme: 'light',
          callback: (value) => {
            token.current = value
            ready.current(true)
          },
          'expired-callback': clear,
          'error-callback': clear,
        })
      })
      .catch(clear)
    return () => {
      gone = true
      if (widget.current) window.turnstile?.remove(widget.current)
      widget.current = null
    }
  }, [siteKey, locale])

  return <div ref={box} className="mt-4 min-h-[65px]" />
}
