import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Clapperboard, Sparkles } from 'lucide-react'
import { fitDuration, getVideoModel } from '@shared/higgsfield'
import { gflowModel } from '@shared/gflow'
import type { VideoRecommendation } from '@shared/videoSelection'
import { Badge, Button, Modal, cx, inputCls } from '../../components/ui'
import { errorText, secLabel } from '../../lib/format'
import { useElapsed } from '../../lib/progress'
import { useVideoProvider } from '../../lib/useVideoProvider'
import { useApp } from '../../store/app'
import { isRunning, jobFor, useProject } from '../../store/project'
import { pictureSpans } from './ClipShots'

export function VideoClipPicker({ onClose }: { onClose: () => void }) {
  const { project, clips, assets, jobs, flush } = useProject()
  const { toast } = useApp()
  const provider = useVideoProvider()
  const eligible = clips.filter((c) => c.imageAssetId && !c.videoAssetId && !isRunning(jobFor(jobs, 'video', { clipId: c.id })))
  const [selected, setSelected] = useState<string[]>([])
  const [recommendations, setRecommendations] = useState<VideoRecommendation[]>([])
  const [limit, setLimit] = useState(String(Math.min(8, Math.max(1, Math.ceil(eligible.length * 0.15)))))
  const [numbers, setNumbers] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [planning, setPlanning] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [credits, setCredits] = useState<number | null>(null)
  const elapsed = useElapsed(planning)
  const request = useRef(0)
  useEffect(() => () => { request.current++ }, [])
  const chosen = eligible.filter((c) => selected.includes(c.id))
  const reasons = new Map(recommendations.map((r) => [r.clipId, r.reason]))
  const ranks = new Map(recommendations.map((r, i) => [r.clipId, i]))
  const listed = clips.map((clip, index) => ({ clip, index })).sort((a, b) => (ranks.get(a.clip.id) ?? clips.length) - (ranks.get(b.clip.id) ?? clips.length))
  const chosenNumbers = clips.flatMap((c, i) => chosen.some((s) => s.id === c.id) ? [i + 1] : [])
  const busy = planning || submitting
  const signature = JSON.stringify(clips.map((c) => [c.id, c.title, c.narration, c.visualPrompt, c.imageAssetId, c.videoAssetId, c.durationMs, c.shots]))

  const lengths = useMemo(() => {
    if (!project) return ''
    return chosen.map((c) => {
      const first = pictureSpans(c, assets)[0]
      return fitDuration(getVideoModel(project.videoModel), first ? first.end - first.start : c.durationMs / 1000) ?? 5
    }).join(',')
  }, [chosen, assets, project?.videoModel])
  useEffect(() => {
    setCredits(null)
    if (!project || !lengths || provider.provider !== 'higgsfield') return
    let live = true
    const durations = lengths.split(',').map(Number)
    const unique = [...new Set(durations)]
    void Promise.all(unique.map((s) => window.api.generate.estimate('video', getVideoModel(project.videoModel).id, project.aspectRatio, s, project.videoResolution)))
      .then((values) => {
        if (!live || values.some((v) => v?.credits == null)) return
        const prices = new Map(unique.map((s, i) => [s, values[i]!.credits]))
        setCredits(durations.reduce((sum, s) => sum + (prices.get(s) ?? 0), 0))
      }).catch(() => {})
    return () => { live = false }
  }, [lengths, project?.videoModel, project?.aspectRatio, project?.videoResolution, provider.provider])

  const recommend = async (): Promise<void> => {
    if (!project || busy) return
    const count = Number(limit)
    if (!Number.isInteger(count) || count < 1 || count > 50) return setError('Isi batas rekomendasi antara 1 dan 50 klip.')
    const token = ++request.current
    setPlanning(true)
    setError(null)
    try {
      await flush()
      const result = await window.api.story.recommendVideos(project.id, count)
      if (token !== request.current) return
      const current = useProject.getState()
      const now = JSON.stringify(current.clips.map((c) => [c.id, c.title, c.narration, c.visualPrompt, c.imageAssetId, c.videoAssetId, c.durationMs, c.shots]))
      if (current.project?.id !== project.id || now !== signature) throw new Error('Klip berubah saat AI memilih. Minta rekomendasi lagi agar sesuai versi terbaru.')
      setRecommendations(result)
      setSelected(result.map((r) => r.clipId))
    } catch (e) {
      if (token === request.current) setError(errorText(e))
    } finally {
      if (token === request.current) setPlanning(false)
    }
  }

  const chooseNumbers = (): void => {
    const parts = numbers.trim().split(/[\s,;]+/).filter(Boolean)
    if (!parts.length || parts.some((n) => !/^\d+$/.test(n) || Number(n) < 1 || Number(n) > clips.length)) {
      return setError(`Isi nomor klip antara 1 dan ${clips.length}, misalnya 11, 12, 15, 20.`)
    }
    const ids = [...new Set(parts.map((n) => clips[Number(n) - 1].id))]
    if (ids.some((id) => !eligible.some((c) => c.id === id))) return setError('Ada klip yang belum punya gambar, sudah punya video, atau sedang diproses. Pilih klip yang siap saja.')
    setError(null)
    setSelected(ids)
  }

  const generate = async (): Promise<void> => {
    if (!project || busy || !chosen.length) return
    setSubmitting(true)
    setError(null)
    try {
      await flush()
      const queued = await window.api.generate.missingVideos(project.id, chosen.map((c) => c.id))
      toast('success', `${queued.length} klip pilihan masuk antrean video.`)
      onClose()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setSubmitting(false)
    }
  }

  if (!project) return null
  return (
    <Modal open onClose={() => { if (!submitting) onClose() }} title="Pilih klip jadi video" subtitle="Pilih sendiri atau minta AI memilih adegan yang paling kuat untuk diberi gerakan." width={850}>
      <div className="flex min-h-0 flex-col gap-3">
        <div className="rounded-xl border border-line bg-paper p-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 whitespace-nowrap text-sm text-ink-2">
              Maksimal rekomendasi
              <input aria-label="Maksimal rekomendasi klip" type="number" min={1} max={50} value={limit} disabled={busy} onChange={(e) => setLimit(e.target.value)} className={cx(inputCls, 'max-w-16 px-2 py-1.5')} />
            </label>
            <Button size="sm" icon={<Sparkles className="size-4" />} loading={planning} disabled={busy || !eligible.length} onClick={() => void recommend()}>
              {planning ? `Memilih adegan · ${elapsed ?? '0:00'}` : 'Rekomendasi AI'}
            </Button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted">AI menilai naskah dan deskripsi visual lewat model AI pilihan kamu. Rekomendasi belum membuat video; kuota model AI tetap dipakai.</p>
        </div>
        <div className="flex items-center gap-2">
          <input aria-label="Nomor klip pilihan" value={numbers} disabled={busy} onChange={(e) => setNumbers(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') chooseNumbers() }} placeholder="Nomor klip, misalnya 11, 12, 15, 20" className={cx(inputCls, 'min-w-0 flex-1 px-3 py-2 text-sm')} />
          <Button size="sm" disabled={busy} onClick={chooseNumbers}>Pilih nomor</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="mr-auto text-ink-2">{chosen.length} terpilih · {eligible.length} klip siap{recommendations.length > 0 ? ' · rekomendasi di atas' : ''}</span>
          <Button size="sm" variant="ghost" disabled={busy || !recommendations.length} onClick={() => setSelected(recommendations.map((r) => r.clipId))}>Pilih rekomendasi</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setSelected(eligible.map((c) => c.id))}>Pilih semua</Button>
          <Button size="sm" variant="ghost" disabled={busy || !chosen.length} onClick={() => setSelected([])}>Kosongkan</Button>
        </div>
        <div className="scroll-thin grid max-h-[32vh] min-h-24 grid-cols-2 gap-2 overflow-y-auto" aria-label="Daftar pilihan klip">
          {listed.map(({ clip: c, index: i }) => {
            const available = eligible.some((e) => e.id === c.id)
            const active = available && selected.includes(c.id)
            const image = c.imageAssetId ? assets[c.imageAssetId] : null
            const reason = reasons.get(c.id)
            return (
              <button key={c.id} type="button" aria-label={`Pilih klip ${i + 1}`} aria-pressed={active} disabled={busy || !available}
                onClick={() => setSelected((ids) => ids.includes(c.id) ? ids.filter((id) => id !== c.id) : [...ids, c.id])}
                className={cx('flex min-w-0 items-start gap-2.5 rounded-xl border p-2.5 text-left disabled:cursor-not-allowed', active ? 'border-accent bg-sun-soft' : 'border-line bg-surface hover:bg-paper', !available && 'opacity-50')}>
                {image && <img src={image.url} alt="" className="h-12 w-16 shrink-0 rounded-md object-cover" />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-1.5"><span className="font-mono text-xs text-muted">{String(i + 1).padStart(2, '0')}</span><span className="truncate text-sm font-semibold">{c.title || 'Tanpa judul'}</span>{active && <Check className="size-4 shrink-0 text-accent" />}</div>
                  <p className="mt-0.5 text-xs text-muted">{secLabel(c.durationMs)}{c.shots.length > 0 ? ' · gambar pertama saja' : ''}{!available ? c.videoAssetId ? ' · sudah video' : !c.imageAssetId ? ' · belum ada gambar' : ' · sedang diproses' : ''}</p>
                  {reason && <div className="mt-1.5"><Badge tone="warn">Rekomendasi AI</Badge><p className="mt-1 text-xs leading-relaxed text-ink-2">{reason}</p></div>}
                </div>
              </button>
            )
          })}
        </div>
        {error && <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm text-bad-ink">{error}</p>}
        <div className="border-t border-line pt-3">
          <p className="mb-2 max-h-12 overflow-y-auto break-words text-xs text-ink-2">{chosenNumbers.length ? `Klip terpilih: ${chosenNumbers.join(', ')}.` : 'Belum ada klip dipilih.'} Klip lainnya tetap memakai gambar.</p>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1 text-xs leading-relaxed text-muted">
              {provider.provider === 'gflow' ? `Google Flow · ${gflowModel(provider.gflowModel).label} · memakai kredit akun Google kamu.` : `${getVideoModel(project.videoModel).name} · ${credits == null ? 'perkiraan kredit belum tersedia' : `≈ ${Number(credits.toFixed(1)).toLocaleString('id-ID')} kredit Higgsfield`}.`}
            </div>
            <Button disabled={submitting} onClick={onClose}>Batal</Button>
            <Button variant="primary" icon={<Clapperboard className="size-4" />} loading={submitting} disabled={busy || !chosen.length} onClick={() => void generate()}>Buat {chosen.length} video</Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
