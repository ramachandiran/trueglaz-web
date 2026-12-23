import { useConfirm } from '../components/ConfirmDialog'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import {
  api, money, dateOnly, useApi,
  type VaultItem, type ProductModel, ApiError,
} from '@trueglaz/core'
import { ErrorNote, Loading } from '../components/ui'
import { AddPolicyModal, ClaimHelpModal, CoverStrip, FilePick, Modal, QuoteModal } from '../components/VaultInsurance'
import { ModelPhoto } from '../components/ModelPhoto'
import './VaultPage.css'
import { DateField } from '../components/DateField'
import { ShutterCheckModal, shutterLine } from '../components/ShutterCheckModal'

/**
 * The Gear Vault: a signed-in user's private record of the gear they own.
 *
 * Nothing here touches selling. The value is an estimate from TrueGlaz's own
 * market (never a grade — we never inspected it), the warranty is derived from
 * the purchase date, and each item can get an insurance quote from a licensed
 * agent (TrueGlaz refers it; the policy is the owner's with the insurer).
 */
export function VaultPage() {
  const { itemId } = useParams()
  const { data, error, loading, reload } = useApi(() => api.vault(), [])
  const [adding, setAdding] = useState(false)
  const [insuring, setInsuring] = useState<{ item: VaultItem; what: 'quote' | 'policy' | 'claim' } | null>(null)
  // TG-334: reading a camera's shutter count from a photo it took.
  const [shutterFor, setShutterFor] = useState<VaultItem | null>(null)
  const [editing, setEditing] = useState<VaultItem | null>(null)
  const insured = (data ?? []).filter((i) => i.policy).length
  // Asked for a quote or sent a policy: say so, not "0 insured".
  const issuing = (data ?? []).filter((i) => !i.policy && i.insuranceRequest).length

  if (loading) return <Loading label="Opening your vault" />
  if (error) return <ErrorNote error={error} onRetry={reload} />
  const items = data ?? []


  return (
    <div className="vault">
      <header className="vault__head">
        <div>
          <h1 className="vault__title">Gear Vault</h1>
          <p className="vault__sub">What you own, with its warranty and insurance. Kept private to you.</p>
        </div>
        <button className="tg-button tg-button--primary" onClick={() => setAdding(true)}>+ Add gear</button>
      </header>


      {items.length > 0 && (
        <section className="vault__hero">
          <span className="vault__hero-lab">Your vault</span>
          <span className="vault__hero-val">{items.length} item{items.length === 1 ? '' : 's'}</span>
          <span className="vault__hero-note">{coverNote(insured, issuing)}</span>
        </section>
      )}

      {items.length === 0 ? (
        <div className="vault__empty">
          <strong>Your vault is empty.</strong>
          <span>Add the gear you own to track its value, warranty and insurance in one place.</span>
          <button className="tg-button tg-button--primary" onClick={() => setAdding(true)}>+ Add your first item</button>
        </div>
      ) : (
        <ul className="vault__list">
          {items.map((it) => (
            <GearCard key={it.id} item={it} focused={it.id === itemId} onChanged={reload}
              onInsure={(what) => setInsuring({ item: it, what })} onShutter={() => setShutterFor(it)} onEdit={() => setEditing(it)} />
          ))}
        </ul>
      )}

      {adding && (
        <AddGearModal
          onClose={() => setAdding(false)}
          onAdded={() => { setAdding(false); reload() }}
          onShutter={(it) => { setAdding(false); reload(); setShutterFor(it) }}
        />
      )}
      {editing && <EditGearModal item={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
      {insuring?.what === 'quote' && (
        <QuoteModal item={insuring.item} onClose={() => setInsuring(null)} onDone={() => { setInsuring(null); reload() }} />
      )}
      {insuring?.what === 'policy' && (
        <AddPolicyModal item={insuring.item} onClose={() => setInsuring(null)} onDone={() => { setInsuring(null); reload() }} />
      )}
      {insuring?.what === 'claim' && <ClaimHelpModal onClose={() => setInsuring(null)} />}
      {shutterFor && <ShutterCheckModal item={shutterFor} onClose={() => { setShutterFor(null); reload() }} onSaved={() => { setShutterFor(null); reload() }} />}
    </div>
  )
}

const WARRANTY_LABEL: Record<VaultItem['warrantyStatus'], string> = {
  active: 'Under warranty', expiring: 'Warranty ending soon', expired: 'Warranty expired', unknown: 'Warranty unknown',
}

function GearCard({ item, focused, onInsure, onChanged, onShutter, onEdit }: {
  item: VaultItem; focused?: boolean; onInsure: (what: 'quote' | 'policy' | 'claim') => void; onChanged: () => void; onShutter: () => void; onEdit: () => void
}) {
  const [busy, setBusy] = useState(false)
  const { ask, dialog } = useConfirm()
  // Opened from a notification about this item: bring it into view.
  const ref = useFocusScroll(focused)
  const cost = item.costMinor
  const serial = item.serial

  async function remove() {
    const ok = await ask({
      title: 'Remove from your vault?', body: `${item.modelLabel} and its details are removed from your Gear Vault.`,
      confirmLabel: 'Remove', destructive: true,
    })
    if (!ok) return
    setBusy(true)
    try { await api.removeGear(item.id); onChanged() } finally { setBusy(false) }
  }

  return (
    <li ref={ref} className={`gear${focused ? ' gear--focused' : ''}`}>
      {dialog}
      <div className="gear__row">
      {/* The admin-set model picture; the drawn placeholder for free-text gear. */}
      <span className="gear__thumb" aria-hidden="true">
        <ModelPhoto modelId={item.productModelId} kind="camera" size="thumb" alt="" badge={false} />
      </span>
      <div className="gear__main">
        <div className="gear__name">{item.modelLabel}</div>
        <div className="gear__meta">
          {cost != null && <>Bought {item.acquired ? `${item.acquired} ` : ''}{money(cost)}{item.purchaseDate ? ` · ${dateOnly(item.purchaseDate)}` : ''}</>}
          {item.bill && <>{cost != null ? ' · ' : ''}bill on file</>}
          {serial && <span className="gear__serial">{cost != null ? ' · ' : ''}ser ••{serial.slice(-4)}</span>}
        </div>
        <div className={`gear__warr gear__warr--${item.warrantyStatus}`}>
          <span className="gear__dot" aria-hidden="true" />
          {WARRANTY_LABEL[item.warrantyStatus]}
          {item.warrantyExpiry && item.warrantyStatus !== 'expired' && ` · until ${dateOnly(item.warrantyExpiry)}`}
          {item.warrantySource === 'derived' && ' · estimated'}
        </div>
        {shutterLine(item) && <div className="gear__shutter">{shutterLine(item)}</div>}
      </div>
      <div className="gear__right">
        <div className="gear__actions">
          <button className="tg-button tg-button--small tg-button--ghost" onClick={onEdit}>Edit</button>
          {item.cameraBody !== false && (
            <button className="tg-button tg-button--small tg-button--ghost" onClick={onShutter}>
              {item.shutterCountSource === 'photo' ? 'Check shutter again' : 'Find shutter count'}
            </button>
          )}
          <button className="tg-button tg-button--small tg-button--ghost" disabled={busy} onClick={remove}>Remove</button>
        </div>
      </div>
      </div>
      <CoverStrip item={item} onChanged={onChanged}
        onQuote={() => onInsure('quote')} onAddPolicy={() => onInsure('policy')} onClaimHelp={() => onInsure('claim')} />
    </li>
  )
}

// -- edit gear -----------------------------------------------------------------

/** Change what was typed when it was added, the same details the app can edit (TG-424). */
function EditGearModal({ item, onClose, onSaved }: { item: VaultItem; onClose: () => void; onSaved: () => void }) {
  const [serial, setSerial] = useState(item.serial ?? '')
  const [warranty, setWarranty] = useState(item.warrantySource === 'manual' ? item.warrantyExpiry ?? '' : '')
  const [acquired, setAcquired] = useState<'' | 'new' | 'used'>(item.acquired ?? '')
  const [from, setFrom] = useState<'' | 'authorised_dealer' | 'trueglaz' | 'other'>(item.boughtFrom ?? '')
  const [shop, setShop] = useState(item.boughtFromName ?? '')
  const [notes, setNotes] = useState(item.notes ?? '')
  const [bill, setBill] = useState(item.bill ?? null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  // The bill saves as soon as it uploads, so closing afterwards still has something new to show.
  const close = () => (bill?.id !== item.bill?.id ? onSaved() : onClose())

  async function save() {
    setBusy(true); setErr(null)
    try {
      await api.updateGear(item.id, {
        ...(warranty ? { warrantyExpiry: warranty } : {}),
        ...(acquired ? { acquired } : {}),
        ...(from ? { boughtFrom: from, boughtFromName: from === 'trueglaz' ? '' : shop.trim() } : {}),
        ...(serial.trim() && serial.trim() !== (item.serial ?? '') ? { serial: serial.trim() } : {}),
        notes: notes.trim(),
      })
      onSaved()
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Could not save that')
    } finally { setBusy(false) }
  }

  return (
    <Modal title="Edit details" onClose={close}>
      <p className="vault__hint">{item.modelLabel}</p>
      <div className="vault__grid2">
        <label className="vault__field"><span>Serial number</span>
          <input className="tg-input" value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="Kept private & sealed" /></label>
        <label className="vault__field"><span>Warranty ends</span>
          <DateField aria-label="Warranty ends" value={warranty} min={item.purchaseDate ?? undefined} onChange={setWarranty} /></label>
      </div>
      <div className="vault__grid2">
        <label className="vault__field"><span>Bought</span>
          <select className="tg-input" value={acquired} onChange={(e) => setAcquired(e.target.value as typeof acquired)}>
            {!item.acquired && <option value="">Not saying</option>}<option value="new">New</option><option value="used">Used</option>
          </select></label>
        <label className="vault__field"><span>Bought from</span>
          <select className="tg-input" value={from} onChange={(e) => setFrom(e.target.value as typeof from)}>
            {!item.boughtFrom && <option value="">Not saying</option>}<option value="authorised_dealer">Authorised dealer</option>
            <option value="trueglaz">TrueGlaz</option><option value="other">Somewhere else</option>
          </select></label>
      </div>
      {from && from !== 'trueglaz' && <label className="vault__field"><span>Shop or seller</span>
        <input className="tg-input" value={shop} onChange={(e) => setShop(e.target.value)} placeholder="Optional" /></label>}
      <label className="vault__field"><span>Notes</span>
        <input className="tg-input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" /></label>
      <div className="vault__field"><span>Bill</span>
        <FilePick itemId={item.id} kind="invoice" doc={bill} onDoc={setBill} /></div>
      <p className="vault__hint">
        {item.warrantySource === 'derived' && item.warrantyExpiry
          ? `We estimated the warranty ends ${dateOnly(item.warrantyExpiry)}, from the purchase date. Enter the date on your bill or warranty card to replace it.`
          : 'Warranty end date: from your bill or warranty card.'}
      </p>
      {err && <p className="ops__error" role="alert">{err}</p>}
      <div className="vault__modal-actions">
        <button className="tg-button" onClick={close}>Cancel</button>
        <button className="tg-button tg-button--primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </Modal>
  )
}

// -- add gear ------------------------------------------------------------------

function AddGearModal({ onClose, onAdded, onShutter }: { onClose: () => void; onAdded: () => void; onShutter: (item: VaultItem) => void }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<ProductModel[]>([])
  const [model, setModel] = useState<ProductModel | null>(null)
  const [serial, setSerial] = useState('')
  const [cost, setCost] = useState('')
  const [date, setDate] = useState('')
  const [warranty, setWarranty] = useState('')
  const [acquired, setAcquired] = useState<'' | 'new' | 'used'>('')
  const [from, setFrom] = useState<'' | 'authorised_dealer' | 'trueglaz' | 'other'>('')
  const [shop, setShop] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function search(text: string) {
    setQ(text); setModel(null)
    if (text.trim().length < 2) { setResults([]); return }
    try { setResults((await api.searchModels(text.trim(), 8)).content) } catch { setResults([]) }
  }

  const costMinor = cost ? Math.round(parseFloat(cost) * 100) : null

  /** With `thenShutter`, the item is saved first (a check needs it), then the photo check opens. */
  async function submit(thenShutter = false) {
    setBusy(true); setErr(null)
    try {
      const it = await api.addGear({
        productModelId: model?.id ?? null,
        modelFreeText: model ? null : q.trim() || null,
        purchaseDate: date || null,
        warrantyExpiry: warranty || null,
        acquired: acquired || null,
        boughtFrom: from || null,
        boughtFromName: from && from !== 'trueglaz' ? shop.trim() || null : null,
        serial: serial.trim() || null,
        costMinor,
        notes: notes.trim() || null,
      })
      if (thenShutter) onShutter(it)
      else onAdded()
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Could not add that')
    } finally { setBusy(false) }
  }

  const canSave = (model != null || q.trim().length > 1) && !busy

  return (
    <Modal title="Add gear" onClose={onClose}>
      <label className="vault__field">
        <span>Model</span>
        <input className="tg-input" placeholder="Search the catalogue, or type what it is" value={model ? `${model.name}` : q}
          onChange={(e) => search(e.target.value)} autoFocus />
      </label>
      {!model && results.length > 0 && (
        <ul className="vault__results">
          {results.map((m) => (
            <li key={m.id}><button type="button" onClick={() => { setModel(m); setResults([]) }}>{m.name}</button></li>
          ))}
        </ul>
      )}
      <div className="vault__grid2">
        <label className="vault__field"><span>Serial number</span>
          <input className="tg-input" value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="Kept private & sealed" /></label>
        <label className="vault__field"><span>What you paid (₹)</span>
          <input className="tg-input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="e.g. 130000" /></label>
      </div>
      <div className="vault__grid2">
        <label className="vault__field"><span>Purchase date</span>
          <DateField aria-label="Purchase date" value={date} onChange={setDate} /></label>
        <label className="vault__field"><span>Warranty ends</span>
          <DateField aria-label="Warranty ends" value={warranty} onChange={setWarranty} /></label>
      </div>
      {/* How it was bought (TG-309). In India a maker's warranty usually needs an authorised dealer's bill. */}
      <div className="vault__grid2">
        <label className="vault__field"><span>Bought</span>
          <select className="tg-input" value={acquired} onChange={(e) => setAcquired(e.target.value as typeof acquired)}>
            <option value="">Not saying</option><option value="new">New</option><option value="used">Used</option>
          </select></label>
        <label className="vault__field"><span>Bought from</span>
          <select className="tg-input" value={from} onChange={(e) => setFrom(e.target.value as typeof from)}>
            <option value="">Not saying</option><option value="authorised_dealer">Authorised dealer</option>
            <option value="trueglaz">TrueGlaz</option><option value="other">Somewhere else</option>
          </select></label>
      </div>
      <div className="vault__grid2">
        {from && from !== 'trueglaz' && <label className="vault__field"><span>Shop or seller</span>
          <input className="tg-input" value={shop} onChange={(e) => setShop(e.target.value)} placeholder="Optional" /></label>}
        <div className="vault__field"><span>Shutter count (optional)</span>
          <button type="button" className="tg-button" disabled={!canSave} onClick={() => submit(true)}>Find it from a photo</button></div>
      </div>
      <label className="vault__field"><span>Notes</span>
        <input className="tg-input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" /></label>
      <p className="vault__hint">Warranty end date: from your bill or warranty card. Left empty, we estimate it from the purchase date. We estimate the value from our market.</p>
      {err && <p className="ops__error" role="alert">{err}</p>}
      <div className="vault__modal-actions">
        <button className="tg-button" onClick={onClose}>Cancel</button>
        <button className="tg-button tg-button--primary" disabled={!canSave} onClick={() => submit()}>{busy ? 'Adding…' : 'Add to vault'}</button>
      </div>
    </Modal>
  )
}

// -- bits ----------------------------------------------------------------------

/** Scroll an element into view once, when it becomes the focused one. */
function useFocusScroll(focused?: boolean) {
  const [el, setEl] = useState<HTMLLIElement | null>(null)
  useEffect(() => { if (focused && el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }) }, [focused, el])
  return setEl
}


/** "2 insured", "1 insured · 1 in progress", or "1 insurance request in progress". */
function coverNote(insured: number, open: number): string {
  if (open === 0) return `${insured} insured`
  if (insured > 0) return `${insured} insured · ${open} in progress`
  return `${open} insurance ${open === 1 ? 'request' : 'requests'} in progress`
}
