import { useEffect, useState } from 'react'
import { AudioLines, Copy, FolderOpen, Play, Plus, RefreshCw, Trash2 } from 'lucide-react'
import type { SoundLibraryStatus } from '@shared/api'
import { audioDb, soundEffectSpan } from '@shared/audioMix'
import { footageToRecheck, footageWithOwnAudio, patchSoundEffect, removeSoundEffect, soundDensityOf, videosAwaitingSounds, type SoundDensity } from '@shared/motionSound'
import type { Asset, SoundEffect } from '@shared/types'
import { Select } from '../../../components/Select'
import { Button, Segmented, Switch, confirmDialog, cx, inputCls } from '../../../components/ui'
import { errorText, timecode } from '../../../lib/format'
import { useApp } from '../../../store/app'
import { useProject } from '../../../store/project'
import { useAllSoundEffects, usePlayback, useSoundEffectUi } from './engine'

export function FadeControl({ label, value, max = 10, onChange }: { label: string; value: number; max?: number; onChange(ms: number): void }) {
  return <label className="flex flex-col gap-1 text-[13px]">
    <span className="flex justify-between gap-2"><span>{label}</span><span className="font-mono">{(value / 1000).toFixed(2).replace('.', ',')} dtk</span></span>
    <input type="range" min={0} max={max * 1000} step={10} value={Math.min(max * 1000, value)} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} />
  </label>
}

function SecondsField({ label, value, max, onChange }: { label: string; value: number; max: number; onChange(ms: number): void }) {
  return <label className="flex min-w-0 flex-col gap-1 text-xs text-ink-2">
    {label}
    <input type="number" className={cx(inputCls, 'w-full min-w-0')} aria-label={label} min={0} max={max / 1000} step={0.01}
      value={Math.round(value) / 1000} onChange={(e) => {
        if (e.target.value === '') return
        const seconds = Number(e.target.value)
        if (Number.isFinite(seconds)) onChange(Math.round(Math.min(max / 1000, Math.max(0, seconds)) * 1000))
      }} />
  </label>
}

export function SoundEffectsPanel({ total }: { total: number }) {
  const { project, clips, assets, updateEditor } = useProject()
  const { toast } = useApp()
  const selectedId = useSoundEffectUi((s) => s.selectedId)
  const select = useSoundEffectUi((s) => s.select)
  const [busy, setBusy] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [soundLibrary, setSoundLibrary] = useState<SoundLibraryStatus | null>(null)
  useEffect(() => { void window.api.soundLibrary.status().then(setSoundLibrary).catch((e) => console.warn('[sound library]', errorText(e))) }, [])
  const effects = useAllSoundEffects()
  if (!project) return null
  const effect = effects.find((e) => e.id === selectedId)
  const asset = effect && assets[effect.assetId]
  const span = effect && soundEffectSpan(effect, asset?.durationMs ?? null, total)
  const patch = (p: Partial<SoundEffect>): void => { if (effect) updateEditor(patchSoundEffect(project.editor, effect, p)) }
  const add = (audio: Asset, original?: SoundEffect): void => {
    const current = useProject.getState()
    if (current.project?.id !== project.id || !audio.durationMs || total <= 0) return
    const id = crypto.randomUUID()
    const startMs = Math.min(Math.round(usePlayback.getState().t * 1000), Math.max(0, Math.round(total * 1000) - 100))
    const cue: SoundEffect = {
      id, assetId: audio.id, startMs, inMs: original?.inMs ?? 0,
      durationMs: original?.durationMs ?? Math.min(audio.durationMs, Math.round(total * 1000) - startMs),
      volumeDb: original?.volumeDb ?? -12, fadeInMs: original?.fadeInMs ?? 10, fadeOutMs: original?.fadeOutMs ?? 30
    }
    current.addAsset(audio)
    current.updateEditor({ soundEffects: [...(current.project.editor.soundEffects ?? []), cue] })
    select(id)
  }
  const pick = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      const audio = await window.api.assets.pickSoundEffect(project.id)
      if (audio) add(audio)
    } catch (e) { toast('error', errorText(e)) } finally { setBusy(false) }
  }
  const refreshSounds = async (): Promise<void> => {
    setRefreshing(true)
    try {
      setSoundLibrary(await window.api.soundLibrary.status())
      await window.api.assets.prepareMotionSounds(project.id)
      toast('success', 'Bunyi otomatis memakai isi folder terbaru.')
    } catch (e) { toast('error', errorText(e)) } finally { setRefreshing(false) }
  }
  const useFromLibrary = async (value: string): Promise<void> => {
    const [entryId, ...name] = value.split('/')
    try {
      add(await window.api.soundLibrary.use(project.id, entryId, name.join('/')))
    } catch (e) { toast('error', errorText(e)) }
  }
  const analyze = async (): Promise<void> => {
    if (analyzing) return
    setAnalyzing(true)
    try {
      const result = await window.api.assets.analyzeVideoSounds(project.id)
      if (result.error && result.failed === result.videos) toast('error', result.error)
      else if (result.failed) toast('info', `${result.sounds} bunyi ditemukan, tapi ${result.failed} video gagal diperiksa. Coba lagi nanti.`)
      else toast('success', result.sounds ? `${result.sounds} bunyi ditambahkan dari ${result.videos} video.` : 'Tidak ada kejadian yang jelas di video ini, jadi tidak ada bunyi yang ditambahkan.')
    } catch (e) { toast('error', errorText(e)) } finally { setAnalyzing(false) }
  }
  /** A new list reuses cue ids, so an old edit would land on a different sound. Edits to the video's own track stay. */
  const dropStaleEdits = (videoIds: string[]): void => {
    const latest = useProject.getState().project
    const edits = latest?.editor.motionSound?.edits ?? {}
    if (latest?.id !== project.id || !videoIds.length) return
    const kept = Object.fromEntries(Object.entries(edits).filter(([key]) => key.endsWith(':own') || !videoIds.some((id) => key.startsWith(`${id}:`))))
    if (Object.keys(kept).length !== Object.keys(edits).length) updateEditor({ motionSound: { ...latest.editor.motionSound, edits: kept } })
  }
  const recheck = async (): Promise<void> => {
    if (analyzing) return
    const count = footageToRecheck(clips, assets).length
    const ok = await confirmDialog({
      title: `Periksa ulang ${count} video?`,
      body: `AI melihat lagi semua video di timeline, termasuk yang sudah punya bunyi, supaya kepadatan bunyi yang kamu pilih dan jenis bunyi dari folder yang baru kamu isi ikut dipakai. Ini memakai ${count} permintaan ke model AI aktif. Bunyi otomatis video itu diganti, dan perubahan yang kamu buat pada bunyi otomatisnya dikembalikan. Efek suara yang kamu tambahkan sendiri tidak berubah.`,
      confirm: 'Periksa ulang'
    })
    if (!ok) return
    setAnalyzing(true)
    try {
      const result = await window.api.assets.analyzeVideoSounds(project.id, true)
      dropStaleEdits(result.videoIds)
      if (result.error && result.failed === result.videos) toast('error', result.error)
      else if (result.failed) toast('info', `${result.videos - result.failed} video diperiksa ulang dengan ${result.sounds} bunyi, tapi ${result.failed} video gagal. Coba lagi nanti.`)
      else toast('success', `${result.videos} video diperiksa ulang, ${result.sounds} bunyi dipasang.`)
    } catch (e) { toast('error', errorText(e)) } finally { setAnalyzing(false) }
  }
  const layerOverOwn = async (): Promise<void> => {
    if (analyzing) return
    const count = footageWithOwnAudio(clips, assets).length
    const ok = await confirmDialog({
      title: `Tambah bunyi lokal ke ${count} video?`,
      body: `Suara asli video tetap diputar. AI melihat cuplikan tiap video lalu menaruh bunyi dari perpustakaan bunyi (atau bunyi bawaan) tepat di kejadiannya, misalnya cipratan, potongan pisau, atau desis minyak. Ini memakai ${count} permintaan ke model AI aktif. Kalau sudah pernah ditambahkan, bunyi lokal lamanya diganti.`,
      confirm: 'Tambah bunyi'
    })
    if (!ok) return
    setAnalyzing(true)
    try {
      const result = await window.api.assets.analyzeVideoSounds(project.id, 'ownAudio')
      dropStaleEdits(result.videoIds)
      if (result.error && result.failed === result.videos) toast('error', result.error)
      else if (result.failed) toast('info', `${result.sounds} bunyi lokal ditambahkan, tapi ${result.failed} video gagal diperiksa. Coba lagi nanti.`)
      else toast('success', result.sounds ? `${result.sounds} bunyi lokal ditumpuk di atas suara asli ${result.videos} video.` : 'Tidak ada kejadian yang jelas untuk diberi bunyi tambahan.')
    } catch (e) { toast('error', errorText(e)) } finally { setAnalyzing(false) }
  }
  const motionSound = project.editor.motionSound
  const density = soundDensityOf(motionSound?.density)
  const setDensity = (next: SoundDensity): void => {
    updateEditor({ motionSound: { ...motionSound, density: next } })
    // The level only steers the next look at a video; the sounds already placed stay until the videos are checked again.
    if (footageToRecheck(clips, assets).length > 0) toast('info', 'Klik Periksa ulang semua video supaya kepadatan baru dipakai.')
  }
  const waitingVideos = motionSound?.off ? 0 : videosAwaitingSounds(clips, assets).length
  const recheckable = motionSound?.off ? 0 : footageToRecheck(clips, assets).length
  const withOwnAudio = motionSound?.off ? 0 : footageWithOwnAudio(clips, assets).length
  const hasMotionSounds = effects.some((e) => e.auto) || !!motionSound?.off || Object.values(assets).some((a) => (a.meta.motionSounds?.length ?? 0) > 0)
  const autoCount = effects.filter((e) => e.auto).length
  const library = Object.values(assets).filter((a) => a.kind === 'audio' && a.meta.soundEffect === true && (a.durationMs ?? 0) > 0)

  return <div className="flex flex-col gap-3 border-b border-line px-[18px] py-4" data-testid="sound-effects-panel">
    <span className="text-sm font-semibold">Efek suara</span>
    {(hasMotionSounds || waitingVideos > 0 || recheckable > 0 || withOwnAudio > 0) && <div className="flex flex-col gap-2 rounded-lg bg-sand px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium">Efek suara otomatis</span>
        <Switch label="Efek suara otomatis" on={!motionSound?.off} onChange={(on) => { select(null); updateEditor({ motionSound: { ...motionSound, off: !on } }) }} />
      </div>
      <p className="text-xs leading-relaxed text-muted">{motionSound?.off ? 'Bunyi gerak dan transisi tidak terdengar dan tidak ikut diekspor.' : `${autoCount} bunyi mengikuti gerak video dan transisi antarklip. Kamu bisa menggeser, mengubah volume, atau menghapusnya satu per satu.`}</p>
      {!motionSound?.off && <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-ink-2">Kepadatan bunyi video</span>
        <Segmented<SoundDensity> size="sm" className="self-start" value={density} onChange={setDensity} options={[
          { id: 'calm', label: 'Tenang', title: 'Hanya benturan, ledakan, dan cipratan yang jelas.' },
          { id: 'balanced', label: 'Seimbang', title: 'Ditambah kamera menyapu, label yang muncul, dan gerakan menunjuk.' },
          { id: 'busy', label: 'Ramai', title: 'Hampir setiap gerakan diberi bunyi, kira-kira satu tiap 1–1,5 detik.' }
        ]} />
        <p className="text-xs leading-relaxed text-muted">{density === 'calm'
          ? 'Hanya kejadian keras seperti benturan, ledakan, dan cipratan. Video kartun yang bergerak pelan sering hanya dapat bunyi suasana.'
          : density === 'balanced'
            ? 'Ditambah whoosh saat kamera menyapu atau benda melaju, pop saat label atau benda muncul, dan tick saat tokoh menunjuk.'
            : 'Hampir setiap gerakan dapat bunyi, kira-kira satu tiap 1–1,5 detik. Cocok untuk Shorts yang serba cepat.'}</p>
      </div>}
      {!motionSound?.off && Object.keys(motionSound?.edits ?? {}).length > 0 && <Button size="sm" className="self-start" onClick={() => { select(null); updateEditor({ motionSound: { ...motionSound, edits: {} } }) }}>Kembalikan bunyi otomatis</Button>}
      {waitingVideos > 0 && <>
        <p className="text-xs leading-relaxed text-muted">{waitingVideos} video di timeline belum punya bunyi. AI melihat cuplikan tiap video untuk mencari kejadiannya, satu permintaan per video memakai model AI aktif.</p>
        <Button size="sm" className="self-start" loading={analyzing} onClick={() => void analyze()}>Cari bunyi video</Button>
      </>}
      {recheckable > waitingVideos && <>
        <p className="text-xs leading-relaxed text-muted">Baru mengganti kepadatan atau mengisi folder perpustakaan bunyi? Periksa ulang supaya video yang sudah punya bunyi ikut memakainya.</p>
        <Button size="sm" className="self-start" icon={<RefreshCw className="size-4" />} loading={analyzing} onClick={() => void recheck()}>Periksa ulang semua video ({recheckable})</Button>
      </>}
      {withOwnAudio > 0 && <>
        <p className="text-xs leading-relaxed text-muted">{withOwnAudio} video memakai suara aslinya. Mau ditambah bunyi dari perpustakaanmu di atasnya? Suara aslinya tetap terdengar.</p>
        <Button size="sm" className="self-start" icon={<Plus className="size-4" />} loading={analyzing} onClick={() => void layerOverOwn()}>Tambah bunyi lokal ke suara asli ({withOwnAudio})</Button>
      </>}
    </div>}
    <p className="text-xs leading-relaxed text-muted">Tambahkan di posisi playhead. Geser atau tarik tepinya di track Efek suara; file diputar sekali tanpa diulang.</p>
    <Button size="sm" className="self-start" icon={<Plus className="size-4" />} loading={busy} disabled={total <= 0} onClick={() => void pick()}>Tambah efek suara</Button>
    {library.length > 0 && <Select value="" label="Pakai lagi efek suara" size="sm" disabled={total <= 0}
      options={[{ value: '', label: 'Pakai lagi efek yang sudah diimpor', disabled: true }, ...library.map((a) => ({ value: a.id, label: a.prompt ?? 'Efek suara' }))]}
      onChange={(id) => { const audio = assets[id]; if (audio) add(audio) }} />}
    <div className="flex flex-col gap-2 rounded-lg border border-line px-3 py-2">
      <span className="text-[13px] font-medium">Perpustakaan bunyi</span>
      <p className="text-xs leading-relaxed text-muted">{soundLibrary ? `${soundLibrary.entries.filter((e) => e.files.length).length} dari ${soundLibrary.entries.length} jenis efek terisi.` : ''} File kamu menggantikan bunyi otomatis jenis yang sama. Folder yang kosong memakai bunyi bawaan kalau ada.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={<FolderOpen className="size-4" />} onClick={() => void window.api.soundLibrary.open().catch((e) => toast('error', errorText(e)))}>Buka folder</Button>
        <Button size="sm" icon={<RefreshCw className="size-4" />} loading={refreshing} onClick={() => void refreshSounds()}>Perbarui bunyi</Button>
      </div>
      {soundLibrary?.entries.some((e) => e.files.length) && <Select value="" label="Pakai dari perpustakaan" size="sm" disabled={total <= 0}
        options={[{ value: '', label: 'Taruh bunyi dari perpustakaan', disabled: true }, ...soundLibrary.entries.flatMap((e) => e.files.map((file) => ({ value: `${e.id}/${file}`, label: `${e.label}: ${file}` })))]}
        onChange={(value) => void useFromLibrary(value)} />}
    </div>
    {effects.length > 0 && <div className="flex max-h-40 flex-col gap-1 overflow-y-auto">
      {effects.map((e) => <button key={e.id} type="button" aria-pressed={e.id === selectedId}
        className={cx('flex min-w-0 items-center gap-2 rounded-lg px-2 py-2 text-left text-xs', e.id === selectedId ? 'bg-sun-soft' : 'hover:bg-sand')}
        onClick={() => select(e.id)}>
        <AudioLines className="size-3.5 shrink-0" /><span className="min-w-0 flex-1 truncate">{assets[e.assetId]?.prompt ?? 'File efek tidak tersedia'}{e.auto && <span className="text-muted"> · otomatis</span>}</span>
        <span className="shrink-0 font-mono text-muted">{timecode(e.startMs / 1000)}</span>
      </button>)}
    </div>}
    {effect && asset && <>
      {!span && <p className="text-xs text-muted">Efek di luar durasi video. Ubah waktu mulai agar terdengar.</p>}
      <div className="grid grid-cols-2 gap-2">
        <SecondsField label="Mulai di video (dtk)" value={effect.startMs} max={Math.max(0, total * 1000 - 10)} onChange={(startMs) => patch({ startMs })} />
        <SecondsField label="Mulai di file (dtk)" value={effect.inMs} max={Math.max(0, (asset.durationMs ?? 0) - 10)} onChange={(inMs) => patch({ inMs, durationMs: Math.min(effect.durationMs, (asset.durationMs ?? 0) - inMs) })} />
        <SecondsField label="Durasi efek (dtk)" value={effect.durationMs} max={Math.max(0, (asset.durationMs ?? 0) - effect.inMs)} onChange={(durationMs) => patch({ durationMs: Math.max(10, durationMs) })} />
      </div>
      <label className="flex flex-col gap-1 text-[13px]">
        <span className="flex justify-between"><span>Volume efek suara</span><span className="font-mono">{audioDb(effect.volumeDb)} dB</span></span>
        <input type="range" min={-60} max={0} step={1} value={audioDb(effect.volumeDb)} aria-label="Volume efek suara" onChange={(e) => patch({ volumeDb: Number(e.target.value) })} />
      </label>
      <FadeControl label="Fade masuk efek" max={Math.min(5, effect.durationMs / 1000)} value={effect.fadeInMs ?? 10} onChange={(fadeInMs) => patch({ fadeInMs })} />
      <FadeControl label="Fade keluar efek" max={Math.min(5, effect.durationMs / 1000)} value={effect.fadeOutMs ?? 10} onChange={(fadeOutMs) => patch({ fadeOutMs })} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={<Play className="size-3.5" />} disabled={!span} onClick={() => { if (span) { usePlayback.getState().seek(span.startSec); usePlayback.getState().play() } }}>Putar dari efek</Button>
        <Button size="sm" icon={<Copy className="size-3.5" />} onClick={() => add(asset, effect)}>Duplikat</Button>
        <Button size="sm" icon={<Trash2 className="size-3.5" />} onClick={() => { updateEditor(removeSoundEffect(project.editor, effect)); select(null) }}>Hapus efek</Button>
      </div>
    </>}
    <p className="text-xs leading-relaxed text-muted">Pilih bunyi sesuai kejadian di layar. Tidak setiap pergantian adegan perlu efek.</p>
  </div>
}
