/**
 * Whether this build is running as the public demo / sandbox (TG demo bug round,
 * P0 #1). A demo deployment shows a persistent banner on every page and the API
 * refuses to move real money (checkout, payouts, refunds, bank-detail saves).
 *
 * Detected by host so that pointing the demo at a different hostname never forces
 * a rebuild — the same reasoning that keeps VITE_API_ORIGIN out of the build. An
 * explicit VITE_DEMO_MODE wins either way for a one-off build (e.g. a local check
 * of the production look, or forcing demo on in CI).
 */
export function isDemoMode(): boolean {
  const flag = import.meta.env.VITE_DEMO_MODE
  if (flag === 'true') return true
  if (flag === 'false') return false
  const h = typeof location !== 'undefined' ? location.hostname.toLowerCase() : ''
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === 'demo.trueglaz.com' ||
    h.startsWith('demo.') ||
    h.endsWith('.demo.trueglaz.com')
  )
}
