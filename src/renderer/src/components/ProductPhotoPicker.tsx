import { useRef, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { MAX_PRODUCT_PHOTOS } from '@shared/affiliate'
import type { PickedProductPhoto } from '@shared/types'
import { errorText } from '../lib/format'
import { useElapsed } from '../lib/progress'
import { Button, IconButton } from './ui'

export function ProductPhotoPicker({ photos, onAdd, onRemove, onPrimary, disabled = false }: {
  photos: PickedProductPhoto[]; onAdd: () => Promise<void>; onRemove: (id: string) => void; onPrimary: (id: string) => void; disabled?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pending = useRef(false)
  const elapsed = useElapsed(busy)
  const add = async (): Promise<void> => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError(null)
    try { await onAdd() } catch (e) { setError(errorText(e)) }
    finally { pending.current = false; setBusy(false) }
  }
  return <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-paper p-3" aria-label="Foto produk affiliate">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm font-semibold">Foto produk · {photos.length}/{MAX_PRODUCT_PHOTOS}</span>
      <Button size="sm" icon={<ImagePlus className="size-4" />} loading={busy} disabled={disabled || photos.length >= MAX_PRODUCT_PHOTOS} onClick={() => void add()}>{busy ? `Menyiapkan · ${elapsed || '0:00'}` : 'Tambah foto produk'}</Button>
    </div>
    {photos.length > 0 && <div className="grid grid-cols-3 gap-2">
      {photos.map((photo, i) => <div key={photo.id} className="relative min-w-0 rounded-lg border border-line bg-surface p-2">
        <img src={photo.preview} alt={`Foto produk ${i + 1}`} className="h-20 w-full rounded-md object-contain" />
        <div className="absolute right-1 top-1"><IconButton label={`Lepas foto produk ${i + 1}`} size={24} disabled={disabled || busy} onClick={() => onRemove(photo.id)} className="bg-surface"><X className="size-3" /></IconButton></div>
        <p className="mt-1 truncate text-xs text-ink-2" title={photo.name}>{photo.name}</p>
        {i === 0 ? <p className="mt-1 text-[11px] font-semibold text-accent-dark">Acuan utama</p> : <button type="button" disabled={disabled || busy} className="mt-1 text-[11px] font-semibold text-accent-dark hover:underline" onClick={() => onPrimary(photo.id)}>Jadikan utama</button>}
      </div>)}
    </div>}
    <p className="text-xs leading-relaxed text-muted">PNG, JPG, atau WebP · maksimal 20 MB/foto. Foto tersimpan di proyek dan menjadi acuan saat membuat gambar, mengikuti batas model. Di Rekomendasi gerak kamu juga bisa memakai foto aslinya langsung.</p>
    {error && <p role="alert" className="text-xs text-bad-ink">{error}</p>}
  </div>
}
