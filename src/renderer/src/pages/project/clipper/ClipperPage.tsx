import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Check, Download, FileVideo, Link2, Plus, RefreshCw, Scissors, Sparkles, Upload } from 'lucide-react'
import { captionWordsOf, getCaptionFont, timelineChunks } from '@shared/captions'
import {
  CLIPPER_COUNTS,
  CLIPPER_DEFAULT_COUNT,
  CLIPPER_HARD_MIN_SEC,
  CLIPPER_UNTITLED,
  CLIPPER_LOUDNESS,
  activeTrack,
  activeTranslation,
  clipArea,
  clipperSettings,
  CLIPPER_SOUNDS,
  followPanel,
  momentLayout,
  momentRenderKey,
  momentWords,
  trackAt,
  trackKey,
  withLayoutKind,
  voiceFocusAsset,
  type ClipperLayout,
  type ClipperMoment,
  type ClipperSettings,
  type ClipperTranscript,
  type ClipperUpload,
  type YtdlpStatus
} from '@shared/clipper'
import { isClipperFileKey, clipperSoundGroup } from '@shared/clipperSoundLibrary'
import { LANGUAGES } from '@shared/models'
import { momentCategoryLabel, momentSearchOptions } from '@shared/clipperSearch'
import type { MusicMood } from '@shared/musicMoods'
import type { Asset, Job, WhisperStatus } from '@shared/types'
import { Select } from '../../../components/Select'
import { Button, Progress, Segmented, Switch, confirmDialog, cx, inputCls } from '../../../components/ui'
import { errorText, mmss } from '../../../lib/format'
import { useElapsed } from '../../../lib/progress'
import { useApp } from '../../../store/app'
import { isRunning, useProject } from '../../../store/project'
import { ProjectHeader } from '../ProjectHeader'
import { ClipTab, JobProgress, LayoutTab, PublishTab, Section, TextTab, seconds } from './ClipperPanels'
import { ClipperPreview, useClipPlayback } from './ClipperPreview'
import { SoundTab, ZoomSection } from './ClipperSound'
import { ClipperTimeline } from './ClipperTimeline'
import { ClipperVoiceFocus } from './ClipperVoiceFocus'
import { ClipperMomentKinds } from './ClipperMomentKinds'
import { ensureClipperFonts, layersFor, loadBanner } from './draw'
import { useClipSound } from './sound'

/** The newest Clipper job of one of these kinds (and of this moment, when given). */
function newestJob(jobs: Record<string, Job>, providers: string[], momentId?: string): Job | null {
  let best: Job | null = null
  for (const j of Object.values(jobs)) {
    if (j.kind !== 'clipper' || !providers.includes(j.provider) || (momentId && j.shotId !== momentId)) continue
    if (!best || j.createdAt > best.createdAt) best = j
  }
  return best
}

/** The rendered file of a moment: the newest export asset that names it. */
function clipOf(assets: Record<string, Asset>, momentId: string): Asset | null {
  let best: Asset | null = null
  for (const a of Object.values(assets)) {
    if (a.kind !== 'export' || a.meta.clipperMoment !== momentId) continue
    if (!best || a.createdAt > best.createdAt) best = a
  }
  return best
}

const current = (): ClipperSettings => clipperSettings(useProject.getState().project!.editor)!

/** Writes Clipper settings from the store's latest state, so a change made after an await never undoes a newer one. */
function setClipper(patch: Partial<ClipperSettings> | ((s: ClipperSettings) => Partial<ClipperSettings>)): void {
  const s = current()
  useProject.getState().updateEditor({ clipper: { ...s, ...(typeof patch === 'function' ? patch(s) : patch) } })
}

const mb = (n: number): string => `${Math.round(n / 1_000_000).toLocaleString('id-ID')} MB`

/** The local speech model's state where it matters, with its download one click away. */
function WhisperNotice() {
  const [status, setStatus] = useState<WhisperStatus | null>(null)
  useEffect(() => {
    void window.api.whisper.status().then(setStatus)
    return window.api.on.whisper(setStatus)
  }, [])
  if (!status || status.state === 'ready') return null
  const busy = status.state === 'downloading' || status.state === 'verifying'
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-sun bg-sun-soft px-3.5 py-3 text-[13px] text-sun-ink">
      <p>
        <strong>Model Whisper belum ada.</strong> Model ini mengenali ucapan di komputermu sendiri (gratis, tanpa internet setelah diunduh). Ukurannya {mb(status.total)}, diunduh sekali saja.
      </p>
      {busy ? (
        <>
          <Progress value={status.total ? status.received / status.total : 0} />
          <span className="flex items-center gap-2">
            {status.state === 'verifying' ? 'Memeriksa file…' : `${mb(status.received)} dari ${mb(status.total)}`}
            <button type="button" className="font-semibold underline" onClick={() => void window.api.whisper.cancel()}>Batal</button>
          </span>
        </>
      ) : (
        <Button size="sm" className="self-start" icon={<Download className="size-4" />} onClick={() => void window.api.whisper.download()}>
          Unduh model Whisper
        </Button>
      )}
      {status.error && <p className="text-bad-ink">{status.error}</p>}
    </div>
  )
}

// ---------- step 1: the source video ----------

function SourceStage({ settings, job }: { settings: ClipperSettings; job: Job | null }) {
  const { project, updateProject, upsertJob, flush } = useProject()
  const { toast } = useApp()
  const [url, setUrl] = useState(settings.url ?? '')
  const [height, setHeight] = useState<720 | 1080>(1080)
  const [siteCaptions, setSiteCaptions] = useState(true)
  const [ytdlp, setYtdlp] = useState<YtdlpStatus | null>(null)
  const [installing, setInstalling] = useState(false)
  const [starting, setStarting] = useState(false)
  const installClock = useElapsed(installing)
  useEffect(() => {
    void window.api.clipper.ytdlpStatus().then(setYtdlp)
  }, [])
  if (!project) return null
  const running = isRunning(job)

  const install = async (): Promise<void> => {
    setInstalling(true)
    try {
      setYtdlp(await window.api.clipper.installYtdlp())
      toast('success', 'yt-dlp terpasang. Sekarang link video bisa diunduh.')
    } catch (e) {
      toast('error', errorText(e))
      setYtdlp(await window.api.clipper.ytdlpStatus())
    } finally {
      setInstalling(false)
    }
  }
  const start = async (run: () => Promise<Job | null>): Promise<void> => {
    setStarting(true)
    try {
      await flush()
      const started = await run()
      if (started) upsertJob(started)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setStarting(false)
    }
  }
  const download = (): Promise<void> =>
    start(async () => {
      setClipper({ url: url.trim() })
      await flush()
      return window.api.clipper.importUrl(project.id, url.trim(), { height, siteCaptions })
    })

  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[760px] flex-col gap-5 px-8 py-10">
        <div>
          <h1 className="font-display text-[32px] font-bold leading-tight tracking-[-0.015em]">Video mana yang mau dipotong?</h1>
          <p className="mt-2 text-[15px] text-ink-2">
            Masukkan video panjang (stream, podcast, tutorial). Ucapannya ditranskripsi dengan waktu tiap kata, lalu AI memilih momen terbaik untuk dijadikan klip vertikal.
          </p>
        </div>

        {running && job ? (
          <div className="flex flex-col gap-3 rounded-2xl border-[1.5px] border-ink bg-surface p-5 shadow-ink">
            <JobProgress job={job} fallback="Menyiapkan video" />
            <p className="text-[13px] text-ink-2">Video panjang butuh waktu: unduhan mengikuti kecepatan internet, dan transkripsi Whisper kira-kira seperempat sampai separuh durasi videonya. Halaman ini boleh ditinggal; prosesnya tetap jalan.</p>
          </div>
        ) : (
          <>
            {job?.status === 'failed' && (
              <p className="flex items-start gap-2.5 rounded-2xl border border-bad-ink/30 bg-bad-soft px-4 py-3 text-sm text-bad-ink">
                <AlertTriangle className="mt-0.5 size-[18px] shrink-0" />
                <span>{job.error}</span>
              </p>
            )}
            <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-5">
              <span className="text-sm font-semibold">Bahasa yang diucapkan di video</span>
              <Select label="Bahasa video" value={project.language} onChange={(language) => updateProject({ language })} options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))} className="max-w-[280px]" />
              <span className="text-[13px] text-muted">Dipakai untuk mengenali ucapan. Subtitle bisa diterjemahkan ke bahasa lain nanti.</span>
            </div>

            <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
              <div className="flex items-center gap-2 text-sm font-semibold"><Link2 className="size-[18px] text-accent" />Dari link</div>
              <div className="flex gap-2">
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && ytdlp?.state === 'ready' && url.trim() && void download()}
                  placeholder="https://www.youtube.com/watch?v=…"
                  aria-label="Link video"
                  spellCheck={false}
                  className={cx(inputCls, 'h-11 min-w-0 flex-1 text-sm')}
                />
                <div className="w-[124px] shrink-0">
                  <Select label="Kualitas unduhan" value={height} onChange={setHeight} options={[{ value: 1080, label: '1080p', note: 'Paling tajam setelah dipotong vertikal' }, { value: 720, label: '720p', note: 'File lebih kecil, unduhan lebih cepat' }]} menuWidth={280} />
                </div>
              </div>
              <label className="flex items-center gap-2.5 text-[13px]">
                <Switch on={siteCaptions} onChange={setSiteCaptions} label="Pakai subtitle otomatis dari situsnya" />
                <span>Pakai subtitle otomatis dari situsnya kalau ada <span className="text-muted">(selesai dalam hitungan detik; kalau tidak ada, Whisper yang mengenali ucapannya)</span></span>
              </label>
              {ytdlp?.state === 'ready' ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="primary" loading={starting} disabled={!url.trim()} icon={<Download className="size-[18px]" />} onClick={() => void download()}>
                    Unduh dan transkripsi
                  </Button>
                  <span className="text-[13px] text-muted">
                    yt-dlp {ytdlp.version ?? ''} terpasang ·{' '}
                    <button type="button" className="font-semibold text-accent-dark hover:underline" disabled={installing} onClick={() => void install()}>
                      {installing ? `Memperbarui… ${installClock ?? ''}` : 'Perbarui'}
                    </button>
                  </span>
                </div>
              ) : (
                <div className="flex flex-col gap-2 rounded-xl bg-sand px-3.5 py-3 text-[13px] text-ink-2">
                  <p>
                    Mengunduh dari link butuh <strong className="text-ink">yt-dlp</strong>, alat gratis dan open source (sekitar 18 MB). Aplikasi mengambilnya dari halaman rilis resminya di GitHub dan memeriksa checksum-nya sebelum dipakai.
                  </p>
                  <Button size="sm" className="self-start" loading={installing} icon={<Download className="size-4" />} onClick={() => void install()}>
                    {installing ? `Mengunduh yt-dlp… ${installClock ?? ''}` : 'Pasang yt-dlp'}
                  </Button>
                  {ytdlp?.error && <p className="text-bad-ink">{ytdlp.error}</p>}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
              <div className="flex items-center gap-2 text-sm font-semibold"><FileVideo className="size-[18px] text-accent" />Dari komputer</div>
              <p className="text-[13px] text-ink-2">Pilih file video yang sudah ada (MP4, MKV dari OBS, MOV, WebM), sampai 4 jam. Format yang tidak bisa diputar langsung diubah ke MP4 sekali.</p>
              <Button className="self-start" loading={starting} icon={<FileVideo className="size-[18px]" />} onClick={() => void start(() => window.api.clipper.pickSource(project.id))}>
                Pilih file video
              </Button>
            </div>
            <WhisperNotice />
            <p className="text-[13px] text-muted">Pakai video milikmu sendiri, atau video yang kamu punya izin untuk memotong dan mengunggahnya ulang.</p>
          </>
        )}
      </div>
    </div>
  )
}

// ---------- step 2: moments, screens, texts, publishing ----------

type Tab = 'clip' | 'layout' | 'text' | 'sound' | 'publish'
const TABS: { id: Tab; label: string }[] = [{ id: 'clip', label: 'Klip' }, { id: 'layout', label: 'Layar' }, { id: 'text', label: 'Teks' }, { id: 'sound', label: 'Suara' }, { id: 'publish', label: 'Terbitkan' }]
/** Long enough for the longest clip; the render and the preview loop the song if a clip ever runs past it. */
const MUSIC_SECONDS = 75

function Workspace({ source, settings, importJob }: { source: Asset; settings: ClipperSettings; importJob: Job | null }) {
  const { project, assets, jobs, upsertJob, flush, addAsset } = useProject()
  const { toast } = useApp()
  const video = useRef<HTMLVideoElement>(null)
  const [selectedId, setSelectedId] = useState<string | null>(settings.moments[0]?.id ?? null)
  const [tab, setTab] = useState<Tab>(settings.moments.length ? 'clip' : 'layout')
  const [transcript, setTranscript] = useState<ClipperTranscript | null>(null)
  const [count, setCount] = useState(CLIPPER_DEFAULT_COUNT)
  const [busy, setBusy] = useState<'find' | 'translate' | 'layout' | 'render' | 'track' | 'sounds' | 'zooms' | 'music' | null>(null)
  // The project's sound effect files by kind (asset ids), the loudness of the cut on screen, and the music mood on offer.
  const [soundBank, setSoundBank] = useState<Record<string, string>>({})
  const [loudness, setLoudness] = useState<number | null>(null)
  const [mood, setMood] = useState<MusicMood>('penasaran')
  const [progress, setProgress] = useState<string | null>(null)
  const [banner, setBanner] = useState<HTMLImageElement | null>(null)
  const [fonts, setFonts] = useState(0)
  const findClock = useElapsed(busy === 'find')

  const moment = settings.moments.find((m) => m.id === selectedId) ?? null
  const durationMs = source.durationMs ?? 0
  const src = { w: source.width ?? 1920, h: source.height ?? 1080 }
  const play = useClipPlayback(video, moment ? moment.startMs : 0, moment ? moment.endMs : durationMs)
  const transcribedWords = (source.meta.transcript as { words?: number } | undefined)?.words ?? 0

  useEffect(() => {
    void window.api.clipper.transcript(source.projectId).then(setTranscript, () => setTranscript(null))
  }, [source.projectId, source.id, transcribedWords])
  useEffect(() => window.api.on.progress((p) => p.projectId === source.projectId && p.task === 'clipper' && setProgress(p.message ?? null)), [source.projectId])
  useEffect(() => {
    let alive = true
    void loadBanner(settings.banner?.assetId).then((img) => alive && setBanner(img))
    return () => {
      alive = false
    }
  }, [settings.banner?.assetId])
  const captionFamily = getCaptionFont(project?.editor.captionFont).family
  useEffect(() => {
    void Promise.all([ensureClipperFonts(), document.fonts.load(`400 40px '${captionFamily}'`).catch(() => undefined)]).then(() => setFonts((n) => n + 1))
  }, [captionFamily])
  // The video's name becomes the project's, once, while the project still has its placeholder title.
  useEffect(() => {
    const title = typeof source.meta.title === 'string' ? source.meta.title.trim() : ''
    const p = useProject.getState().project
    if (title && p?.title === CLIPPER_UNTITLED) useProject.getState().updateProject({ title: title.slice(0, 120) })
  }, [source.id, source.meta.title])
  // The page re-renders every frame while playing; the key listener is bound once and reads the latest toggle.
  const toggle = useRef(play.toggle)
  toggle.current = play.toggle
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null
      if (e.key !== ' ' || (el && /^(INPUT|TEXTAREA|BUTTON|SELECT)$/.test(el.tagName)) || el?.isContentEditable) return
      e.preventDefault()
      toggle.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const words = useMemo(() => (transcript && moment ? momentWords(transcript.words, moment) : []), [transcript, moment?.startMs, moment?.endMs])
  const maxWords = project ? captionWordsOf(project.editor) : 3
  const chunks = useMemo(() => timelineChunks([{ start: 0, words, key: moment?.id ?? '' }], maxWords), [words, maxWords, moment?.id])
  // A screen that follows a face needs a camera path for the clip on screen. It is tracked by itself a moment after
  // the switch is turned on or the cut or screens change, once per state: a failure is not retried in a loop.
  const area = clipArea(settings, moment)
  const wanted = moment && followPanel(momentLayout(settings, moment)) !== null ? trackKey(source.id, moment, momentLayout(settings, moment), area.size) : ''
  const tracked = !!moment && !!activeTrack(settings, moment, source.id)
  const autoTrack = useRef<(momentId: string) => void>(() => undefined)
  const autoTried = useRef('')
  const momentId = moment?.id
  useEffect(() => {
    if (!wanted || tracked || busy !== null || !momentId || autoTried.current === wanted) return
    const timer = setTimeout(() => {
      autoTried.current = wanted
      autoTrack.current(momentId)
    }, 700)
    return () => clearTimeout(timer)
  }, [wanted, tracked, busy, momentId])
  // Sound effect files are made the first time they are needed: on the Sound tab, or when a clip already has effects.
  const usesSounds = tab === 'sound' || settings.moments.some((m) => m.sounds?.length)
  useEffect(() => {
    if (usesSounds) void window.api.clipper.sounds(source.projectId).then(setSoundBank, () => undefined)
  }, [usesSounds, source.projectId])
  const music = project?.editor.musicAssetId ? assets[project.editor.musicAssetId] : undefined
  const focused = moment?.voiceFocus?.enabled ? voiceFocusAsset(Object.values(assets), source.localPath, moment) : null
  // The render levels the speech, so the preview needs the cut's loudness to play music and effects in that balance.
  const mixes = !!music || !!moment?.sounds?.length
  const cutStart = moment?.startMs ?? 0
  const cutEnd = moment?.endMs ?? 0
  useEffect(() => {
    setLoudness(null)
    if (!mixes || cutEnd <= cutStart) return
    let alive = true
    const timer = setTimeout(() => void window.api.clipper.loudness(source.projectId, cutStart, cutEnd).then((v) => alive && setLoudness(v), () => undefined), 500)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [mixes, cutStart, cutEnd, source.projectId, source.id])
  const soundUrls = useMemo(() => Object.fromEntries(Object.entries(soundBank).flatMap(([kind, id]) => (assets[id] ? [[kind, assets[id].url]] : []))), [soundBank, assets])
  useClipSound(video, {
    startSec: cutStart / 1000,
    lengthSec: ((moment ? cutEnd - cutStart : durationMs) || 1) / 1000,
    moment,
    musicUrl: moment && music ? music.url : null,
    musicDb: project?.editor.musicVolumeDb ?? -20,
    sfxDb: settings.sfxDb,
    soundUrls,
    loudness: focused ? CLIPPER_LOUDNESS : loudness,
    voiceUrl: focused?.url ?? null,
    onVoiceError: () => toast('error', 'Hasil Fokus suara tidak bisa diputar. Proses ulang klip ini atau pilih Asli.')
  })
  if (!project) return null
  const layout = moment ? momentLayout(settings, moment) : settings.layout
  const translation = moment ? activeTranslation(settings, moment) : null
  // The camera path of the screen that follows a face, when it was tracked for this very cut and these screens.
  const track = moment ? activeTrack(settings, moment, source.id) : null
  const follow = followPanel(layout)
  const followAt = track && follow !== null ? { panel: follow, ...trackAt(track, play.t) } : null
  const lengthSec = ((moment ? moment.endMs - moment.startMs : durationMs) || 1) / 1000

  const setMoment = (id: string, patch: Partial<ClipperMoment>): void => setClipper((s) => ({ moments: s.moments.map((m) => (m.id === id ? { ...m, ...patch } : m)) }))
  const setLayout = (next: ClipperLayout): void => (moment?.layout ? setMoment(moment.id, { layout: next }) : setClipper({ layout: next }))
  const guard = async (kind: NonNullable<typeof busy>, run: () => Promise<void>): Promise<void> => {
    setBusy(kind)
    setProgress(null)
    try {
      await run()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(null)
    }
  }

  const translate = (ids: string[]): Promise<void> =>
    guard('translate', async () => {
      await flush()
      const out = await window.api.clipper.translate(project.id, ids)
      setClipper((s) => ({ moments: s.moments.map((m) => (out[m.id] ? { ...m, translation: out[m.id] } : m)) }))
    })
  const find = async (): Promise<void> => {
    if (settings.moments.length) {
      const ok = await confirmDialog({ title: 'Ganti daftar momen?', body: 'Momen yang sekarang diganti dengan pilihan baru dari AI. Klip yang sudah dirender tetap ada di folder ekspor.', confirm: 'Cari momen baru' })
      if (!ok) return
    }
    let newMoments: ClipperMoment[] = []
    const search = momentSearchOptions(settings.momentSearch)
    await guard('find', async () => {
      await flush()
      const result = await window.api.clipper.findMoments(project.id, count, search)
      if (useProject.getState().project?.id !== project.id) return
      const found = result.moments
      newMoments = found
      setClipper({ moments: found, momentSearchReport: { requested: count, found: found.length, summary: result.summary, ...search, sourceId: source.id } })
      setSelectedId(found[0]?.id ?? null)
      setTab('clip')
      toast(found.length ? 'success' : 'info', result.summary)
    })
    if (newMoments.length && useProject.getState().project?.id === project.id && current().subtitles.translateTo) await translate(newMoments.map((m) => m.id))
  }
  const addMoment = (): void => {
    const at = Math.round(Math.max(0, Math.min(durationMs - CLIPPER_HARD_MIN_SEC * 1000, (video.current?.currentTime ?? 0) * 1000)))
    const added: ClipperMoment = { id: crypto.randomUUID(), startMs: at, endMs: Math.min(durationMs, at + 30_000), title: '', hook: '', description: '', reason: '', score: 0 }
    if (added.endMs - added.startMs < CLIPPER_HARD_MIN_SEC * 1000) return toast('error', 'Video terlalu pendek untuk momen baru di posisi ini.')
    setClipper((s) => ({ moments: [...s.moments, added] }))
    setSelectedId(added.id)
    setTab('clip')
  }
  const removeMoment = async (m: ClipperMoment): Promise<void> => {
    const ok = await confirmDialog({ title: 'Hapus momen ini?', body: 'Momen hilang dari daftar. Klip yang sudah dirender tetap ada di folder ekspor.', confirm: 'Hapus momen', danger: true })
    if (!ok) return
    const rest = settings.moments.filter((x) => x.id !== m.id)
    setClipper({ moments: rest })
    setSelectedId(rest[0]?.id ?? null)
  }
  const autoLayout = (): Promise<void> =>
    guard('layout', async () => {
      const from = moment ? moment.startMs : 0
      const span = moment ? moment.endMs - moment.startMs : durationMs
      const found = await window.api.clipper.suggestLayout(project.id, [0.15, 0.5, 0.85].map((f) => from + span * f))
      // A clip already shaped as picture plus small screen stays that way: the facecam goes in the box.
      const boxed = layout.kind === 'pip' && found.kind === 'split'
      // A fitted picture the user already placed keeps its background, place and size.
      setLayout(boxed ? { ...withLayoutKind(found, 'pip'), ...(layout.pip ? { pip: layout.pip } : {}) } : found.kind === 'fit' && layout.fit ? { ...found, fit: layout.fit } : found)
      toast('success', boxed ? 'AI menemukan facecam: facecam masuk kotak kecil, isi layarnya jadi gambar utama. Geser kalau belum pas.' : found.kind === 'split' ? 'AI menemukan facecam: klip dibuat dua layar. Geser kotaknya kalau belum pas.' : found.kind === 'fit' ? 'AI tidak melihat orang di video ini, jadi gambarnya ditampilkan utuh.' : 'AI menaruh layar di pembicaranya. Geser kalau belum pas.')
    })
  const suggestSounds = (ids: string[]): Promise<void> =>
    guard('sounds', async () => {
      await flush()
      const out = await window.api.clipper.suggestSounds(project.id, ids)
      setSoundBank(await window.api.clipper.sounds(project.id))
      setClipper((s) => ({ moments: s.moments.map((m) => (out[m.id] ? { ...m, sounds: out[m.id].sounds, musicStart: out[m.id].musicStart } : m)) }))
      const first = out[moment?.id ?? ''] ?? Object.values(out)[0]
      if (first) setMood(first.mood)
      const total = Object.values(out).reduce((n, o) => n + o.sounds.length, 0)
      toast('success', total ? `${total} efek suara dipasang${Object.keys(out).length > 1 ? ` di ${Object.keys(out).length} klip` : ''}. Putar klipnya untuk mendengar, lalu geser atau hapus yang kurang pas.` : 'AI menilai klip ini lebih enak tanpa efek suara.')
    })
  const suggestZooms = (ids: string[]): Promise<void> =>
    guard('zooms', async () => {
      await flush()
      const out = await window.api.clipper.suggestZooms(project.id, ids)
      setClipper((s) => ({ moments: s.moments.map((m) => (out[m.id] ? { ...m, zooms: out[m.id] } : m)) }))
      const total = Object.values(out).reduce((n, z) => n + z.length, 0)
      toast('success', total ? `${total} zoom dipasang. Putar klipnya untuk melihat, lalu atur panjangnya.` : 'AI tidak menemukan momen yang perlu di-zoom di klip ini.')
    })
  const applyMusic = (asset: Asset): void => {
    addAsset(asset)
    useProject.getState().updateEditor({ musicAssetId: asset.id })
  }
  const pickMusic = async (): Promise<void> => {
    try {
      const picked = await window.api.assets.pickMusic(project.id)
      if (picked) applyMusic(picked)
    } catch (e) {
      toast('error', errorText(e))
    }
  }
  const synthMusic = (wanted: MusicMood): Promise<void> =>
    guard('music', async () => {
      applyMusic(await window.api.assets.synthMusic(project.id, wanted, MUSIC_SECONDS))
      toast('success', 'Musik siap dan dipakai semua klip. Tekan lagi untuk versi lain dengan suasana yang sama.')
    })
  const pickBanner = async (): Promise<void> => {
    try {
      const picked = await window.api.assets.pickImage(project.id)
      if (!picked) return
      addAsset(picked)
      const s = current()
      // A first banner goes where each clip's screens want it; replacing the picture keeps its place and width.
      setClipper({ banner: s.banner ? { ...s.banner, assetId: picked.id } : { assetId: picked.id, y: null, width: 1 } })
    } catch (e) {
      toast('error', errorText(e))
    }
  }
  /** Tracks the face for the moments whose following screen has no current camera path, and stores the paths. */
  const ensureTracks = async (ids: string[], again = false): Promise<void> => {
    await flush()
    const before = current()
    const need = before.moments.filter((m) => ids.includes(m.id) && followPanel(momentLayout(before, m)) !== null && (again || !activeTrack(before, m, source.id)))
    if (!need.length) return
    const out = await window.api.clipper.track(project.id, need.map((m) => m.id))
    setClipper((s) => ({ moments: s.moments.map((m) => (out[m.id] ? { ...m, track: out[m.id] } : m)) }))
  }
  const trackNow = (ids: string[], again = false): Promise<void> => guard('track', () => ensureTracks(ids, again))
  autoTrack.current = (id) => void trackNow([id])
  const setFollow = (panel: 0 | 1 | null): void => {
    const { follow: _old, ...rest } = layout
    setLayout(panel === null ? rest : { ...rest, follow: panel })
  }
  const render = (ids: string[]): Promise<void> =>
    guard('render', async () => {
      // A clip whose screen follows a face is rendered along its camera path, so the path comes first.
      await ensureTracks(ids)
      await flush()
      const s = current()
      for (const id of ids) {
        const m = s.moments.find((x) => x.id === id)
        if (m) upsertJob(await window.api.clipper.render(project.id, id, await layersFor(s, m)))
      }
    })

  const stateOf = (m: ClipperMoment): { clip: Asset | null; upToDate: boolean; renderJob: Job | null; uploadJob: Job | null } => {
    const clip = clipOf(assets, m.id)
    return { clip, upToDate: !!clip && clip.meta.renderKey === momentRenderKey(project.editor, settings, m, source.id), renderJob: newestJob(jobs, ['render'], m.id), uploadJob: newestJob(jobs, ['upload'], m.id) }
  }
  const selected = moment ? stateOf(moment) : null
  const pending = settings.moments.filter((m) => {
    const st = stateOf(m)
    return !st.upToDate && !isRunning(st.renderJob)
  })
  const rendering = settings.moments.filter((m) => isRunning(stateOf(m).renderJob)).length
  const importing = isRunning(importJob)

  return (
    <div className="grid h-full grid-cols-[292px_minmax(0,1fr)_352px]">
      {/* Always in the page: every screen of the preview and the source picture is drawn from this one element. */}
      <video ref={video} src={source.url} preload="auto" playsInline className="pointer-events-none absolute size-px opacity-0" />

      <aside className="flex min-h-0 flex-col border-r border-line bg-surface">
        <div className="flex flex-col gap-2.5 border-b border-line px-4 py-3.5">
          <div className="flex items-center gap-2">
            <Scissors className="size-[18px] text-accent" />
            <span className="flex-1 text-sm font-bold">Momen</span>
            <span className="text-xs text-muted">{mmss(durationMs)} sumber</span>
          </div>
          <ClipperMomentKinds value={settings.momentSearch} disabled={busy !== null || importing} onChange={(momentSearch) => setClipper({ momentSearch })} />
          {importing && importJob ? (
            <JobProgress job={importJob} fallback="Mentranskripsi" />
          ) : !transcribedWords && source.meta.hasAudio !== false ? (
            <>
              <p className="text-[13px] text-ink-2">Video ini belum ditranskripsi, jadi AI belum bisa memilih momen dan subtitle belum ada.</p>
              {importJob?.status === 'failed' && <p className="text-[13px] text-bad-ink">{importJob.error}</p>}
              <WhisperNotice />
              <Button size="sm" variant="accent" className="self-start" onClick={() => void window.api.clipper.transcribe(project.id).then(upsertJob, (e) => toast('error', errorText(e)))}>
                Transkripsi sekarang
              </Button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="accent" className="min-w-0 flex-1" loading={busy === 'find'} disabled={!transcribedWords || busy !== null} icon={<Sparkles className="size-4" />} onClick={() => void find()}>
                {busy === 'find' ? `${progress ?? 'Membaca transkrip'} · ${findClock ?? ''}` : settings.moments.length ? 'Cari lagi' : 'Cari momen (AI)'}
              </Button>
              {/* The dropdown fills its holder, so the holder sets the width. */}
              <div className="w-[76px] shrink-0">
                <Select label="Jumlah momen" size="sm" value={count} onChange={setCount} options={CLIPPER_COUNTS.map((n) => ({ value: n, label: `${n}` }))} disabled={busy !== null} />
              </div>
            </div>
          )}
          {settings.momentSearchReport?.sourceId === source.id && <p role="status" className="text-xs leading-relaxed text-ink-2" aria-label="Hasil pencarian momen">{settings.momentSearchReport.summary}</p>}
        </div>
        <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-2.5">
          {settings.moments.length === 0 && (
            <p className="px-2 py-3 text-[13px] leading-relaxed text-ink-2">
              Belum ada momen. Minta AI memilih {count} momen terbaik (15 sampai 60 detik), atau tambahkan sendiri di posisi video yang sedang tampil.
            </p>
          )}
          {settings.moments.map((m, i) => {
            const st = stateOf(m)
            const on = m.id === selectedId
            const uploaded = Array.isArray(st.clip?.meta.uploads) && (st.clip!.meta.uploads as ClipperUpload[]).some((u) => u.platforms.some((p) => p.ok))
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={on}
                onClick={() => setSelectedId(m.id)}
                className={cx('flex flex-col gap-1 rounded-xl border px-3 py-2.5 text-left', on ? 'border-ink bg-sun-soft' : 'border-line bg-surface hover:border-ink-2')}
              >
                <span className="flex items-center gap-2">
                  <span className="font-mono text-xs text-muted">{String(i + 1).padStart(2, '0')}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{m.title || m.hook || 'Momen tanpa judul'}</span>
                  {m.score > 0 && <span className="rounded-full bg-sand px-1.5 py-px font-mono text-[11px] text-ink-2" title="Perkiraan AI seberapa menjanjikan momen ini">{m.score}</span>}
                </span>
                <span className="flex flex-wrap gap-1">{m.categories?.length ? m.categories.map((category) => <span key={category} className="rounded-md bg-sand px-1.5 py-0.5 text-[10px] font-semibold text-ink-2">{momentCategoryLabel(category)}</span>) : <span className="text-[10px] text-muted">{m.reason ? 'Belum dikategorikan' : 'Manual'}</span>}</span>
                <span className="flex items-center gap-2 text-xs text-muted">
                  <span className="font-mono">{mmss(m.startMs)}–{mmss(m.endMs)}</span>
                  <span>{seconds(m.endMs - m.startMs)}</span>
                  <span className="flex-1" />
                  {isRunning(st.renderJob) ? (
                    <span className="font-semibold text-sun-ink">{st.renderJob?.status === 'queued' ? 'Antre render' : `Merender ${Math.round((st.renderJob?.progress ?? 0) * 100)}%`}</span>
                  ) : isRunning(st.uploadJob) ? (
                    <span className="font-semibold text-sun-ink">Mengunggah</span>
                  ) : uploaded ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-ok-ink"><Upload className="size-3" />Terunggah</span>
                  ) : st.clip ? (
                    <span className={cx('inline-flex items-center gap-1 font-semibold', st.upToDate ? 'text-ok-ink' : 'text-sun-ink')}>{st.upToDate ? <Check className="size-3" strokeWidth={3} /> : <RefreshCw className="size-3" />}{st.upToDate ? 'Jadi' : 'Berubah'}</span>
                  ) : null}
                </span>
              </button>
            )
          })}
        </div>
        <div className="flex flex-col gap-2 border-t border-line p-3">
          <Button size="sm" icon={<Plus className="size-4" />} onClick={addMoment}>Tambah momen di posisi ini</Button>
          <Button size="sm" variant="primary" disabled={!pending.length || busy !== null} loading={busy === 'render'} onClick={() => void render(pending.map((m) => m.id))}>
            {pending.length ? `Render ${pending.length} klip yang belum jadi` : rendering ? `Merender ${rendering} klip…` : settings.moments.length ? 'Semua klip sudah dirender' : 'Belum ada klip untuk dirender'}
          </Button>
        </div>
      </aside>

      <main className="flex min-h-0 min-w-0 flex-col bg-paper">
        <div className="min-h-0 flex-1 p-4">
          <ClipperPreview
            video={video} src={src} layout={layout} area={area} track={track} startSec={(moment?.startMs ?? 0) / 1000} settings={settings} moment={moment} chunks={chunks} translation={translation} t={play.t}
            editor={project.editor} edit={tab === 'layout'} editCaption={tab === 'text'} banner={banner} fonts={fonts} onLayout={setLayout}
            onHookPosition={(position) => setClipper((s) => ({ hook: { ...s.hook, ...position } }))}
          />
        </div>
        <ClipperTimeline
          lengthSec={lengthSec} t={play.t} playing={play.playing} chunks={chunks} moment={moment} music={music} canZoom={layout.kind !== 'fit'}
          soundNames={Object.fromEntries(Object.entries(soundBank).map(([key, id]) => [key, assets[id]?.prompt ?? key]))}
          soundSec={Object.fromEntries(Object.entries(soundBank).map(([kind, id]) => [kind, (assets[id]?.durationMs ?? 0) / 1000]))}
          onToggle={play.toggle} onSeek={play.seek} onMoment={(patch) => moment && setMoment(moment.id, patch)} onOpen={setTab}
        />
      </main>

      <aside className="flex min-h-0 flex-col border-l border-line bg-surface">
        <div className="border-b border-line px-3 py-2.5">
          <Segmented value={tab} onChange={setTab} options={TABS} size="sm" className="w-full [&>button]:flex-1" />
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
          {tab === 'layout' && (
            <LayoutTab
              video={video} src={src} layout={layout} frame={area.size} own={!!moment?.layout} canOwn={!!moment} settings={settings} bannerAsset={settings.banner ? assets[settings.banner.assetId] : undefined}
              busy={busy === 'layout'} onLayout={setLayout} onAuto={() => void autoLayout()} onSettings={setClipper} onPickBanner={() => void pickBanner()}
              track={track} followAt={followAt} tracking={busy === 'track'} progress={progress} onFollow={setFollow} onTrack={() => moment && void trackNow([moment.id], true)}
              onOwn={(own) => moment && setClipper((s) => ({ moments: s.moments.map((m) => (m.id === moment.id ? (own ? { ...m, layout: s.layout } : (({ layout: _own, ...rest }) => rest)(m)) : m)) }))}
              zoom={
                <ZoomSection
                  layout={layout} settings={settings} moment={moment} t={play.t} lengthSec={lengthSec} busy={busy === 'zooms'} progress={progress}
                  onMoment={(patch) => moment && setMoment(moment.id, patch)} onSettings={setClipper} onSuggest={() => moment && void suggestZooms([moment.id])} onSeek={play.seek}
                />
              }
            />
          )}
          <ClipperVoiceFocus visible={tab === 'sound'} source={source} moment={moment} onMoment={setMoment} onListen={() => {
            if (play.t >= lengthSec - 0.05) play.seek(0)
            void video.current?.play().catch(() => undefined)
          }} />
          {tab === 'sound' && (
            <SoundTab
              projectId={project.id} onChooseSound={async (cueId, key) => {
                const momentId = moment?.id
                if (!momentId) return
                const asset = isClipperFileKey(key) ? await window.api.clipperSoundLibrary.use(project.id, key) : null
                const kind = asset ? clipperSoundGroup(asset.meta.clipperSoundGroup).kind : CLIPPER_SOUNDS.find((s) => s.id === key)?.id
                if (!kind) return
                if (asset) { addAsset(asset); setSoundBank((bank) => ({ ...bank, [key]: asset.id })) }
                setClipper((s) => ({ moments: s.moments.map((m) => m.id === momentId ? { ...m, sounds: m.sounds?.map((c) => c.id === cueId ? { ...c, kind, fileKey: asset ? key : undefined, why: '' } : c) } : m) }))
              }} onSoundAsset={(asset) => { addAsset(asset); setSoundBank((bank) => ({ ...bank, [String(asset.meta.clipperSound)]: asset.id })) }}
              settings={settings} moment={moment} moments={settings.moments} t={play.t} lengthSec={lengthSec}
              soundAssets={Object.fromEntries(Object.entries(soundBank).map(([kind, id]) => [kind, assets[id]]))}
              music={music} musicDb={project.editor.musicVolumeDb} mood={mood} busy={busy === 'sounds' || busy === 'music' ? busy : null} progress={progress}
              onMoment={(patch) => moment && setMoment(moment.id, patch)} onSettings={setClipper} onSuggest={(ids) => void suggestSounds(ids)}
              onPickMusic={() => void pickMusic()} onSynthMusic={(m) => void synthMusic(m)} onRemoveMusic={() => useProject.getState().updateEditor({ musicAssetId: null })}
              onMusicDb={(musicVolumeDb) => useProject.getState().updateEditor({ musicVolumeDb })} onMood={setMood} onSeek={play.seek}
            />
          )}
          {tab === 'text' && <TextTab settings={settings} layout={layout} moment={moment} moments={settings.moments} busy={busy === 'translate'} progress={progress} onSettings={setClipper} onTranslate={(ids) => void translate(ids)} />}
          {(tab === 'clip' || tab === 'publish') && !moment && (
            <Section title="Belum ada momen yang dipilih">
              <p className="text-[13px] leading-relaxed text-ink-2">Pilih momen di daftar kiri, minta AI mencarinya, atau tambahkan sendiri. Tata letak dan teks sudah bisa diatur dari sekarang dan berlaku untuk semua klip.</p>
            </Section>
          )}
          {tab === 'clip' && moment && (
            <ClipTab
              moment={moment} words={words} durationMs={durationMs} onChange={(patch) => setMoment(moment.id, patch)} onRemove={() => void removeMoment(moment)}
              onPlayFrom={(sec) => {
                play.seek(sec)
                void video.current?.play().catch(() => undefined)
              }}
            />
          )}
          {tab === 'publish' && moment && selected && (
            <PublishTab key={moment.id} moment={moment} clip={selected.clip} upToDate={selected.upToDate} renderJob={selected.renderJob} uploadJob={selected.uploadJob} onChange={(patch) => setMoment(moment.id, patch)} onRender={() => void render([moment.id])} />
          )}
        </div>
      </aside>
    </div>
  )
}

/** A Clipper project's page: bring the source in, then cut, dress and publish its moments. */
export function ClipperPage() {
  const project = useProject((s) => s.project)
  const assets = useProject((s) => s.assets)
  const jobs = useProject((s) => s.jobs)
  const source = useMemo(() => {
    let best: Asset | null = null
    for (const a of Object.values(assets)) if (a.kind === 'video' && a.meta.clipperSource === true && (!best || a.createdAt > best.createdAt)) best = a
    return best
  }, [assets])
  const settings = project ? clipperSettings(project.editor) : null
  if (!project || !settings) return null
  const importJob = newestJob(jobs, ['import', 'transcribe'])
  return (
    <div className="flex h-full flex-col">
      <ProjectHeader doneSteps={[]} steps={false} />
      <div className="relative min-h-0 flex-1">
        {source ? <Workspace key={source.id} source={source} settings={settings} importJob={importJob} /> : <SourceStage settings={settings} job={importJob} />}
      </div>
    </div>
  )
}
