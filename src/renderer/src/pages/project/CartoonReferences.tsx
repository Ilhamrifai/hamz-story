import { useEffect, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { CARTOON_REFERENCE_LIMIT, CARTOON_REFERENCE_SOURCES, cartoonReferencesFor, readCartoonReferences, type CartoonReference } from '@shared/cartoonReferences'
import { Button, inputCls } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useProject } from '../../store/project'

export function CartoonReferences({ clipId, shotId, disabled, changed }: { clipId: string; shotId: string | null; disabled: boolean; changed: () => void }) {
  const project = useProject((s) => s.project)
  const clips = useProject((s) => s.clips)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const refs = cartoonReferencesFor(project?.editor.cartoon?.references, clipId, shotId)
  const otherRefs = readCartoonReferences(project?.editor.cartoon?.references).filter((r) => r.clipId !== clipId || r.shotId !== shotId)
  const ids = refs.map((r) => r.assetId).join(',')
  useEffect(() => {
    let live = true
    const selected = ids ? ids.split(',') : []
    void Promise.all(selected.map(async (id) => {
      try { return [id, await window.api.assets.dataUrl(id)] as const } catch { return [id, ''] as const }
    })).then((items) => { if (live) setPreviews(Object.fromEntries(items)) })
    return () => { live = false }
  }, [ids])

  const save = (next: CartoonReference[]): void => {
    const current = useProject.getState().project
    if (!current) return
    useProject.getState().updateEditor({ cartoon: { ...current.editor.cartoon, references: next } })
    if (JSON.stringify(cartoonReferencesFor(current.editor.cartoon?.references, clipId, shotId)) !== JSON.stringify(cartoonReferencesFor(next, clipId, shotId))) changed()
  }
  const add = async (): Promise<void> => {
    if (!project || busy) return
    setBusy(true); setError(null)
    try {
      await useProject.getState().flush()
      if (useProject.getState().saveState === 'error') throw new Error('Perubahan belum tersimpan. Coba simpan proyek dulu.')
      const picked = await window.api.assets.pickCartoonReferences(project.id)
      if (!picked.length) return
      const current = readCartoonReferences(useProject.getState().project?.editor.cartoon?.references)
      if (current.length + picked.length > CARTOON_REFERENCE_LIMIT) throw new Error(`Kamu bisa memakai ${CARTOON_REFERENCE_LIMIT} referensi per proyek. Hapus beberapa referensi dulu.`)
      save([...current, ...picked.map((a) => ({ assetId: a.id, clipId, shotId, note: '' }))])
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  const edit = (id: string, note?: string): void => {
    const current = readCartoonReferences(useProject.getState().project?.editor.cartoon?.references)
    save(note === undefined ? current.filter((r) => r.assetId !== id) : current.map((r) => r.assetId === id ? { ...r, note } : r))
  }

  return <section aria-label="Referensi visual adegan" className="rounded-xl border border-line p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm font-semibold">Referensi visual adegan</p>
      <Button size="sm" icon={<ImagePlus className="size-4" />} disabled={disabled || busy || readCartoonReferences(project?.editor.cartoon?.references).length >= CARTOON_REFERENCE_LIMIT} onClick={() => void add()}>{busy ? 'Membaca gambar…' : 'Tambah gambar'}</Button>
    </div>
    <p className="mt-1 text-xs leading-relaxed text-muted">Pasang contoh chat, kapal, kendaraan, atau benda lain untuk bagian ini. AI membaca bentuk dan tata letaknya saat menyusun adegan; gambar dikirim ke penyusun AI pilihanmu. Maksimal 6 gambar per proyek, PNG/JPG hingga 10 MB.</p>
    <p className="mt-1 text-xs text-muted">Hasil berupa bentuk yang dirender aplikasi; foto tidak otomatis menjadi model 3D yang persis.</p>
    <div className="mt-2 flex flex-wrap gap-3">{CARTOON_REFERENCE_SOURCES.map((source) => <button key={source.url} type="button" className="text-xs text-accent underline underline-offset-2" onClick={() => void window.api.app.openExternal(source.url).catch((e) => setError(errorText(e)))}>{source.label} ↗</button>)}</div>
    {!!refs.length && <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
      {refs.map((ref, i) => <div key={ref.assetId} className="min-w-0 rounded-lg border border-line p-2">
        <div className="relative aspect-square overflow-hidden rounded-md bg-sand">
          {previews[ref.assetId] ? <img className="h-full w-full object-contain" src={previews[ref.assetId]} alt={`Referensi adegan ${i + 1}`} /> : <p className="p-2 text-xs text-muted">Gambar belum tersedia</p>}
          <button type="button" aria-label={`Hapus referensi ${i + 1}`} disabled={disabled || busy} onClick={() => edit(ref.assetId)} className="absolute right-1 top-1 rounded-full border border-line bg-surface p-1 text-ink disabled:opacity-50"><X className="size-4" /></button>
        </div>
        <textarea aria-label={`Catatan referensi ${i + 1}`} className={`${inputCls} mt-2 resize-y py-2 text-xs`} rows={2} maxLength={400} disabled={disabled || busy} value={ref.note} onChange={(e) => edit(ref.assetId, e.target.value)} placeholder="Contoh: ikuti bentuk lambung dan posisi radar, abaikan tulisan." />
      </div>)}
    </div>}
    {!!otherRefs.length && <details className="mt-3 text-xs text-muted">
      <summary className="cursor-pointer">Referensi di bagian lain ({otherRefs.length})</summary>
      <div className="mt-2 flex flex-col gap-2">{otherRefs.map((ref) => <div key={ref.assetId} className="flex items-center justify-between gap-2">
        <span className="min-w-0 break-words">{clips.find((c) => c.id === ref.clipId)?.title || 'Bagian yang sudah dihapus'}{ref.shotId ? ' · gambar lanjutan' : ''}{ref.note ? ` · ${ref.note}` : ''}</span>
        <Button size="sm" disabled={disabled || busy} onClick={() => edit(ref.assetId)}>Lepas referensi</Button>
      </div>)}</div>
    </details>}
    {error && <p role="alert" className="mt-2 text-xs text-bad-ink">{error}</p>}
  </section>
}
