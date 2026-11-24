import { useEffect, useRef, useState } from 'react'
import { Box, Film, Pause, Play, Sparkles, Square, Trash2, Upload } from 'lucide-react'
import { OPEN_MOTION_EXTRA_LIMIT, OPEN_MOTION_MAX_MODELS, openMotionExtrasOf, openMotionModeOf, readOpenMotionSource, type OpenMotionDraft, type OpenMotionExtraSettings, type OpenMotionMode, type OpenMotionModel, type OpenMotionModelData, type OpenMotionSource } from '@shared/openMotion'
import type { AspectRatio, Clip } from '@shared/types'
import { Button, Chip, Field, Modal, Progress, Segmented, inputCls } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useElapsed, useVisualsProgress } from '../../lib/progress'
import { isRunning, jobFor, useProject } from '../../store/project'
import { VideoReferencePanel } from './VideoReferencePanel'

export function OpenMotionOptions({ disabled, onReferenceBusy }: { disabled: boolean; onReferenceBusy: (busy: boolean) => void }) {
  const { project, updateEditor } = useProject()
  if (!project?.editor.openMotion || !project.editor.explainer) return null
  return <section aria-label="Pengaturan OpenMotion" className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
    <p className="text-sm leading-relaxed text-ink-2"><strong>OpenMotion · Rekonstruksi referensi.</strong> Unggah contoh, analisis gerak dan kameranya, lalu tulis cerita kamu di atas. Susun atau edit narasi di Naskah, buat suara, dan bangun adegan di Storyboard.</p>
    <VideoReferencePanel disabled={disabled} onBusyChange={onReferenceBusy} />
    <div className="flex flex-wrap items-center gap-2 text-xs"><span>Jumlah bagian narasi:</span>{(['auto', 2, 3] as const).map((value) => <Chip key={value} disabled={disabled} on={(project.editor.explainer?.scenes ?? 'auto') === value}
      onClick={() => updateEditor({ explainer: { ...project.editor.explainer!, scenes: value } })}>{value === 'auto' ? 'Otomatis' : `${value} bagian`}</Chip>)}</div>
    <p className="text-xs text-muted">Narasi kamu menentukan isi dan durasi; referensi memandu tampilan dan gerak. Maksimal 60 detik per bagian. Menyusun memakai model AI pilihanmu, render berlangsung lokal.</p>
  </section>
}

function OpenMotionPreview({ draft, aspect, models, onReady }: { draft: OpenMotionDraft; aspect: AspectRatio; models: OpenMotionModelData[]; onReady: (ready: boolean) => void }) {
  const frame = useRef<HTMLIFrameElement>(null), host = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.25), [time, setTime] = useState(0), [playing, setPlaying] = useState(false)
  const [ready, setReady] = useState(false), [error, setError] = useState<string | null>(null)
  const channel = useRef(crypto.randomUUID()), pending = useRef(false), request = useRef(0), loaded = useRef(false)
  const queuedSeek = useRef<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null), currentTime = useRef(0)
  const width = aspect === '16:9' ? 1920 : 1080, height = aspect === '16:9' ? 1080 : 1920
  const source = 'studio://openmotion/openmotion.html'
  const send = (action: 'load' | 'seek', at = 0): void => {
    if (!frame.current?.contentWindow) return
    if (pending.current) { if (action === 'seek') queuedSeek.current = at; return }
    pending.current = true
    const next = ++request.current
    frame.current.contentWindow.postMessage({ type: 'openmotion', channel: channel.current, request: next, action, source: draft, width, height, duration: draft.duration, time: at, ...(action === 'load' ? { models } : {}) }, '*')
    currentTime.current = at
    timer.current = setTimeout(() => {
      // The scene stays loaded and the slider stays usable: one slow moment used to lock the whole preview until the
      // panel was reopened.
      pending.current = false; setPlaying(false)
      setError('Pratinjau lambat menggambar di bagian ini. Geser lagi ke waktu lain; kalau terus begini, susun ulang adegannya.')
    }, 12000)
  }
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / width))
    if (host.current) observer.observe(host.current)
    return () => observer.disconnect()
  }, [width])
  useEffect(() => {
    loaded.current = false; pending.current = false; currentTime.current = 0; queuedSeek.current = null
    setReady(false); onReady(false); setPlaying(false); setTime(0); setError(null)
    const receive = (event: MessageEvent): void => {
      if (event.source !== frame.current?.contentWindow) return
      if (event.data?.type === 'openmotion-boot' && !loaded.current) { loaded.current = true; if (timer.current) clearTimeout(timer.current); send('load'); return }
      if (event.data?.type !== 'openmotion-result' || event.data.channel !== channel.current || event.data.request !== request.current) return
      if (timer.current) clearTimeout(timer.current)
      pending.current = false
      if (event.data.error) { setError(String(event.data.error)); setPlaying(false); setReady(false); onReady(false) }
      else {
        setReady(true); onReady(true); setTime(currentTime.current); setError(null)
        if (queuedSeek.current !== null) { const at = queuedSeek.current; queuedSeek.current = null; send('seek', at) }
      }
    }
    window.addEventListener('message', receive)
    // Reloading gives each source its own sandbox and releases old WebGL contexts and authored DOM.
    if (frame.current) frame.current.src = `${source}?revision=${encodeURIComponent(crypto.randomUUID())}`
    timer.current = setTimeout(() => { setError('Mesin pratinjau belum terbuka. Tutup panel dan coba lagi.'); onReady(false) }, 12000)
    return () => { window.removeEventListener('message', receive); if (timer.current) clearTimeout(timer.current); onReady(false) }
  }, [draft, width, height, models])
  useEffect(() => {
    if (!playing || !ready) return
    const started = performance.now() - time * 1000
    const tick = setInterval(() => {
      const at = Math.min(draft.duration - 0.0001, (performance.now() - started) / 1000)
      if (!pending.current) send('seek', at)
      if (at >= draft.duration - 0.001) setPlaying(false)
    }, 40)
    return () => clearInterval(tick)
  }, [playing, draft])
  return <div className="flex flex-col items-center gap-2">
    <div ref={host} className="relative max-w-full overflow-hidden rounded-xl border border-line bg-ink" style={{ width: aspect === '16:9' ? 560 : 236, aspectRatio: `${width}/${height}` }}>
      <iframe ref={frame} title="Pratinjau OpenMotion" sandbox="allow-scripts" className="absolute left-0 top-0 border-0" style={{ width, height, transform: `scale(${scale})`, transformOrigin: 'top left' }} />
    </div>
    {error && <p role="alert" className="w-full break-words text-xs text-bad-ink">{error}</p>}
    <div className="flex w-full items-center gap-2">
      <Button size="sm" disabled={!ready || !!error} icon={playing ? <Pause className="size-4" /> : <Play className="size-4" />} onClick={() => { if (!playing && time >= draft.duration - 0.05) { send('seek', 0); setTime(0) } setPlaying(!playing) }}>{playing ? 'Jeda' : 'Putar'}</Button>
      <input type="range" aria-label="Waktu pratinjau OpenMotion" min={0} max={draft.duration - 0.0001} step={1 / 30} value={time} disabled={!ready} className="min-w-0 flex-1 accent-accent" onChange={(e) => { setPlaying(false); send('seek', Number(e.target.value)) }} />
      <span className="whitespace-nowrap font-mono text-xs text-muted">{time.toFixed(1)} / {draft.duration.toFixed(1)} d</span>
    </div>
  </div>
}

function OpenMotionMaker({ clip, onClose }: { clip: Clip; onClose: () => void }) {
  const { project, jobs, updateEditor } = useProject()
  const mode = openMotionModeOf(project?.editor.openMotion?.creative)
  const [draft, setDraft] = useState<OpenMotionDraft | null>(null), [direction, setDirection] = useState('')
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [ready, setReady] = useState(false)
  const [editing, setEditing] = useState(false), [source, setSource] = useState<OpenMotionSource | null>(null)
  // The user's own 3D models: the list for the panel, the bytes for the sandboxed preview (null until they are read).
  const [models, setModels] = useState<OpenMotionModel[]>([]), [modelData, setModelData] = useState<OpenMotionModelData[] | null>(null)
  const job = jobFor(jobs, 'video', { clipId: clip.id }), running = isRunning(job)
  const elapsed = useElapsed(busy || running), progress = useVisualsProgress(project?.id, busy, 'openMotionPlan')
  const changed = !!draft && !!source && ['title', 'guide', 'html', 'css', 'code'].some((key) => draft[key as keyof OpenMotionSource] !== source[key as keyof OpenMotionSource])
  const blocked = busy || running
  const crowd = openMotionExtrasOf(project?.editor.openMotion?.extras)
  const setCrowd = (patch: Partial<OpenMotionExtraSettings>): void => { if (!blocked) updateEditor({ openMotion: { ...project?.editor.openMotion, extras: { ...crowd, ...patch } } }) }
  useEffect(() => {
    let live = true
    void window.api.openMotion.draft(clip.id).then((value) => { if (live) { setDraft(value); setSource(value); setDirection(value?.direction ?? '') } }).catch((e) => { if (live) setError(errorText(e)) })
    return () => { live = false }
  }, [clip.id])
  useEffect(() => {
    let live = true
    if (!project) return
    void Promise.all([window.api.openMotion.models(project.id), window.api.openMotion.modelData(project.id)])
      .then(([list, data]) => { if (live) { setModels(list); setModelData(data) } }).catch((e) => { if (live) { setModelData([]); setError(errorText(e)) } })
    return () => { live = false }
  }, [project?.id])
  // A model added or removed changes what a scene may call, so the draft is read again (it comes back marked stale).
  const changeModels = async (change: () => Promise<OpenMotionModel[]>): Promise<void> => {
    if (blocked || !project) return
    setBusy(true); setError(null)
    try {
      setModels(await change())
      setModelData(await window.api.openMotion.modelData(project.id))
      const value = await window.api.openMotion.draft(clip.id)
      setDraft(value); setSource(value)
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  const flush = async (): Promise<void> => {
    await useProject.getState().flush()
    if (useProject.getState().saveState === 'error') throw new Error('Perubahan belum tersimpan. Simpan proyek dulu.')
  }
  const plan = async (): Promise<void> => {
    if (blocked) return
    setBusy(true); setError(null)
    try { await flush(); const value = await window.api.openMotion.plan(clip.id, direction); setDraft(value); setSource(value) }
    catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  const save = async (): Promise<void> => {
    if (!draft || !source || blocked) return
    setBusy(true); setError(null)
    try { await flush(); const value = await window.api.openMotion.save(clip.id, readOpenMotionSource(source), draft.revision, draft.sourceRevision); setDraft(value); setSource(value) }
    catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  const render = async (): Promise<void> => {
    if (blocked || !ready || !draft || changed) return
    setBusy(true); setError(null)
    try { await flush(); await window.api.openMotion.render(clip.id) }
    catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  if (!project) return null
  return <Modal open onClose={() => { if (!busy) onClose() }} title="OpenMotion · Rekonstruksi adegan" subtitle={`${clip.title || 'Klip terpilih'} · narasi kamu dengan gerak dan tampilan referensi`} width={880}>
    <div className="scroll-thin flex min-h-0 flex-col gap-3 overflow-y-auto pr-1">
      <p className="rounded-lg bg-sand p-3 text-sm leading-relaxed">{clip.narration || 'Tulis narasi di langkah Naskah dulu.'}</p>
      <Field label="Arahan rekonstruksi (opsional)"><textarea aria-label="Arahan OpenMotion" value={direction} maxLength={2000} rows={2} disabled={blocked} onChange={(e) => setDirection(e.target.value)} className={`${inputCls} py-2`} placeholder="Contoh: pertahankan kamera mengorbit dan gaya diorama; ganti isi adegan sesuai narasi saya." /></Field>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-ink-2">Kebebasan visual</span>
        <Segmented<OpenMotionMode> size="sm" className="self-start" value={mode} onChange={(next) => { if (!blocked) updateEditor({ openMotion: { ...project?.editor.openMotion, creative: next } }) }} options={[
          { id: 'faithful', label: 'Setia referensi', title: 'Urutan shot dan tata letak mengikuti video referensi.' },
          { id: 'balanced', label: 'Seimbang', title: 'Gaya dan informasi dipertahankan, cara menjelaskannya dipilih dari narasimu.' },
          { id: 'creative', label: 'Kreatif', title: 'Hanya gaya gambar dan fakta yang dipertahankan.' }
        ]} />
        <p className="text-xs leading-relaxed text-muted">{mode === 'faithful'
          ? 'Urutan shot, tata letak, dan jenis diagram mengikuti video referensi; hanya isinya yang diganti.'
          : mode === 'balanced'
            ? 'Gaya, warna, dan tokoh dipertahankan, tapi tiap bagian dijelaskan dengan cara yang paling cocok untuk narasimu. Berlaku saat adegan disusun.'
            : 'Hanya gaya gambar dan fakta yang dipertahankan; cara menjelaskan, penataan, dan kamera bebas. Berlaku saat adegan disusun.'}</p>
      </div>
      <div aria-label="Figuran OpenMotion" className="flex flex-col gap-2 rounded-lg border border-line p-3 text-xs">
        <span className="font-semibold">Figuran dan karakter latar</span>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div role="group" aria-label="Figuran" className="flex items-center gap-2"><span className="text-ink-2">Figuran</span>
            <Segmented<OpenMotionExtraSettings['mode']> size="sm" value={crowd.mode} onChange={(next) => setCrowd({ mode: next })} options={[
              { id: 'auto', label: 'Otomatis', title: 'AI menimbang tiap klip: perlu figuran atau lebih baik tanpa.' },
              { id: 'manual', label: 'Manual', title: 'Hanya figuran yang kamu tulis sendiri.' }]} /></div>
          <div role="group" aria-label="Kepadatan" className="flex items-center gap-2"><span className="text-ink-2">Kepadatan</span>
            <Segmented<OpenMotionExtraSettings['density']> size="sm" value={crowd.density} onChange={(next) => setCrowd({ density: next })} options={[
              { id: 'minimal', label: 'Minim', title: `Paling banyak ${OPEN_MOTION_EXTRA_LIMIT.minimal} figuran per klip.` },
              { id: 'balanced', label: 'Seimbang', title: `Paling banyak ${OPEN_MOTION_EXTRA_LIMIT.balanced} figuran per klip.` },
              { id: 'lively', label: 'Ramai', title: `Paling banyak ${OPEN_MOTION_EXTRA_LIMIT.lively} figuran per klip.` }]} /></div>
          <div role="group" aria-label="Karakter anomali" className="flex items-center gap-2"><span className="text-ink-2">Karakter anomali</span>
            <Segmented<OpenMotionExtraSettings['anomaly']> size="sm" value={crowd.anomaly} onChange={(next) => setCrowd({ anomaly: next })} options={[
              { id: 'auto', label: 'Otomatis', title: 'Hanya kalau ceritanya santai dan leluconnya cocok dengan tempatnya.' },
              { id: 'on', label: 'Nyala', title: 'Satu karakter unik per klip, selama suasananya memungkinkan.' },
              { id: 'off', label: 'Mati', title: 'Tidak ada karakter anomali.' }]} /></div>
          <div role="group" aria-label="Gerak latar" className="flex items-center gap-2"><span className="text-ink-2">Gerak latar</span>
            <Segmented<OpenMotionExtraSettings['activity']> size="sm" value={crowd.activity} onChange={(next) => setCrowd({ activity: next })} options={[
              { id: 'subtle', label: 'Halus', title: 'Figuran bergerak pelan dan tidak menarik perhatian.' },
              { id: 'normal', label: 'Sedang', title: 'Gerak figuran wajar.' },
              { id: 'lively', label: 'Hidup', title: 'Figuran lebih banyak bergerak dan berjalan lebih cepat.' }]} /></div>
        </div>
        {crowd.mode === 'manual' && <textarea aria-label="Figuran yang kamu mau" value={crowd.request} maxLength={300} rows={2} disabled={blocked} onChange={(e) => setCrowd({ request: e.target.value })} className={`${inputCls} py-2`} placeholder="Contoh: dua pembeli antre di samping gerobak, satu anak kecil lewat di belakang. Kosongkan kalau tidak mau figuran." />}
        <p className="leading-relaxed text-muted">{crowd.mode === 'manual'
          ? 'Hanya figuran yang kamu tulis di atas yang muncul. Kalau kosong, adegan disusun tanpa figuran.'
          : `AI menimbang tiap klip dan boleh memutuskan tanpa figuran, paling banyak ${OPEN_MOTION_EXTRA_LIMIT[crowd.density]} orang.`} Figuran yang sama memakai pakaian yang sama di klip lain. Karakter anomali tidak muncul di narasi duka atau pengingat agama. Berlaku saat adegan disusun.</p>
      </div>
      <div aria-label="Model 3D OpenMotion" className="flex flex-col gap-2 rounded-lg border border-line p-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">Model 3D kamu</span>
          {models.map((m) => <span key={m.name} className="inline-flex items-center gap-1 rounded-full bg-sand px-2 py-1 font-mono">{m.name}
            <button type="button" aria-label={`Hapus model ${m.name}`} disabled={blocked} className="text-muted hover:text-bad-ink disabled:opacity-50" onClick={() => void changeModels(() => window.api.openMotion.removeModel(project.id, m.name))}><Trash2 className="size-3.5" /></button></span>)}
          <Button size="sm" icon={<Upload className="size-4" />} disabled={blocked || models.length >= OPEN_MOTION_MAX_MODELS} onClick={() => void changeModels(() => window.api.openMotion.pickModel(project.id))}>Tambah model .glb</Button>
        </div>
        <p className="text-muted">{models.length ? 'AI memakai model ini kalau cocok dengan ceritanya. Setelah menambah atau menghapus model, susun ulang adegannya.' : `Opsional: masukkan model buatanmu (.glb dari Blender, tanpa kompresi Draco, maksimal ${OPEN_MOTION_MAX_MODELS} file). Beri nama file sesuai isinya, misalnya gerobak.glb, supaya AI tahu kapan memakainya.`}</p>
      </div>
      {error && <p role="alert" className="break-words text-sm text-bad-ink">{error}</p>}
      {draft?.stale && <p role="alert" className="text-xs text-sun-ink">Narasi, waktu suara, atau referensi berubah. Susun ulang sebelum merender.</p>}
      {draft?.validation?.passed === false && <p role="alert" className="text-xs text-sun-ink">Adegan tersimpan, tetapi uji otomatis belum lolos setelah {draft.validation.attempts.length} putaran. Periksa pratinjau atau susun ulang sebelum memakai hasilnya.</p>}
      {draft && <>
        {modelData && <OpenMotionPreview draft={draft} aspect={project.aspectRatio} models={modelData} onReady={setReady} />}
        <details className="rounded-lg border border-line p-3 text-xs"><summary className="cursor-pointer font-semibold">Panduan gerak · {draft.title}</summary><p className="mt-2 whitespace-pre-wrap leading-relaxed">{draft.guide}</p></details>
        <Button size="sm" className="self-start" onClick={() => setEditing(!editing)}>{editing ? 'Tutup sumber adegan' : 'Edit sumber adegan'}</Button>
        {editing && source && <fieldset disabled={blocked || draft.stale} className="flex min-w-0 flex-col gap-3">{(['html', 'css', 'code', 'guide'] as const).map((key) => <Field key={key} label={{ html: 'HTML', css: 'CSS', code: 'JavaScript / Three.js', guide: 'Panduan gerak' }[key]}><textarea aria-label={`Sumber OpenMotion ${key}`} value={source[key]} rows={key === 'code' ? 10 : 4} maxLength={key === 'code' ? 100000 : key === 'guide' ? 16000 : 40000} spellCheck={false} className={`${inputCls} min-w-0 py-2 font-mono text-xs`} onChange={(e) => setSource({ ...source, [key]: e.target.value })} /></Field>)}
          <div className="flex gap-2"><Button size="sm" disabled={!changed} onClick={() => void save()}>Simpan & periksa pratinjau</Button><Button size="sm" disabled={!changed} onClick={() => setSource(draft)}>Urungkan edit</Button></div>
        </fieldset>}
      </>}
      {blocked && <p role="status" className="text-xs text-ink-2">{running ? job?.message ?? 'Menunggu render' : progress?.message ?? 'Memproses adegan'} · {elapsed || '0:00'}</p>}
      {running && <Progress value={job?.progress ?? 0} />}
      {job?.status === 'failed' && <p role="alert" className="text-xs text-bad-ink">{job.error}</p>}
      <Chip className="self-start" disabled={blocked} on={project.editor.animationFps === 60} onClick={() => useProject.getState().updateEditor({ animationFps: project.editor.animationFps === 60 ? undefined : 60 })}>Gerak super mulus · 60 fps</Chip>
      {!clip.audioAssetId && <p className="text-xs text-sun-ink">Buat suara narasi dulu supaya gerakan dan durasi mengikuti ucapan.</p>}
    </div>
    <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line pt-3">
      {running && job && <Button size="sm" icon={<Square className="size-4" />} onClick={() => void window.api.generate.cancel(job.id)}>Batalkan render</Button>}
      <Button disabled={busy} onClick={onClose}>Tutup</Button>
      <Button icon={<Sparkles className="size-4" />} loading={busy} disabled={blocked || changed} onClick={() => void plan()}>{draft ? 'Susun ulang adegan' : 'Susun dari referensi'}</Button>
      <Button variant="primary" icon={<Film className="size-4" />} disabled={blocked || !draft || draft.stale || !ready || changed} onClick={() => void render()}>Buat video</Button>
    </div>
  </Modal>
}

export function OpenMotionPanel({ selected }: { selected: Clip | null }) {
  const [open, setOpen] = useState(false)
  return <div aria-label="Panel OpenMotion" className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-sun-soft px-4 py-3 text-sm">
    <Box className="size-5 shrink-0" /><span className="min-w-0 flex-1"><strong>OpenMotion.</strong> Pilih klip untuk membangun adegan dari referensi dengan narasi kamu sendiri.</span>
    <Button size="sm" disabled={!selected} onClick={() => setOpen(true)}>Buka rekonstruksi</Button>
    {selected && open && <OpenMotionMaker key={selected.id} clip={selected} onClose={() => setOpen(false)} />}
  </div>
}
