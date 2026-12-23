import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, ApiError, singularCategory, useApi, useSession, type SellBlock } from '@trueglaz/core'
import { ModelPicker } from '../components/ModelPicker'
import { PhotoPicker } from '../components/PhotoPicker'
import { ErrorNote, GradePicker, Loading } from '../components/ui'
import { Setup } from './SellerHomePage'
import './SellPage.css'

/** Not set up yet: the steps still to do say more than one reason would. */
const SETTING_UP = ['identity_needed', 'identity_in_review', 'identity_failed', 'selling_in_review']

/**
 * The form is for people who can sell. Anyone else would fill in all of it and
 * be refused at the end, so we ask first and show what is left to do (TG-396, TG-411).
 */
export function NewSubmissionPage() {
  const check = useApi(() => api.startCheck(), [])
  if (check.error) return <ErrorNote error={check.error} onRetry={check.reload} />
  if (!check.data) return <Loading label="Opening the form" />
  const { block } = check.data
  if (!block) return <ConsignForm />
  return SETTING_UP.includes(block.code) ? <SetupFirst /> : <SellBlocked block={block} />
}

function SetupFirst() {
  const { session } = useSession()
  const home = useApi(() => api.sellerHome(), [])
  if (home.error) return <ErrorNote error={home.error} onRetry={home.reload} />
  if (!home.data) return <Loading label="Opening the form" />
  return <Setup d={home.data} first={(session?.displayName ?? '').split(' ')[0]} note="You can send in an item once your account is approved for selling. Here is what is left to do." />
}

/** Set up, but something stops a new item for now: the reason, and where to fix it. */
function SellBlocked({ block }: { block: SellBlock }) {
  return (
    <div className="consign">
      <h1 className="sell__title">{block.title}</h1>
      <section className="tg-card sell__panel">
        {block.reason && <p>Our team said: “{block.reason}”</p>}
        <p>{block.message}</p>
        {block.code !== 'selling_not_approved' && <p className="tg-muted">Items already with us or on sale carry on as they are.</p>}
        {block.action && block.link && <p><Link className="tg-button tg-button--primary" to={block.link}>{block.action}</Link></p>}
      </section>
    </div>
  )
}

/**
 * Consign an item.
 *
 * A submission is a draft you can add to, then send. The floor matters more than
 * the asking price — it is the number that decides whether we can list without
 * coming back to you — so the form explains it rather than presenting two
 * interchangeable boxes.
 */
function ConsignForm() {
  const nav = useNavigate()
  const [params] = useSearchParams()

  const models = useApi(() => api.models(), [])
  const categories = useApi(() => api.categories(), [])
  const brands = useApi(() => api.brands(), [])

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)


  const [item, setItem] = useState({
    categoryId: '',
    brandId: '',
    modelFreeText: '',
    description: '',
    reasonToSell: '',
    serialNumber: '',
    underWarranty: '' as '' | 'yes' | 'no',
    hasBill: false,
    hasBox: false,
    hasAccessories: false,
    // No default grade: a pre-filled one is a claim the seller never made.
    declaredGradeCode: '',
    asking: '',
    floor: '',
    // "Nothing" is a real answer, and the only way to tell it apart from an
    // unanswered question is to record that they answered.
    packagingAnswered: false,
  })

  // Default the Type to Cameras — the most common consignment — once the
  // categories load and nothing has been chosen or prefilled yet.
  const defaulted = useRef(false)
  useEffect(() => {
    if (defaulted.current || !categories.data) return
    if (params.get('model')) { defaulted.current = true; return }
    const cam = categories.data.find((c) => c.slug === 'cameras') ?? categories.data.find((c) => /camera/i.test(c.name))
    if (cam) { defaulted.current = true; setItem((prev) => (prev.categoryId ? prev : { ...prev, categoryId: cam.id })) }
  }, [categories.data, params])

  // Arriving from a Wanted ask: start with the model they asked for, so the seller
  // is describing the unit rather than hunting for it in the catalogue.
  const prefilled = useRef(false)
  useEffect(() => {
    if (prefilled.current) return
    const modelId = params.get('model')
    const text = params.get('text')
    if (!modelId && !text) { prefilled.current = true; return }
    if (modelId) {
      const m = models.data?.content.find((x) => x.id === modelId)
      if (!m) return // the catalogue has not loaded yet; try again when it has
      prefilled.current = true
      setItem((prev) => ({ ...prev, categoryId: m.categoryId ?? prev.categoryId, brandId: m.brandId ?? prev.brandId, modelFreeText: m.name }))
    } else if (text) {
      prefilled.current = true
      setItem((prev) => ({ ...prev, modelFreeText: text.slice(0, 120) }))
    }
  }, [params, models.data])

  // Held rather than uploaded on pick: the unit does not exist until the form
  // is sent, so there is nothing to attach them to until then.
  const [photos, setPhotos] = useState<File[]>([])
  const [uploading, setUploading] = useState<string | null>(null)

  /**
   * What a press of the button has already done, so pressing again after a failure
   * finishes the same item rather than starting a second one (TG-386).
   */
  const saved = useRef<{ submissionId: string | null; itemId: string | null; photos: Map<File, string>; sending: boolean }>(
    { submissionId: null, itemId: null, photos: new Map(), sending: false },
  )
  const running = useRef(false)

  // Left with a submission that holds nothing: remove it, so it is not listed as unfinished.
  useEffect(() => () => {
    const s = saved.current
    if (s.submissionId && !s.itemId && !running.current) api.withdrawSubmission(s.submissionId).catch(() => {})
  }, [])

  async function saveItem(body: Parameters<typeof api.addItem>[1]) {
    const s = saved.current
    if (s.submissionId && !s.itemId) {
      // The last attempt ended without an answer. The item may have been saved all the same.
      s.itemId = (await api.submission(s.submissionId)).items[0]?.id ?? null
    }
    if (s.submissionId && s.itemId) { await api.updateDraftItem(s.submissionId, s.itemId, body); return }
    if (!s.submissionId) s.submissionId = (await api.createSubmission('guided')).id
    try {
      s.itemId = (await api.addItem(s.submissionId, body)).id
    } catch (e) {
      // Refused, so the submission is empty. Without an answer (status 0) it is kept for the next press.
      if (e instanceof ApiError && e.status > 0) {
        const empty = s.submissionId
        s.submissionId = null
        await api.withdrawSubmission(empty).catch(() => { s.submissionId = empty })
      }
      throw e
    }
  }

  async function addItem() {
    if (running.current) return
    running.current = true
    setBusy(true); setError(null)
    const s = saved.current
    try {
      // The last press got as far as sending it, and the answer was lost: it may already be with us.
      if (s.sending && s.submissionId && (await api.submission(s.submissionId)).submission.state !== 'draft') {
        nav('/sell/manage?submitted=true', { replace: true })
        return
      }
      s.sending = false
      await saveItem({
        modelFreeText: item.modelFreeText.trim(),
        categoryId: item.categoryId,
        brandId: item.brandId,
        description: item.description.trim(),
        reasonToSell: item.reasonToSell.trim(),
        underWarranty: item.underWarranty === 'yes',
        hasBill: item.hasBill,
        hasBox: item.hasBox,
        hasAccessories: item.hasAccessories,
        serialNumber: item.serialNumber.trim(),
        declaredGradeCode: item.declaredGradeCode,
        askingAmountMinor: Math.round(Number(item.asking) * 100),
        floorAmountMinor: Math.round(Number(item.floor) * 100),
      })
      const itemId = s.itemId!
      // Photos taken off the form since the last press come off the item too.
      for (const [file, mediaId] of [...s.photos]) {
        if (photos.includes(file)) continue
        await api.removeSubmissionPhoto(itemId, mediaId)
        s.photos.delete(file)
      }
      // Photographs before the submission is sent, so a unit never reaches the
      // queue without the pictures the seller meant to send with it.
      for (let i = 0; i < photos.length; i++) {
        if (s.photos.has(photos[i])) continue
        setUploading(`Uploading photo ${i + 1} of ${photos.length}…`)
        const media = await api.uploadPhoto(photos[i], { ownerType: 'item', ownerId: itemId, role: 'seller_submission' })
        s.photos.set(photos[i], media.id)
      }
      setUploading(null)

      s.sending = true
      await api.submitSubmission(s.submissionId!)
      // Redirect to /sell with query param to show banner
      nav('/sell/manage?submitted=true', { replace: true })
    } catch (e) {
      const why = e instanceof ApiError ? e.message : 'Could not submit'
      setError(s.itemId ? `${why.replace(/\.$/, '')}. Your item is saved but not sent yet. Press the button again to finish.` : why)
    } finally {
      running.current = false
      setUploading(null)
      setBusy(false)
    }
  }

  // Shown while typing so a seller can see their words landed on a catalogue
  // row — which is the difference between a guided price and waiting for staff.
  const matched = (models.data?.content ?? []).find(
    (m) =>
      m.brandId === item.brandId &&
      m.categoryId === item.categoryId &&
      norm(m.name) === norm(item.modelFreeText),
  )

  const askingNum = Number(item.asking)
  const floorNum = Number(item.floor)
  const floorTooHigh = !!item.floor && !!item.asking && floorNum > askingNum

  // Every question has to be answered before this goes anywhere. The API
  // refuses a half-filled item too — this is so the seller finds out here,
  // with the form still in front of them, rather than from a 400.
  const missing = [
    !item.categoryId && 'the type',
    !item.brandId && 'the brand',
    item.modelFreeText.trim().length <= 1 && 'the model',
    !item.description.trim() && 'a description',
    !item.reasonToSell.trim() && 'your reason for selling',
    !item.serialNumber.trim() && 'the serial number',
    item.underWarranty === '' && 'the warranty answer',
    !item.packagingAnswered && 'what comes with it',
    !item.declaredGradeCode && 'the condition',
    !(askingNum > 0) && 'an asking price',
    !(floorNum > 0) && 'a floor',
  ].filter(Boolean) as string[]

  const canAdd =
    !!item.categoryId &&
    !!item.brandId &&
    item.modelFreeText.trim().length > 1 &&
    item.description.trim().length > 0 &&
    item.reasonToSell.trim().length > 0 &&
    item.serialNumber.trim().length > 0 &&
    item.underWarranty !== '' &&
    item.packagingAnswered &&
    !!item.declaredGradeCode &&
    askingNum > 0 &&
    floorNum > 0 &&
    !floorTooHigh

  return (
    <div className="consign">
      <h1 className="sell__title">Consign an item</h1>

      <div className="consign__layout">
        <section className="tg-card sell__panel">
          <h2 className="sell__panel-title">What are you sending?</h2>
        <p className="tg-muted sell__fineprint">
          Everything here is required. We take physical custody of your gear and
          later send you money for it, so there is nothing on this form we can
          usefully guess at.
        </p>

        <fieldset className="sell__fieldset">
          <legend className="sell__field-label">Type</legend>
          <div className="sell__choices">
            {(categories.data ?? []).map((c) => (
              <label key={c.id} className={`sell__choice${item.categoryId === c.id ? ' sell__choice--on' : ''}`}>
                <input
                  type="radio"
                  name="category"
                  checked={item.categoryId === c.id}
                  onChange={() => setItem({ ...item, categoryId: c.id })}
                />
                {singularCategory(c.name)}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="sell__form-grid">
          <label className="sell__field">
            <span className="sell__field-label">Brand</span>
            <select
              className="tg-select"
              value={item.brandId}
              onChange={(e) => setItem({ ...item, brandId: e.target.value })}
            >
              <option value="">Choose a brand…</option>
              {(brands.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </label>

          <div className="sell__field">
            <span className="sell__field-label" id="model-label">Model</span>
            <ModelPicker
              value={item.modelFreeText}
              onChange={(text) => setItem((prev) => ({ ...prev, modelFreeText: text }))}
              onPick={() => { /* the match is derived below, from the text */ }}
              models={models.data?.content ?? []}
              brandId={item.brandId}
              categoryId={item.categoryId}
              brands={brands.data ?? []}
              categories={categories.data ?? []}
              placeholder="Start typing — e.g. R6, 70-200, X-T5"
            />
            {matched
              ? <span className="sell__matched">Matched to {matched.name} in our catalogue</span>
              : item.modelFreeText.trim().length > 1 && (
                  <span className="sell__unmatched">
                    Not in our catalogue yet — we will match it by hand, which can slow the first quote.
                  </span>
                )}
          </div>

          <label className="sell__field sell__field--wide">
            <span className="sell__field-label">Description</span>
            <textarea
              className="tg-input sell__textarea"
              rows={3}
              value={item.description}
              placeholder="How it has been used and kept, anything a buyer would want to know."
              onChange={(e) => setItem({ ...item, description: e.target.value })}
            />
          </label>

          <label className="sell__field sell__field--wide">
            <span className="sell__field-label">Reason for selling</span>
            <input
              className="tg-input"
              value={item.reasonToSell}
              placeholder="e.g. Moving to a different system"
              onChange={(e) => setItem({ ...item, reasonToSell: e.target.value })}
            />
          </label>

          <label className="sell__field">
            <span className="sell__field-label">Serial number</span>
            <input
              className="tg-input"
              value={item.serialNumber}
              onChange={(e) => setItem({ ...item, serialNumber: e.target.value })}
            />
            <span className="tg-muted sell__hint">
              We check it against the stolen-goods blocklist before listing.
            </span>
          </label>

          <fieldset className="sell__field sell__fieldset">
            <legend className="sell__field-label">Under warranty?</legend>
            <div className="sell__choices">
              {([['yes', 'Yes'], ['no', 'No']] as const).map(([value, label]) => (
                <label key={value} className={`sell__choice${item.underWarranty === value ? ' sell__choice--on' : ''}`}>
                  <input
                    type="radio"
                    name="warranty"
                    checked={item.underWarranty === value}
                    onChange={() => setItem({ ...item, underWarranty: value })}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="sell__field sell__field--wide sell__fieldset">
            <legend className="sell__field-label">What comes with it</legend>
            <div className="sell__choices">
              <label className={`sell__choice${item.hasBill ? ' sell__choice--on' : ''}`}>
                <input
                  type="checkbox"
                  checked={item.hasBill}
                  onChange={(e) => setItem({ ...item, hasBill: e.target.checked, packagingAnswered: true })}
                />
                Original bill
              </label>
              {/* Box and accessories are independent (TG-189): a strap and caps
                  often come without the box, and the other way round. */}
              <label className={`sell__choice${item.hasBox ? ' sell__choice--on' : ''}`}>
                <input
                  type="checkbox"
                  checked={item.hasBox}
                  onChange={(e) => setItem({ ...item, hasBox: e.target.checked, packagingAnswered: true })}
                />
                Original box
              </label>
              <label className={`sell__choice${item.hasAccessories ? ' sell__choice--on' : ''}`}>
                <input
                  type="checkbox"
                  checked={item.hasAccessories}
                  onChange={(e) => setItem({ ...item, hasAccessories: e.target.checked, packagingAnswered: true })}
                />
                Accessories
              </label>
              <label
                className={`sell__choice${
                  item.packagingAnswered && !item.hasBill && !item.hasBox && !item.hasAccessories ? ' sell__choice--on' : ''
                }`}
              >
                <input
                  type="checkbox"
                  checked={item.packagingAnswered && !item.hasBill && !item.hasBox && !item.hasAccessories}
                  onChange={() =>
                    setItem({
                      ...item,
                      hasBill: false,
                      hasBox: false,
                      hasAccessories: false,
                      packagingAnswered: true,
                    })}
                />
                None of these
              </label>
            </div>
            <span className="tg-muted sell__hint">
              Caps, hood, strap and charger are what a buyer means by accessories, with or without the box.
            </span>
          </fieldset>

          <fieldset className="sell__field sell__fieldset">
            <legend className="sell__field-label">What condition is it in?</legend>
            <GradePicker
              name="declaredGrade"
              value={item.declaredGradeCode}
              onChange={(code) => setItem({ ...item, declaredGradeCode: code })}
            />
            <span className="tg-muted sell__hint">
              Ours is what the listing carries — a technician grades it on arrival.
            </span>
          </fieldset>

          <label className="sell__field">
            <span className="sell__field-label">Asking price (₹)</span>
            <input className="tg-input" type="number" min={1} value={item.asking} onChange={(e) => setItem({ ...item, asking: e.target.value })} />
          </label>

          <label className="sell__field">
            <span className="sell__field-label">Floor (₹)</span>
            <input className="tg-input" type="number" min={0} value={item.floor} onChange={(e) => setItem({ ...item, floor: e.target.value })} />
          </label>

          <div className="sell__field sell__field--wide">
            <span className="sell__field-label">Photos</span>
            <p className="tg-muted sell__hint">
              Take them before it ships. These are the only record of what left your
              hands, and they are what we check the unit against when it arrives.
            </p>
            <PhotoPicker files={photos} onChange={setPhotos} />
          </div>
        </div>

        <p className="tg-muted sell__fineprint">
          The floor is the lowest you'd accept. If our valuation lands below it we
          ask you first instead of listing — it is your only say over what your gear
          goes for, which is why we ask for it rather than leaving it to us.
        </p>
        {floorTooHigh && <p className="sell__error">Your floor is above your asking price.</p>}
        {uploading && <p className="sell__hint" role="status">{uploading}</p>}
        <button className="tg-button tg-button--primary" disabled={busy || !canAdd} onClick={addItem}>
          {busy ? 'Submitting…' : 'Add to submission'}
        </button>
        {missing.length > 0 && (
          <p className="tg-muted sell__hint">Still needed: {missing.join(', ')}.</p>
        )}
        {error && <p className="sell__error" role="alert">{error}</p>}
      </section>
      </div>
    </div>
  )
}

/** Same comparison the API uses when it links a typed model to the catalogue. */
function norm(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '')
}
