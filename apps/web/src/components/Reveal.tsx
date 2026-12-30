import { useState } from 'react'
import './Reveal.css'

/**
 * Shows a masked value until the person deliberately reveals it (demo bug #5).
 *
 * The full value is only rendered after a click, so a phone looking over a
 * shoulder, a screen share or a support call does not expose a phone number,
 * home address or sign-in IP that was sitting on screen by default.
 */
export function Reveal({
  value,
  masked,
  label = 'Reveal',
  what,
}: {
  value: string
  masked: string
  label?: string
  /** For the accessible label, e.g. "phone number". */
  what?: string
}) {
  const [shown, setShown] = useState(false)
  if (!value) return null
  return (
    <span className="reveal">
      <span className={shown ? 'reveal__value' : 'reveal__value reveal__value--masked'}>{shown ? value : masked}</span>
      <button
        type="button"
        className="reveal__btn"
        aria-label={`${shown ? 'Hide' : label} ${what ?? ''}`.trim()}
        onClick={() => setShown((s) => !s)}
      >
        {shown ? 'Hide' : label}
      </button>
    </span>
  )
}

/** Mask all but the last two digits of a phone number (+91 ••••• •••12). */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return ''
  const total = (phone.match(/\d/g) ?? []).length
  if (total <= 2) return phone
  let seen = 0
  return phone.replace(/\d/g, (d) => (++seen > total - 2 ? d : '•'))
}

/** Mask an IP/host, keeping only the first group (203.0.113.9 -> 203.•.•.•). */
export function maskIp(ip: string | null | undefined): string {
  if (!ip) return ''
  if (ip.includes('.')) return ip.split('.')[0] + '.•.•.•'
  if (ip.includes(':')) return ip.split(':')[0] + ':•••'
  return '•••'
}
