import { useEffect, useRef } from 'react'

const EVENT = 'trueglaz:staff-notice'

/** Tell the open page that team news arrived; null after a dropped line, when anything may have (TG-412). */
export function announceStaffNotice(code: string | null) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: code }))
}

/** Run [onNews] when one of [codes] arrives, so an open queue does not wait for a refresh. */
export function useStaffNotice(codes: string[], onNews: () => void) {
  const latest = useRef({ codes, onNews })
  latest.current = { codes, onNews }
  useEffect(() => {
    const hear = (e: Event) => {
      const code = (e as CustomEvent<string | null>).detail
      if (code === null || latest.current.codes.includes(code)) latest.current.onNews()
    }
    window.addEventListener(EVENT, hear)
    return () => window.removeEventListener(EVENT, hear)
  }, [])
}
