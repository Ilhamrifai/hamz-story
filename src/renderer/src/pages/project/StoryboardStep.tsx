import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Columns2,
  Copy,
  Film,
  Hash,
  Image as ImageIcon,
  Images,
  Layers,
  MapIcon,
  Milestone,
  Monitor,
  MoreHorizontal,
  MountainSnow,
  Move,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  Puzzle,
  RefreshCw,
  Ruler,
  ScanEye,
  Smartphone,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  Volume2,
  Wand2,
  Workflow
} from 'lucide-react'
import { gflowDuration, gflowModel } from '@shared/gflow'
import { storyboardReviewKey } from '@shared/storyboardReview'
import { allowsCodeAnimation } from '@shared/videoCreative'
import { StoryboardReviewDialog } from './ReviewTools'
import { VISUAL_LAYOUTS, textLabels, type VisualLayout } from '@shared/layouts'
import { effectiveResolution, fitDuration, getImageModel, getVideoModel } from '@shared/higgsfield'
import { CAMERA_PRESETS, MOTION_STRENGTHS, cropCss, isFocusPreset, shotCamera } from '@shared/motion'
import { usesShots, type ShotSpan } from '@shared/timeline'
import { needsVisual, pasteableVideoPrompt } from '@shared/script'
import { hasAnimationVisual } from '@shared/animation'
import { geminiVoiceName, geminiVoiceTone } from '@shared/models'
import type { Asset, Clip, ClipShot, MotionType, ShotEdit, StoryboardReview } from '@shared/types'
import { AutoTextarea } from '../../components/AutoTextarea'
import { CharacterAvatar } from '../../components/CharacterAvatar'
import { FocusPicker } from '../../components/FocusPicker'
import { ClipVisual } from '../../components/ClipVisual'
import { Badge, Button, Chip, IconButton, Menu, Progress, Segmented, confirmDialog, cx, inputCls } from '../../components/ui'
import { clipNumber, errorText, mmss, secLabel } from '../../lib/format'
import { useElapsed, useVisualsProgress, visualsLabel } from '../../lib/progress'
import { shotStyles } from '../../lib/shots'
import { useNarration } from '../../lib/useNarration'
import { useVideoProvider } from '../../lib/useVideoProvider'
import { useApp } from '../../store/app'
import { isRunning, jobFor, useProject } from '../../store/project'
import { CharacterModal } from './CharacterModal'
import { ClipShots, CopyVideoPrompt, flushShots, pictureSpans, plannedSpans, saveShots } from './ClipShots'
import { DownloadMenu } from './DownloadMenu'
import { CreativeVideoMenu } from './CreativeVideoMenu'
import { CartoonPanel } from './CartoonMaker'
import { OpenMotionPanel } from './OpenMotionMaker'
import { CookingPanel } from './CookingPanel'
import { GameplayPanel } from './GameplayPanel'
import { AnimationMaker } from './AnimationMaker'
import { MotionAdvisor } from './MotionAdvisor'
import { referenceTime } from '@shared/videoReference'
import { FlowKitMenu } from './FlowKit'
import { VideoClipPicker } from './VideoClipPicker'
import { MediaVersions } from './MediaVersions'

const LAYOUT_ICONS: Record<Exclude<VisualLayout, 'scene'>, ReactNode> = {
  comparison: <Columns2 className="size-4" />,
  map: <MapIcon className="size-4" />,
  diagram: <Workflow className="size-4" />,
  scale: <Ruler className="size-4" />,
  timeline: <Milestone className="size-4" />,
  bigNumber: <Hash className="size-4" />,
  cutaway: <Layers className="size-4" />,
  iceberg: <MountainSnow className="size-4" />,
  exploded: <Puzzle className="size-4" />,
  ranking: <Trophy className="size-4" />,
  evidenceBoard: <Pin className="size-4" />
}

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'bang-story'
  )
}

function useAudio(): { play: (url: string) => void; stop: () => void; playing: string | null } {
  const ref = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  useEffect(() => () => ref.current?.pause(), [])
  return {
    playing,
    play: (url) => {
      ref.current?.pause()
      const a = new Audio(url)
      a.onended = () => setPlaying(null)
      ref.current = a
      void a.play()
      setPlaying(url)
    },
    stop: () => {
      ref.current?.pause()
      setPlaying(null)
    }
  }
}

/** Loops the camera move over the clip image, so a picked move is visible right away without rendering. */
/** The clip's camera move on a loop, through each of its pictures as the editor and the export play them. */
function MotionPreview({ clip, pictures }: { clip: Clip; pictures: (ShotSpan & { asset: Asset | null })[] }) {
  const imgs = useRef<(HTMLImageElement | HTMLVideoElement | null)[]>([])
  const key = pictures.map((p) => `${p.assetId}@${p.start.toFixed(2)}`).join(',')
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const mounted = useRef(false)

  // Picking another move or strength starts the preview again, even after a pause.
  useEffect(() => {
    if (mounted.current) setPlaying(true)
    mounted.current = true
  }, [clip.cameraPreset, clip.motionStrength])

  useEffect(() => {
    const paint = (t: number): void =>
      shotStyles(pictures, t).forEach((look, i) => {
        const el = imgs.current[i]
        if (!el) return
        el.style.transform = playing ? look.transform : ''
        el.style.opacity = String(look.opacity)
        el.style.zIndex = String(look.zIndex)
        el.style.objectPosition = cropCss(pictures[i].cropPos)
        if (!(el instanceof HTMLVideoElement)) return
        // A picture's video plays while it is on screen, from its in-point.
        const p = pictures[i]
        const want = p.mediaInSec + Math.max(0, t - p.start)
        if (playing && look.opacity > 0) {
          if (el.paused) {
            el.currentTime = want
            void el.play().catch(() => {})
          } else if (Math.abs(el.currentTime - want) > 0.4 && want < (el.duration || Infinity)) el.currentTime = want
        } else {
          if (!el.paused) el.pause()
          if (!playing) el.currentTime = p.mediaInSec
        }
      })
    if (!playing) return paint(0)
    const dur = Math.max(1, clip.durationMs / 1000)
    const t0 = performance.now()
    let raf = 0
    const tick = (): void => {
      // One pass of the move, a short hold on its last frame, then again.
      paint(Math.min(((performance.now() - t0) / 1000) % (dur + 0.6), dur))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, clip.cameraPreset, clip.motionStrength, clip.durationMs, key])

  return (
    <>
      {/* The pictures swap z-index while they cross-fade; isolating them keeps that from covering the controls above. */}
      <div className="absolute inset-0 isolate">
        {pictures.map((p, i) =>
          !p.asset ? null : p.videoAssetId ? (
            <video
              key={`${i}-${p.assetId}`}
              ref={(el) => {
                imgs.current[i] = el
              }}
              src={p.asset.url}
              muted
              playsInline
              preload="auto"
              className="absolute inset-0 size-full object-cover"
            />
          ) : (
            <img
              key={`${i}-${p.assetId}`}
              ref={(el) => {
                imgs.current[i] = el
              }}
              src={p.asset.url}
              alt=""
              draggable={false}
              className="absolute inset-0 size-full object-cover will-change-transform"
            />
          )
        )}
      </div>
      <button
        type="button"
        aria-pressed={playing}
        onClick={() => setPlaying(!playing)}
        className="absolute right-2.5 top-2.5 inline-flex h-8 items-center gap-1.5 rounded-full bg-ink/80 px-3 text-xs font-medium text-paper hover:bg-ink"
      >
        {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
        {playing ? 'Jeda pratinjau' : 'Putar pratinjau'}
      </button>
    </>
  )
}

/** The two ways a picture can move: a camera move over its image, or a video. */
function MotionCards({ value, onChange }: { value: MotionType; onChange: (v: MotionType) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {(
        [
          { id: 'camera', title: 'Gerak kamera', sub: 'Gratis · dirender di komputer', icon: <Move className="size-[22px]" />, subCls: 'text-ok-ink' },
          { id: 'video', title: 'Video', sub: 'Video AI atau file sendiri', icon: <Film className="size-[22px]" />, subCls: 'text-ink-2' }
        ] as const
      ).map((o) => {
        const on = value === o.id
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.id)}
            className={cx(
              'flex items-center gap-2.5 rounded-xl px-3 py-2 text-left',
              on ? 'border-2 border-accent bg-accent-soft' : 'border border-line-2 bg-surface hover:border-ink-2'
            )}
          >
            {o.icon}
            <span className="flex flex-col">
              <span className="text-sm font-semibold">{o.title}</span>
              <span className={cx('text-xs', o.subCls)}>{o.sub}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * Motion of one of the clip's further pictures: its own camera move over the image (or the automatic one), or a
 * video generated from its image or imported for it.
 */
function ShotMotion({ clip, shot, n, span }: { clip: Clip; shot: ClipShot; n: number; span: ShotSpan | undefined }) {
  const { project, assets, jobs, flush } = useProject()
  const { toast } = useApp()
  const videoMaker = useVideoProvider()
  const videoJob = jobFor(jobs, 'video', { clipId: clip.id, shotId: shot.id })
  const pending = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const busy = submitting || isRunning(videoJob)
  const elapsed = useElapsed(busy, isRunning(videoJob) ? videoJob?.createdAt : undefined)
  const video = shot.videoAssetId ? (assets[shot.videoAssetId] ?? null) : null
  const showMs = span ? Math.round((span.end - span.start) * 1000) : 0
  const auto = CAMERA_PRESETS.find((p) => p.id === shotCamera(clip.cameraPreset, n - 1))?.label
  // The move this picture really makes, also when it follows the clip's move automatically.
  const preset = shot.cameraPreset ?? shotCamera(clip.cameraPreset, n - 1)
  const set = (patch: Partial<ShotEdit>, delay = 0): void =>
    void saveShots(
      clip.id,
      clip.shots.map((s) => (s.id === shot.id ? { ...s, ...patch } : s)),
      delay
    )
  const importVideo = async (): Promise<void> => {
    try {
      await flush()
      await flushShots(clip.id)
      await window.api.assets.importClip(clip.id, 'video', shot.id)
    } catch (e) {
      toast('error', errorText(e))
    }
  }
  const generateVideo = async (): Promise<void> => {
    if (pending.current || isRunning(videoJob)) return
    pending.current = true
    setSubmitting(true)
    try {
      await flush()
      if (useProject.getState().saveState === 'error') throw new Error('Perubahan belum tersimpan. Coba simpan lagi sebelum membuat video.')
      if (!(await flushShots(clip.id))) return
      await window.api.generate.clipVideo(clip.id, shot.id)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      pending.current = false
      setSubmitting(false)
    }
  }

  return (
    <>
      <MotionAdvisor key={`${clip.id}:${shot.id}`} clipId={clip.id} shotId={shot.id} />
      <MotionCards value={shot.motionType} onChange={(v) => set({ motionType: v })} />
      {shot.motionType === 'camera' && allowsCodeAnimation(project?.editor) && <AnimationMaker key={shot.id} clipId={clip.id} shotId={shot.id} />}
      {shot.motionType === 'camera' ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            <Chip on={shot.cameraPreset === null} className="h-8 px-3 text-[13px]" onClick={() => set({ cameraPreset: null })}>
              Otomatis{auto ? ` (${auto})` : ''}
            </Chip>
            {CAMERA_PRESETS.map((p) => (
              <Chip key={p.id} on={shot.cameraPreset === p.id} className="h-8 px-3 text-[13px]" onClick={() => set({ cameraPreset: p.id })}>
                {p.label}
              </Chip>
            ))}
          </div>
          <Segmented
            size="sm"
            value={shot.motionStrength ?? clip.motionStrength}
            onChange={(v) => set({ motionStrength: v })}
            options={MOTION_STRENGTHS.map((m) => ({ id: m.id, label: m.label }))}
            className="self-start"
          />
          {isFocusPreset(preset) && (
            <FocusPicker
              url={(shot.imageAssetId && assets[shot.imageAssetId]?.url) || null}
              aspect={project?.aspectRatio ?? '16:9'}
              preset={preset}
              focus={shot.cameraFocus}
              crop={shot.cropPos}
              strength={shot.motionStrength ?? clip.motionStrength}
              onChange={(f) => set({ cameraFocus: f }, 300)}
            />
          )}
          {!shot.imageAssetId && video && (
            <p className="rounded-lg bg-sun-soft px-2.5 py-1.5 text-xs text-sun-ink">Gambar {n} belum punya gambar, jadi videonya tetap yang diputar.</p>
          )}
        </>
      ) : (
        <div className="flex flex-col gap-2">
          {!video ? (
            <p className="rounded-lg bg-sun-soft px-2.5 py-1.5 text-xs text-sun-ink">
              Gambar {n} belum punya video. Buat video AI dari gambar ini atau impor video kamu. Sementara itu, gambarnya tampil diam.
            </p>
          ) : (
            video.durationMs != null &&
            showMs > 0 &&
            video.durationMs + 300 < showMs && (
              <p className="rounded-lg bg-sun-soft px-2.5 py-1.5 text-xs text-sun-ink">
                Video {secLabel(video.durationMs)}, gambar {n} tampil {secLabel(showMs)}. Sisa {secLabel(showMs - video.durationMs)} memakai frame
                terakhir yang diam. Impor video yang lebih panjang supaya pas.
              </p>
            )
          )}
          {showMs > 0 && (
            <div className="flex items-center gap-1.5 text-xs text-ink-2">
              <Film className="size-3.5 shrink-0" />
              Gambar {n} tampil {secLabel(showMs)}, jadi buat video minimal {Math.ceil(showMs / 1000)} detik.
            </div>
          )}
          {project && (
            <p className="text-xs text-ink-2">
              {videoMaker.provider === 'gflow'
                ? `Google Flow · ${gflowModel(videoMaker.gflowModel).label}`
                : `Higgsfield · ${getVideoModel(project.videoModel).name}`}
            </p>
          )}
          <CreativeVideoMenu key={shot.id} clipId={clip.id} shotId={shot.id} disabled={busy} />
          <AutoTextarea
            minRows={2}
            value={shot.videoPrompt}
            onChange={(e) => set({ videoPrompt: e.target.value }, 600)}
            placeholder="Arahan gerak, misalnya: Daeng menunjuk ke bangkai kapal, kamera mendekat pelan"
            aria-label={`Arahan gerak video gambar ${n}`}
            className={cx(inputCls, 'py-2 text-[13px] leading-relaxed')}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant={video ? 'secondary' : 'accent'} icon={<Clapperboard className="size-4" />}
              loading={busy} disabled={!shot.imageAssetId || busy} onClick={() => void generateVideo()}>
              {busy ? `Membuat video${elapsed ? ` · ${elapsed}` : ''}` : video ? 'Buat ulang video AI' : 'Buat video AI'}
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} icon={<Upload className="size-4" />} onClick={() => void importVideo()}>
              {video ? 'Ganti video' : 'Impor video'}
            </Button>
            <CopyVideoPrompt n={n} text={pasteableVideoPrompt(shot.prompt || clip.visualPrompt, shot.videoPrompt)} />
          </div>
          {!shot.imageAssetId && <p className="text-xs text-muted">Buat atau impor gambar {n} dulu.</p>}
          {isRunning(videoJob) && (
            <p role="status" className="text-xs text-sun-ink">{videoJob!.message ?? 'Memproses'} · {Math.round(videoJob!.progress * 100)}%</p>
          )}
          {!busy && videoJob?.status === 'failed' && <p role="alert" className="break-words text-xs text-bad-ink">{videoJob.error}</p>}
        </div>
      )}
    </>
  )
}

function ClipPanel({ clip, index, total }: { clip: Clip; index: number; total: number }) {
  const { project, clips, characters, assets, jobs, updateClip, updateProject, removeClip, moveClip, addClip, select, flush, load } = useProject()
  const { toast, go } = useApp()
  const audio = useAudio()
  const [editPrompt, setEditPrompt] = useState(false)
  const [creative, setCreative] = useState(false)
  const creativeElapsed = useElapsed(creative)
  /** The picture the Gerak section edits: 0 is the clip's own, 1 and 2 its further pictures. */
  const [picture, setPicture] = useState(0)
  const motionRef = useRef<HTMLDivElement>(null)
  useEffect(() => setPicture(0), [clip.id])
  if (!project) return null
  const pic = Math.min(picture, clip.shots.length)
  // With further pictures the clip's own video only fills picture 1's turn.
  const own = usesShots(clip) ? pictureSpans(clip, assets)[0] : undefined
  const ownMs = own ? Math.round((own.end - own.start) * 1000) : clip.durationMs
  const selectPicture = (k: number): void => {
    setPicture(k)
    // After the section re-renders for that picture.
    requestAnimationFrame(() => motionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  const image = clip.imageAssetId ? assets[clip.imageAssetId] : null
  const reference = Object.values(assets).filter((a) => a.clipId === clip.id && a.meta.referenceOpening === true).sort((a, b) => b.createdAt - a.createdAt)[0]
  const video = clip.videoAssetId ? assets[clip.videoAssetId] : null
  const voice = clip.audioAssetId ? assets[clip.audioAssetId] : null
  const imageJob = jobFor(jobs, 'image', { clipId: clip.id })
  const narration = useNarration()
  const videoMaker = useVideoProvider()
  const videoJob = jobFor(jobs, 'video', { clipId: clip.id })
  // Pictures in the other frame format (9:16 for Shorts in a 16:9 video, or the reverse) are kept apart: they are
  // for downloading or for a copy of the project in that format, not for this video.
  const other = project.aspectRatio === '16:9' ? '9:16' : '16:9'
  // Further pictures of the clip have their own slots (ClipShots), not versions of its own picture.
  const clipImages = Object.values(assets).filter((a) => a.clipId === clip.id && a.kind === 'image' && !a.meta.shot && !a.meta.hiddenFromVersions)
  const otherVersions = clipImages.filter((a) => a.meta.aspect === other).sort((a, b) => b.createdAt - a.createdAt)
  const fileBase = `${slug(project.title)}-klip-${clipNumber(index)}`
  const start = clips.slice(0, index).reduce((n, c) => n + c.durationMs, 0)
  const narrationChanged = !!voice && (voice.prompt ?? '').trim() !== clip.narration.trim()
  const voiceName =
    project.ttsProvider === 'gemini'
      ? `${geminiVoiceName(project.ttsVoice)} · ${geminiVoiceTone(project.ttsVoice) ?? 'Gemini'}`
      : 'ElevenLabs'

  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    try {
      await flush()
      await fn()
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const importMedia = (kind: 'image' | 'video'): Promise<void> => run(() => window.api.assets.importClip(clip.id, kind))
  const showsVideo = clip.motionType === 'video' && !!video

  const makeOtherFormat = (): Promise<void> =>
    run(async () => {
      await window.api.generate.clipImage(clip.id, other)
      toast('success', `Versi ${other} sedang dibuat. Hasilnya muncul di bawah tombol dan tidak mengganti gambar video ini.`)
    })

  // Waits for the story model (tens of seconds), then the picture is drawn again as an ordinary image job.
  const makeCreative = async (layout: VisualLayout | 'auto'): Promise<void> => {
    setCreative(true)
    try {
      await flush()
      load(await window.api.story.creativeVisual(clip.id, layout))
      toast('success', layout === 'scene' ? 'Visual kembali jadi adegan biasa. Gambarnya sedang dibuat ulang.' : `Visual kreatif siap. Gambarnya sedang dibuat${image ? ' ulang' : ''}.`)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setCreative(false)
    }
  }

  const copyVisual = (direction: -1 | 1): Promise<void> =>
    run(async () => {
      await window.api.clips.copyVisual(clip.id, direction)
      toast('success', `Visual disalin ke klip ${clipNumber(index + direction)}.`)
    })

  const remove = async (): Promise<void> => {
    const ok = await confirmDialog({
      title: `Hapus klip ${clipNumber(index)}?`,
      body: 'Klip beserta tautan gambar, video, dan suaranya akan dilepas dari storyboard.',
      confirm: 'Hapus klip',
      danger: true
    })
    if (ok) removeClip(clip.id)
  }

  // Capped by window height, so the settings under the fixed preview keep enough room.
  const aspect = project.aspectRatio === '9:16' ? 'aspect-[9/16] h-[min(300px,40vh)] mx-auto' : 'aspect-video h-[min(282px,36vh)] max-w-full mx-auto'

  return (
    <aside className="flex min-h-0 flex-col border-l border-line bg-surface">
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-line pl-5 pr-4">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="font-mono text-xs text-muted">
            Klip {clipNumber(index)} · {mmss(start)} – {mmss(start + clip.durationMs)}
          </span>
          <input
            value={clip.title}
            onChange={(e) => updateClip(clip.id, { title: e.target.value })}
            aria-label="Judul klip"
            className="-ml-1 rounded-md bg-transparent px-1 font-display text-[19px] font-bold outline-none hover:bg-sand focus:bg-sand"
          />
        </div>
        <IconButton label="Klip sebelumnya" size={38} disabled={index === 0} onClick={() => select(clips[index - 1].id)}>
          <ChevronLeft className="size-4" />
        </IconButton>
        <IconButton label="Klip berikutnya" size={38} disabled={index === total - 1} onClick={() => select(clips[index + 1].id)}>
          <ChevronRight className="size-4" />
        </IconButton>
        <Menu
          trigger={(open) => (
            <IconButton label="Opsi klip" size={38} onClick={open}>
              <MoreHorizontal className="size-4" />
            </IconButton>
          )}
          items={[
            { label: 'Geser ke kiri', icon: <ArrowLeft className="size-4" />, run: () => moveClip(clip.id, -1) },
            { label: 'Geser ke kanan', icon: <ArrowRight className="size-4" />, run: () => moveClip(clip.id, 1) },
            { label: 'Tambah klip setelah ini', icon: <Plus className="size-4" />, run: () => addClip(clip.id) },
            ...(image && index > 0 ? [{ label: 'Salin visual ke klip kiri', icon: <Copy className="size-4" />, run: () => void copyVisual(-1) }] : []),
            ...(image && index < total - 1 ? [{ label: 'Salin visual ke klip kanan', icon: <Copy className="size-4" />, run: () => void copyVisual(1) }] : []),
            { label: 'Hapus klip', icon: <Trash2 className="size-4" />, danger: true, run: () => void remove() }
          ]}
        />
      </div>

      {/* The preview stays put while the settings below it scroll. */}
      <div className="shrink-0 border-b border-line px-5 pb-3.5 pt-4">
        <div className={cx('relative overflow-hidden rounded-xl border-[1.5px] border-ink bg-paper', aspect)}>
          {!isRunning(imageJob) && (usesShots(clip) || (image && clip.motionType === 'camera')) ? (
            <MotionPreview clip={clip} pictures={pictureSpans(clip, assets)} />
          ) : (
            <ClipVisual clip={clip} image={image} video={video} job={imageJob} large playVideo />
          )}
          {!image && !showsVideo && !isRunning(imageJob) && (
            // Wraps to two rows in the narrow 9:16 preview instead of spilling past its edges.
            <div className="absolute inset-x-0 bottom-6 flex flex-wrap justify-center gap-2 px-3">
              <Button size="sm" variant="accent" icon={<Sparkles className="size-4" />} disabled={creative} onClick={() => void run(() => window.api.generate.clipImage(clip.id))}>
                Generate gambar
              </Button>
              <Button
                size="sm"
                icon={<Wand2 className="size-4" />}
                loading={creative}
                title="AI memilih tata letak yang paling pas dengan narasi, menulis ulang prompt visualnya, lalu membuat gambarnya."
                onClick={() => void makeCreative('auto')}
              >
                {creative ? `Menyusun visual${creativeElapsed ? ` · ${creativeElapsed}` : ''}` : 'Biar AI pilih'}
              </Button>
              <Button size="sm" icon={<Upload className="size-4" />} disabled={creative} onClick={() => void importMedia('image')}>
                Impor gambar
              </Button>
            </div>
          )}
          <MediaVersions clip={clip} />
        </div>
      </div>

      <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
        {reference && <section aria-label="Panduan adegan referensi" className="flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-paper p-3">
          <div className="flex items-center gap-3">
            <img src={reference.url} alt="Frame pembuka video referensi" className="h-20 w-20 shrink-0 rounded-lg bg-sand object-contain" />
            <div className="min-w-0 text-xs leading-relaxed"><p className="font-semibold">Adegan dari video referensi</p><p className="text-muted">{referenceTime(Number(reference.meta.referenceStartMs))}–{referenceTime(Number(reference.meta.referenceEndMs))}</p><p>1. Buat gambar dengan produk kamu.<br />2. Periksa hasilnya, lalu buka Rekomendasi gerak untuk membuat video di Flow.</p></div>
          </div>
          <p className="text-xs text-muted">Frame ini menjadi acuan komposisi. Hasil video bisa berbeda gerakannya dari contoh.</p>
          <Button size="sm" variant="accent" loading={isRunning(imageJob)} onClick={() => void run(() => window.api.generate.clipImage(clip.id))}>{image ? 'Buat ulang gambar dengan produk kamu' : 'Buat gambar dengan produk kamu'}</Button>
        </section>}
        <div className="flex flex-wrap gap-2">
          {image && (
            <Button
              size="sm"
              icon={<RefreshCw className="size-4" />}
              loading={isRunning(imageJob)}
              onClick={() => void run(() => window.api.generate.clipImage(clip.id))}
            >
              Generate ulang
            </Button>
          )}
          {image && (
            <Button
              size="sm"
              icon={other === '9:16' ? <Smartphone className="size-4" /> : <Monitor className="size-4" />}
              disabled={isRunning(imageJob)}
              onClick={() => void makeOtherFormat()}
            >
              Buat versi {other}
            </Button>
          )}
          {(image || showsVideo) && (
            <Button size="sm" icon={<Upload className="size-4" />} onClick={() => void importMedia('image')}>
              Impor gambar
            </Button>
          )}
          {image && <DownloadMenu asset={image} fileBase={fileBase} />}
          <Button size="sm" icon={<Pencil className="size-4" />} onClick={() => setEditPrompt(!editPrompt)}>
            {editPrompt ? 'Tutup prompt' : 'Edit prompt visual'}
          </Button>
          <Menu
            width={290}
            maxHeight={420}
            items={[
              { label: 'Biar AI pilih', hint: 'AI memilih tata letak yang paling pas dengan narasi.', icon: <Sparkles className="size-4" />, run: () => void makeCreative('auto') },
              ...VISUAL_LAYOUTS.filter((l) => l.id !== 'scene').map((l) => ({
                label: l.label,
                hint: l.hint,
                heading: l.id === 'comparison' ? 'Dasar' : l.id === 'scale' ? 'Ide unik' : undefined,
                icon: LAYOUT_ICONS[l.id as Exclude<VisualLayout, 'scene'>],
                run: () => void makeCreative(l.id)
              })),
              ...(textLabels(clip.visualPrompt).length
                ? [{ label: 'Adegan biasa (tanpa teks)', icon: <ImageIcon className="size-4" />, run: () => void makeCreative('scene') }]
                : [])
            ]}
            trigger={(open) => (
              <Button size="sm" icon={<Sparkles className="size-4" />} loading={creative} disabled={isRunning(imageJob)} onClick={open}>
                {creative ? `Menyusun visual${creativeElapsed ? ` · ${creativeElapsed}` : ''}` : 'Visual kreatif'}
                {!creative && <ChevronDown className="ml-1 size-3.5" />}
              </Button>
            )}
          />
        </div>

        {otherVersions.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">
              Versi {other} {other === '9:16' ? '(Shorts/Reels)' : '(YouTube)'}
            </span>
            <div className="flex flex-wrap gap-2">
              {otherVersions.map((v, i) => (
                <div key={v.id} className="flex flex-col items-center gap-1">
                  <img src={v.url} alt="" className={cx('rounded-md border border-line-2 object-cover', other === '9:16' ? 'h-[96px] w-[54px]' : 'h-[54px] w-[96px]')} />
                  <DownloadMenu compact asset={v} fileBase={`${fileBase}-${other.replace(':', 'x')}${otherVersions.length > 1 ? `-v${otherVersions.length - i}` : ''}`} />
                </div>
              ))}
            </div>
          </div>
        )}

        <ClipShots clip={clip} fileBase={fileBase} selected={pic} onSelect={selectPicture} />

        {editPrompt && (
          <AutoTextarea
            minRows={5}
            autoFocus
            value={clip.visualPrompt}
            onChange={(e) => updateClip(clip.id, { visualPrompt: e.target.value })}
            aria-label="Prompt visual"
            placeholder={[
              'Setting: tempat, dunia/planet, era, detail latar',
              'Action: siapa melakukan apa',
              'Wardrobe: Leo - default outfit as on the reference sheet; the teenager - custom for this scene: grey tunic',
              'Framing: medium shot, eye level',
              'Avoid: Earth landscape, aliens'
            ].join('\n')}
            className={cx(inputCls, 'py-2.5 text-[13px] leading-relaxed')}
          />
        )}

        {characters.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Pemeran di klip ini</span>
            <div className="flex flex-wrap gap-1.5">
              {characters.map((c) => {
                const on = clip.characterIds.includes(c.id)
                const sheet = c.sheetAssetId ? assets[c.sheetAssetId] : null
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    title={sheet ? undefined : 'Belum ada lembar karakter'}
                    onClick={() =>
                      updateClip(clip.id, {
                        characterIds: on ? clip.characterIds.filter((x) => x !== c.id) : [...clip.characterIds, c.id]
                      })
                    }
                    className={cx(
                      'inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border py-0 pl-1 pr-3 text-[13px] font-medium transition-colors',
                      on ? 'border-ink bg-ink text-paper' : 'border-line-2 bg-surface text-ink hover:border-ink-2'
                    )}
                  >
                    <CharacterAvatar name={c.name} sheetUrl={sheet?.url} size={28} className={on ? 'border-paper/70' : undefined} />
                    {c.name}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {!project?.editor.cooking && <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <label htmlFor="naskah" className="text-sm font-semibold">
              Naskah narasi
            </label>
            <span className="text-xs text-muted">untuk TTS</span>
            <span className="flex-1" />
            <span className="text-xs text-ink-2">{voiceName}</span>
            <span className="rounded-md bg-sand px-1.5 py-0.5 font-mono text-xs text-ink-2">
              {voice?.durationMs ? secLabel(voice.durationMs) : 'Belum ada suara'}
            </span>
          </div>
          <AutoTextarea
            id="naskah"
            minRows={3}
            value={clip.narration}
            onChange={(e) => updateClip(clip.id, { narration: e.target.value })}
            className={cx(inputCls, 'py-2.5 text-sm leading-relaxed')}
          />
          <div className="flex items-center gap-2">
            {voice && (
              <Button
                size="sm"
                icon={audio.playing === voice.url ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                onClick={() => (audio.playing === voice.url ? audio.stop() : audio.play(voice.url))}
              >
                {audio.playing === voice.url ? 'Hentikan' : 'Putar suara'}
              </Button>
            )}
            {/* Voices come from one take of the whole script (toolbar button), never per scene. */}
            {narration.running ? (
              <span className="text-xs text-sun-ink">Suara narasi sedang dibuat…</span>
            ) : narrationChanged ? (
              <span className="text-xs text-accent-dark">
                Naskah berubah.{' '}
                <button type="button" onClick={() => void narration.start()} className="font-semibold underline">
                  Rekam ulang suara narasi
                </button>
              </span>
            ) : (
              !voice && <span className="text-xs text-muted">Suara semua adegan dibuat sekaligus lewat tombol Buat suara narasi di atas.</span>
            )}
          </div>
        </div>}

        <div ref={motionRef} className="flex scroll-mt-2 flex-col gap-2 pb-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">{clip.shots.length > 0 ? `Gerak gambar ${pic + 1}` : 'Gerak'}</span>
            <span className="flex-1" />
            {clip.shots.length > 0 && (
              <Segmented
                size="sm"
                value={String(pic)}
                onChange={(v) => setPicture(Number(v))}
                options={Array.from({ length: clip.shots.length + 1 }, (_, k) => ({ id: String(k), label: `${k + 1}`, title: `Gerak gambar ${k + 1}` }))}
              />
            )}
          </div>
          {pic > 0 ? (
            <ShotMotion key={clip.shots[pic - 1].id} clip={clip} shot={clip.shots[pic - 1]} n={pic + 1} span={plannedSpans(clip, assets)[pic]} />
          ) : (
          <>
          <MotionAdvisor key={`advisor:${clip.id}`} clipId={clip.id} />
          <MotionCards value={clip.motionType} onChange={(v) => updateClip(clip.id, { motionType: v })} />
          {clip.motionType === 'camera' && allowsCodeAnimation(project.editor) && <AnimationMaker key={`animation:${clip.id}`} clipId={clip.id} />}
          {clip.motionType === 'camera' && allowsCodeAnimation(project.editor) && project.editor.explainer?.style !== 'editorial' && <AnimationMaker key={`editorial:${clip.id}`} clipId={clip.id} editorial />}
          {clip.motionType === 'camera' ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                {CAMERA_PRESETS.map((p) => (
                  <Chip key={p.id} on={clip.cameraPreset === p.id} className="h-8 px-3 text-[13px]" onClick={() => updateClip(clip.id, { cameraPreset: p.id })}>
                    {p.label}
                  </Chip>
                ))}
              </div>
              <Segmented
                size="sm"
                value={clip.motionStrength}
                onChange={(v) => updateClip(clip.id, { motionStrength: v })}
                options={MOTION_STRENGTHS.map((m) => ({ id: m.id, label: m.label }))}
                className="self-start"
              />
              {isFocusPreset(clip.cameraPreset) && (
                <FocusPicker
                  url={image?.url ?? null}
                  aspect={project.aspectRatio}
                  preset={clip.cameraPreset}
                  focus={clip.cameraFocus}
                  crop={clip.cropPos}
                  strength={clip.motionStrength}
                  onChange={(f) => updateClip(clip.id, { cameraFocus: f })}
                />
              )}
            </>
          ) : (
            <div className="flex flex-col gap-2">
              {!voice && !project?.editor.cooking && (
                <p className="rounded-lg bg-sun-soft px-2.5 py-1.5 text-xs text-sun-ink">
                  Buat suara narasinya dulu. Panjang klip mengikuti suara, jadi durasi video AI ikut pas.
                </p>
              )}
              {video?.durationMs != null && video.durationMs + 300 < ownMs && (
                <p className="rounded-lg bg-sun-soft px-2.5 py-1.5 text-xs text-sun-ink">
                  Video {secLabel(video.durationMs)}, {usesShots(clip) ? 'gambar 1 tampil' : 'klip'} {secLabel(ownMs)}. Sisa{' '}
                  {secLabel(ownMs - video.durationMs)} memakai frame terakhir yang diam.{' '}
                  {video.provider === 'local' ? 'Impor video yang lebih panjang' : 'Buat ulang video'} supaya pas.
                </p>
              )}
              {video?.provider === 'animation' && <p className="text-xs text-ink-2">Aktif: animasi kode · {video.model} · {secLabel(video.durationMs ?? ownMs)}</p>}
              {project && (
                <div className="flex items-center gap-1.5 text-xs text-ink-2">
                  <Film className="size-3.5 shrink-0" />
                  {video?.provider === 'animation' && <span>Alternatif:</span>}
                  {videoMaker.provider === 'gflow' ? (
                    <span className="truncate">
                      Google Flow · {gflowModel(videoMaker.gflowModel).label} · video {gflowDuration(ownMs / 1000, videoMaker.gflowModel, videoMaker.gflowBackend)} detik
                    </span>
                  ) : (
                    <span className="truncate">
                      {getVideoModel(project.videoModel).name} · video {fitDuration(getVideoModel(project.videoModel), ownMs / 1000)} detik
                      {effectiveResolution(getVideoModel(project.videoModel), project.videoResolution) &&
                        ` · ${effectiveResolution(getVideoModel(project.videoModel), project.videoResolution)}`}
                    </span>
                  )}
                  <button
                    type="button"
                    // Google Flow is set up once for every project in Settings; Higgsfield models per project in Ide cerita.
                    onClick={() => (videoMaker.provider === 'gflow' ? go({ name: 'settings', back: { name: 'project', id: project.id } }) : updateProject({ step: 1 }))}
                    className="shrink-0 font-semibold text-accent-dark hover:underline"
                  >
                    Ganti model
                  </button>
                </div>
              )}
              <CreativeVideoMenu key={clip.id} clipId={clip.id} disabled={isRunning(videoJob)} />
              <AutoTextarea
                minRows={2}
                value={clip.videoPrompt}
                onChange={(e) => updateClip(clip.id, { videoPrompt: e.target.value })}
                placeholder="Arahan gerak, misalnya: Gajah Mada mengangkat kepalan tangan, kamera mendekat pelan"
                aria-label="Arahan gerak video"
                className={cx(inputCls, 'py-2 text-[13px] leading-relaxed')}
              />
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={video ? 'secondary' : 'accent'}
                  icon={<Clapperboard className="size-4" />}
                  loading={isRunning(videoJob)}
                  disabled={!image}
                  onClick={() => void run(() => window.api.generate.clipVideo(clip.id))}
                >
                  {video?.provider === 'animation' ? 'Buat video AI dari gambar' : video ? 'Buat ulang video AI' : 'Buat video AI'}
                </Button>
                <Button size="sm" icon={<Upload className="size-4" />} onClick={() => void importMedia('video')}>
                  Impor video
                </Button>
                <CopyVideoPrompt n={1} text={pasteableVideoPrompt(clip.visualPrompt, clip.videoPrompt)} />
                {!image && !video && <span className="text-xs text-muted">Video AI butuh gambar klip dulu.</span>}
                {isRunning(videoJob) && (
                  <span className="text-xs text-sun-ink">
                    {videoJob!.message ?? 'Memproses'} {Math.round(videoJob!.progress * 100)}%
                  </span>
                )}
                {videoJob?.status === 'failed' && <span className="truncate text-xs text-bad-ink">{videoJob.error}</span>}
              </div>
            </div>
          )}
          </>
          )}
        </div>
      </div>
    </aside>
  )
}

/** The review button says whether the last review still describes the clips and how many it flagged. */
function reviewLabel(review: StoryboardReview | undefined, clips: Clip[]): string {
  if (!review) return 'Periksa storyboard'
  if (review.key !== storyboardReviewKey(clips)) return 'Periksa ulang storyboard'
  const issues = review.items.filter((it) => it.verdict !== 'match' && clips.some((c) => c.id === it.clipId)).length
  return issues ? `Periksa storyboard · ${issues} catatan` : 'Storyboard cocok'
}

export function StoryboardStep() {
  const { project, clips, characters, assets, jobs, selectedClipId, select, addClip, updateProject, updateEditor, flush, load } = useProject()
  const { toast } = useApp()
  /** A character id, "new" for an unsaved one, or null. */
  const [openChar, setOpenChar] = useState<string | null>(null)
  const [credits, setCredits] = useState<number | null>(null)
  const [pickingVideos, setPickingVideos] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [planning, setPlanning] = useState(false)
  const visualsProgress = useVisualsProgress(project?.id, planning)
  const planElapsed = useElapsed(planning)
  const lastNarration = useRef<string | null>(null)

  // A failed narration take is reported once, when it happens.
  useEffect(() => {
    const j = jobFor(jobs, 'narration', {})
    const key = j ? `${j.id}:${j.status}` : null
    if (j?.status === 'failed' && lastNarration.current && lastNarration.current !== key) toast('error', j.error ?? 'Gagal membuat suara narasi')
    lastNarration.current = key
  }, [jobs])

  useEffect(() => {
    if (!project) return
    // Other image providers do not spend Higgsfield credits.
    void window.api.settings.get().then(async (s) => {
      if (s.imageProvider !== 'higgsfield') return setCredits(null)
      const e = await window.api.generate.estimate('image', getImageModel(project.imageModel).id, project.aspectRatio)
      setCredits(e?.credits ?? null)
    })
  }, [project?.id, project?.imageModel, project?.aspectRatio])

  const stats = useMemo(() => {
    const imgs = clips.filter((c) => c.imageAssetId || hasAnimationVisual(c, assets)).length
    const voices = clips.filter((c) => c.audioAssetId).length
    const needImg =
      clips.filter((c) => !c.imageAssetId && !hasAnimationVisual(c, assets) && !isRunning(jobFor(jobs, 'image', { clipId: c.id }))).length +
      // Further pictures of still clips that are not drawn yet (generateMissingImages makes them too).
      clips
        .flatMap((c) => c.shots.filter((s) => !s.imageAssetId && !s.videoAssetId && !isRunning(jobFor(jobs, 'image', { clipId: c.id, shotId: s.id }))))
        .length
    const videoRunning = clips.filter((c) => isRunning(jobFor(jobs, 'video', { clipId: c.id }))).length
    const needVideo = clips.filter((c) => c.imageAssetId && !c.videoAssetId && !isRunning(jobFor(jobs, 'video', { clipId: c.id })))
    return { imgs, voices, needImg, videoRunning, needVideo, total: clips.reduce((n, c) => n + c.durationMs, 0) }
  }, [clips, jobs, assets])

  if (!project) return null
  const selIndex = Math.max(0, clips.findIndex((c) => c.id === selectedClipId))
  const sel = clips[selIndex]

  const bulk = async (fn: () => Promise<unknown>): Promise<void> => {
    try {
      await flush()
      await fn()
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  // Every picture of the storyboard: a clip's first picture and its further ones.
  const allPictures = clips.reduce((n, c) => n + 1 + c.shots.filter((s) => !s.videoAssetId).length, 0)
  const redrawAll = async (): Promise<void> => {
    const ok = await confirmDialog({
      title: `Generate ulang ${allPictures} gambar?`,
      body: `Semua gambar dibuat ulang dengan prompt yang sekarang${credits != null ? `, sekitar ${Math.round(credits * allPictures * 10) / 10} kredit` : ''}. Gambar lama tetap ada di pilihan versi tiap klip.`,
      confirm: 'Generate ulang'
    })
    if (ok) await bulk(() => window.api.generate.missingImages(project.id, 'all'))
  }
  const [rethinking, setRethinking] = useState(false)
  const rethinkElapsed = useElapsed(rethinking)
  /** Visual kreatif for the whole storyboard: the visuals are written again with explainer layouts on or off, then drawn. */
  const rethinkAll = async (creative: boolean): Promise<void> => {
    const ok = await confirmDialog({
      title: creative ? 'Biar AI pilih visual semua klip?' : 'Jadikan semua klip adegan biasa?',
      body: `Prompt visual ${clips.length} klip ditulis ulang oleh AI${creative ? ', dan AI memilih sendiri klip mana yang jadi perbandingan, peta, diagram, atau angka besar' : ' tanpa tulisan di gambar'}. Prompt yang kamu edit sendiri ikut diganti. Setelah itu semua gambar dibuat ulang${credits != null ? ` (sekitar ${Math.round(credits * allPictures * 10) / 10} kredit)` : ''}; gambar lama tetap ada di pilihan versi.`,
      confirm: 'Mulai'
    })
    if (!ok) return
    setRethinking(true)
    try {
      updateEditor({ creativeVisuals: creative })
      await flush()
      load(await window.api.story.visuals(project.id, 'all'))
      await window.api.generate.missingImages(project.id, 'all')
      toast('success', 'Visual semua klip sudah disusun ulang. Gambarnya sedang dibuat.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setRethinking(false)
    }
  }

  const narration = useNarration()
  const narrationElapsed = useElapsed(narration.running, narration.startedAt)
  // Only selected clips need pictures; the final voice still determines their video lengths.
  const readyForVideo =
    clips.length > 0 &&
    clips.some((c) => c.imageAssetId) &&
    narration.voiced > 0 &&
    narration.stale === 0 &&
    !narration.running
  // Scenes added or rewritten in the script since the last visual plan.
  const stale = clips.filter((c) => needsVisual(c) && !hasAnimationVisual(c, assets)).length
  const planVisuals = async (): Promise<void> => {
    setPlanning(true)
    try {
      await flush()
      load(await window.api.story.visuals(project.id, 'missing'))
      toast('success', 'Visual adegan sudah disusun.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setPlanning(false)
    }
  }

  if (!clips.length)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
        <h2 className="font-display text-3xl font-bold">Storyboard masih kosong</h2>
        <p className="max-w-md text-ink-2">Tulis naskahnya dulu di langkah Naskah, lalu buat visual tiap adegan. Kamu juga bisa menambah klip sendiri.</p>
        <div className="flex gap-2.5">
          <Button onClick={() => updateProject({ step: 2 })}>Ke Naskah</Button>
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => addClip(null)}>
            Tambah klip
          </Button>
        </div>
      </div>
    )

  return (
    <div className="grid h-full grid-rows-[64px_minmax(0,1fr)_80px]">
      <div className="flex items-center gap-2 border-b border-line bg-paper px-6">
        <span className="mr-1 text-[13px] font-semibold text-ink-2">Pemeran</span>
        <div className="scroll-thin flex min-w-0 gap-2 overflow-x-auto py-1">
          {characters.map((c) => {
            const sheet = c.sheetAssetId ? assets[c.sheetAssetId] : null
            const running = isRunning(jobFor(jobs, 'sheet', { characterId: c.id }))
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setOpenChar(c.id)}
                className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-line-2 bg-surface py-0 pl-1 pr-3 text-[13px] font-medium hover:border-ink-2"
              >
                <CharacterAvatar name={c.name} sheetUrl={sheet?.url} size={32} busy={running} />
                {c.name}
                {!sheet && !running && <span className="size-1.5 rounded-full bg-accent" title="Belum ada lembar karakter" />}
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => setOpenChar('new')}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-line-3 px-3.5 text-[13px] font-medium text-ink-2 hover:border-ink-2"
          >
            <Plus className="size-[15px]" />
            Tambah pemeran
          </button>
        </div>
        <div className="flex-1" />
        {!project.editor.cooking && <Button
          icon={<Volume2 className="size-[17px]" />}
          loading={narration.running}
          disabled={narration.running || !clips.some((c) => c.narration.trim())}
          title="Narasi semua adegan direkam dalam satu kali jalan lalu dipotong per adegan, supaya suara dan intonasinya konsisten."
          onClick={() => void narration.start()}
        >
          {narration.running
            ? `${narration.message ?? 'Membuat suara'} · ${Math.round(narration.progress * 100)}%${narrationElapsed ? ` · ${narrationElapsed}` : ''}`
            : narration.voiced === 0
              ? 'Buat suara narasi'
              : narration.stale
                ? `Perbarui suara narasi (${narration.stale})`
                : 'Rekam ulang suara narasi'}
        </Button>}
        {!project.editor.gameplay && (project.editor.cooking || project.editor.geo ? <Button
          className="border-[1.5px] border-ink font-semibold"
          icon={<ImageIcon className="size-[17px]" />}
          disabled
          title={project.editor.cooking ? 'Di Masak Anime, gambar tiap klip diambil dari frame terakhir video sebelumnya.' : 'Di Peta geografi, gambar tiap adegan setelah yang pertama diambil dari frame terakhir video sebelumnya.'}
        >
          Generate {stats.needImg} gambar
        </Button> : <Menu
          width={340}
          maxHeight={460}
          items={[
            ...(stats.needImg ? [{ label: `Yang belum ada (${stats.needImg} gambar)`, heading: 'Gambar', hint: credits != null ? `Sekitar ${Math.round(credits * stats.needImg * 10) / 10} kredit.` : 'Hanya gambar yang masih kosong.', icon: <ImageIcon className="size-4" />, run: () => void bulk(() => window.api.generate.missingImages(project.id)) }] : []),
            { label: `Generate ulang semua (${allPictures} gambar)`, ...(stats.needImg ? {} : { heading: 'Gambar' }), hint: 'Prompt tetap, semua gambar dibuat ulang. Versi lama tetap tersimpan di tiap klip.', icon: <RefreshCw className="size-4" />, run: () => void redrawAll() },
            { label: 'Biar AI pilih', heading: 'Visual kreatif semua klip', hint: 'AI menulis ulang visual semua klip dan memilih sendiri klip yang lebih jelas sebagai perbandingan, peta, diagram, atau angka besar (sekitar 1 dari 4), lalu menggambar ulang.', icon: <Sparkles className="size-4" />, run: () => void rethinkAll(true) },
            { label: 'Adegan biasa tanpa teks', hint: 'Visual semua klip ditulis ulang sebagai adegan biasa tanpa tulisan, lalu digambar ulang.', icon: <ImageIcon className="size-4" />, run: () => void rethinkAll(false) }
          ]}
          trigger={(open) => (
            <Button className="border-[1.5px] border-ink font-semibold" icon={<ImageIcon className="size-[17px]" />} loading={rethinking} onClick={open}>
              {rethinking ? `Menyusun visual${rethinkElapsed ? ` · ${rethinkElapsed}` : ''}` : stats.needImg ? `Generate ${stats.needImg} gambar` : 'Generate gambar'}
              {!rethinking && credits != null && stats.needImg > 0 && <span className="font-normal text-ink-2">≈ {Math.round(credits * stats.needImg * 10) / 10} kr</span>}
              {!rethinking && <ChevronDown className="ml-1 size-3.5" />}
            </Button>
          )}
        />)}
        {!project.editor.gameplay && <FlowKitMenu />}
        {readyForVideo && !project.editor.gameplay && (
          <Button
            variant="primary"
            icon={<Clapperboard className="size-[17px]" />}
            disabled={stats.needVideo.length === 0}
            title="Pilih klip sendiri atau minta rekomendasi AI sebelum membuat video."
            onClick={() => setPickingVideos(true)}
          >
            {stats.needVideo.length === 0 ? stats.videoRunning > 0 ? `Membuat ${stats.videoRunning} video` : 'Semua klip sudah video' : 'Pilih klip jadi video'}
          </Button>
        )}
      </div>

      {pickingVideos && <VideoClipPicker key={project.id} onClose={() => setPickingVideos(false)} />}

      <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_540px]">
        <section className="scroll-thin flex min-h-0 flex-col gap-3.5 overflow-y-auto px-6 pb-6 pt-[18px]">
          <div className="flex items-center gap-3">
            <h1 className="font-display text-2xl font-bold">Storyboard</h1>
            <span className="text-sm text-muted">
              {clips.length} klip · {mmss(stats.total)}
            </span>
            <div className="flex-1" />
            <Button variant="ghost" icon={<ScanEye className="size-[17px]" />} onClick={() => setReviewOpen(true)} title="AI mencocokkan gambar tiap klip dengan narasinya">
              {reviewLabel(project.editor.storyboardReview, clips)}
            </Button>
            <Button variant="ghost" icon={<Plus className="size-[17px]" />} onClick={() => addClip(sel?.id ?? null)}>
              Tambah klip
            </Button>
          </div>
          <StoryboardReviewDialog open={reviewOpen} onClose={() => setReviewOpen(false)} />
          {project.editor.cartoon && !project.editor.affiliate && <CartoonPanel selected={sel ?? null} />}
          {project.editor.openMotion && <OpenMotionPanel selected={sel ?? null} />}
          {(project.editor.cooking || project.editor.geo) && !project.editor.affiliate && <CookingPanel />}
          {project.editor.gameplay && <GameplayPanel />}
          {stale > 0 && !project.editor.cartoon && !project.editor.geo && !project.editor.openMotion && (
            <div className="flex items-center gap-3 rounded-2xl border border-sun bg-sun-soft px-4 py-3 text-sm text-sun-ink">
              <Sparkles className="size-[18px] shrink-0" />
              <span className="flex-1">
                {stale} adegan belum punya visual dari naskah terbaru. Buat visualnya dulu supaya gambar sesuai dengan alur cerita.
              </span>
              <Button size="sm" variant="secondary" loading={planning} onClick={() => void planVisuals()}>
                {planning ? visualsLabel(visualsProgress, planElapsed) : 'Buat visual'}
              </Button>
            </div>
          )}
          {project.editor.explainer && !project.editor.affiliate && !project.editor.openMotion && <div aria-label="Panduan footage penjelasan" className="rounded-xl border border-line bg-sun-soft px-4 py-3 text-xs leading-relaxed text-ink-2">
            <p className="font-semibold text-ink">Footage penjelasan objek · target {project.durationSec.toLocaleString('id-ID')} detik untuk seluruh video</p>
            <p className="mt-1">Buat suara narasi dulu agar durasi tiap adegan mengikuti ucapan. Pilih klip, lalu <strong>Video kreatif → Animasi kode → Rekomendasi AI</strong>. Animasi kode tidak memerlukan gambar awal; cocok untuk diagram, bagian objek dan penjelasan bertahap. Footage sinematik/Flow bisa dipakai sebagai sisipan setelah kamu menyiapkan gambarnya.</p>
          </div>}
          <div className={cx('grid gap-3.5', project.aspectRatio === '9:16' ? 'grid-cols-4' : 'grid-cols-3')}>
            {clips.map((c, i) => {
              const on = c.id === sel?.id
              const imageJob = jobFor(jobs, 'image', { clipId: c.id })
              const ttsRunning = isRunning(jobFor(jobs, 'tts', { clipId: c.id }))
              const status = c.imageAssetId || hasAnimationVisual(c, assets) ? { label: 'Siap', tone: 'ok' as const } : isRunning(imageJob) ? { label: 'Proses', tone: 'warn' as const } : imageJob?.status === 'failed' ? { label: 'Gagal', tone: 'bad' as const } : { label: 'Draf', tone: 'draft' as const }
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => select(c.id)}
                  className={cx(
                    'flex flex-col overflow-hidden rounded-[14px] bg-surface text-left',
                    on ? 'border-2 border-accent shadow-ink-md' : 'border border-line hover:border-line-3'
                  )}
                >
                  <div className={cx('relative w-full overflow-hidden bg-paper', project.aspectRatio === '9:16' ? 'aspect-[9/16]' : 'aspect-video')}>
                    <ClipVisual
                      clip={c}
                      image={c.imageAssetId ? assets[c.imageAssetId] : null}
                      video={c.videoAssetId ? assets[c.videoAssetId] : null}
                      job={imageJob}
                    />
                    <span className="absolute left-2 top-2 rounded-md bg-ink px-[7px] py-0.5 font-mono text-xs text-paper">{clipNumber(i)}</span>
                    {c.shots.length > 0 ? (
                      <span
                        className="absolute right-2 top-2 inline-flex h-6 items-center gap-1 rounded-md bg-ink px-1.5 text-xs text-paper"
                        title={`${c.shots.length + 1} gambar bergantian di klip ini`}
                      >
                        <Images className="size-3.5" />
                        {c.shots.length + 1}
                      </span>
                    ) : (
                      c.motionType === 'video' && (
                        <span className="absolute right-2 top-2 flex size-6 items-center justify-center rounded-md bg-ink text-paper" title="Video AI">
                          <Film className="size-3.5" />
                        </span>
                      )
                    )}
                    <span className="absolute bottom-2 right-2 rounded-md border border-ink bg-surface px-[7px] py-px font-mono text-xs">
                      {mmss(c.durationMs)}
                    </span>
                  </div>
                  <div className="flex w-full flex-col gap-2 px-3 pb-3 pt-2.5">
                    <span className="truncate text-sm font-semibold">{c.title || 'Tanpa judul'}</span>
                    <div className="flex items-center gap-2">
                      <Badge tone={status.tone}>{status.label}</Badge>
                      <span className={cx('inline-flex items-center gap-1 text-xs', c.audioAssetId ? 'text-ok-ink' : 'text-muted')}>
                        <Volume2 className="size-3.5" />
                        {project.editor.cooking ? (c.videoAssetId ? 'Video siap' : 'Belum ada video') : ttsRunning ? 'Membuat suara…' : c.audioAssetId ? 'Suara siap' : 'Belum ada suara'}
                      </span>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </section>
        {sel && <ClipPanel key={sel.id} clip={sel} index={selIndex} total={clips.length} />}
      </div>

      <footer className="flex items-center gap-4 border-t border-line bg-surface px-6">
        <div className="flex w-[320px] flex-col gap-1.5">
          <div className="flex justify-between text-[13px]">
            <span className="font-semibold">
              {stats.imgs} dari {clips.length} visual siap
            </span>
            <span className="text-muted">
              {project.editor.cooking ? `${clips.filter((c) => c.videoAssetId).length} dari ${clips.length} video siap` : `${stats.voices} dari ${clips.length} suara siap`}
            </span>
          </div>
          <Progress value={clips.length ? (stats.imgs + (project.editor.cooking ? clips.filter((c) => c.videoAssetId).length : stats.voices)) / (clips.length * 2) : 0} />
        </div>
        <span className="text-[13px] text-muted">Klip yang belum siap tetap bisa dibuka di editor.</span>
        <div className="flex-1" />
        <Button size="lg" onClick={() => updateProject({ step: 2 })}>
          Kembali ke naskah
        </Button>
        <Button
          variant="primary"
          size="lg"
          className="h-[50px]"
          onClick={() => updateProject({ step: 4, status: project.status === 'exported' ? 'exported' : 'editing' })}
        >
          Lanjut ke editor
          <ArrowRight className="size-[18px]" />
        </Button>
      </footer>
      <CharacterModal characterId={openChar} onClose={() => setOpenChar(null)} onCreated={(id) => setOpenChar(id)} />
    </div>
  )
}
