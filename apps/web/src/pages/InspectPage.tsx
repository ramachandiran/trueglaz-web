import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, ApiError, dateTime, gradeStaffText, gradeText, useGrades, money, relative, STATE_LABELS, useApi, isStaff, useSession, type ChecklistItem, type Defect, type MediaView } from '@trueglaz/core'
import { ErrorNote, GradeBadge, Loading, SeverityBadge } from '../components/ui'
import { PhotoUpload } from '../components/PhotoUpload'
import { ListingPhotos } from '../components/ListingPhotos'
import { PageHead } from '../components/PageHead'
import { Icon, ICONS } from '../components/StaffShell'
import { ActionDialog, Facts, ReopenDialog } from '../components/OpsDialogs'
import './OpsPage.css'

type Answer = { valueBoolean?: boolean | null; valueNumeric?: number | null; valueText?: string | null; valueOption?: string | null }

/** TG-368: a question (paint chips, dents) whose answer, unless it is one of `unless`, needs where and photos. */
type DetailRule = { unless: string[]; title: string; where: string }
function detailRule(q: ChecklistItem): DetailRule | null {
  const r = q.requiresPhotoIf
  if (!r || q.answerType !== 'enum') return null
  return { unless: r.unless ?? [], title: r.title || q.label, where: r.where || 'Where' }
}
/** Stored lower case; read with a capital. */
const sentence = (o: string) => { const t = o.replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1) }
const photoWord = (n: number) => `${n} photo${n === 1 ? '' : 's'}`

/**
 * The inspection bench: answer the checklist, disclose what's wrong, propose a
 * grade, then close the inspection (TG-367). A closed inspection waits for listing:
 * staff confirm the grade (QC) and price it.
 *
 * QC has to be a different person — enforced by a database constraint, not by
 * this screen — so the sign-off panel says so rather than silently failing for
 * the technician who just filled the report in.
 */
export function InspectPage() {
  const { itemId = '' } = useParams()
  const nav = useNavigate()
  const { session } = useSession()

  const item = useApi(() => api.item(itemId), [itemId])
  const reports = useApi(() => api.itemInspections(itemId), [itemId])
  const grades = useGrades()

  const report = reports.data?.[0] ?? null
  const templateId = report?.checklistTemplateId ?? null

  const questions = useApi(
    () => (templateId ? api.checklistItems(templateId) : Promise.resolve([] as ChecklistItem[])),
    [templateId],
  )

  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [defect, setDefect] = useState({ title: '', severity: 'cosmetic', descriptionPublic: '' })
  const [proposed, setProposed] = useState('')
  const [overrideReason, setOverrideReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [suggested, setSuggested] = useState<string | null>(null)
  // TG-367: closing asks first, with what is being handed over.
  const [closing, setClosing] = useState(false)
  const [failing, setFailing] = useState(false)
  const [failNote, setFailNote] = useState('')
  // TG-373: the technician takes a closed one back, until staff confirm the grade.
  const [reopening, setReopening] = useState(false)
  const media = useApi(() => api.itemMedia(itemId), [itemId])
  // Who holds an open report, for staff watching it (TG-369). Technicians may not read the roster.
  const roster = useApi(() => (isStaff(session) ? api.technicians() : Promise.resolve([])).catch(() => []), [session?.userId])
  // The catalogue, for the model's name in the heading.
  const models = useApi(() => api.models(), [])

  // Autosave (TG-166): answers are saved a moment after the technician stops
  // changing them, so leaving or refreshing the page never loses a checklist.
  // `dirty` is set only by the person's own edits, never by loading what was
  // saved before, so opening a report does not write it straight back.
  const dirty = useRef(false)
  const [save, setSave] = useState<{ state: 'idle' | 'saving' | 'saved' | 'error'; at?: Date }>({ state: 'idle' })

  // Pre-fill from whatever has already been answered, so a half-done report resumes.
  useEffect(() => {
    if (!report || !questions.data?.length) return
    api.readAnswers(report.id).then((saved) => {
      const byId = new Map(questions.data!.map((q) => [q.id, q.code]))
      const next: Record<string, Answer> = {}
      for (const a of saved) {
        const code = byId.get(a.checklistItemId)
        if (code) next[code] = {
          valueBoolean: a.valueBoolean, valueNumeric: a.valueNumeric,
          valueText: a.valueText, valueOption: a.valueOption,
        }
      }
      setAnswers(next)
    }).catch(() => { /* nothing saved yet */ })
  }, [report?.id, questions.data])

  // A report that has been proposed shows its grade (TG-164): the picker sat
  // empty above "QC confirmed — final grade TG-8".
  useEffect(() => {
    const g = report?.finalGradeCode ?? report?.proposedGradeCode
    if (g) { setProposed(g); return }
    // An open report starts from what the rubric suggests, not an empty picker.
    if (report && !report.submittedAt) {
      api.suggestedGrade(report.id).then((s) => {
        setSuggested(s.suggestedGradeCode)
        setProposed((p) => p || s.suggestedGradeCode || '')
      }).catch(() => { /* no suggestion yet */ })
    }
  }, [report?.id, report?.proposedGradeCode, report?.finalGradeCode])

  const persist = useCallback(async () => {
    if (!report) return
    dirty.current = false
    setSave({ state: 'saving' })
    try {
      await api.saveAnswers(report.id, Object.entries(answers).map(([checklistItemCode, a]) => ({ checklistItemCode, ...a })))
      setSave({ state: 'saved', at: new Date() })
      // An answer such as paint chips keeps a disclosed defect in step (TG-368);
      // fetch it so its where and photos can be added under the question.
      if ((questions.data ?? []).some((q) => detailRule(q))) { item.reload(); media.reload() }
      const s = await api.suggestedGrade(report.id)
      setSuggested(s.suggestedGradeCode)
      setProposed((p) => p || s.suggestedGradeCode || '')
    } catch {
      dirty.current = true
      setSave({ state: 'error' })
    }
  }, [report, answers, questions.data])

  useEffect(() => {
    if (!dirty.current || !report || report.submittedAt) return
    const t = setTimeout(() => { void persist() }, 900)
    return () => clearTimeout(t)
  }, [answers, persist, report])

  // Leaving with an unsaved change asks first; the browser words the question.
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => { if (dirty.current || save.state === 'saving') { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [save.state])

  const sections = useMemo(() => {
    const by = new Map<string, ChecklistItem[]>()
    for (const q of questions.data ?? []) {
      by.set(q.section || 'General', [...(by.get(q.section || 'General') ?? []), q])
    }
    return [...by.entries()]
  }, [questions.data])

  const mandatoryMissing = useMemo(() => {
    if (!questions.data) return []
    return questions.data.filter((q) => q.isMandatory && answers[q.code] === undefined)
  }, [questions.data, answers])

  // TG-368: paint chips or a dent goes on the listing, so the inspection cannot
  // close until it says where and has a photo of it.
  const details = useMemo(() => (questions.data ?? []).flatMap((q) => {
    const rule = detailRule(q)
    const option = answers[q.code]?.valueOption
    if (!rule || !option || rule.unless.includes(option)) return []
    const defect = (item.data?.defects ?? []).find((d) => d.checklistItemId === q.id) ?? null
    const photos = defect ? (media.data ?? []).filter((m) => m.role === 'defect' && m.defectId === defect.id).length : 0
    const needs = [
      ...(!defect || !defect.descriptionPublic.trim() ? ['where'] : []),
      ...(photos === 0 ? ['photo'] : []),
    ]
    return [{ q, rule, option, defect, photos, needs }]
  }), [questions.data, answers, item.data, media.data])
  const detailMissing = details.filter((d) => d.needs.length > 0)
  const detailWhy = detailMissing.length === 1
    ? `${detailMissing[0].rule.title}: ${detailMissing[0].needs.join(' and ')} needed`
    : `${detailMissing.length} details needed`

  // A reload in the background (after an autosave) keeps the page on screen.
  if ((item.loading && !item.data) || (reports.loading && !reports.data)) return <Loading label="Loading inspection" />
  if (item.error) return <ErrorNote error={item.error} onRetry={item.reload} />
  if (!item.data) return null
  // Not an error: the unit simply has not reached the bench yet (TG-337).
  if (!report) return (
    <div className="tg-card ui-empty" role="status">
      <strong>No inspection yet</strong>
      <p className="tg-muted ui-empty__hint">This unit has not been put on the bench. It is inspected once it has been received.</p>
      <Link className="tg-button" to={`/admin/units/${itemId}`}>Open the unit</Link>
    </div>
  )

  const required = (questions.data ?? []).filter((q) => q.isMandatory).length
  const submitted = report.submittedAt != null
  // TG-369: only the technician holding the report writes in it. Staff watching
  // progress see it read-only; to hand it on they reassign it from the queue.
  const mine = report.technicianUserId === session?.userId
  const readOnly = submitted || !mine
  const holder = (roster.data ?? []).find((t) => t.id === report.technicianUserId)?.displayName ?? null
  const qcDone = report.qcState === 'confirmed' || report.qcState === 'overridden'
  const sameTechnician = report.technicianUserId === session?.userId

  async function addDefect() {
    setBusy(true); setError(null)
    try {
      await api.addDefect(report!.id, defect)
      setDefect({ title: '', severity: 'cosmetic', descriptionPublic: '' })
      item.reload()
      const s = await api.suggestedGrade(report!.id)
      setSuggested(s.suggestedGradeCode)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not add that defect')
    } finally { setBusy(false) }
  }

  /** Closing the inspection is the old "Submit for QC": answers lock and the unit waits for listing. Errors show in the dialog. */
  async function closeInspection() {
    setBusy(true); setError(null)
    try {
      await api.saveAnswers(report!.id, Object.entries(answers).map(([checklistItemCode, a]) => ({
        checklistItemCode, ...a,
      })))
      dirty.current = false
      await api.submitReport(report!.id, {
        proposedGradeCode: proposed,
        overrideReason: overrideReason || null,
      })
      reports.reload()
    } finally { setBusy(false) }
  }

  /** TG-418: failing it sends it home, so the seller is owed a reason in words written for them. */
  async function failIt() {
    setBusy(true); setError(null)
    try {
      await api.qc(report!.id, { confirm: true, outcome: 'failed', sellerNote: failNote.trim() })
      nav('/admin/operations?tab=home')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not sign off')
    } finally { setBusy(false) }
  }

  async function signOff(confirm: boolean, outcome: string) {
    setBusy(true); setError(null)
    try {
      await api.qc(report!.id, {
        confirm,
        finalGradeCode: confirm ? null : proposed,
        overrideReason: confirm ? null : (overrideReason || 'QC adjusted the grade'),
        outcome,
      })
      // A confirmed grade is ready to price, in the same Waiting for listing tab (TG-367).
      nav(outcome === 'graded' ? '/admin/operations?tab=price' : '/admin/operations')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not sign off')
    } finally { setBusy(false) }
  }

  const it = item.data.item
  const name = (models.data?.content ?? []).find((m) => m.id === it.productModelId)?.name || it.modelFreeText || it.internalSku
  const sellerShots = (media.data ?? []).filter((m: MediaView) => m.role !== 'defect')
  const defectShots = (media.data ?? []).filter((m: MediaView) => m.role === 'defect')
  const status = qcDone
    ? <span className="c-chip2 c-chip2--good">QC {report.qcState}</span>
    : submitted ? <span className="c-chip2 c-chip2--navy">Waiting for listing</span>
      : <span className="c-chip2 c-chip2--warn">On the bench</span>
  const asking = it.askingAmountMinor
  const history = [...item.data.history].sort((x, y) => Date.parse(y.occurredAt) - Date.parse(x.occurredAt)).slice(0, 6)

  return (
    <div className="c-stack insp">
      <PageHead
        crumbs={[{ label: 'Seller intake', to: '/admin/operations' }, { label: 'Inspection', to: '/admin/operations?tab=inspect' }, { label: name }]}
        title={name}
        badge={status}
        subtitle={<>{it.internalSku} · seller declared <b>{gradeStaffText(it.declaredGradeCode)}</b>{report.startedAt ? ` · on the bench since ${dateTime(report.startedAt)}` : ''}</>}
        actions={!readOnly ? <>
          <button type="button" className="c-btn" disabled={busy || save.state === 'saving'} onClick={() => { void persist() }}>
            {save.state === 'saving' ? 'Saving…' : 'Save now'}
          </button>
          <button type="button" className="c-btn c-btn--cta" disabled={busy || !proposed || mandatoryMissing.length > 0 || detailMissing.length > 0} onClick={() => setClosing(true)}
            title={mandatoryMissing.length > 0 ? `${mandatoryMissing.length} required answers left` : detailMissing.length > 0 ? detailWhy : !proposed ? 'Choose a grade first' : undefined}>
            <Icon d={ICONS.check} /> Close inspection
          </button>
        </> : submitted && !qcDone && mine ? (
          <button type="button" className="c-btn" onClick={() => setReopening(true)}>Reopen inspection</button>
        ) : undefined}
      />

      {error && <p className="ops__error" role="alert">{error}</p>}

      {/* A finished report reads as finished (TG-164). */}
      {!submitted && !mine && (
        <p className="insp__state" role="status">
          In inspection{holder ? <> with <strong>{holder}</strong></> : ''} · {required - mandatoryMissing.length} of {required} required answered.
          You are viewing it read-only. To hand it to someone else, reassign it from the Inspection queue.
        </p>
      )}
      {submitted && (
        <p className={`insp__state${qcDone ? ' insp__state--done' : ''}`} role="status">
          {qcDone
            ? <>QC {report.qcState} · final grade <strong>{gradeStaffText(report.finalGradeCode)}</strong>. This report is closed; answers and defects are read-only.</>
            : <>Inspection closed{report.submittedAt ? ` on ${dateTime(report.submittedAt)}` : ''} · proposed <strong>{gradeStaffText(report.proposedGradeCode)}</strong>. Answers are locked. Waiting for listing: staff confirm the grade, then set the price.{mine ? ' Missed something? Reopen it until staff confirm the grade.' : ''}</>}
        </p>
      )}

      <div className="insp__cols">
        <div className="insp__main">
          <section className="c-card insp__card">
            <div className="c-card__head"><h2>Photos</h2><span className="c-card__note">{sellerShots.length} from the seller · {defectShots.length} of defects</span></div>
            <div className="insp__gallery">
              {[...sellerShots, ...defectShots].slice(0, 7).map((m) => (
                <figure key={m.id} className="insp__shot">
                  <img src={m.sizes[400] ?? m.url} alt={m.role === 'defect' ? 'Defect photo' : 'Seller photo'} loading="lazy" />
                  <figcaption className={`c-chip2${m.role === 'defect' ? ' c-chip2--warn' : ''}`}>{m.role === 'defect' ? 'Defect' : 'Seller'}</figcaption>
                </figure>
              ))}
              {sellerShots.length + defectShots.length === 0 && <p className="c-empty insp__noshots">No photos yet. Defect photos are added under each defect below.</p>}
            </div>
          </section>

      <section className="c-card insp__card">
            <div className="c-card__head"><h2>Listing photos</h2><span className="c-card__note">What the buyer will see</span></div>
            <ListingPhotos itemId={itemId} title="This unit" />
          </section>

      <section className="c-card insp__card">
            <div className="c-card__head"><h2>Inspection checklist</h2><span className="c-chip2">{required - mandatoryMissing.length} of {required} required done</span></div>
            {questions.loading && <Loading label="Loading checklist" />}
            {/* Grouped the way a technician works through the item, not as one
                flat list of twenty questions. */}
            {sections.map(([section, qs]) => (
              <div key={section} className="ops__section">
                <h3 className="ops__section-title">{section}</h3>
                <div className="ops__questions">
                  {qs.map((q) => {
                    const detail = details.find((d) => d.q.id === q.id)
                    return [
                      <Question
                        key={q.id}
                        q={q}
                        value={answers[q.code]}
                        disabled={readOnly}
                        onChange={(a) => { dirty.current = true; setAnswers((prev) => ({ ...prev, [q.code]: a })) }}
                      />,
                      detail && (
                        <AnswerDetail
                          key={`${q.id}-detail`}
                          reportId={report.id}
                          itemId={itemId}
                          code={q.code}
                          rule={detail.rule}
                          option={detail.option}
                          defect={detail.defect}
                          shots={detail.defect ? (media.data ?? []).filter((m: MediaView) => m.role === 'defect' && m.defectId === detail.defect!.id) : []}
                          locked={readOnly}
                          mediaLoading={media.loading && !media.data}
                          onSaved={() => item.reload()}
                          onUploaded={() => media.reload()}
                        />
                      ),
                    ]
                  })}
                </div>
              </div>
            ))}
          </section>

          <section className="c-card insp__card">
            <div className="c-card__head"><h2>Disclosed defects</h2>{item.data.defects.length > 0 && <span className="c-chip2 c-chip2--warn">{item.data.defects.length} disclosed</span>}</div>
            <p className="tg-muted ops__fineprint">
              This wording goes on the public listing. Write it the way you'd want it written for you.
            </p>
            {item.data.defects.length > 0 && (
              <ul className="insp__defects">
                {item.data.defects.map((d) => {
                  const shots = (media.data ?? []).filter((m: MediaView) => m.role === 'defect' && m.defectId === d.id)
                  // TG-368: paint chips and dents are kept by their checklist answer;
                  // where and photos are added under that question.
                  const fromChecklist = d.checklistItemId != null && (questions.data ?? []).some((q) => q.id === d.checklistItemId && detailRule(q))
                  return (
                    <li key={d.id} className="insp__defect">
                      <div className="insp__defect-head">
                        <strong>{d.title}</strong>
                        <SeverityBadge severity={d.severity} />
                        {fromChecklist && <span className="c-chip2">From the checklist</span>}
                      </div>
                      <p className="tg-muted insp__defect-text">{d.descriptionPublic || <em>Where not given yet</em>}</p>
                      {fromChecklist && !qcDone ? (
                        shots.length > 0 ? (
                          <ul className="shots__grid" aria-label={`Photos of ${d.title}`}>
                            {shots.map((m) => <li key={m.id} className="shots__item"><img src={m.sizes[400] ?? m.url} alt={`${d.title}, photo`} loading="lazy" /></li>)}
                          </ul>
                        ) : <p className="tg-muted ops__fineprint">Add its photo under the question in the checklist.</p>
                      ) : null}
                      {/* The evidence behind the words (TG-167): up to five photos
                          each, until QC closes the report. */}
                      {fromChecklist && !qcDone ? null : qcDone || (!submitted && !mine) ? (
                        shots.length > 0 ? (
                          <ul className="shots__grid" aria-label={`Photos of ${d.title}`}>
                            {shots.map((m) => <li key={m.id} className="shots__item"><img src={m.sizes[400] ?? m.url} alt={`${d.title}, photo`} loading="lazy" /></li>)}
                          </ul>
                        ) : <p className="tg-muted ops__fineprint">No photo of this defect.</p>
                      ) : media.loading ? null : (
                        <PhotoUpload
                          key={`${d.id}-${shots.length}`}
                          ownerType="item" ownerId={itemId} role="defect" defectId={d.id}
                          max={5} existing={shots}
                          // Only this report's defects: one from an earlier
                          // inspection was settled by its QC (TG-372).
                          onRemove={d.inspectionReportId === report.id
                            ? async (m) => { await api.removeDefectPhoto(d.id, m.id); media.reload() }
                            : undefined}
                          hint={shots.length === 0 ? 'Add a photo of this defect: it goes on the listing with the words above. Up to 5, JPEG or PNG.' : undefined}
                        />
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            {!readOnly && (
              <div className="ops__defect-form insp__defect-form">
                <label className="insp__field">
                  <span className="insp__label">What is wrong</span>
                  <input className="tg-input" value={defect.title} onChange={(e) => setDefect({ ...defect, title: e.target.value })} placeholder="e.g. Marks on the barrel" />
                </label>
                <label className="insp__field">
                  <span className="insp__label">Severity</span>
                  <select className="tg-select" value={defect.severity} onChange={(e) => setDefect({ ...defect, severity: e.target.value })}>
                    <option value="cosmetic">Cosmetic</option>
                    <option value="functional">Functional</option>
                    <option value="optical">Optical</option>
                  </select>
                </label>
                <label className="insp__field">
                  <span className="insp__label">How a buyer reads it</span>
                  <input className="tg-input" value={defect.descriptionPublic} onChange={(e) => setDefect({ ...defect, descriptionPublic: e.target.value })} placeholder="e.g. Visible handling marks; cosmetic only" />
                </label>
                <button className="tg-button" disabled={busy || !defect.title || !defect.descriptionPublic} onClick={addDefect}>
                  Disclose
                </button>
                <p className="tg-muted ops__fineprint insp__defect-note">Once disclosed, add its photos under it.</p>
              </div>
            )}
          </section>
        </div>

        <aside className="insp__side">
          <section className="c-card insp__card">
            <div className="c-card__head"><h2>Summary</h2></div>
            <div className="insp__ref-card">
              <div><small>Item ID</small><b className="tg-mono">{it.internalSku}</b></div>
              <div className="insp__ref-right"><small>Last updated</small><span>{relative(it.updatedAt)}</span></div>
            </div>
            <dl className="insp__kv">
              <div><dt>Serial number</dt><dd className="tg-mono">{it.serialNumber ?? '—'}</dd></div>
              <div><dt>Declared grade</dt><dd><GradeBadge code={it.declaredGradeCode} staff /></dd></div>
              {(mine || submitted) && <div><dt>{mine ? 'Your grade' : 'Proposed grade'}</dt><dd>{proposed ? <span className="c-chip2 c-chip2--warn">{gradeText(proposed)}</span> : <span className="tg-muted">not chosen</span>}</dd></div>}
              {suggested && <div><dt>Rubric suggests</dt><dd><span className="c-chip2 c-chip2--navy">{gradeText(suggested)}</span></dd></div>}
              <div><dt>Defects</dt><dd>{item.data.defects.length || 'None'}</dd></div>
            </dl>
            {asking != null && (
              <div className="insp__price"><small>Seller asks</small><b>{money(asking)}</b></div>
            )}
          </section>

          <section className="c-card insp__card">
            <div className="c-card__head"><h2>Grade</h2></div>
            {suggested && (
              <p className="ops__result">The rubric suggests <strong>{gradeText(suggested)}</strong> from the defects disclosed.</p>
            )}
            {/* Until it is closed the grade is the technician's to propose (TG-369). */}
            {(mine || submitted) && <div className="ops__grade-row">
              <select className="tg-select" value={proposed} onChange={(e) => setProposed(e.target.value)} disabled={submitted ? (qcDone || sameTechnician || !isStaff(session)) : !mine} aria-label="Grade">
                <option value="">Choose a grade</option>
                {grades.map((g) => (
                  <option key={g.code} value={g.code}>{gradeStaffText(g.code)}</option>
                ))}
              </select>
              {suggested && proposed && proposed !== suggested && (
                <input
                  className="tg-input"
                  placeholder="Why you differ from the rubric"
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                />
              )}
            </div>}
    
            {!submitted ? (
              <p className="tg-muted ops__fineprint">{mine
                ? 'Close the inspection from the bar at the bottom of the page once every required answer is in.'
                : 'The technician proposes the grade when they close the inspection.'}</p>
            ) : !qcDone ? (
              <div className="ops__qc">
                <p className="tg-muted ops__fineprint">
                  Proposed <strong>{gradeStaffText(report.proposedGradeCode)}</strong>. The technician has closed the inspection; confirm the grade to price it.
                </p>
                {sameTechnician ? (
                  <p className="ops__warn">
                    You inspected this one, so someone else confirms the grade. That separation is a
                    database constraint, not a preference.
                  </p>
                ) : !isStaff(session) ? (
                  <p className="tg-muted ops__fineprint">Staff confirm the grade before the unit is priced.</p>
                ) : (
                  <>
                  <div className="ops__actions">
                    <button className="tg-button tg-button--primary" disabled={busy} onClick={() => signOff(true, 'graded')}>
                      Confirm {gradeStaffText(report.proposedGradeCode)}
                    </button>
                    <button className="tg-button" disabled={busy || !proposed} onClick={() => signOff(false, 'graded')}>
                      Override to {proposed ? gradeText(proposed) : '…'}
                    </button>
                    <button className="tg-button ops__reject" disabled={busy} onClick={() => signOff(false, 'quarantined')}>
                      Quarantine
                    </button>
                    <button className="tg-button ops__reject" disabled={busy} aria-expanded={failing} onClick={() => setFailing(!failing)}>
                      Fail inspection
                    </button>
                  </div>
                  {failing && (
                    <div className="insp__fail">
                      <label className="tg-label" htmlFor="insp-fail">Why we cannot sell it <span className="tg-muted">(the seller reads this)</span></label>
                      <textarea id="insp-fail" className="tg-input" rows={3} maxLength={500} value={failNote} onChange={(e) => setFailNote(e.target.value)}
                        placeholder="e.g. There is fungus inside the lens that cleaning will not remove" />
                      <div className="ops__actions">
                        <button className="tg-button tg-button--primary" disabled={busy || failNote.trim().length < 10} onClick={failIt}>Fail it and tell the seller</button>
                        <button className="tg-button" disabled={busy} onClick={() => setFailing(false)}>Cancel</button>
                      </div>
                    </div>
                  )}
                  </>
                )}
              </div>
            ) : (
              <p className="ops__result">{report.outcome === 'failed' ? 'Failed inspection. It goes back to the seller, who has been told why.'
                : <>QC {report.qcState} — final grade {gradeStaffText(report.finalGradeCode)}.</>}</p>
            )}
          </section>

          <section className="c-card insp__card">
            <div className="c-card__head"><h2>History</h2></div>
            <ol className="insp__tl">
              {history.map((h, i) => (
                <li key={h.id}>
                  <i className={i === 0 ? 'insp__tl-now' : undefined}><Icon d={i === 0 ? ICONS.wrench : ICONS.check} /></i>
                  <span><b>{STATE_LABELS[h.toState] ?? h.toState.replace(/_/g, ' ').toLowerCase()}</b>
                    <small>{h.actorRole ? `${h.actorRole} · ` : ''}{dateTime(h.occurredAt)}</small></span>
                </li>
              ))}
              {history.length === 0 && <li className="tg-muted">No history yet.</li>}
            </ol>
          </section>
        </aside>
      </div>

      {/* Always in view while the checklist is open (TG-166): how far along it
          is, whether it is saved, and the one action that ends the job. */}
      {!readOnly && (
        <div className="insp__bar" role="region" aria-label="Inspection progress">
          <span className="insp__progress">
            <strong>{required - mandatoryMissing.length} of {required}</strong> required answered
          </span>
          <span className={`insp__save insp__save--${save.state}`} aria-live="polite">
            {save.state === 'saving' && 'Saving…'}
            {save.state === 'saved' && save.at && `Saved at ${save.at.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`}
            {save.state === 'error' && <>Not saved. <button type="button" className="insp__retry" onClick={() => { void persist() }}>Try again</button></>}
            {save.state === 'idle' && 'Answers save as you go'}
          </span>
          <span className="insp__bar-end">
            {(mandatoryMissing.length > 0 || detailMissing.length > 0 || !proposed) && (
              <span className="tg-muted insp__why">
                {mandatoryMissing.length > 0 ? `${mandatoryMissing.length} required left` : detailMissing.length > 0 ? detailWhy : 'Choose a grade'}
              </span>
            )}
            <button
              className="tg-button tg-button--primary"
              disabled={busy || !proposed || mandatoryMissing.length > 0 || detailMissing.length > 0}
              onClick={() => setClosing(true)}
            >
              Close inspection
            </button>
          </span>
        </div>
      )}

      {reopening && (
        <ReopenDialog reportId={report.id} name={name} sku={it.internalSku}
          grade={gradeStaffText(report.proposedGradeCode)}
          onClose={() => setReopening(false)} onDone={() => { reports.reload(); item.reload() }} />
      )}

      {closing && (
        <ActionDialog title={`Close the inspection of ${name}?`} confirmLabel="Close inspection"
          run={closeInspection} onClose={() => setClosing(false)}>
          <Facts rows={[
            ['Unit', it.internalSku],
            ['Your grade', gradeStaffText(proposed)],
            ['Checklist', `${required - mandatoryMissing.length} of ${required} required answered`],
            ...details.map((d): [string, string] => [d.rule.title, [sentence(d.option), d.defect?.descriptionPublic, photoWord(d.photos)].filter(Boolean).join(' · ')]),
            ['Defects disclosed', item.data.defects.length === 0 ? 'None' : String(item.data.defects.length)],
          ]} />
          <p className="opsd__hint">Closing locks your answers and sends the unit to staff as Waiting for listing. Staff confirm the grade and set the price.</p>
        </ActionDialog>
      )}
    </div>
  )
}

function Question({
  q, value, disabled, onChange,
}: { q: ChecklistItem; value?: Answer; disabled: boolean; onChange: (a: Answer) => void }) {
  return (
    <label className="ops__question">
      <span className="ops__question-prompt">
        {q.label}
        {q.isMandatory && <span className="ops__required" aria-label="required"> *</span>}
        {q.affectsGrade && <span className="ops__affects" title="This answer feeds the suggested grade"> · grades</span>}
      </span>
      {q.answerType === 'boolean' ? (
        <select
          className="tg-select"
          disabled={disabled}
          value={value?.valueBoolean === undefined || value?.valueBoolean === null ? '' : String(value.valueBoolean)}
          onChange={(e) => onChange({ valueBoolean: e.target.value === '' ? null : e.target.value === 'true' })}
        >
          <option value="">—</option>
          <option value="true">Yes</option>
          <option value="false">No</option>
        </select>
      ) : q.answerType === 'numeric' ? (
        <span className="ops__numeric">
          <input
            className="tg-input" type="number" disabled={disabled}
            value={value?.valueNumeric ?? ''}
            onChange={(e) => onChange({ valueNumeric: e.target.value === '' ? null : Number(e.target.value) })}
          />
          {q.unit && <span className="ops__unit tg-muted">{q.unit}</span>}
        </span>
      ) : q.answerType === 'enum' ? (
        <select
          className="tg-select" disabled={disabled}
          value={value?.valueOption ?? ''}
          onChange={(e) => onChange({ valueOption: e.target.value || null })}
        >
          <option value="">—</option>
          {/* The stored value stays as it is; only the reading of it changes. */}
          {(q.options ?? []).map((o) => (
            <option key={o} value={o}>{detailRule(q) ? sentence(o) : o.replace(/_/g, ' ')}</option>
          ))}
        </select>
      ) : (
        <input
          className="tg-input" disabled={disabled}
          value={value?.valueText ?? ''}
          onChange={(e) => onChange({ valueText: e.target.value || null })}
        />
      )}

    </label>
  )
}

/**
 * TG-368: under a paint-chips or dents answer other than none — where on the
 * unit, and photos of it. Both go on the listing with the answer, and the
 * inspection cannot close without them.
 */
function AnswerDetail({
  reportId, itemId, code, rule, option, defect, shots, locked, mediaLoading, onSaved, onUploaded,
}: {
  reportId: string; itemId: string; code: string; rule: DetailRule; option: string
  defect: Defect | null; shots: MediaView[]; locked: boolean; mediaLoading: boolean
  onSaved: () => void; onUploaded: () => void
}) {
  const [where, setWhere] = useState<string | null>(null)
  const [state, setState] = useState<{ saving?: boolean; error?: string }>({})
  const value = where ?? defect?.descriptionPublic ?? ''

  async function saveWhere() {
    if (where === null || !defect || where.trim() === defect.descriptionPublic) return
    if (!where.trim()) { setState({ error: 'Say where on the unit' }); return }
    setState({ saving: true })
    try {
      await api.setAnswerWhere(reportId, code, where)
      setState({}); onSaved()
    } catch (e) {
      setState({ error: e instanceof ApiError ? e.message : 'Could not save where' })
    }
  }

  const noun = rule.title.toLowerCase().replace(/s$/, '')
  return (
    <div className="insp__detail" role="group" aria-label={`${rule.title}: where and photos`}>
      <h4 className="insp__detail-title">{rule.title} · {sentence(option)}</h4>
      {!defect ? (
        <p className="tg-muted ops__fineprint">Saving the answer…</p>
      ) : (
        <>
          <label className="opsd__field">
            <span className="opsd__label">{rule.where}<span className="opsd__req"> *</span></span>
            <input
              className="tg-input" value={value} maxLength={200} disabled={locked}
              placeholder={rule.where.includes('barrel') ? 'e.g. Near the zoom ring, by the distance scale' : 'e.g. Top plate, left of the hot shoe'}
              onChange={(e) => setWhere(e.target.value)}
              onBlur={() => { void saveWhere() }}
            />
          </label>
          <div>
            <span className="opsd__label">Photos<span className="opsd__req"> *</span></span>
            {locked ? (
              <ul className="shots__grid" aria-label={`Photos of ${rule.title}`}>
                {shots.map((m) => <li key={m.id} className="shots__item"><img src={m.sizes[400] ?? m.url} alt={`${rule.title}, photo`} loading="lazy" /></li>)}
              </ul>
            ) : mediaLoading ? null : (
              <PhotoUpload
                key={`${defect.id}-${shots.length}`}
                ownerType="item" ownerId={itemId} role="defect" defectId={defect.id}
                max={5} existing={shots} onUploaded={onUploaded}
                onRemove={async (m) => { await api.removeDefectPhoto(defect.id, m.id); onUploaded() }}
              />
            )}
          </div>
          {state.error && <p className="insp__detail-bad" role="alert">{state.error}</p>}
          {!state.error && (shots.length === 0
            ? <p className="insp__detail-bad">Add at least one photo of the {noun}. The inspection cannot be closed without it.</p>
            : !value.trim()
              ? <p className="insp__detail-bad">Say where on the unit. The inspection cannot be closed without it.</p>
              : <p className="tg-muted ops__fineprint">{state.saving ? 'Saving…' : 'Shown to buyers on the listing, with the photos.'}</p>)}
        </>
      )}
    </div>
  )
}
