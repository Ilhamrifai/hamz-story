import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Film, Sparkles, Square, Upload, X } from 'lucide-react'
import { affiliateBriefError } from '@shared/affiliate'
import { referenceLimits, referenceBriefRevision, referenceTime, selectedReferenceShots, type ReferenceShotEdit, type VideoReferenceAnalysis } from '@shared/videoReference'
import { Button, Field, IconButton, Modal, cx, inputCls } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useElapsed, useVisualsProgress } from '../../lib/progress'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'

function frameUrl(projectId: string, path: string): string {
  return `studio://asset/${[projectId, ...path.replaceAll('\\', '/').split('/')].map(encodeURIComponent).join('/')}`
}

/** Review stays separate from generation: importing and analyzing never spend image/video credits. */
export function VideoReferencePanel({ disabled = false, onBusyChange }: { disabled?: boolean; onBusyChange?: (busy: boolean) => void }) {
  const { project, assets, clips } = useProject()
  const { toast } = useApp()
  const [busy, setBusy] = useState<'pick' | 'analyze' | 'apply' | 'save' | null>(null)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [edits, setEdits] = useState<Record<string, ReferenceShotEdit>>({})
  const pending = useRef(false)
  const analyzing = useRef<string | null>(null)
  const elapsed = useElapsed(!!busy)
  const progress = useVisualsProgress(project?.id, busy === 'analyze', 'videoReference')
  const explainer = !!project?.editor.explainer && !project?.editor.affiliate
  const openMotion = !!project?.editor.openMotion
  const referenceId = (project?.editor.affiliate ?? project?.editor.explainer)?.referenceVideoAssetId
  const source = referenceId ? assets[referenceId] : null
  const raw = source?.meta.referenceAnalysis as VideoReferenceAnalysis | undefined
  const analysis = raw?.version === 1 && Array.isArray(raw.shots) && raw.shots.length ? raw : null
  const stale = !!analysis && !!project && referenceBriefRevision(project) !== analysis.revision
  const work = source?.meta.referenceWork as { version?: number; revision?: string; evidence?: unknown[]; completed?: unknown[] } | undefined
  const resumable = work?.version === 1 && !!project && work.revision === referenceBriefRevision(project)
    && Array.isArray(work.evidence) && work.evidence.length > 0 && Array.isArray(work.completed)
  const used = new Set(Object.values(assets).filter((a) => a.clipId && clips.some((c) => c.id === a.clipId) && a.meta.referenceAnalysisId === analysis?.id).map((a) => a.meta.referenceShotId))
  const guideDirty = explainer && !!analysis && !!edits[analysis.shots[0].id] && (
    JSON.stringify(analysis.shots.filter((s) => selected.includes(s.id)).map((s) => s.id)) !== JSON.stringify(selectedReferenceShots(analysis).map((s) => s.id))
    || analysis.shots.some((s) => ['title', 'imagePrompt', 'videoPrompt'].some((key) => edits[s.id]?.[key as keyof ReferenceShotEdit] !== s[key as keyof ReferenceShotEdit])))

  useEffect(() => {
    setSelected(analysis ? (explainer ? selectedReferenceShots(analysis) : analysis.shots.filter((s) => !used.has(s.id))).map((s) => s.id) : [])
    setEdits(Object.fromEntries(analysis?.shots.map((s) => [s.id, { id: s.id, title: s.title, imagePrompt: s.imagePrompt, videoPrompt: s.videoPrompt, narration: s.narration }]) ?? []))
  }, [analysis?.id, analysis?.editVersion, project?.id])
  useEffect(() => () => { if (analyzing.current) void window.api.affiliate.cancelReference(analyzing.current).catch(() => {}) }, [])

  if (!project || (!project.editor.affiliate && !project.editor.explainer)) return null
  const start = (kind: NonNullable<typeof busy>): boolean => {
    if (pending.current || disabled) return false
    pending.current = true; setBusy(kind); setError(null); onBusyChange?.(true)
    return true
  }
  const finish = (): void => { pending.current = false; setBusy(null); onBusyChange?.(false) }
  const flush = async (): Promise<void> => {
    await useProject.getState().flush()
    if (useProject.getState().saveState === 'error') throw new Error('Perubahan belum tersimpan. Simpan proyek lalu coba lagi.')
    if (useProject.getState().project?.id !== project.id) throw new Error('Proyek sudah berganti.')
  }
  const pick = async (): Promise<void> => {
    if (!start('pick')) return
    try {
      await flush()
      const asset = await window.api.affiliate.pickReferenceVideo(project.id)
      const state = useProject.getState()
      if (!asset || state.project?.id !== project.id) return
      state.addAsset(asset)
      state.updateEditor(explainer ? { explainer: { ...state.project.editor.explainer!, referenceVideoAssetId: asset.id } } : { affiliate: { ...state.project.editor.affiliate!, referenceVideoAssetId: asset.id } })
      await flush()
      toast('success', 'Video referensi tersimpan. Klik Analisis adegan untuk membaca gerakannya.')
    } catch (e) { setError(errorText(e)) } finally { finish() }
  }
  const analyze = async (): Promise<void> => {
    if (!start('analyze')) return
    try {
      const briefError = explainer ? null : affiliateBriefError(useProject.getState().project!.editor.affiliate!)
      if (briefError) throw new Error(briefError)
      await flush()
      analyzing.current = project.id
      const result = await window.api.affiliate.analyzeReference(project.id)
      if (useProject.getState().project?.id !== project.id) return
      useProject.getState().addAsset(result)
      setOpen(true)
    } catch (e) { setError(errorText(e)) } finally { analyzing.current = null; finish() }
  }
  const apply = async (): Promise<void> => {
    if (!analysis || !selected.length || stale || !start('apply')) return
    try {
      await flush()
      const previousIds = new Set(useProject.getState().clips.map((c) => c.id))
      const result = await window.api.affiliate.applyReference(project.id, analysis.id, selected.map((id) => edits[id]))
      const state = useProject.getState()
      if (state.project?.id !== project.id) return
      const added = result.clips.filter((c) => !previousIds.has(c.id))
      result.assets.forEach((a) => state.addAsset(a))
      // Keep edits made during the IPC round-trip instead of loading a whole older snapshot over them.
      useProject.setState((s) => ({ clips: [...s.clips, ...added.filter((c) => !s.clips.some((x) => x.id === c.id))].map((c, i) => ({ ...c, sort: i })) }))
      state.updateProject({ step: 3, status: 'storyboard', durationSec: Math.max(1, Math.round(useProject.getState().clips.reduce((n, c) => n + c.durationMs, 0) / 1000)) })
      if (added[0]) state.select(added[0].id)
      await state.flush()
      if (useProject.getState().saveState === 'error') throw new Error('Adegan sudah ditambahkan, tetapi perubahan terbaru belum tersimpan. Coba Simpan lagi.')
      toast('success', `${added.length} adegan ditambahkan ke Storyboard.`)
      setOpen(false)
    } catch (e) { setError(errorText(e)) } finally { finish() }
  }
  const patch = (id: string, field: keyof Omit<ReferenceShotEdit, 'id'>, value: string): void => setEdits((all) => ({ ...all, [id]: { ...all[id], [field]: value } }))
  const saveGuide = async (closeAfter = false): Promise<void> => {
    if (!analysis || !selected.length || stale || !start('save')) return
    try {
      await flush()
      const saved = await window.api.affiliate.saveReferenceGuide(project.id, { analysisId: analysis.id, editVersion: analysis.editVersion ?? 0,
        selectedShotIds: selected, shots: analysis.shots.map((s) => edits[s.id]) })
      if (useProject.getState().project?.id !== project.id) return
      useProject.getState().addAsset(saved)
      toast('success', openMotion ? 'Arahan tersimpan. Tulis narasi kamu, lalu buka Storyboard → Buka rekonstruksi.' : 'Arahan referensi tersimpan. Buka Storyboard → Animasi kode untuk menyusun layer.')
      if (closeAfter) setOpen(false)
    } catch (e) { setError(errorText(e)) } finally { finish() }
  }
  const close = (): void => {
    if (busy) return
    if (guideDirty && !stale) void saveGuide(true)
    else setOpen(false)
  }
  const checked = selected.filter((id) => !used.has(id))
  const copy = async (): Promise<void> => {
    try {
      await window.api.app.copyText(analysis!.shots.filter((s) => selected.includes(s.id)).map((s, i) => `${i + 1}. ${referenceTime(s.startMs)}–${referenceTime(s.endMs)}\nGambar awal:\n${edits[s.id].imagePrompt}\nGerakan video:\n${edits[s.id].videoPrompt}`).join('\n\n'))
      toast('success', 'Prompt adegan pilihan disalin.')
    } catch (e) { setError(errorText(e)) }
  }

  return <section aria-label={explainer ? "Video referensi penjelasan" : "Video referensi affiliate"} className="flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-paper p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 text-sm font-semibold"><Film className="size-4" />Video referensi <span className="font-normal text-muted">(opsional)</span></div>
      <Button size="sm" icon={<Upload className="size-4" />} disabled={disabled || !!busy} onClick={() => void pick()}>{busy === 'pick' ? `Menyalin · ${elapsed || '0:00'}` : source ? 'Ganti video referensi' : 'Upload video referensi'}</Button>
    </div>
    <p className="text-xs leading-relaxed text-ink-2">{openMotion ? 'Pelajari bentuk adegan, aksi objek, kamera dan transisi contoh untuk dibangun ulang dengan cerita kamu.' : explainer ? 'Pelajari gaya ilustrasi, penampang dan gerakan contoh. Jumlah adegan utama tetap mengikuti pilihan kamu.' : 'Buat versi dengan produk kamu mengikuti urutan adegan, pembuka, dan gerakan video contoh.'} MP4 · hingga {referenceLimits(project).seconds} detik · 200 MB.</p>
    {source && <>
      <video aria-label="Pratinjau video referensi" controls preload="metadata" src={source.url} className="max-h-44 w-full rounded-lg bg-ink" />
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-xs text-muted">{referenceTime(source.durationMs ?? 0)}</span>
        <IconButton label="Lepas video referensi" disabled={disabled || !!busy} onClick={() => { const editor = useProject.getState().project!.editor; useProject.getState().updateEditor(explainer ? { explainer: { ...editor.explainer!, referenceVideoAssetId: undefined } } : { affiliate: { ...editor.affiliate!, referenceVideoAssetId: undefined } }) }}><X className="size-4" /></IconButton>
        {analysis && <Button size="sm" disabled={disabled || !!busy} onClick={() => setOpen(true)}>Periksa {analysis.shots.length} adegan</Button>}
        <Button size="sm" icon={<Sparkles className="size-4" />} loading={busy === 'analyze'} disabled={disabled || !!busy} onClick={() => void analyze()}>{busy === 'analyze' ? `Menganalisis · ${elapsed || '0:00'}` : resumable ? 'Lanjutkan analisis' : analysis ? 'Analisis ulang' : 'Analisis adegan'}</Button>
      </div>
      {resumable && !busy && <p role="status" className="text-xs text-ink-2">{work.completed!.length}/{work.evidence!.length} bagian tersimpan. Lanjutkan untuk menyelesaikan bagian yang tersisa.</p>}
    </>}
    {busy === 'analyze' && <div role="status" className="flex items-center justify-between gap-2 text-xs text-ink-2"><span>{progress?.message ?? 'Menyiapkan video referensi'} · {elapsed || '0:00'}</span><Button size="sm" icon={<Square className="size-3" />} onClick={() => void window.api.affiliate.cancelReference(project.id).catch((e) => setError(errorText(e)))}>Batalkan</Button></div>}
    {stale && <p role="alert" className="text-xs text-sun-ink">Brief atau format berubah. Analisis ulang untuk memakai produk dan arahan terbaru.</p>}
    <p className="text-xs leading-relaxed text-muted">Analisis mengirim frame ke model penyusun cerita yang kamu pilih dan memakai kuotanya. Model harus bisa membaca gambar. {openMotion ? 'Suara referensi tidak disalin. Narasi kamu dibuat terpisah; bentuk, gerak dan kamera diadaptasi ke durasi baru. Model 3D dan rig asli tidak dipulihkan dari MP4.' : explainer ? "Suara tidak dianalisis. Hasil analisis otomatis memandu naskah dan rencana layer; layer dan keyframe asli tidak dipulihkan dari MP4." : "Suara video tidak dianalisis; narasi baru mengikuti brief produk."} Hasil tidak dijamin identik.</p>
    {error && <p role="alert" className="text-xs text-bad-ink">{error}</p>}
    <Modal open={open} onClose={close} title="Periksa adegan referensi" subtitle={explainer ? "Pilih acuan dan edit arahannya. Contoh frame serta prompt tersimpan dipakai saat AI menyusun ide dan animasi." : "Pilih adegan, periksa pembukanya, lalu edit prompt untuk produk kamu. Adegan ditambahkan ke Storyboard."} width={980}>
      <div className="scroll-thin flex min-h-0 flex-col gap-4 overflow-y-auto pr-1">
        <p className="text-xs text-ink-2">{openMotion ? 'Bagian pengamatan dibatasi hingga 8 detik agar pergantian lewat pudar tetap terbaca. Satu bagian bisa memuat beberapa shot; ini bukan pemulihan batas shot asli.' : 'Batas adegan berasal dari kandidat cut otomatis.'} Periksa terutama potongan singkat, gerakan cepat, dan transisi halus. Narasi baru dapat mengubah durasi setelah dibuat suara.</p>
        {analysis?.shots.map((shot, i) => {
          const edit = edits[shot.id]
          if (!edit) return null
          const isUsed = used.has(shot.id)
          return <article key={shot.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-line p-3">
            <button type="button" aria-pressed={selected.includes(shot.id)} aria-label={`Pilih adegan referensi ${i + 1}`} disabled={isUsed || !!busy || stale} onClick={() => setSelected((s) => s.includes(shot.id) ? s.filter((id) => id !== shot.id) : [...s, shot.id])} className={cx('flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm', selected.includes(shot.id) && !isUsed ? 'border-accent bg-sun-soft' : 'border-line', isUsed && 'opacity-50')}>
              <span className="min-w-0 truncate font-semibold">{i + 1}. {edit.title}</span><span className="shrink-0 text-xs">{isUsed ? 'Sudah ditambahkan' : `${referenceTime(shot.startMs)}–${referenceTime(shot.endMs)}`}{selected.includes(shot.id) && !isUsed && <Check className="ml-2 inline size-4" />}</span>
            </button>
            <div className="grid grid-cols-3 gap-2">{shot.frames.map((f, j) => <figure key={f.path} className="min-w-0"><img src={frameUrl(project.id, f.path)} alt={`Bukti adegan ${i + 1} frame ${j + 1}`} className="h-28 w-full rounded-md bg-sand object-contain" /><figcaption className="mt-1 text-center text-[11px] text-muted">{j === 0 ? 'Pembuka · ' : ''}{referenceTime(f.atMs)}</figcaption></figure>)}</div>
            <p className="text-xs leading-relaxed text-ink-2">{shot.description}</p>
            {shot.uncertainty && <p className="text-xs text-muted">Belum pasti: {shot.uncertainty}</p>}
            <fieldset disabled={isUsed || !!busy || stale} className="flex min-w-0 flex-col gap-2">
              <Field label="Judul adegan"><input aria-label={`Judul referensi ${i + 1}`} className={inputCls} maxLength={120} value={edit.title} onChange={(e) => patch(shot.id, 'title', e.target.value)} /></Field>
              <Field label={explainer ? "Komposisi pembuka" : "Prompt gambar awal dengan produk kamu"}><textarea aria-label={`Prompt gambar referensi ${i + 1}`} className={`${inputCls} h-auto py-2 text-xs`} rows={3} maxLength={2400} value={edit.imagePrompt} onChange={(e) => patch(shot.id, 'imagePrompt', e.target.value)} /></Field>
              <Field label="Prompt gerakan video"><textarea aria-label={`Prompt gerakan referensi ${i + 1}`} className={`${inputCls} h-auto py-2 text-xs`} rows={3} maxLength={2400} value={edit.videoPrompt} onChange={(e) => patch(shot.id, 'videoPrompt', e.target.value)} /></Field>
              {!explainer && <Field label="Narasi baru (opsional)"><textarea aria-label={`Narasi referensi ${i + 1}`} className={`${inputCls} h-auto py-2 text-xs`} rows={2} maxLength={1000} value={edit.narration} onChange={(e) => patch(shot.id, 'narration', e.target.value)} /></Field>}
            </fieldset>
          </article>
        })}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line pt-3">
        <span className="mr-auto text-xs text-muted">{explainer ? `${selected.length} adegan acuan · ${guideDirty ? 'Perubahan belum tersimpan' : 'Arahan tersimpan'}. Jumlah adegan video mengikuti rencana penjelasan.` : `${checked.length} adegan dipilih · tidak membuat video otomatis`}</span>
        {error && <p role="alert" className="w-full text-xs text-bad-ink">{error}</p>}
        {stale && <p role="alert" className="w-full text-xs text-sun-ink">Brief berubah. Tutup panel ini dan analisis ulang.</p>}
        {explainer && !selected.length && <p role="alert" className="w-full text-xs text-sun-ink">Pilih minimal satu adegan acuan, atau urungkan perubahan.</p>}
        {guideDirty && <Button size="sm" disabled={!!busy} onClick={() => {
          setSelected(selectedReferenceShots(analysis!).map((s) => s.id))
          setEdits(Object.fromEntries(analysis!.shots.map((s) => [s.id, { id: s.id, title: s.title, imagePrompt: s.imagePrompt, videoPrompt: s.videoPrompt, narration: s.narration }])))
          setError(null)
        }}>Urungkan perubahan</Button>}
        <Button size="sm" icon={<Copy className="size-4" />} disabled={!selected.length || !!busy} onClick={() => void copy()}>Salin prompt</Button>
        <Button size="sm" disabled={!!busy} onClick={close}>Tutup</Button>
        {explainer && <Button size="sm" variant="primary" loading={busy === 'save'} disabled={!selected.length || !!busy || stale} onClick={() => void saveGuide()}>Simpan arahan animasi</Button>}
        {!explainer && <Button size="sm" variant="primary" loading={busy === 'apply'} disabled={!checked.length || !!busy || stale} onClick={() => void apply()}>Tambahkan ke Storyboard</Button>}
      </div>
    </Modal>
  </section>
}
