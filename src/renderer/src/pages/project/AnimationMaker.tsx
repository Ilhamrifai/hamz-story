import { useEffect, useRef, useState } from 'react'
import { CodeXml, Sparkles, Square, Type } from 'lucide-react'
import { llmName } from '@shared/models'
import { EDITORIAL_MAX_SECONDS } from '@shared/editorial'
import { explainerStyle } from '@shared/explainer'
import type { AnimationIdea } from '@shared/types'
import type { MotionDraft } from '@shared/motionScene'
import { explainerReferenceContext, referenceFrameSamples, selectedReferenceShots, type VideoReferenceAnalysis } from '@shared/videoReference'
import { Button, Chip, Field, Modal, Progress, cx, inputCls } from '../../components/ui'
import { errorText, secLabel } from '../../lib/format'
import { useElapsed } from '../../lib/progress'
import { useApp } from '../../store/app'
import { isRunning, jobFor, useProject } from '../../store/project'
import { flushShots, plannedSpans } from './ClipShots'
import { MotionScenePanel } from './MotionScenePanel'
import { CriticPanel } from './CriticPanel'
import { withCritique, type Critique } from '@shared/critic'
import { textHash } from '@shared/hikmahCheck'
import { ANIMATION_DENSITIES, ANIMATION_IDEA_KINDS, animationDensity, animationIdeaKind } from '@shared/animationIdeas'

const pending = new Set<string>()
const pendingIdeas = new Set<string>()

function ideaSource(clipId: string): string {
  const { project, clips, assets } = useProject.getState()
  const clip = clips.find((c) => c.id === clipId)
  const referenceId = project?.editor.explainer?.referenceVideoAssetId
  return JSON.stringify([project?.id, project?.aspectRatio, project?.language, project?.editor.explainer, clip, clip?.audioAssetId ? assets[clip.audioAssetId]?.meta.words : null,
    referenceId ? assets[referenceId]?.meta.referenceAnalysis : null,
    // Appended only when set, so ideas saved before looks existed stay valid for the default look.
    ...(project?.editor.hikmah?.look ? [project.editor.hikmah.look] : [])])
}

export function AnimationMaker({ clipId, shotId = null, open: controlledOpen, onOpenChange, hideTrigger = false, editorial: requestEditorial = false }: {
  clipId: string; shotId?: string | null; open?: boolean; onOpenChange?: (open: boolean) => void; hideTrigger?: boolean; editorial?: boolean
}) {
  const [internalOpen, setInternalOpen] = useState(false)
  const open = controlledOpen ?? internalOpen
  const setOpen = (value: boolean): void => { setInternalOpen(value); onOpenChange?.(value) }
  const draftKey = `animation-direction:${requestEditorial ? 'editorial:' : ''}${clipId}:${shotId ?? 'primary'}`
  const [direction, setDirection] = useState(() => {
    try { return localStorage.getItem(draftKey) ?? '' } catch { return '' }
  })
  const [starting, setStarting] = useState(false)
  const [draft, setDraft] = useState<MotionDraft | null>(null)
  const [recommending, setRecommending] = useState(false)
  const ideasKey = `animation-ideas:${requestEditorial ? 'editorial:' : ''}${clipId}:${shotId ?? 'primary'}`
  // Ideas cost a model call, so they outlive the dialog and a restart; the hash ties them to the narration they were for.
  const [recommended, setRecommended] = useState<{ source: string; ideas: AnimationIdea[] } | null>(() => storedIdeas(ideasKey))
  const [ideaError, setIdeaError] = useState<string | null>(null)
  // A taste, not a per-clip setting: the last kind and density are kept for every section and project.
  const [ideaOptions, setIdeaOptions] = useState(storedIdeaOptions)
  const pickIdeaOption = (patch: Partial<typeof ideaOptions>): void => setIdeaOptions((current) => {
    const next = { ...current, ...patch }
    try { localStorage.setItem(IDEA_OPTIONS_KEY, JSON.stringify(next)) } catch { /* The choice still applies until the dialog closes. */ }
    return next
  })
  const request = useRef(0)
  const [model, setModel] = useState('Penyusun cerita yang aktif')
  const started = useRef<string | null>(null)
  const { project, clips, assets, jobs } = useProject()
  const toast = useApp((s) => s.toast)
  const clip = clips.find((c) => c.id === clipId)
  const job = jobFor(jobs, 'video', { clipId, ...(shotId ? { shotId } : {}) })
  const running = isRunning(job)
  const busy = starting || (running && job?.provider === 'animation')
  const elapsed = useElapsed(busy)
  const ideaElapsed = useElapsed(recommending)
  const source = ideaSource(clipId)
  const ideas = recommended?.source === textHash(source) ? recommended.ideas : []
  const chosen = ideas.find((idea) => idea.direction === direction)
  const span = clip ? plannedSpans(clip, assets).find((s) => s.shotId === shotId) : undefined
  const durationMs = span ? (span.end - span.start) * 1000 : 0
  const currentVideo = shotId === null ? clip?.videoAssetId : clip?.shots.find((s) => s.id === shotId)?.videoAssetId

  const directionField = useRef<HTMLTextAreaElement>(null)
  // The field sits above the critique, out of view once the user scrolls down to read it, so it is brought back.
  const applyFixes = (critique: Critique): void => {
    setDirection((current) => withCritique(current, critique))
    requestAnimationFrame(() => {
      directionField.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      directionField.current?.focus()
    })
  }
  const editorial = requestEditorial || (!project?.editor.affiliate && project?.editor.explainer?.style === 'editorial')
  const structured = !requestEditorial && !project?.editor.affiliate && project?.editor.explainer?.style === 'cutout'
  const totalMs = clips.reduce((sum, c) => sum + c.durationMs, 0)
  const tooLong = !requestEditorial && editorial && totalMs > EDITORIAL_MAX_SECONDS * 1000
  const referenceId = !project?.editor.affiliate ? project?.editor.explainer?.referenceVideoAssetId : undefined
  const referenceAsset = referenceId ? assets[referenceId] : null
  const referenceAnalysis = project && explainerReferenceContext(project, referenceAsset) ? referenceAsset?.meta.referenceAnalysis as VideoReferenceAnalysis : null
  const referenceBlocked = !!referenceId && (!referenceAnalysis || !selectedReferenceShots(referenceAnalysis).length)
  const referenceSamples = referenceAnalysis ? referenceFrameSamples(referenceAnalysis) : []

  useEffect(() => {
    setRecommending(false)
    setRecommended(storedIdeas(ideasKey))
    setIdeaError(null)
    return () => { request.current++ }
  }, [clipId, shotId])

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
      const notes = job.resultAssetId ? (useProject.getState().assets[job.resultAssetId]?.meta.animation as { qcNotes?: string[] } | undefined)?.qcNotes : null
      if (notes?.length) toast('info', `Cek hasilnya: ${notes.join('; ')}.`)
    } else if (job.status === 'failed') toast('error', job.error ?? 'Animasi belum berhasil dibuat.')
    else if (job.status === 'canceled') toast('info', 'Pembuatan animasi dibatalkan.')
  }, [job?.id, job?.status])

  const make = async (): Promise<void> => {
    const key = JSON.stringify([clipId, shotId])
    if (pending.has(key) || pendingIdeas.has(key) || running) return
    pending.add(key)
    setStarting(true)
    try {
      if (typeof window.api.generate.animation !== 'function')
        throw new Error('Aplikasi masih memakai penghubung versi lama. Simpan proyek, lalu tutup dan buka ulang Bang Story. Arahan animasi tetap tersimpan.')
      await useProject.getState().flush()
      const state = useProject.getState()
      if (state.saveState === 'error') throw new Error(state.saveError ?? 'Perubahan belum tersimpan.')
      if (!await flushShots(clipId)) return
      const result = await window.api.generate.animation(clipId, direction, shotId, structured ? draft ?? undefined : undefined, requestEditorial || undefined, ideaOptions.density)
      started.current = result.id
      // The first job event may arrive before the IPC promise resolves.
      const latest = useProject.getState()
      latest.upsertJob(latest.jobs[result.id] ?? result)
    } catch (error) { toast('error', errorText(error)) }
    finally { pending.delete(key); setStarting(false) }
  }

  const recommend = async (): Promise<void> => {
    const key = JSON.stringify([clipId, shotId])
    if (pendingIdeas.has(key) || pending.has(key) || running) return
    pendingIdeas.add(key)
    const token = ++request.current
    const revision = ideaSource(clipId)
    setRecommending(true)
    setIdeaError(null)
    try {
      if (typeof window.api.story.animationIdeas !== 'function') throw new Error('Simpan proyek, lalu tutup dan buka ulang Bang Story untuk memakai rekomendasi animasi.')
      await useProject.getState().flush()
      if (useProject.getState().saveState === 'error') throw new Error(useProject.getState().saveError ?? 'Perubahan belum tersimpan.')
      if (!await flushShots(clipId)) throw new Error('Arahan gambar belum tersimpan. Coba simpan lagi sebelum meminta rekomendasi.')
      const result = await window.api.story.animationIdeas(clipId, shotId, requestEditorial || undefined, ideaOptions)
      if (token !== request.current) return
      if (ideaSource(clipId) !== revision) throw new Error('Naskah atau bagian gambar berubah saat AI bekerja. Minta rekomendasi lagi untuk versi terbaru.')
      const saved = { source: textHash(revision), ideas: result }
      setRecommended(saved)
      try { localStorage.setItem(ideasKey, JSON.stringify(saved)) } catch { /* Ideas stay usable for this session. */ }
    } catch (error) {
      if (token === request.current) setIdeaError(errorText(error))
    } finally {
      pendingIdeas.delete(key)
      if (token === request.current) setRecommending(false)
    }
  }

  return <>
    {!hideTrigger && <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" icon={requestEditorial ? <Type className="size-4" /> : <CodeXml className="size-4" />} onClick={() => setOpen(true)}>
        {busy ? `Membuat animasi${elapsed ? ` (${elapsed})` : '…'}` : requestEditorial ? 'Motion graphic editorial' : 'Animasi kode'}
      </Button>
      <span className="text-xs text-muted">{requestEditorial ? 'Teks besar dan grafis yang bergerak mengikuti suara.' : 'Teks, grafik, dan diagram bergerak dari naskah.'}</span>
    </div>}
    <Modal open={open} onClose={() => setOpen(false)} title={editorial ? 'Motion graphic editorial' : 'Animasi dari naskah'} subtitle={editorial ? 'Teks besar bergerak mengikuti suara. AI menyusun geraknya, lalu komputer ini merendernya jadi MP4 tanpa suara.' : 'AI menyusun animasi, lalu komputer ini merendernya menjadi video MP4 tanpa suara.'} width={720}>
      <div className="flex min-h-0 flex-col gap-2">
      <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
      <div className="rounded-xl bg-sand px-4 py-2 text-sm leading-relaxed">
        <p className="font-semibold">{clip?.title || 'Bagian yang dipilih'} · {secLabel(durationMs)} · {project?.aspectRatio}</p>
        <p className="mt-1 line-clamp-2 text-ink-2">{clip?.narration || clip?.story}</p>
        <p className="mt-1 break-words text-xs text-muted">{model}</p>
        {requestEditorial ? <p className="mt-1 text-xs text-ink-2">Gaya klip ini: Editorial kinetik, apa pun gaya proyeknya.</p> : project?.editor.explainer && <p className="mt-1 text-xs text-ink-2">Gaya proyek: {explainerStyle(project.editor.explainer.style).label}. Rekomendasi mengikuti objek dan alur penjelasannya.</p>}
      </div>
      {tooLong && <p role="alert" className="rounded-xl bg-sun-soft px-4 py-2 text-[13px] text-sun-ink">Total semua klip {secLabel(totalMs)}, melewati batas {EDITORIAL_MAX_SECONDS} detik gaya ini. Sebaiknya persingkat naskah dulu, karena suara tidak dipercepat atau dipotong.</p>}
      {!!referenceId && <div role="status" aria-label="Acuan visual animasi" className="rounded-xl border border-line bg-paper p-3 text-xs">
        {referenceBlocked ? <p className="text-sun-ink">Referensi perlu dianalisis untuk brief terbaru. Buka Ide → Video referensi → Analisis adegan sebelum menyusun animasi.</p> : <>
          <p className="font-semibold">Referensi aktif · {selectedReferenceShots(referenceAnalysis!).length} adegan acuan · hingga {referenceSamples.reduce((n, s) => n + s.frames.length, 0)} contoh frame</p>
          <p className="mt-1 text-muted">AI menerima contoh frame dan arahan tersimpan saat menyusun ide, layer, atau kode. Perubahan referensi perlu diterapkan lewat Susun ulang dengan AI; render memakai draft yang sudah ada.</p>
          <div className="mt-2 grid grid-cols-3 gap-2">{referenceSamples.map(({ shot, frames }) => frames.length > 0 && <img key={shot.id} alt={`Acuan visual ${shot.title}`} src={`studio://asset/${[project!.id, ...frames[Math.floor((frames.length - 1) / 2)].path.replaceAll('\\', '/').split('/')].map(encodeURIComponent).join('/')}`} className="h-20 w-full rounded-md bg-sand object-contain" />)}</div>
        </>}
      </div>}
      <div className="rounded-xl border border-line p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold">Ide animasi untuk bagian ini</span>
          <Button size="sm" icon={<Sparkles className="size-4" />} loading={recommending} disabled={busy || running || referenceBlocked || durationMs < 300 || durationMs > 60_000} onClick={() => void recommend()}>
            {recommending ? `Menyusun ide · ${ideaElapsed || '0:00'}` : ideas.length ? 'Cari ide lain' : 'Rekomendasi AI'}
          </Button>
        </div>
        <div className="mt-2 flex flex-col gap-1.5">
          <div role="radiogroup" aria-label="Jenis ide animasi" className="flex flex-wrap gap-1.5">
            {ANIMATION_IDEA_KINDS.map((k) => <IdeaChip key={k.id} label={k.label} note={k.note} on={ideaOptions.kind === k.id} disabled={recommending} onClick={() => pickIdeaOption({ kind: k.id })} />)}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-ink-2">Kepadatan visual</span>
            <div role="radiogroup" aria-label="Kepadatan visual" className="flex flex-wrap gap-1.5">
              {ANIMATION_DENSITIES.map((d) => <IdeaChip key={d.id} label={d.label} on={ideaOptions.density === d.id} disabled={recommending || busy} onClick={() => pickIdeaOption({ density: d.id })} />)}
            </div>
          </div>
          <p className="text-xs text-muted">{animationIdeaKind(ideaOptions.kind).note}. Kepadatan juga dipakai saat animasi dibuat{ideaOptions.density === 'rich' ? ': lebih banyak ikon, callout, garis penghubung, dan detail latar, tanpa menambah teks' : ''}.</p>
        </div>
        {ideas.length > 0 ? <div className="scroll-thin mt-2 grid max-h-40 grid-cols-3 gap-2 overflow-y-auto" aria-label="Rekomendasi animasi kode">
          {ideas.map((idea, i) => <button key={idea.direction} type="button" aria-label={`Pakai ide ${idea.title}`} aria-pressed={direction === idea.direction} disabled={busy || running || recommending}
            onClick={() => setDirection(idea.direction)} title={idea.reason} className={cx('flex min-w-0 flex-col items-start rounded-lg border p-2.5 text-left disabled:opacity-50', direction === idea.direction ? 'border-accent bg-sun-soft' : 'border-line bg-paper hover:border-ink-2')}>
            <span className="block text-[11px] font-semibold text-muted">{i === 0 ? 'Pilihan utama AI' : `Alternatif ${i + 1}`}</span>
            <span className="mt-1 line-clamp-2 text-[13px] font-semibold leading-snug">{idea.title}</span>
            <span className="mt-1 line-clamp-3 text-xs leading-relaxed text-ink-2">{idea.reason}</span>
          </button>)}
        </div> : <p className="mt-2 text-xs leading-relaxed text-muted">Minta tiga ide lengkap dengan konflik, alur cerita, suasana, dan adegan per detik. AI membaca seluruh naskah dan animasi bagian lain supaya ceritanya nyambung. Pilih ide untuk mengisi arahan; rekomendasi memakai kuota model AI.</p>}
        {chosen?.scenes?.length ? <IdeaStory idea={chosen} /> : null}
        {ideaError && <p role="alert" className="mt-2 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad-ink">{ideaError}</p>}
      </div>
      <Field label="Arahan animasi (opsional)">
        <textarea ref={directionField} aria-label="Arahan animasi" rows={chosen ? 6 : 3} maxLength={2000} value={direction} disabled={busy || running}
          onChange={(event) => setDirection(event.target.value)} className={`${inputCls} resize-y py-3 text-sm`}
          placeholder="Contoh: tampilkan partikel garam larut dalam air, beri panah dan label singkat, lalu perlihatkan perbedaannya." />
      </Field>
      {structured && open && <MotionScenePanel clipId={clipId} shotId={shotId} source={source} direction={direction} disabled={busy || running || recommending || referenceBlocked} onDraft={setDraft} />}
      {structured && draft && draft.direction !== direction && <p className="text-xs text-sun-ink">Arahan berubah. Klik Susun ulang dengan AI untuk menerapkannya ke layer.</p>}
      <p className="text-[13px] leading-relaxed text-muted">Durasi mengikuti bagian ini, maksimal 60 detik per bagian. Total video bisa lebih panjang. Buat narasi dulu agar gerak memakai waktu kata yang tersedia; tanpa suara, waktunya berupa perkiraan. Periksa label dan diagram hasil AI sebelum dipublikasikan.</p>
      {project && <div className="flex flex-wrap items-center gap-2">
        <Chip className="h-7 px-2.5 text-[12px]" on={project.editor.animationFps === 60} disabled={busy || running}
          onClick={() => useProject.getState().updateEditor({ animationFps: project.editor.animationFps === 60 ? undefined : 60 })}>
          Gerak super mulus · 60 fps
        </Chip>
        <span className="text-xs text-muted">{project.editor.animationFps === 60
          ? 'Render 2x lebih lama. Berlaku untuk animasi yang dibuat setelah ini; ekspor video akhir di 60 fps supaya kehalusannya terasa.'
          : 'Bawaan 30 fps. Nyalakan kalau geraknya terasa patah-patah.'}</span>
      </div>}
      <CriticPanel assetId={currentVideo} disabled={busy || running || recommending} onUseFixes={applyFixes} />
      {!!currentVideo && !busy && <p className="text-[13px] text-ink-2">Hasil baru akan menjadi video aktif bagian ini. Video sebelumnya tetap tersimpan sebagai versi.</p>}
      {busy && <div className="flex flex-col gap-2" role="status">
        <div className="flex justify-between gap-3 text-sm"><span>{job?.provider === 'animation' ? job.message || 'Menunggu giliran render' : 'Menyiapkan animasi'}</span><span className="shrink-0 font-mono">{elapsed || '0:00'}</span></div>
        <Progress value={job?.provider === 'animation' ? job.progress : 0} />
      </div>}
      {!running && job?.provider === 'animation' && job.status === 'failed' && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad-ink">{job.error}</p>}
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t border-line pt-3">
        {running && job?.provider === 'animation' && <Button icon={<Square className="size-4" />} onClick={() => void window.api.generate.cancel(job.id)}>Batalkan</Button>}
        <Button onClick={() => setOpen(false)}>Tutup</Button>
        <Button variant="accent" icon={<CodeXml className="size-4" />} loading={starting} disabled={running || recommending || referenceBlocked || durationMs < 300 || durationMs > 60_000 || (structured && (!draft || draft.stale || draft.direction !== direction))} onClick={() => void make()}>Buat animasi</Button>
      </div>
      </div>
    </Modal>
  </>
}

const IDEA_OPTIONS_KEY = 'animation-idea-options'

function storedIdeaOptions(): { kind: string; density: string } {
  try {
    const raw = JSON.parse(localStorage.getItem(IDEA_OPTIONS_KEY) ?? '{}') as { kind?: unknown; density?: unknown }
    return { kind: animationIdeaKind(raw.kind).id, density: animationDensity(raw.density).id }
  } catch { return { kind: animationIdeaKind(null).id, density: animationDensity(null).id } }
}

function IdeaChip({ label, note, on, disabled, onClick }: { label: string; note?: string; on: boolean; disabled?: boolean; onClick: () => void }) {
  return <button type="button" role="radio" aria-checked={on} title={note} disabled={disabled} onClick={onClick}
    className={cx('h-7 rounded-full border px-3 text-xs font-semibold disabled:opacity-50', on ? 'border-ink bg-ink text-paper' : 'border-line bg-paper text-ink-2 hover:border-ink-2 hover:text-ink')}>{label}</button>
}

function storedIdeas(key: string): { source: string; ideas: AnimationIdea[] } | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null') as { source?: unknown; ideas?: unknown } | null
    return typeof value?.source === 'string' && Array.isArray(value.ideas) ? { source: value.source, ideas: value.ideas as AnimationIdea[] } : null
  } catch { return null }
}

function IdeaStory({ idea }: { idea: AnimationIdea }) {
  return <div aria-label="Cerita ide terpilih" className="mt-2 flex flex-col gap-2 rounded-lg bg-paper px-3 py-2.5 text-xs leading-relaxed">
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
      <dt className="font-semibold text-muted">Konflik</dt><dd>{idea.conflict}</dd>
      <dt className="font-semibold text-muted">Alur cerita</dt><dd>{idea.storyline}</dd>
      <dt className="font-semibold text-muted">Suasana</dt><dd>{idea.mood}</dd>
    </dl>
    <ol className="flex flex-col gap-1 border-t border-line pt-2">
      {idea.scenes!.map((scene, i) => <li key={i} className="grid grid-cols-[4.25rem_1fr] gap-2">
        <span className="whitespace-nowrap font-mono text-muted">{scene.at.toFixed(1).replace('.', ',')} dtk</span>
        <span>{scene.says && <span className="text-muted">"{scene.says}" · </span>}{scene.show}</span>
      </li>)}
    </ol>
  </div>
}
