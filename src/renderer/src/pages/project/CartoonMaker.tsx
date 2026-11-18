import { CARTOON_SCENE_EXAMPLES } from '@shared/cartoonReferences'
import { CartoonReferences } from './CartoonReferences'
import { CartoonEditChat } from './CartoonEditChat'
import { useEffect, useRef, useState } from 'react'
import { Box, Film, Pause, Play, RefreshCw, Sparkles, Square, Wand2 } from 'lucide-react'
import { llmName } from '@shared/models'
import { CARTOON_ACTION_LABELS, CARTOON_FOLLOW_MODES, CARTOON_FRAMINGS, CARTOON_MAX_SECONDS, CARTOON_MOVES, CARTOON_VIEWS, type CartoonDraft, type CartoonFollowMode, type CartoonPlan, type CartoonShotCamera } from '@shared/cartoon'
import { FRAMING_LABELS, MOVE_LABELS, STORY_PRESET_INFO, VIEW_LABELS, type StoryPreset } from '@shared/cinematic'
import { cartoonSoundCues } from '@shared/motionSound'
import type { AspectRatio, Clip, LlmProvider } from '@shared/types'
import type { CartoonRenderer } from '../../cartoon/engine'
import { Select } from '../../components/Select'
import { Button, Chip, Field, Modal, Progress, confirmDialog, inputCls } from '../../components/ui'
import { errorText, secLabel } from '../../lib/format'
import { useElapsed } from '../../lib/progress'
import { useApp } from '../../store/app'
import { isRunning, jobFor, useProject } from '../../store/project'
import { CriticPanel } from './CriticPanel'
import { withCritique, type Critique } from '@shared/critic'

const LIGHT_LABEL = { day: 'Siang', golden: 'Senja', night: 'Malam' }
/** Where a following camera rides; the flat look pans with the person whichever is picked. */
const FOLLOW_LABELS: Record<CartoonFollowMode, string> = { behind: 'Dari belakang', front: 'Dari depan', side: 'Dari samping', shoulder: 'Lewat bahu' }

/** Live scrubbing through the same engine the export uses, at a size that stays smooth on a normal GPU. */
function CartoonPreview({ plan, aspect }: { plan: CartoonPlan; aspect: AspectRatio }) {
  const host = useRef<HTMLDivElement>(null)
  const engine = useRef<CartoonRenderer | null>(null)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const vertical = aspect !== '16:9'
  const width = vertical ? 360 : 640
  const height = vertical ? 640 : 360

  useEffect(() => {
    let live = true
    setReady(false)
    setFailed(false)
    setTime(0)
    setPlaying(false)
    void import('../../cartoon/engine').then(({ makeCartoonEngine }) => {
      if (!live) return
      const made = makeCartoonEngine(plan, width, height)
      engine.current = made
      made.output.className = 'h-full w-full'
      host.current?.replaceChildren(made.output)
      made.renderAt(0)
      setReady(true)
    }).catch((error) => {
      console.warn('[cartoon preview]', (error as Error).message)
      if (live) setFailed(true)
    })
    return () => {
      live = false
      engine.current?.dispose()
      engine.current = null
    }
  }, [plan, width, height])

  useEffect(() => {
    if (!playing || !ready) return
    const started = performance.now() - time * 1000
    let raf = 0
    const tick = (now: number): void => {
      const t = (now - started) / 1000
      if (t >= plan.duration) { setPlaying(false); return }
      engine.current?.renderAt(t)
      setTime(t)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // `time` is only the starting point of a play, not something to restart on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, ready, plan])

  const seek = (t: number): void => {
    setPlaying(false)
    setTime(t)
    engine.current?.renderAt(t)
  }

  if (failed) return <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad-ink">Pratinjau 3D tidak bisa dibuka di komputer ini. Biasanya karena WebGL tidak tersedia; coba perbarui driver kartu grafis.</p>
  return (
    <div className="flex flex-col items-center gap-2">
      <div ref={host} aria-label="Pratinjau motion kartun 3D" className={`shrink-0 overflow-hidden rounded-xl border border-line bg-sand ${vertical ? 'aspect-[9/16] h-[min(420px,40vh)]' : 'aspect-video h-[min(270px,32vh)]'}`} />
      <div className="flex w-full max-w-[480px] items-center gap-2">
        <Button size="sm" disabled={!ready} icon={playing ? <Pause className="size-4" /> : <Play className="size-4" />} onClick={() => { if (time >= plan.duration - 0.05) seek(0); setPlaying((p) => !p) }}>
          {playing ? 'Jeda' : 'Putar'}
        </Button>
        <input aria-label="Geser waktu pratinjau" type="range" min={0} max={plan.duration} step={1 / 30} value={time} disabled={!ready} onChange={(event) => seek(Number(event.target.value))} className="min-w-0 flex-1 accent-accent" />
        <span className="w-28 shrink-0 whitespace-nowrap text-right font-mono text-xs text-muted">{ready ? `${time.toFixed(1)} / ${plan.duration.toFixed(1)} d` : 'Memuat…'}</span>
      </div>
    </div>
  )
}

const planningClips = new Set<string>()

export function CartoonMaker({ clipId, shotId = null, open, onClose }: { clipId: string; shotId?: string | null; open: boolean; onClose: () => void }) {
  const { project, clips, jobs } = useProject()
  const flat = project?.editor.cartoon?.look === 'flat'
  const toast = useApp((s) => s.toast)
  const clip = clips.find((c) => c.id === clipId)
  const key = `cartoon-direction:${clipId}:${shotId ?? 'primary'}`
  const [direction, setDirection] = useState(() => {
    try { return localStorage.getItem(key) ?? '' } catch { return '' }
  })
  const [draft, setDraft] = useState<CartoonDraft | null>(null)
  const [planning, setPlanning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [writer, setWriter] = useState<{ provider: LlmProvider; model: string } | null>(null)
  const elapsed = useElapsed(planning)
  const job = jobFor(jobs, 'video', { clipId, ...(shotId ? { shotId } : {}) })
  const running = isRunning(job) && job?.provider === 'animation'
  const currentVideo = shotId === null ? clip?.videoAssetId : clip?.shots.find((s) => s.id === shotId)?.videoAssetId

  const [refining, setRefining] = useState(false)
  const [refineNote, setRefineNote] = useState<string | null>(null)
  const refineElapsed = useElapsed(refining)
  useEffect(() => window.api.on.progress((value) => {
    if (value.task === 'cartoonRefine' && value.clipId === clipId && (value.shotId ?? null) === shotId && value.message) setRefineNote(value.message)
  }), [clipId, shotId])

  /** Compose, render and critique in rounds until the critic passes; the best version is left on the clip. */
  const refine = async (): Promise<void> => {
    const ok = await confirmDialog({
      title: 'Sempurnakan otomatis?',
      body: 'Aplikasi menilai video sekarang, lalu sampai 3 putaran: menyusun ulang adegan dari catatan kritikus, merender, dan menilai lagi. Berhenti begitu lulus. Tiap putaran memakai 2 permintaan ke model AI dan satu render. Versi dengan nilai terbaik yang dipasang; versi lain tetap ada di riwayat klip.',
      confirm: 'Mulai'
    })
    if (!ok) return
    setRefining(true)
    setRefineNote('Menyiapkan')
    setError(null)
    try {
      await useProject.getState().flush()
      const result = await window.api.story.refineCartoon(clipId, direction, shotId)
      setDraft(await window.api.clips.cartoonDraft(clipId, shotId))
      const score = result.best.mean.toFixed(1).replace('.', ',')
      const tries = result.rounds.length - 1
      toast(result.best.pass ? 'success' : 'info', result.best.pass
        ? `Lulus dengan nilai ${score}${tries ? ` setelah ${tries} putaran` : ''}.`
        : `Belum lulus setelah ${tries} putaran. Versi terbaik (nilai ${score}) dipasang; baca catatan kritikus untuk arahan berikutnya.`)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setRefining(false)
      setRefineNote(null)
    }
  }

  const directionField = useRef<HTMLTextAreaElement>(null)
  // The field sits above the critique, out of view once the user scrolls down to read it, so it is brought back.
  const applyFixes = (critique: Critique): void => {
    setDirection((current) => withCritique(current, critique))
    requestAnimationFrame(() => {
      directionField.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      directionField.current?.focus()
    })
  }

  useEffect(() => {
    if (!open) return
    let live = true
    void window.api.clips.cartoonDraft(clipId, shotId).then((saved) => { if (live) setDraft(saved) }).catch((e) => { if (live) setError(errorText(e)) })
    void window.api.settings.get().then((s) => { if (live) setWriter({ provider: s.llmProvider, model: s.llmModels[s.llmProvider] }) }).catch(() => {})
    return () => { live = false }
  }, [open, clipId, shotId])

  useEffect(() => {
    try { localStorage.setItem(key, direction) } catch { /* A remembered draft is only a convenience. */ }
  }, [key, direction])

  const plan = async (): Promise<void> => {
    if (planningClips.has(clipId)) return
    planningClips.add(clipId)
    setPlanning(true)
    setError(null)
    try {
      await useProject.getState().flush()
      if (useProject.getState().saveState === 'error') throw new Error(useProject.getState().saveError ?? 'Perubahan belum tersimpan.')
      setDraft(await window.api.story.cartoonPlan(clipId, direction, shotId))
    } catch (e) {
      setError(errorText(e))
    } finally {
      planningClips.delete(clipId)
      setPlanning(false)
    }
  }

  const [cameraBusy, setCameraBusy] = useState(false)
  /** A camera change rewrites only that shot of the saved plan; the preview rebuilds from the returned draft. */
  const setCamera = async (index: number, choice: 'auto' | CartoonShotCamera): Promise<void> => {
    setCameraBusy(true)
    setError(null)
    try {
      setDraft(await window.api.story.cartoonShotCamera(clipId, shotId, index, choice))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setCameraBusy(false)
    }
  }

  const render = async (): Promise<void> => {
    setError(null)
    try {
      // The frame rate is a project setting the render reads from the database.
      await useProject.getState().flush()
      await window.api.generate.cartoon(clipId, shotId)
      toast('info', 'Motion dirender di komputer ini. Kamu boleh menutup panel ini.')
    } catch (e) {
      setError(errorText(e))
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={flat ? 'Motion kartun · Datar 2D' : 'Motion kartun 3D'} subtitle={flat
      ? 'Kartun datar 2D dengan latar lukisan, gelembung pikiran, label harga, dan papan tulis. AI menyusun adegan, lalu komputer ini merendernya menjadi video. Efek suara geraknya otomatis ikut di Editor.'
      : 'Tokoh 2D di dunia 3D bergaris tinta. AI menyusun adegan, lalu komputer ini merendernya menjadi video. Efek suara geraknya otomatis ikut di Editor.'} width={760}>
      <div className="flex min-h-0 flex-col gap-2">
        <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
          <div className="rounded-xl bg-sand px-4 py-2 text-sm leading-relaxed">
            <p className="font-semibold">{clip?.title || 'Bagian yang dipilih'} · {clip ? secLabel(clip.durationMs) : ''} · {project?.aspectRatio}</p>
            <p className="mt-1 line-clamp-2 text-ink-2">{clip?.narration || clip?.story}</p>
            <p className="mt-1 break-words text-xs text-muted">
              Disusun oleh {writer ? `${llmName(writer.provider)} · ${writer.model || 'model belum dipilih'}` : '…'}
              {writer && writer.provider !== 'anthropic' && ' · hasil terbaik biasanya dengan Claude (Pengaturan › Penyusun cerita)'}
            </p>
          </div>
          <Field label="Arahan adegan (opsional)">
            <textarea ref={directionField} aria-label="Arahan motion" rows={2} maxLength={2000} value={direction} disabled={planning || running || refining} onChange={(event) => setDirection(event.target.value)}
              className={`${inputCls} resize-y py-3 text-sm`} placeholder="Contoh: Raka berjalan ke meja, berhenti lalu menunjuk laporan. Dian mendengarkan dan mengangguk. Rekan kantor lewat di belakang; wajah utama tetap jelas." />
            <p className="mt-1 text-xs leading-relaxed text-muted">Aksi dan reaksi mengikuti narasi. Kamu bisa meminta urutan gerak dalam satu shot, siapa yang berbicara atau mendengarkan, dan suasana ramai, tenang, atau kantor kosong. Untuk chat, tulis pengirim dan isi pesan persis, lalu minta pesan muncul bertahap. Susun ulang draf lama untuk memakai fitur baru.</p>
          </Field>
          <div className="flex flex-wrap items-center gap-2" aria-label="Contoh arahan adegan">
            <span className="text-xs text-muted">Tambahkan contoh:</span>
            {CARTOON_SCENE_EXAMPLES.filter((example) => flat ? !['tugboat', 'ship'].includes(example.id) : example.id !== 'flatcards').map((example) => <Button key={example.id} size="sm" disabled={planning || running || refining} onClick={() => {
              setDirection((current) => [current.trim(), example.direction].filter(Boolean).join('\n\n').slice(0, 2000))
              directionField.current?.focus()
            }}>{example.label}</Button>)}
          </div>
          <p className="text-xs leading-relaxed text-muted">Tugboat dan kapal kontainer punya model bawaan, tanpa perlu foto. Susun ulang draf lama lalu buat videonya lagi untuk memakai model dan tali tarik baru.</p>
          <CartoonReferences clipId={clipId} shotId={shotId} disabled={planning || running || refining} changed={() => setDraft((saved) => saved ? { ...saved, stale: true } : saved)} />
          {error && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad-ink">{error}</p>}
          {draft?.stale && <p className="rounded-lg bg-sun-soft px-3 py-2 text-sm text-sun-ink">Naskah atau referensi adegan sudah berubah. Susun ulang agar gambarnya mengikuti arahan terbaru.</p>}
          {draft && open && <>
            <CartoonPreview plan={draft.plan} aspect={project?.aspectRatio ?? '9:16'} />
            <CartoonEditChat clipId={clipId} shotId={shotId} draft={draft} disabled={running || planning || refining || cameraBusy} onDraft={setDraft} onRender={render} />
            <div aria-label="Daftar shot" className="rounded-xl border border-line p-3 text-xs leading-relaxed">
              <p className="mb-1 text-sm font-semibold">{draft.plan.title} · {draft.plan.shots.length} shot · {draft.plan.cast.length} tokoh · {cartoonSoundCues(draft.plan).length} efek suara</p>
              {draft.preset && STORY_PRESET_INFO[draft.preset as StoryPreset] && <p className="mb-2 text-muted"><span className="font-semibold text-ink">Gaya kamera: {STORY_PRESET_INFO[draft.preset as StoryPreset].label}.</span> {STORY_PRESET_INFO[draft.preset as StoryPreset].hint} {draft.presetReason}</p>}
              {draft.timing !== 'caption-words' && <p className="mb-2 text-muted">Waktu shot masih perkiraan karena suara narasi belum ada atau belum sinkron. Buat suaranya dulu, lalu susun ulang supaya kamera pindah tepat pada katanya.</p>}
              {draft.plan.shots.map((s, i) => {
                const camera = { framing: s.framing, move: s.move, view: s.view }
                const follow = s.follow ?? null
                const pick = (patch: Partial<CartoonShotCamera>): void => { void setCamera(i, { ...camera, ...patch }) }
                return (
                  <div key={i} className="border-t border-line py-2 first:border-t-0 first:pt-0">
                    <p className="text-ink-2">
                      <span className="font-mono text-muted">{s.start.toFixed(1)}–{s.end.toFixed(1)} d</span> · {LIGHT_LABEL[s.light]} · {s.actors.length + s.crowds.reduce((n, c) => n + c.count, 0)} orang{s.fx.length ? ` · ${s.fx.length} efek` : ''}{s.arrows.length ? ` · ${s.arrows.length} panah gaya` : ''}{s.labels.length ? ` · ${s.labels.length} label` : ''}{s.tows?.length ? ` · ${s.tows.length} tali tarik` : ''}
                    </p>
                    <div className="mt-1 grid grid-cols-[repeat(3,minmax(0,1fr))_auto] items-center gap-1.5">
                      <Select size="sm" label={`Framing shot ${i + 1}`} value={s.framing} disabled={cameraBusy || running} onChange={(framing) => pick({ framing })}
                        options={CARTOON_FRAMINGS.map((f) => ({ value: f, label: FRAMING_LABELS[f] }))} />
                      <Select size="sm" label={`Gerak kamera shot ${i + 1}`} value={s.move} disabled={cameraBusy || running} onChange={(move) => pick({ move })}
                        options={CARTOON_MOVES.map((m) => ({ value: m, label: MOVE_LABELS[m] }))} />
                      <Select size="sm" label={`Tampilan benda shot ${i + 1}`} value={s.view} disabled={cameraBusy || running} onChange={(view) => pick({ view })}
                        options={CARTOON_VIEWS.map((v) => ({ value: v, label: VIEW_LABELS[v] }))} />
                      <Button size="sm" disabled={cameraBusy || running} onClick={() => void setCamera(i, 'auto')}>Otomatis</Button>
                    </div>
                    {s.actors.length > 0 && <div className="mt-1.5 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-1.5">
                      <Select size="sm" label={`Ikuti target shot ${i + 1}`} value={follow?.target ?? ''} disabled={cameraBusy || running}
                        onChange={(target) => pick({ follow: target ? { target, mode: follow?.mode ?? 'behind' } : null })}
                        options={[{ value: '', label: 'Kamera tidak mengikuti' }, ...s.actors.filter((a) => a.role !== 'background').map((a) => ({ value: a.id, label: `Ikuti ${draft.plan.cast.find((c) => c.id === a.id)?.name || a.id}` }))]} />
                      <Select size="sm" label={`Mode ikuti shot ${i + 1}`} value={follow?.mode ?? 'behind'} disabled={!follow || cameraBusy || running}
                        onChange={(mode) => follow && pick({ follow: { ...follow, mode } })}
                        options={CARTOON_FOLLOW_MODES.map((m) => ({ value: m, label: FOLLOW_LABELS[m] }))} />
                    </div>}
                    {s.reason && <p className="mt-1 text-muted">{s.reason}</p>}
                    <p className="mt-1 text-muted">Suasana: {({ auto: 'sesuai tempat', busy: 'ramai', quiet: 'tenang', empty: 'tanpa orang latar' } as const)[s.activity ?? 'auto']}</p>
                    {s.chat && <div className="mt-2 rounded-lg bg-sand p-2" aria-label={`Percakapan shot ${i + 1}`}>
                      <p className="font-semibold">Chat: {s.chat.title}</p>
                      {s.chat.messages.map((m, j) => <p key={j} className="mt-1 break-words text-ink-2"><span className="font-mono text-muted">{m.at.toFixed(1)} d</span> · {m.sender || (m.side === 'outgoing' ? 'Kamu' : 'Kontak')}: {m.text}</p>)}
                    </div>}
                    {s.actors.map((a) => a.actions?.length ? <p key={a.id} className="mt-1 text-ink-2">
                      {draft.plan.cast.find((c) => c.id === a.id)?.name ?? a.id}: {a.actions.map((cue) => `${secLabel(cue.start * 1000)}–${secLabel(cue.end * 1000)} ${CARTOON_ACTION_LABELS[cue.action]}`).join(' · ')}
                    </p> : null)}
                  </div>
                )
              })}
            </div>
          </>}
          <CriticPanel assetId={currentVideo} disabled={running || planning || refining} onUseFixes={applyFixes} />
          {refining && <p role="status" className="rounded-lg bg-sand px-3 py-2 text-sm">Menyempurnakan · {refineNote ?? '…'}{refineElapsed ? ` · ${refineElapsed}` : ''}</p>}
          {running && <div className="flex flex-col gap-2" role="status">
            <span className="text-sm">{job?.message || 'Menunggu giliran render'}</span>
            <Progress value={job?.progress ?? 0} />
          </div>}
          {!running && job?.provider === 'animation' && job.status === 'failed' && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad-ink">{job.error}</p>}
          {project && <div className="flex flex-wrap items-center gap-2">
            <Chip className="h-7 px-2.5 text-[12px]" on={project.editor.cartoonFps === 60} disabled={running}
              onClick={() => useProject.getState().updateEditor({ cartoonFps: project.editor.cartoonFps === 60 ? undefined : 60 })}>
              Gerak super mulus · 60 fps
            </Chip>
            <span className="text-xs text-muted">{project.editor.cartoonFps === 60
              ? 'Render 2x lebih lama. Ekspor video akhir di 60 fps supaya kehalusannya terasa.'
              : 'Bawaan 30 fps. Tepi gambar selalu dihaluskan saat render.'}</span>
          </div>}
          <p className="text-xs leading-relaxed text-muted">
            Buat suara narasi dulu supaya gerakan jatuh tepat pada kata. Menyusun adegan memakai kuota model AI; merender tidak. Maksimal {CARTOON_MAX_SECONDS} detik per klip, dan render butuh kartu grafis yang lumayan.
          </p>
        </div>
        <div className="flex shrink-0 justify-end gap-2 border-t border-line pt-3">
          {running && job && <Button icon={<Square className="size-4" />} onClick={() => void window.api.generate.cancel(job.id)}>Batalkan</Button>}
          <Button onClick={onClose}>Tutup</Button>
          <Button icon={<Wand2 className="size-4" />} loading={refining} disabled={!draft || !!draft.stale || running || planning || refining} onClick={() => void refine()}>Sempurnakan otomatis</Button>
          <Button icon={draft ? <RefreshCw className="size-4" /> : <Sparkles className="size-4" />} loading={planning} disabled={running || refining} onClick={() => void plan()}>
            {planning ? `Menyusun adegan${elapsed ? ` · ${elapsed}` : '…'}` : draft ? 'Susun ulang' : 'Susun adegan'}
          </Button>
          <Button variant="accent" icon={<Film className="size-4" />} disabled={!draft || !!draft.stale || running || planning || refining} onClick={() => void render()}>Buat video</Button>
        </div>
      </div>
    </Modal>
  )
}

function needsCartoon(clip: Clip): boolean {
  return !clip.videoAssetId && !!clip.narration.trim()
}

let bulkRunning = false

/** Shown on Motion kartun 3D projects: the whole video can be planned and queued in one go, then fixed clip by clip. */
export function CartoonPanel({ selected }: { selected: Clip | null }) {
  const { clips, jobs } = useProject()
  const toast = useApp((s) => s.toast)
  const [open, setOpen] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const missing = clips.filter(needsCartoon)
  const noVoice = clips.filter((c) => !c.audioAssetId).length
  const rendering = clips.filter((c) => { const j = jobFor(jobs, 'video', { clipId: c.id }); return isRunning(j) && j?.provider === 'animation' }).length

  const all = async (): Promise<void> => {
    if (bulkRunning) return
    bulkRunning = true
    try {
      await useProject.getState().flush()
      let failed = 0
      for (const [i, clip] of missing.entries()) {
        setProgress(`Menyusun adegan ${i + 1}/${missing.length}`)
        try {
          const saved = await window.api.clips.cartoonDraft(clip.id, null)
          if (!saved || saved.stale) await window.api.story.cartoonPlan(clip.id, '', null)
          await window.api.generate.cartoon(clip.id, null)
        } catch (e) {
          failed++
          console.warn('[cartoon]', errorText(e))
        }
      }
      toast(failed ? 'error' : 'success', failed ? `${failed} klip gagal disusun. Buka klip itu lalu coba lagi.` : 'Semua adegan tersusun. Render berjalan satu per satu.')
    } finally {
      bulkRunning = false
      setProgress(null)
    }
  }

  return (
    <div aria-label="Panel motion kartun 3D" className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-sun-soft px-4 py-3 text-sm">
      <Box className="size-[18px] shrink-0" />
      <span className="min-w-0 flex-1 leading-relaxed">
        <strong>Motion kartun 3D.</strong>{' '}
        {noVoice > 0 ? `${noVoice} klip belum punya suara; buat suaranya dulu supaya gerakan pas dengan kata.` : missing.length ? `${missing.length} klip belum punya motion.` : 'Semua klip sudah punya motion.'}
        {rendering > 0 && ` ${rendering} sedang dirender.`}
      </span>
      {selected && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Buka klip terpilih</Button>}
      <Button size="sm" variant="accent" loading={!!progress} disabled={!missing.length} icon={<Sparkles className="size-4" />} onClick={() => void all()}>
        {progress ?? `Buat semua (${missing.length})`}
      </Button>
      {selected && <CartoonMaker key={selected.id} clipId={selected.id} open={open} onClose={() => setOpen(false)} />}
    </div>
  )
}
