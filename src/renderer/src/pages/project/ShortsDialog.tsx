import { useEffect, useState } from 'react'
import { Check, Smartphone, Sparkles } from 'lucide-react'
import { Button, Modal, cx, inputCls } from '../../components/ui'
import { clipNumber, errorText, mmss } from '../../lib/format'
import { useElapsed } from '../../lib/progress'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'

// What Shorts and Reels push; up to three minutes is allowed.
const TARGET_MS = 60_000
const MAX_MS = 180_000

/** Picks scenes of this video for a Shorts/Reels cut and makes them a new 9:16 project. */
export function ShortsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { project, clips, assets, flush } = useProject()
  const { toast, go } = useApp()
  const [picked, setPicked] = useState<string[]>([])
  const [title, setTitle] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState<'suggest' | 'create' | null>(null)
  const elapsed = useElapsed(busy === 'suggest')

  useEffect(() => {
    if (!open || !project) return
    setPicked([])
    setReason('')
    setTitle(`${project.title} (Shorts)`)
  }, [open])

  if (!project) return null
  const total = clips.filter((c) => picked.includes(c.id)).reduce((n, c) => n + c.durationMs, 0)
  const vertical = (clipId: string): boolean => Object.values(assets).some((a) => a.clipId === clipId && a.kind === 'image' && a.meta.aspect === '9:16' && !a.meta.hiddenFromVersions)
  const missingVertical = picked.filter((id) => !vertical(id)).length

  const suggest = async (): Promise<void> => {
    setBusy('suggest')
    try {
      await flush()
      const plan = await window.api.shorts.suggest(project.id)
      setPicked(plan.clipIds)
      setTitle(plan.title)
      setReason(plan.reason)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(null)
    }
  }

  const create = async (): Promise<void> => {
    setBusy('create')
    try {
      await flush()
      const id = await window.api.shorts.create(project.id, picked, title)
      toast('success', 'Proyek Shorts dibuat. Buat versi 9:16 untuk adegan yang masih memakai gambar 16:9, lalu ekspor.')
      onClose()
      go({ name: 'project', id })
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Buat Shorts / Reels" subtitle="Pilih beberapa adegan. Hasilnya proyek baru 9:16 lengkap dengan suara, caption, dan pemeran." width={720}>
      <div className="flex flex-wrap items-center gap-2">
        <Button icon={<Sparkles className="size-4" />} loading={busy === 'suggest'} disabled={busy === 'create'} onClick={() => void suggest()}>
          {busy === 'suggest' ? `Memilih adegan${elapsed ? ` · ${elapsed}` : ''}` : 'Pilihkan oleh AI'}
        </Button>
        <span className={cx('text-sm font-semibold', total > MAX_MS ? 'text-bad-ink' : total > TARGET_MS ? 'text-sun-ink' : 'text-ink')}>
          {picked.length} adegan · {mmss(total)}
        </span>
        <span className="text-xs text-muted">
          {total > MAX_MS ? 'Maksimal 3 menit.' : total > TARGET_MS ? 'Boleh, tapi di bawah 1 menit paling banyak didorong Shorts dan Reels.' : 'Idealnya di bawah 1 menit.'}
        </span>
      </div>
      {reason && <p className="rounded-lg bg-sand px-3 py-2 text-[13px] text-ink-2">{reason}</p>}
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Judul proyek Shorts</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} className={cx(inputCls, 'h-10 text-sm')} />
      </label>
      <div className="scroll-thin grid max-h-[44vh] grid-cols-2 gap-2 overflow-y-auto pr-1">
        {clips.map((c, i) => {
          const on = picked.includes(c.id)
          const image = c.imageAssetId ? assets[c.imageAssetId] : null
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={on}
              onClick={() => setPicked(on ? picked.filter((x) => x !== c.id) : clips.filter((x) => x.id === c.id || picked.includes(x.id)).map((x) => x.id))}
              className={cx('flex items-center gap-2.5 rounded-xl border p-2 text-left', on ? 'border-2 border-accent bg-accent-soft' : 'border-line-2 hover:border-ink-2')}
            >
              {image ? <img src={image.url} alt="" className="aspect-video w-[72px] shrink-0 rounded-md object-cover" /> : <span className="aspect-video w-[72px] shrink-0 rounded-md bg-sand" />}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[13px] font-semibold">
                  {clipNumber(i)} · {c.title}
                </span>
                <span className="text-xs text-muted">
                  {Math.round(c.durationMs / 1000)} dtk{vertical(c.id) ? ' · ada versi 9:16' : ''}
                </span>
              </span>
              {on && <Check className="size-4 shrink-0 text-accent" />}
            </button>
          )
        })}
      </div>
      {picked.length > 0 && missingVertical > 0 && (
        <p className="text-[13px] text-ink-2">
          {missingVertical} adegan belum punya versi 9:16, jadi gambarnya dipotong di tengah dulu. Di proyek Shorts, klik Generate ulang (atau Impor gambar) untuk
          gambar vertikal.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Batal</Button>
        <Button
          variant="primary"
          icon={<Smartphone className="size-4" />}
          loading={busy === 'create'}
          disabled={!picked.length || total > MAX_MS || busy === 'suggest'}
          onClick={() => void create()}
        >
          Buat proyek Shorts
        </Button>
      </div>
    </Modal>
  )
}
