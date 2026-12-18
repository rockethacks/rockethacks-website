'use client'

import { useEffect, useRef, useCallback, MutableRefObject } from 'react'

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: Record<string, unknown>) => string
      reset: (widgetId: string) => void
      remove: (widgetId: string) => void
    }
    onTurnstileLoad?: () => void
  }
}

interface TurnstileWidgetProps {
  onToken: (token: string) => void
  onExpire?: () => void
  onError?: () => void
  resetRef?: MutableRefObject<(() => void) | null>
  className?: string
}

export default function TurnstileWidget({
  onToken,
  onExpire,
  onError,
  resetRef,
  className,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetIdRef = useRef<string | null>(null)
  const onTokenRef = useRef(onToken)
  const onExpireRef = useRef(onExpire)
  const onErrorRef = useRef(onError)

  useEffect(() => { onTokenRef.current = onToken }, [onToken])
  useEffect(() => { onExpireRef.current = onExpire }, [onExpire])
  useEffect(() => { onErrorRef.current = onError }, [onError])

  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

  const renderWidget = useCallback(() => {
    if (!containerRef.current || !window.turnstile || !siteKey) return
    if (widgetIdRef.current) {
      try { window.turnstile.remove(widgetIdRef.current) } catch {}
      widgetIdRef.current = null
    }
    widgetIdRef.current = window.turnstile.render(containerRef.current, {
      sitekey: siteKey,
      theme: 'dark',
      callback: (token: string) => onTokenRef.current(token),
      'expired-callback': () => onExpireRef.current?.(),
      'error-callback': () => onErrorRef.current?.(),
    })
  }, [siteKey])

  useEffect(() => {
    if (!resetRef) return
    resetRef.current = () => {
      if (widgetIdRef.current && window.turnstile) {
        try { window.turnstile.reset(widgetIdRef.current) } catch {}
      }
    }
  }, [resetRef])

  useEffect(() => {
    if (!siteKey) return

    let pollInterval: ReturnType<typeof setInterval> | null = null

    if (window.turnstile) {
      renderWidget()
    } else {
      const existing = document.querySelector(
        'script[src*="challenges.cloudflare.com/turnstile"]'
      )
      if (existing) {
        pollInterval = setInterval(() => {
          if (window.turnstile) {
            clearInterval(pollInterval!)
            pollInterval = null
            // Guard against onTurnstileLoad already having rendered it
            if (!widgetIdRef.current) renderWidget()
          }
        }, 50)
      } else {
        window.onTurnstileLoad = renderWidget
        const script = document.createElement('script')
        script.src =
          'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad&render=explicit'
        script.async = true
        script.defer = true
        document.head.appendChild(script)
      }
    }

    return () => {
      if (pollInterval) clearInterval(pollInterval)
      if (widgetIdRef.current && window.turnstile) {
        try { window.turnstile.remove(widgetIdRef.current) } catch {}
        widgetIdRef.current = null
      }
    }
  }, [siteKey, renderWidget])

  if (!siteKey) {
    return (
      <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2 text-center">
        CAPTCHA is misconfigured. Contact the organizers.
      </div>
    )
  }

  return <div ref={containerRef} className={className} />
}
