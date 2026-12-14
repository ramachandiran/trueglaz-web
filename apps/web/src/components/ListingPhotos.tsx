import { useEffect, useState } from 'react'
import { api, useApi } from '@trueglaz/core'
import type { MediaView } from '@trueglaz/core'
import { PhotoUpload } from './PhotoUpload'
import { PhotoSlider } from './PhotoSlider'
import { Loading } from './ui'

/**
 * Photographs of the unit for its listing, added by staff or the technician at
 * any point before it is listed (TG-328).
 *
 * They are stored under the `listing` role, so the moment the unit is listed the
 * buyer's page shows exactly these, in this order, as the same slider.
 */
export function ListingPhotos({ itemId, title }: { itemId: string; title: string }) {
  const media = useApi(() => api.itemMedia(itemId), [itemId])
  const [added, setAdded] = useState<MediaView[]>([])
  useEffect(() => setAdded([]), [itemId])

  const saved = (media.data ?? []).filter((m) => m.role === 'listing')
  const all = [...saved, ...added.filter((a) => !saved.some((s) => s.id === a.id))]

  if (media.loading && !media.data) return <Loading label="Loading photos" />

  return (
    <div className="lphotos">
      {all.length > 0
        ? <PhotoSlider photos={all} alt={title} />
        : <p className="tg-muted">No listing photos yet. Add the ones a buyer should see.</p>}
      <PhotoUpload
        ownerType="item"
        ownerId={itemId}
        role="listing"
        max={12}
        showGrid={false}
        existing={saved}
        onUploaded={(m) => setAdded((x) => [...x, m])}
        hint={`${all.length} of 12 added. JPEG or PNG, 15 MB each. Buyers see them in this order.`}
      />
    </div>
  )
}
