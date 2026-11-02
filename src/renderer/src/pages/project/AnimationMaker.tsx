import { useEffect, useRef, useState } from 'react'
import { CodeXml, Square } from 'lucide-react'
import { llmName } from '@shared/models'
import { Button, Field, Modal, Progress, inputCls } from '../../components/ui'
import { errorText, secLabel } from '../../lib/format'
import { useElapsed } from '../../lib/progress'
import { useApp } from '../../store/app'
import { isRunning, jobFor, useProject } from '../../store/project'
import { flushShots, plannedSpans } from './ClipShots'

const pending = new Set<string>()

export function AnimationMaker({ clipId, shotId = null, open: controlledOpen, onOpenChange, hideTrigger = false }: {
  clipId: string; shotId?: string | null; open?: boolean; onOpenChange?: (open: boolean) => void; hideTrigger?: boolean
}) {
  const [internalOpen, setInternalOpen] = useState(false)
  const open = controlledOpen ?? internalOpen
  const setOpen = (value: boolean): void => { setInternalOpen(value); onOpenChange?.(value) }
  const draftKey = `animation-direction:${clipId}:${shotId ?? 'primary'}`
  const [direction, setDirection] = useState(() => {
    try { return localStorage.getItem(draftKey) ?? '' } catch { return '' }
  })
  const [starting, setStarting] = useState(false)
  const [model, setModel] = useState('Penyusun cerita yang aktif')
  const started = useRef<string | null>(null)
  const { project, clips, assets, jobs } = useProject()
  const toast = useApp((s) => s.toast)
  const clip = clips.find((c) => c.id === clipId)
  const job = jobFor(jobs, 'video', { clipId, ...(shotId ? { shotId } : {}) })
  const running = isRunning(job)
  const busy = starting || (running && job?.provider === 'animation')
  const elapsed = useElapsed(busy)
  const span = clip ? plannedSpans(clip, assets).find((s) => s.shotId === shotId) : undefined
  const durationMs = span ? (span.end - span.start) * 1000 : 0
  const currentVideo = shotId === null ? clip?.videoAssetId : clip?.shots.find((s) => s.id === shotId)?.videoAssetId

  useEffect(() => {
    // Keep creative direction when a development restart loads an updated main process or preload.
    try {
      if (direction) localStorage.setItem(draftKey, direction)
      else localStorage.removeItem(draftKey)
    } catch { /* A storage failure must not block generation. */ }
  }, [draftKey, direction])

  useEffect(() => {
    if (!open) return
    void window.api.settings.get().then((s) => setModel(`${llmName(s.llmProvider)}${s.llmModels[s.llmProvider] ? ` · ${s.llmModels[s.llmProvider]}` : ' · pilih model di Pengaturan'}`)).catch(() => setModel('Penyusun cerita yang aktif'))
  }, [open])

  useEffect(() => {
    if (!job || job.id !== started.current || isRunning(job)) return
    started.current = null
    if (job.status === 'done') {
      setOpen(false)
      toast('success', 'Animasi siap dan sudah dipasang ke bagian ini.')
    } else if (job.status === 'failed') toast('error', job.error ?? 'Animasi belum berhasil dibuat.')
    else if (job.status === 'canceled') toast('info', 'Pembuatan animasi dibatalkan.')
  }, [job?.id, job?.status])

  const make = async (): Promise<void> => {
    const key = JSON.stringify([clipId, shotId])
    if (pending.has(key) || running) return
    pending.add(key)
    setStarting(true)
    try {
      if (typeof window.api.generate.animation !== 'function')
        throw new Error('Aplikasi masih memakai penghubung versi lama. Simpan proyek, lalu tutup dan buka ulang Bang Story. Arahan animasi tetap tersimpan.')
      await useProject.getState().flush()
      const state = useProject.getState()
      if (state.saveState === 'error') throw new Error(state.saveError ?? 'Perubahan belum tersimpan.')
      if (!await flushShots(clipId)) return
      const result = await window.api.generate.animation(clipId, direction, shotId)
      started.current = result.id
      // The first job event may arrive before the IPC promise resolves.
      const latest = useProject.getState()
      latest.upsertJob(latest.jobs[result.id] ?? result)
    } catch (error) { toast('error', errorText(error)) }
    finally { pending.delete(key); setStarting(false) }
  }

  return <>
    {!hideTrigger && <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" icon={<CodeXml className="size-4" />} onClick={() => setOpen(true)}>
        {busy ? `Membuat animasi${elapsed ? ` (${elapsed})` : '…'}` : 'Animasi kode'}
      </Button>
      <span className="text-xs text-muted">Teks, grafik, dan diagram bergerak dari naskah.</span>
    </div>}
    <Modal open={open} onClose={() => setOpen(false)} title="Animasi dari naskah" subtitle="AI menyusun animasi, lalu komputer ini merendernya menjadi video MP4 tanpa suara." width={620}>
      <div className="rounded-xl bg-sand px-4 py-3 text-sm leading-relaxed">
        <p className="font-semibold">{clip?.title || 'Bagian yang dipilih'} · {secLabel(durationMs)} · {project?.aspectRatio}</p>
        <p className="mt-1 line-clamp-3 text-ink-2">{clip?.narration || clip?.story}</p>
        <p className="mt-2 break-words text-xs text-muted">{model}</p>
      </div>
      <Field label="Arahan animasi (opsional)">
        <textarea aria-label="Arahan animasi" rows={4} maxLength={2000} value={direction} disabled={busy || running}
          onChange={(event) => setDirection(event.target.value)} className={`${inputCls} resize-y py-3 text-sm`}
          placeholder="Contoh: tampilkan partikel garam larut dalam air, beri panah dan label singkat, lalu perlihatkan perbedaannya." />
      </Field>
      <p className="text-[13px] leading-relaxed text-muted">Durasi mengikuti bagian ini, maksimal 60 detik. Narasi dan caption tetap memakai pengaturan proyek. Periksa label dan diagram hasil AI sebelum dipublikasikan.</p>
      {!!currentVideo && !busy && <p className="text-[13px] text-ink-2">Hasil baru akan menjadi video aktif bagian ini. Video sebelumnya tetap tersimpan sebagai versi.</p>}
      {busy && <div className="flex flex-col gap-2" role="status">
        <div className="flex justify-between gap-3 text-sm"><span>{job?.provider === 'animation' ? job.message || 'Menunggu giliran render' : 'Menyiapkan animasi'}</span><span className="shrink-0 font-mono">{elapsed || '0:00'}</span></div>
        <Progress value={job?.provider === 'animation' ? job.progress : 0} />
      </div>}
      {!running && job?.provider === 'animation' && job.status === 'failed' && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad-ink">{job.error}</p>}
      <div className="flex justify-end gap-2">
        {running && job?.provider === 'animation' && <Button icon={<Square className="size-4" />} onClick={() => void window.api.generate.cancel(job.id)}>Batalkan</Button>}
        <Button onClick={() => setOpen(false)}>Tutup</Button>
        <Button variant="accent" icon={<CodeXml className="size-4" />} loading={starting} disabled={running || durationMs < 300 || durationMs > 60_000} onClick={() => void make()}>Buat animasi</Button>
      </div>
    </Modal>
  </>
}
