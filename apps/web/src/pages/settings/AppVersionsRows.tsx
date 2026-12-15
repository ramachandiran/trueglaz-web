import type { PlatformSetting } from '@trueglaz/core'

/**
 * The phone-app version rules (TG-340), laid out as the question an admin asks:
 * for iPhone and for Android, what is the oldest version that may be used, what
 * is the newest, and where does the update button go. The six settings are
 * ordinary platform settings; this is only how their rows are arranged, so
 * staging, "Review and save", the history and the audit all work as on every
 * other settings page.
 */
const KINDS = [
  { id: 'min', label: 'Minimum version', hint: 'Older is stopped at an update page' },
  { id: 'latest', label: 'Latest version', hint: 'Older sees a closable reminder' },
  { id: 'url', label: 'Store link', hint: 'Where the update button goes' },
] as const

type Ctx = {
  valueOf: (s: PlatformSetting) => string
  stage: (s: PlatformSetting, v: string) => void
  errors: Record<string, string>
}

const keyOf = (kind: 'min' | 'latest' | 'url', os: 'ios' | 'android') =>
  kind === 'min' ? `app_min_version_${os}` : kind === 'latest' ? `app_latest_version_${os}` : `app_store_url_${os}`

export function AppVersionsRows({ settings, ctx }: { settings: PlatformSetting[]; ctx: Ctx }) {
  const by = new Map(settings.map((s) => [s.key, s]))
  const stopped = (os: 'ios' | 'android') => {
    const min = by.get(keyOf('min', os)), url = by.get(keyOf('url', os))
    return !!min && ctx.valueOf(min).trim() !== '' && !!url && ctx.valueOf(url).trim() === ''
  }
  const noLink = (['ios', 'android'] as const).filter(stopped)

  return (
    <div className="st__card">
      <div className="st__app" role="group" aria-label="App version rules">
        <span />
        <b className="st__app-head">iPhone</b>
        <b className="st__app-head">Android</b>
        {KINDS.map((k) => (
          <FieldRow key={k.id} kind={k.id} label={k.label} hint={k.hint} by={by} ctx={ctx} />
        ))}
      </div>
      {noLink.length > 0 && (
        <p className="st__app-warn st__app-warn--bad" role="alert">
          {noLink.map((o) => (o === 'ios' ? 'iPhone' : 'Android')).join(' and ')} has a minimum but no store link, so people below it would be stopped with nowhere to go. Add the link first.
        </p>
      )}
      <p className="st__app-warn">
        Before you raise a minimum, check that the new version is live in that store, and try it on a spare phone. Leave a version empty for no rule: nobody is stopped until a minimum is set.
      </p>
    </div>
  )
}

function FieldRow({ kind, label, hint, by, ctx }: { kind: 'min' | 'latest' | 'url'; label: string; hint: string; by: Map<string, PlatformSetting>; ctx: Ctx }) {
  return (
    <>
      <div className="st__app-label"><span>{label}</span><small>{hint}</small></div>
      {(['ios', 'android'] as const).map((os) => {
        const s = by.get(keyOf(kind, os))
        if (!s) return <span key={os} />
        const value = ctx.valueOf(s)
        const changed = value.trim() !== s.value.trim()
        const err = ctx.errors[s.key]
        return (
          <div key={os} data-os={os === 'ios' ? 'iPhone' : 'Android'} className={`st__app-cell${changed ? ' st__app-cell--changed' : ''}`}>
            <input id={`set-${s.key}`} className="st__app-input" value={value} inputMode="text" autoComplete="off" spellCheck={false}
              placeholder={kind === 'url' ? 'https://…' : 'No rule'} aria-label={`${os === 'ios' ? 'iPhone' : 'Android'}: ${label.toLowerCase()}`}
              aria-invalid={!!err || undefined} aria-describedby={err ? `set-${s.key}-err` : undefined}
              onChange={(e) => ctx.stage(s, e.target.value)} />
            {changed && <button type="button" className="st__undo" onClick={() => ctx.stage(s, s.value)}>Undo</button>}
            {err && <p id={`set-${s.key}-err`} className="st__error" role="alert">{err}</p>}
          </div>
        )
      })}
    </>
  )
}
