import { useEffect, useState } from 'react'
import { api, ApiError, useApi } from '@trueglaz/core'
import type { MediaView } from '@trueglaz/core'
import { PhotoUpload } from './PhotoUpload'
import { PhotoSlider } from './PhotoSlider'
import { ConfirmDialog } from './ConfirmDialog'
import { Loading } from './ui'
import './ListingPhotos.css'

/**
 * Photographs of the unit for its listing, added by staff or the technician at
 * any point before it is listed (TG-328), and kept in the order they should be
 * seen and without the ones that turned out wrong (TG-329).
 *
 * They are stored under the `listing` role, so the moment the unit is listed the
 * buyer's page shows exactly these, in this order, as the same slider. The first
 * one is the cover.
 */
export function ListingPhotos({ itemId, title }: { itemId: string; title: string }) {
  const media = useApi(() => api.itemMedia(itemId), [itemId])
  const [photos, setPhotos] = useState<MediaView[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<MediaView | null>(null)

  // The list on screen is this component's own copy, so a move shows at once;
  // it is replaced by what the server holds whenever that is loaded.
  useEffect(() => {
    if (media.data) setPhotos(media.data.filter((m) => m.role === 'listing'))
  }, [media.data])

  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : 'That did not work. Try again')

  async function move(i: number, by: -1 | 1) {
    const j = i + by
    if (j < 0 || j >= photos.length || busy) return
    const next = [...photos]
    ;[next[i], next[j]] = [next[j], next[i]]
    const before = photos
    setPhotos(next); setBusy(true); setError(null)
    try {
      setPhotos(await api.reorderListingPhotos(itemId, next.map((p) => p.id)))
    } catch (e) {
      setPhotos(before); fail(e)
      if (e instanceof ApiError && e.status === 409) media.reload()
    } finally { setBusy(false) }
  }

  async function remove() {
    if (!removing) return
    setBusy(true); setError(null)
    try {
      await api.removeListingPhoto(itemId, removing.id)
      setPhotos((x) => x.filter((p) => p.id !== removing.id))
      setRemoving(null)
    } catch (e) { fail(e); setRemoving(null); media.reload() }
    finally { setBusy(false) }
  }

  if (media.loading && !media.data) return <Loading label="Loading photos" />

  return (
    <div className="lphotos">
      {photos.length > 0
        ? <PhotoSlider photos={photos} alt={title} />
        : <p className="tg-muted">No listing photos yet. Add the ones a buyer should see.</p>}

      {photos.length > 0 && (
        <ol className="lphotos__list" aria-label="Photo order">
          {photos.map((p, i) => (
            <li key={p.id} className="lphotos__item">
              <img src={p.sizes[200] ?? p.url} alt="" />
              <span className="lphotos__pos">{i === 0 ? 'Cover' : i + 1}</span>
              <span className="lphotos__btns">
                <button type="button" aria-label={`Move photo ${i + 1} earlier`} disabled={busy || i === 0} onClick={() => move(i, -1)}>‹</button>
                <button type="button" aria-label={`Move photo ${i + 1} later`} disabled={busy || i === photos.length - 1} onClick={() => move(i, 1)}>›</button>
                <button type="button" className="lphotos__del" aria-label={`Remove photo ${i + 1}`} disabled={busy} onClick={() => setRemoving(p)}>✕</button>
              </span>
            </li>
          ))}
        </ol>
      )}

      {error && <p className="lphotos__error" role="alert">{error}</p>}

      <PhotoUpload
        ownerType="item"
        ownerId={itemId}
        role="listing"
        max={12}
        showGrid={false}
        held={photos.length}
        onUploaded={(m) => setPhotos((x) => (x.some((p) => p.id === m.id) ? x : [...x, m]))}
        hint={`${photos.length} of 12 added. JPEG or PNG, 15 MB each. Buyers see them in this order; the first is the cover.`}
      />

      <ConfirmDialog
        open={!!removing}
        title="Remove this photo?"
        confirmLabel="Remove photo"
        destructive
        busy={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={remove}
      >
        {removing && <img className="lphotos__preview" src={removing.sizes[400] ?? removing.url} alt="" />}
        <p>Buyers will no longer see it on the listing. You can add it again later.</p>
      </ConfirmDialog>
    </div>
  )
}
