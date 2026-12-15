/**
 * Which versions of the phone app may be used (TG-340). The rules come from the
 * server (GET /meta → app); this is only the comparison, kept here so the app and
 * its tests use one definition.
 *
 * Everything fails open: a missing or unreadable version, or an empty rule, is
 * "no restriction". A typo in a setting must never lock people out.
 */
export interface AppVersionRules { minVersion: string; latestVersion: string; storeUrl: string }

export type UpdateState = 'ok' | 'remind' | 'block'

const SHAPE = /^\d{1,4}(\.\d{1,4}){0,2}$/

/** "1.2.3" as [1, 2, 3]; null for anything that is not a dotted number of up to three parts. */
export function parseVersion(raw: string | null | undefined): number[] | null {
  const s = (raw ?? '').trim()
  return SHAPE.test(s) ? s.split('.').map(Number) : null
}

/** True only when both are real versions and `version` is strictly older than `other`. Numeric: 1.10 is above 1.9. */
export function isOlder(version: string | null | undefined, other: string | null | undefined): boolean {
  const a = parseVersion(version), b = parseVersion(other)
  if (!a || !b) return false
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0)
    if (d !== 0) return d < 0
  }
  return false
}

/** What this installed version should see: the update page, a closable reminder, or nothing. */
export function updateState(installed: string | null | undefined, rules: AppVersionRules | null | undefined): UpdateState {
  if (!rules) return 'ok'
  if (isOlder(installed, rules.minVersion)) return 'block'
  if (isOlder(installed, rules.latestVersion)) return 'remind'
  return 'ok'
}
