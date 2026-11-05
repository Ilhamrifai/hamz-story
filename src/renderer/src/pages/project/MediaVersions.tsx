import { useRef, useState } from 'react'
import { Check, ChevronDown, Trash2 } from 'lucide-react'
import { mediaVersions } from '@shared/mediaVersions'
import type { Asset, Clip } from '@shared/types'
import { Popover } from '../../components/Popover'
import { IconButton, confirmDialog, cx } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useApp } from '../../store/app'
import { isRunning, useProject } from '../../store/project'

export function MediaVersions({ clip }: { clip: Clip }) {
  const { project, assets, jobs } = useProject()
  const toast = useApp((s) => s.toast)
  const anchor = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const images = mediaVersions(Object.values(assets), clip.id, 'image', project?.aspectRatio)
  const videos = mediaVersions(Object.values(assets), clip.id, 'video')
  const running = Object.values(jobs).some((j) => j.clipId === clip.id && (j.kind === 'image' || j.kind === 'video') && isRunning(j))
  const current = clip.motionType === 'video' && clip.videoAssetId ? videos : images
  const active = current.findIndex((a) => a.id === (current === videos ? clip.videoAssetId : clip.imageAssetId))
  if (!project || (!images.length && !videos.length)) return null

  const run = async (action: () => Promise<void>): Promise<void> => {
    if (pending.current) return
    pending.current = true; setBusy(true)
    try {
      await useProject.getState().flush()
      if (useProject.getState().saveState === 'error') throw new Error('Simpan perubahan proyek sebelum mengganti versi.')
      if (useProject.getState().project?.id !== project.id) return
      await action()
    } catch (e) { toast('error', errorText(e)) }
    finally { pending.current = false; setBusy(false) }
  }
  const pick = (asset: Asset): void => { void run(async () => {
    await window.api.assets.setActive(clip.id, asset.id)
    if (asset.kind === 'video') useProject.getState().updateClip(clip.id, { motionType: 'video' })
    if (asset.kind === 'image') useProject.getState().updateClip(clip.id, { motionType: 'camera' })
    setOpen(false)
  }) }
  const remove = async (asset: Asset, number: number): Promise<void> => {
    const label = asset.kind === 'image' ? 'gambar' : 'video'
    setOpen(false)
    const ok = await confirmDialog({ title: `Hapus versi ${label} ${number}?`, body: 'Versi ini akan dihapus dari daftar pilihan. Jika sedang dipakai, klip beralih ke versi lain yang tersedia.', confirm: 'Hapus versi', danger: true })
    if (!ok) return
    await run(async () => {
      const result = await window.api.assets.removeVersion(clip.id, asset.id)
      const state = useProject.getState()
      if (state.project?.id !== project.id) return
      state.addAsset(result.asset); state.applyClip(clip.id, result.patch)
      useProject.setState((s) => ({ project: s.project ? { ...s.project, coverAssetId: result.coverAssetId } : null }))
      toast('success', `Versi ${label} dihapus dari daftar.`)
    })
  }
  return <>
    <button ref={anchor} type="button" aria-label="Kelola versi gambar dan video" aria-expanded={open} onClick={() => setOpen(!open)} className="absolute bottom-2.5 left-2.5 flex max-w-[calc(100%-20px)] items-center gap-1.5 rounded-[10px] border border-ink bg-surface/95 px-2 py-1.5 text-xs font-semibold">
      <span className="truncate">Versi {active >= 0 ? active + 1 : 'tersimpan'}</span><ChevronDown className="size-3.5 shrink-0" />
    </button>
    <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} width={320} maxHeight={360} label="Versi gambar dan video">
      <div className="border-b border-line px-3 py-2 text-sm font-semibold">Versi tersimpan</div>
      <div className="scroll-thin min-h-0 overflow-y-auto p-2">
        {([['Gambar', images, clip.imageAssetId], ['Video', videos, clip.videoAssetId]] as const).map(([label, versions, activeId]) => versions.length > 0 && <section key={label} aria-label={`Versi ${label.toLowerCase()}`}>
          <p className="px-2 py-1 text-xs font-semibold text-muted">{label} · {versions.length}</p>
          {versions.map((v, i) => <div key={v.id} className="flex items-center gap-1">
            <button type="button" aria-label={`Pakai versi ${label.toLowerCase()} ${i + 1}`} disabled={busy || running} onClick={() => pick(v)} className={cx('my-0.5 flex min-w-0 flex-1 items-center gap-2 rounded-lg border p-1.5 text-left text-xs disabled:opacity-50', v.id === activeId ? 'border-accent bg-sun-soft' : 'border-transparent hover:bg-sand')}>
              {v.kind === 'image' ? <img src={v.url} alt="" className="h-9 w-14 shrink-0 rounded bg-sand object-cover" /> : <video src={v.url} muted preload="metadata" className="h-9 w-14 shrink-0 rounded bg-sand object-cover" />}
              <span>Versi {i + 1}{v.id === activeId && <span className="ml-1 text-muted">· dipakai</span>}</span>{v.id === activeId && <Check className="ml-auto size-3.5 shrink-0" />}
            </button>
            <IconButton label={`Hapus versi ${label.toLowerCase()} ${i + 1}`} size={32} disabled={busy || running} onClick={() => void remove(v, i + 1)}><Trash2 className="size-3.5 text-bad-ink" /></IconButton>
          </div>)}
        </section>)}
      </div>
    </Popover>
  </>
}
