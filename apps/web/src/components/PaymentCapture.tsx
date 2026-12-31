import { dateTime, money, type PaymentCapture } from '@trueglaz/core'

/**
 * The captured payment behind a sale, as label/value rows — shared by the staff
 * dispatch screen and the admin sold-unit dossier so they read the same way.
 * Gateway identifiers and codes only; any card number was masked server-side.
 * `mono` marks values that should render in the monospace style (references).
 */
export function paymentFacts(p: PaymentCapture): Array<{ k: string; v: string | null; mono?: boolean }> {
  const method = (p.method ?? p.paymentMode)?.toUpperCase() ?? null
  return [
    { k: 'Amount', v: money(p.amountMinor) },
    { k: 'Method', v: method },
    { k: 'Gateway', v: p.gateway ? p.gateway.toUpperCase() : null },
    { k: 'Reference', v: p.gatewayRef || null, mono: true },
    { k: 'Gateway txn ID', v: p.txnId ?? null, mono: true },
    { k: 'Bank RRN', v: p.rrn ?? null, mono: true },
    { k: 'Auth code', v: p.authCode ?? null, mono: true },
    { k: 'Gateway response', v: p.responseCode ? `${p.responseCode}${p.responseText ? ` — ${p.responseText}` : ''}` : null },
    { k: 'Captured', v: p.capturedAt ? dateTime(p.capturedAt) : null },
  ].filter((f) => f.v != null)
}

/** How the capture was obtained: a line of provenance for the badge/sub-text. */
export function captureProvenance(p: PaymentCapture): string | null {
  if (!p.manuallyReconciled) return null
  const who = p.reconciledByName ? ` by ${p.reconciledByName}` : ''
  const when = p.reconciledAt ? ` on ${dateTime(p.reconciledAt)}` : ''
  return `Recorded by hand against the bank statement${who}${when}.`
}
