import { useEffect, useRef, useState } from 'react'
import { Film, Move, Sparkles, Square } from 'lucide-react'
import { gflowDuration, gflowModel } from '@shared/gflow'
import { CAMERA_PRESETS, MOTION_STRENGTHS } from '@shared/motion'
import { motionAdviceRevision, PRODUCT_CAMERA_PRESETS, type MotionAdvice } from '@shared/motionAdvice'
import { creativeVideoTarget } from '@shared/videoCreative'
import type { AppSettings, CameraPresetId, MotionStrength } from '@shared/types'
import { Select } from '../../components/Select'
import { Button, Field, Modal, Progress, cx, inputCls } from '../../components/ui'
import { errorText, secLabel } from '../../lib/format'
import { useElapsed } from '../../lib/progress'
import { useApp } from '../../store/app'
import { isRunning, jobFor, useProject } from '../../store/project'
import { flushShots, pictureSpans, saveShots } from './ClipShots'

const pending = new Set<string>()

function sourceOf(clipId: string, shotId: string | null): string {
  const state = useProject.getState()
  const clip = state.clips.find((c) => c.id === clipId)
  if (!state.project || !clip || (shotId !== null && !clip.shots.some((s) => s.id === shotId))) return ''
  const span = pictureSpans(clip, state.assets).find((s) => s.shotId === shotId)
  return JSON.stringify([motionAdviceRevision(state.project, clip, shotId), span?.start, span?.end])
}

async function saveBeforeAdvice(clipId: string): Promise<void> {
  await useProject.getState().flush()
  const state = useProject.getState()
  if (state.saveState === 'error') throw new Error(state.saveError ?? 'Perubahan belum tersimpan.')
  if (!await flushShots(clipId)) throw new Error('Perubahan gambar belum tersimpan. Coba lagi.')
}

export function MotionAdvisor({ clipId, shotId = null }: { clipId: string; shotId?: string | null }) {
  const { project, clips, assets, jobs } = useProject()
  const { toast, go } = useApp()
  const clip = clips.find((c) => c.id === clipId)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [result, setResult] = useState<{ source: string; advice: MotionAdvice } | null>(null)
  const [method, setMethod] = useState<'local' | 'gflow'>('local')
  const [preset, setPreset] = useState<CameraPresetId>('zoomin')
  const [strength, setStrength] = useState<MotionStrength>('halus')
  const [prompt, setPrompt] = useState('')
  const request = useRef(0)
  const elapsed = useElapsed(busy)
  const job = jobFor(jobs, 'video', { clipId, ...(shotId ? { shotId } : {}) })
  const running = isRunning(job)
  const jobElapsed = useElapsed(running)
  const key = JSON.stringify([clipId, shotId])
  const source = sourceOf(clipId, shotId)
  const stale = !!result && result.source !== source
  const advice = stale ? null : result?.advice
  const target = clip && (shotId === null || clip.shots.some((s) => s.id === shotId)) ? creativeVideoTarget(clip, shotId) : null
  const image = target?.imageAssetId ? assets[target.imageAssetId] : null
  const span = clip ? pictureSpans(clip, assets).find((s) => s.shotId === shotId) : null
  const seconds = span ? span.end - span.start : (clip?.durationMs ?? 0) / 1000

  useEffect(() => () => { request.current++ }, [])
  useEffect(() => {
    if (!open) return
    void window.api.settings.get().then(setSettings).catch(() => setSettings(null))
  }, [open])

  const show = (): void => {
    setOpen(true)
    if (busy || applying) return
    setError(null)
    if (!result || stale) {
      setResult(null)
      const picture = shotId === null ? clip : clip?.shots.find((s) => s.id === shotId)
      const camera = picture?.cameraPreset ?? clip?.cameraPreset ?? 'zoomin'
      setPreset(PRODUCT_CAMERA_PRESETS.includes(camera) ? camera : 'zoomin')
      setStrength(picture?.motionStrength ?? clip?.motionStrength ?? 'halus')
      setPrompt(target?.videoPrompt ?? '')
      setMethod('local')
    }
  }

  const recommend = async (): Promise<void> => {
    if (pending.has(key) || running) return
    pending.add(key)
    const token = ++request.current
    const revision = sourceOf(clipId, shotId)
    setBusy(true)
    setError(null)
    try {
      await saveBeforeAdvice(clipId)
      if (sourceOf(clipId, shotId) !== revision) throw new Error('Bagian ini berubah. Minta rekomendasi lagi untuk versi terbaru.')
      const value = await window.api.story.motionAdvice(clipId, shotId)
      if (token !== request.current) return
      if (sourceOf(clipId, shotId) !== revision) throw new Error('Gambar atau brief berubah saat AI bekerja. Minta rekomendasi lagi.')
      setResult({ source: revision, advice: value })
      setMethod(value.recommended)
      setPreset(value.local.cameraPreset)
      setStrength(value.local.motionStrength)
      setPrompt(value.gflow.prompt)
    } catch (e) { if (token === request.current) setError(errorText(e)) }
    finally { pending.delete(key); if (token === request.current) setBusy(false) }
  }

  const apply = async (): Promise<void> => {
    if (pending.has(key) || running || busy || !source || stale) return
    if (method === 'gflow' && !prompt.trim()) { setError('Isi arahan video Flow dulu atau minta rekomendasi AI.'); return }
    pending.add(key)
    setApplying(true)
    setError(null)
    const revision = sourceOf(clipId, shotId)
    try {
      await saveBeforeAdvice(clipId)
      if (sourceOf(clipId, shotId) !== revision) throw new Error('Bagian ini berubah. Buka ulang pilihan gerak sebelum menerapkan.')
      const state = useProject.getState()
      const current = state.clips.find((c) => c.id === clipId)!
      const patch = method === 'local'
        ? { motionType: 'camera' as const, cameraPreset: preset, motionStrength: strength, cameraFocus: null }
        : { videoPrompt: prompt.trim() }
      if (shotId === null) state.updateClip(clipId, patch)
      else if (!await saveShots(clipId, current.shots.map((s) => s.id === shotId ? { ...s, ...patch } : s))) throw new Error('Pilihan gerak belum tersimpan.')
      const expected = sourceOf(clipId, shotId)
      await saveBeforeAdvice(clipId)
      if (sourceOf(clipId, shotId) !== expected) throw new Error('Bagian ini berubah saat disimpan. Periksa pilihan geraknya lagi.')
      if (method === 'gflow') {
        const queued = await window.api.generate.flowVideo(clipId, shotId)
        const latest = useProject.getState()
        if (latest.project?.id === project?.id) latest.upsertJob(latest.jobs[queued.id] ?? queued)
        toast('success', 'Video masuk antrean Google Flow. Hasilnya akan dipasang ke gambar ini.')
      } else toast('success', 'Gerak kamera lokal diterapkan. Periksa pratinjaunya.')
      setResult(null)
      setOpen(false)
    } catch (e) { setError(errorText(e)) }
    finally { pending.delete(key); setApplying(false) }
  }

  const useProduct = async (assetId: string): Promise<void> => {
    if (pending.has(key) || running || busy) return
    pending.add(key)
    setApplying(true)
    setError(null)
    const revision = sourceOf(clipId, shotId)
    try {
      await saveBeforeAdvice(clipId)
      if (sourceOf(clipId, shotId) !== revision) throw new Error('Bagian ini berubah. Pilih lagi foto produknya.')
      await window.api.affiliate.usePhoto(clipId, assetId, shotId)
      setResult(null)
      setMethod('local')
      toast('success', 'Foto produk asli dipasang pada gambar ini. Pilih geraknya lalu periksa pratinjau.')
    } catch (e) { setError(errorText(e)) }
    finally { pending.delete(key); setApplying(false) }
  }

  return <>
    <Button size="sm" className="self-start" icon={<Sparkles className="size-4" />} onClick={show}>Rekomendasi gerak</Button>
    <Modal open={open} onClose={() => setOpen(false)} title="Pilih gerak untuk gambar ini" subtitle="Gerak lokal menjaga foto asli. Flow membuat video baru dari foto dan arahan kamu." width={740}>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
        <div className="flex min-w-0 items-center gap-3 rounded-xl bg-sand p-3">
          {image && <img src={image.url} alt="Gambar yang akan digerakkan" className="size-16 shrink-0 rounded-lg object-contain" />}
          <div className="min-w-0"><p className="truncate text-sm font-semibold">{clip?.title || 'Bagian yang dipilih'}</p><p className="text-xs text-muted">{secLabel(seconds * 1000)} · {project?.aspectRatio}</p></div>
          <div className="flex-1" />
          <Button size="sm" loading={busy} disabled={applying || running || !image} onClick={() => void recommend()}>{busy ? `Menyusun · ${elapsed || '0:00'}` : advice ? 'Cari rekomendasi lagi' : 'Rekomendasi AI'}</Button>
        </div>
        {!!project?.editor.affiliate?.productAssetIds?.length && <div className="rounded-xl border border-line p-3">
          <p className="text-xs font-semibold">Pakai foto produk asli pada gambar ini</p>
          <div className="mt-2 flex flex-wrap gap-2">{project.editor.affiliate.productAssetIds.map((id, i) => assets[id] && <button key={id} type="button" disabled={busy || applying || running} onClick={() => void useProduct(id)} className="flex items-center gap-2 rounded-lg border border-line px-2 py-1.5 text-xs hover:bg-sun-soft disabled:opacity-50" aria-label={`Pakai foto produk ${i + 1}`}>
            <img src={assets[id].url} alt="" className="size-10 object-contain" /><span>Foto {i + 1}</span>
          </button>)}</div>
        </div>}
        <div className="grid grid-cols-2 gap-3" aria-label="Pilihan cara menggerakkan gambar">
          {(['local', 'gflow'] as const).map((id) => <button key={id} type="button" aria-pressed={method === id} disabled={busy || applying || running} onClick={() => setMethod(id)} className={cx('flex min-w-0 flex-col gap-1.5 rounded-xl border p-3 text-left disabled:opacity-50', method === id ? 'border-accent bg-sun-soft' : 'border-line bg-paper')}>
            <span className="flex items-center gap-2 text-sm font-semibold">{id === 'local' ? <Move className="size-4" /> : <Film className="size-4" />}{id === 'local' ? 'Gerak kamera lokal' : 'Video Google Flow'}</span>
            <span className="text-xs font-medium text-ink-2">{id === 'local' ? 'Tanpa kredit video' : 'Memakai kredit akun Flow'}{advice?.recommended === id ? ' · Pilihan AI' : ''}</span>
            <span className="text-xs leading-relaxed text-ink-2">{id === 'local' ? advice?.local.reason || 'Zoom atau geser foto tanpa membuat ulang produk. Cocok untuk logo dan kemasan.' : advice?.gflow.reason || 'Gerakan kamera, subjek, atau latar lebih hidup. Periksa bentuk produk, logo, dan tangan hasilnya.'}</span>
          </button>)}
        </div>
        {method === 'local' ? <div className="grid grid-cols-2 gap-3">
          <Field label="Gerak kamera"><Select label="Gerak kamera lokal" value={preset} onChange={setPreset} disabled={busy || applying || running} options={CAMERA_PRESETS.filter((p) => PRODUCT_CAMERA_PRESETS.includes(p.id)).map((p) => ({ value: p.id, label: p.label }))} /></Field>
          <Field label="Kekuatan gerak"><Select label="Kekuatan gerak lokal" value={strength} onChange={setStrength} disabled={busy || applying || running} options={MOTION_STRENGTHS.map((s) => ({ value: s.id, label: s.label }))} /></Field>
        </div> : <>
          <Field label="Arahan video Flow"><textarea aria-label="Arahan video Flow" rows={3} maxLength={2000} className={`${inputCls} h-auto resize-y py-2 text-sm`} value={prompt} disabled={busy || applying || running} onChange={(e) => setPrompt(e.target.value)} placeholder="Contoh: Slow gentle push-in. Keep the product stationary and preserve its shape, colors, logo and packaging. No new objects, speech or music." /></Field>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-2"><span>{settings ? `${gflowModel(settings.gflowModel).label} · ${gflowDuration(seconds, settings.gflowModel, settings.gflowBackend)} detik · batas ${settings.gflowMaxCredits} kredit/generasi` : 'Atur akun dan batas kredit Flow di Pengaturan.'}</span><button type="button" className="font-semibold text-accent-dark hover:underline" onClick={() => void (async () => {
            try { await saveBeforeAdvice(clipId); if (project) go({ name: 'settings', back: { name: 'project', id: project.id } }) }
            catch (e) { setError(errorText(e)) }
          })()}>Atur Flow</button></div>
          <p className="text-xs leading-relaxed text-muted">Flow membaca harga sebelum mengirim generasi sesuai batas kredit kamu. Video baru menjadi versi aktif setelah selesai; hasil sebelumnya tetap tersimpan. Periksa detail produk sebelum dipakai.</p>
        </>}
        <p className="text-xs leading-relaxed text-muted">Rekomendasi memakai kuota model penyusun cerita dan berdasarkan naskah serta deskripsi gambar. Kamu tetap bisa mengatur geraknya sendiri.</p>
        {stale && <p role="alert" className="text-sm text-sun-ink">Gambar atau brief sudah berubah. Minta rekomendasi lagi atau tutup dan buka ulang panel ini.</p>}
        {error && <p role="alert" className="rounded-lg bg-bad-soft p-3 text-sm text-bad-ink">{error}</p>}
        {running && <div role="status" className="flex flex-col gap-2"><p className="text-sm">{job?.message || 'Menunggu giliran video'} · {jobElapsed || '0:00'}</p><Progress value={job?.progress ?? 0} /></div>}
      </div>
        <div className="flex shrink-0 justify-end gap-2">
          {running && job && <Button size="sm" icon={<Square className="size-4" />} onClick={() => void window.api.generate.cancel(job.id)}>Batalkan</Button>}
          <Button onClick={() => setOpen(false)}>Tutup</Button>
          <Button variant="primary" loading={applying} disabled={busy || running || !image || stale || (method === 'gflow' && (!settings || !prompt.trim()))} onClick={() => void apply()}>{method === 'local' ? 'Terapkan gerak lokal' : 'Buat video di Flow'}</Button>
        </div>
    </Modal>
  </>
}
