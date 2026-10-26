import { useState, type KeyboardEvent } from 'react'
import { Check, Clapperboard, Film, Image as ImageIcon, Pencil, RefreshCw, Sparkles, Trash2, Upload, X } from 'lucide-react'
import { NO_MUSIC } from '@shared/higgsfield'
import { videoPromptFor } from '@shared/script'
import { MAX_SHOTS, MIN_SHOT_SEC, clipCaptionWords, clipShots, plannedShots, toClipShot, type ShotSpan } from '@shared/timeline'
import type { Asset, Clip, ClipShot } from '@shared/types'
import { AutoTextarea } from '../../components/AutoTextarea'
import { DownloadMenu } from './DownloadMenu'
import { Button, IconButton, Menu, Segmented, Spinner, confirmDialog, cx, inputCls } from '../../components/ui'
import { errorText, secLabel } from '../../lib/format'
import { useElapsed, useVisualsProgress } from '../../lib/progress'
import { useApp } from '../../store/app'
import { isRunning, jobFor, useProject } from '../../store/project'

const pending = new Map<string, { timer: ReturnType<typeof setTimeout>; send: () => Promise<void> }>()

/**
 * Shows a change to a clip's further pictures at once and saves it through the main process, which owns them.
 * Typing a description waits a moment, so it is not one save per key.
 */
export function saveShots(clipId: string, shots: ClipShot[], delay = 0): Promise<void> {
  useProject.getState().applyClip(clipId, { shots })
  const old = pending.get(clipId)
  if (old) clearTimeout(old.timer)
  const send = async (): Promise<void> => {
    pending.delete(clipId)
    try {
      await window.api.clips.setShots(
        clipId,
        shots.map(({ imageAssetId: _i, videoAssetId: _v, ...edit }) => edit)
      )
    } catch (e) {
      useApp.getState().toast('error', errorText(e))
    }
  }
  if (!delay) return send()
  pending.set(clipId, { timer: setTimeout(() => void send(), delay), send })
  return Promise.resolve()
}

/** Sends a description still waiting to be saved, so a picture is never drawn from an older one. */
export function flushShots(clipId: string): Promise<void> {
  const p = pending.get(clipId)
  if (!p) return Promise.resolve()
  clearTimeout(p.timer)
  return p.send()
}

/** The clip's caption words in clip time, which move picture changes into pauses of the voice. */
function clipWords(clip: Clip, assets: Record<string, Asset>) {
  const audio = clip.audioAssetId ? assets[clip.audioAssetId] : null
  return audio ? clipCaptionWords(clip, audio.meta.words ?? [], audio.durationMs ?? 10 * 60 * 1000).words : []
}

/** The pictures a still clip shows and when, with their files: what the editor preview and the export play. */
export function pictureSpans(clip: Clip, assets: Record<string, Asset>): (ShotSpan & { asset: Asset | null })[] {
  return clipShots(clip, clipWords(clip, assets)).map((s) => ({ ...s, asset: assets[s.assetId] ?? null }))
}

/** Pictures of a clip with fewer of them than `n`, or more, made to have `n` (trailing ones are dropped). */
function resized(shots: ClipShot[], n: number): ClipShot[] {
  const want = n - 1
  if (shots.length >= want) return shots.slice(0, want)
  return [...shots, ...Array.from({ length: want - shots.length }, () => toClipShot({ id: crypto.randomUUID() }))]
}

/**
 * When each picture would show once all of them exist, so an empty slot (or its motion panel) already shows its
 * place and length. Index k is picture k + 1.
 */
export function plannedSpans(clip: Clip, assets: Record<string, Asset>): ShotSpan[] {
  return plannedShots(clip, clipWords(clip, assets))
}

/**
 * A picture's video prompt ready to paste into another video AI (Kling, Sora, Veo, …): the same motion text Bang Story
 * sends to Higgsfield, plus the no-music line.
 */
export function pasteableVideoPrompt(visualPrompt: string, videoPrompt: string): string {
  return `${videoPromptFor(visualPrompt, videoPrompt)} ${NO_MUSIC}`
}

/** Copies a picture's video prompt; the icon turns into a check for a moment. */
export function CopyVideoPrompt({ n, text }: { n: number; text: string }) {
  const { toast } = useApp()
  const [copied, setCopied] = useState(false)
  const copy = async (): Promise<void> => {
    try {
      await window.api.app.copyText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
      toast('success', `Prompt video gambar ${n} disalin. Tempel di AI video pilihanmu.`)
    } catch (e) {
      toast('error', errorText(e))
    }
  }
  return (
    <IconButton label={`Salin prompt video gambar ${n}`} title={`Salin prompt video gambar ${n}`} size={28} onClick={() => void copy()}>
      {copied ? <Check className="size-3.5" /> : <Clapperboard className="size-3.5" />}
    </IconButton>
  )
}

/** A picture slot's thumbnail: its video (first frame, marked) when it plays one, else its image. */
function SlotMedia({ image, video }: { image: Asset | null; video: Asset | null }) {
  if (video)
    return (
      <>
        <video src={`${video.url}#t=0.1`} muted playsInline preload="metadata" className="size-full object-cover" />
        <span className="absolute right-1 top-1 inline-flex items-center gap-0.5 rounded bg-ink/80 px-1 text-[10px] text-paper">
          <Film className="size-3" />
          Video
        </span>
      </>
    )
  return image ? <img src={image.url} alt="" className="size-full object-cover" /> : null
}

const sec1 = (s: number): string => s.toFixed(1).replace('.', ',')

/** How long a picture is on screen, and from when to when in the clip. */
function SlotTime({ label, span }: { label: string; span: ShotSpan | undefined }) {
  if (!span) return null
  return (
    <span className="flex flex-col text-[11px] leading-tight">
      <span className="font-semibold text-ink-2">
        {label} · {secLabel((span.end - span.start) * 1000)}
      </span>
      <span className="text-muted">
        {sec1(span.start)} – {sec1(span.end)} dtk
      </span>
    </span>
  )
}

/** A slot's upload button: an image or a video for that picture, or back to its image when it plays a video. */
function ImportMenu({
  n,
  hasVideo,
  disabled,
  onImport,
  onDropVideo
}: {
  n: number
  hasVideo: boolean
  disabled?: boolean
  onImport: (kind: 'image' | 'video') => void
  onDropVideo: () => void
}) {
  return (
    <Menu
      trigger={(open) => (
        <IconButton label={`Impor untuk gambar ${n}`} title={`Impor gambar atau video ${n}`} size={28} disabled={disabled} onClick={open}>
          <Upload className="size-3.5" />
        </IconButton>
      )}
      items={[
        { label: 'Impor gambar', icon: <ImageIcon className="size-4" />, run: () => onImport('image') },
        { label: 'Impor video', icon: <Film className="size-4" />, run: () => onImport('video') },
        ...(hasVideo ? [{ label: 'Lepas video', icon: <X className="size-4" />, run: onDropVideo }] : [])
      ]}
    />
  )
}

/**
 * Several pictures in one clip: picture 1 is the clip's own, pictures 2 and 3 follow it as the narration goes on,
 * so a long scene is not one still. Each extra picture can be drawn by AI (described from its part of the
 * narration), imported, or have its description edited.
 */
export function ClipShots({
  clip,
  fileBase,
  selected,
  onSelect
}: {
  clip: Clip
  fileBase: string
  /** The picture whose motion the Gerak section edits (0 is picture 1). */
  selected: number
  /** Picks a picture and jumps to its motion settings. */
  onSelect: (index: number) => void
}) {
  const { project, clips, assets, jobs, flush, updateClip, load } = useProject()
  const { toast } = useApp()
  const [editing, setEditing] = useState<string | null>(null)
  /** The pictures' story being planned: for this clip, or for every clip. */
  const [planning, setPlanning] = useState<'clip' | 'all' | null>(null)
  const allProgress = useVisualsProgress(project?.id, planning === 'all', 'pictures')
  const elapsed = useElapsed(planning !== null)
  if (!project) return null

  const count = clip.shots.length + 1
  const dur = clip.durationMs / 1000
  const shown = Math.min(count, Math.max(1, Math.floor(dur / MIN_SHOT_SEC)))
  const planned = plannedSpans(clip, assets)
  /** A slot's picture is a button: it opens that picture's motion settings. */
  const pick = (k: number): { role: 'button'; tabIndex: number; title: string; onClick: () => void; onKeyDown: (e: KeyboardEvent) => void } => ({
    role: 'button',
    tabIndex: 0,
    title: `Atur gerak gambar ${k + 1}`,
    onClick: () => onSelect(k),
    onKeyDown: (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        onSelect(k)
      }
    }
  })
  const main = clip.imageAssetId ? assets[clip.imageAssetId] : null
  // In video mode the clip's own video is picture 1.
  const mainVideo = clip.motionType === 'video' && clip.videoAssetId ? (assets[clip.videoAssetId] ?? null) : null
  const frame = project.aspectRatio === '9:16' ? 'aspect-[9/16]' : 'aspect-video'

  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    try {
      await flush()
      await flushShots(clip.id)
      await fn()
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const setCount = async (n: number): Promise<void> => {
    const dropped = clip.shots.slice(n - 1).filter((s) => s.imageAssetId || s.videoAssetId).length
    if (
      dropped &&
      !(await confirmDialog({
        title: `Lepas ${dropped} gambar dari klip ini?`,
        body: 'Gambarnya tidak lagi tampil di klip ini. Kamu bisa membuat atau mengimpornya lagi nanti.',
        confirm: 'Lepas gambar'
      }))
    )
      return
    await saveShots(clip.id, resized(clip.shots, n))
  }

  const planClip = async (keepFirst: boolean): Promise<void> => {
    setPlanning('clip')
    try {
      await flush()
      await flushShots(clip.id)
      load(await window.api.story.pictures(clip.id, keepFirst))
      toast('success', `Alur ${keepFirst ? `gambar 2–${count}` : `${count} gambar`} disusun. Gambarnya sedang dibuat ulang.`)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setPlanning(null)
    }
  }

  const planAll = async (keepFirst: boolean): Promise<void> => {
    const targets = clips.filter((c) => c.shots.length > 0)
    if (!targets.length) return toast('error', 'Belum ada klip dengan 2 atau 3 gambar. Atur jumlah gambarnya dulu.')
    const pictures = targets.reduce((n, c) => n + c.shots.length + (keepFirst ? 0 : 1), 0)
    const ok = await confirmDialog({
      title: `Susun alur gambar di ${targets.length} klip?`,
      body:
        `AI menulis ulang prompt ${keepFirst ? 'gambar 2 dan 3' : 'gambar 1 sampai 3'} di setiap klip sebagai satu urutan cerita, lalu sekitar ${pictures} ` +
        'gambar dibuat ulang (gambar yang memakai video tidak). Ini butuh waktu dan memakai kuota pembuat gambar.',
      confirm: 'Susun alur'
    })
    if (!ok) return
    setPlanning('all')
    try {
      await flush()
      await Promise.all(targets.map((c) => flushShots(c.id)))
      const r = await window.api.story.allPictures(project.id, keepFirst)
      load(r.bundle)
      if (r.failed) toast('error', `${r.planned} klip disusun, ${r.failed} gagal: ${r.error ?? ''}`)
      else toast('success', `Alur gambar ${r.planned} klip disusun. Gambarnya sedang dibuat ulang.`)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setPlanning(null)
    }
  }

  const applyToAll = async (): Promise<void> => {
    const targets = clips.filter((c) => c.id !== clip.id && !(c.motionType === 'video' && c.videoAssetId))
    const dropped = targets.reduce((n, c) => n + c.shots.slice(count - 1).filter((s) => s.imageAssetId || s.videoAssetId).length, 0)
    const ok = await confirmDialog({
      title: `Pakai ${count} gambar di semua klip?`,
      body:
        `${targets.length} klip lain akan menampilkan ${count} gambar bergantian. Gambar yang belum ada dibuat lewat tombol Generate gambar di atas.` +
        (dropped ? ` ${dropped} gambar tambahan di klip lain dilepas karena melebihi jumlah ini.` : '') +
        ' Klip yang memakai video AI tidak berubah.',
      confirm: 'Terapkan'
    })
    if (!ok) return
    await Promise.all(targets.map((c) => saveShots(c.id, resized(c.shots, count))))
    toast('success', `Semua klip sekarang memakai ${count} gambar.`)
  }

  const update = (id: string, patch: Partial<Pick<ClipShot, 'prompt' | 'videoPrompt'>>): void => {
    void saveShots(
      clip.id,
      clip.shots.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      600
    )
  }

  const remove = (id: string): void => {
    if (editing === id) setEditing(null)
    void saveShots(
      clip.id,
      clip.shots.filter((s) => s.id !== id)
    )
  }

  const editingShot = clip.shots.find((s) => s.id === editing)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold">Gambar dalam klip</span>
        <span className="flex-1" />
        <Segmented
          size="sm"
          value={String(count)}
          onChange={(v) => void setCount(Number(v))}
          options={Array.from({ length: MAX_SHOTS }, (_, i) => ({ id: String(i + 1), label: `${i + 1}` }))}
        />
      </div>
      {count > 1 && (
        <>
          <p className="text-xs text-ink-2">
            Gambar berganti otomatis sepanjang klip ({secLabel(clip.durationMs)}), tepat di jeda antar kata, dengan pudar singkat.
            {shown < count && ` Klip ini terlalu pendek: hanya ${shown} gambar yang tampil (minimal ${secLabel(MIN_SHOT_SEC * 1000)} per gambar).`}
          </p>
          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <div
                {...pick(0)}
                className={cx(
                  'relative cursor-pointer overflow-hidden rounded-lg bg-sand outline-none focus-visible:ring-2 focus-visible:ring-accent',
                  frame,
                  selected === 0 ? 'border-2 border-accent' : 'border border-line-2 hover:border-ink-2'
                )}
              >
                {main || mainVideo ? (
                  <SlotMedia image={main} video={mainVideo} />
                ) : (
                  <span className="absolute inset-0 grid place-items-center text-xs text-muted">Belum ada</span>
                )}
                <span className="absolute left-1 top-1 rounded bg-ink/80 px-1.5 font-mono text-[11px] text-paper">1</span>
              </div>
              <SlotTime label={mainVideo ? 'Video utama' : 'Gambar utama'} span={planned[0]} />
              <div className="grid w-fit grid-cols-3 gap-1">
                <CopyVideoPrompt n={1} text={pasteableVideoPrompt(clip.visualPrompt, clip.videoPrompt)} />
                <ImportMenu
                  n={1}
                  hasVideo={!!mainVideo}
                  onImport={(kind) => void run(() => window.api.assets.importClip(clip.id, kind))}
                  // The video stays in the clip's history; the clip simply shows its image with a camera move again.
                  onDropVideo={() => updateClip(clip.id, { motionType: 'camera' })}
                />
                {main && <DownloadMenu icon="Unduh gambar 1" asset={main} fileBase={`${fileBase}-gambar-1`} />}
              </div>
            </div>
            {clip.shots.map((s, i) => {
              const n = i + 2
              const job = jobFor(jobs, 'image', { clipId: clip.id, shotId: s.id })
              const busy = isRunning(job)
              const image = s.imageAssetId ? assets[s.imageAssetId] : null
              const video = s.videoAssetId ? (assets[s.videoAssetId] ?? null) : null
              const at = planned[n - 1]
              return (
                <div key={s.id} className="flex flex-col gap-1">
                  <div
                    {...pick(n - 1)}
                    className={cx(
                      'relative cursor-pointer overflow-hidden rounded-lg bg-sand outline-none focus-visible:ring-2 focus-visible:ring-accent',
                      frame,
                      selected === n - 1
                        ? 'border-2 border-accent'
                        : image || video
                          ? 'border border-line-2 hover:border-ink-2'
                          : 'border border-dashed border-line-3 hover:border-ink-2',
                      n > shown && 'opacity-50'
                    )}
                  >
                    <SlotMedia image={image} video={video} />
                    {busy ? (
                      <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-paper/70 text-[11px] text-sun-ink">
                        <Spinner />
                        {Math.round((job?.progress ?? 0) * 100)}%
                      </span>
                    ) : (
                      !image && !video && <span className="absolute inset-0 grid place-items-center px-1 text-center text-[11px] text-muted">Belum ada gambar</span>
                    )}
                    <span className="absolute left-1 top-1 rounded bg-ink/80 px-1.5 font-mono text-[11px] text-paper">{n}</span>
                  </div>
                  {n > shown ? (
                    <span className="text-[11px] text-muted">Tidak tampil</span>
                  ) : (
                    <SlotTime label={video ? `Video ${n}` : `Gambar ${n}`} span={at} />
                  )}
                  <div className="grid w-fit grid-cols-3 gap-1">
                    <IconButton
                      label={image ? `Generate ulang gambar ${n}` : `Generate gambar ${n}`}
                      title={image ? `Generate ulang gambar ${n}` : `Generate gambar ${n}`}
                      size={28}
                      disabled={busy}
                      onClick={() => void run(() => window.api.generate.shotImage(clip.id, s.id))}
                    >
                      {image ? <RefreshCw className="size-3.5" /> : <Sparkles className="size-3.5" />}
                    </IconButton>
                    <ImportMenu
                      n={n}
                      hasVideo={!!video}
                      disabled={busy}
                      onImport={(kind) => void run(() => window.api.assets.importClip(clip.id, kind, s.id))}
                      onDropVideo={() => void run(() => window.api.clips.removeShotVideo(clip.id, s.id))}
                    />
                    <IconButton
                      label={`Prompt gambar ${n}`}
                      title={`Prompt gambar ${n}`}
                      size={28}
                      aria-pressed={editing === s.id}
                      onClick={() => setEditing(editing === s.id ? null : s.id)}
                    >
                      <Pencil className="size-3.5" />
                    </IconButton>
                    <CopyVideoPrompt n={n} text={pasteableVideoPrompt(s.prompt || clip.visualPrompt, s.videoPrompt)} />
                    {image && <DownloadMenu icon={`Unduh gambar ${n}`} asset={image} fileBase={`${fileBase}-gambar-${n}`} />}
                    <IconButton label={`Hapus gambar ${n}`} title={`Hapus gambar ${n}`} size={28} disabled={busy} onClick={() => remove(s.id)}>
                      <Trash2 className="size-3.5" />
                    </IconButton>
                  </div>
                  {job?.status === 'failed' && <span className="line-clamp-2 text-[11px] text-bad-ink">{job.error}</span>}
                </div>
              )
            })}
          </div>
          {editingShot && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold">Prompt gambar {clip.shots.indexOf(editingShot) + 2}</span>
              <AutoTextarea
                minRows={4}
                autoFocus
                value={editingShot.prompt}
                onChange={(e) => update(editingShot.id, { prompt: e.target.value })}
                aria-label={`Prompt gambar ${clip.shots.indexOf(editingShot) + 2}`}
                placeholder="Kosongkan agar AI menulisnya dari bagian narasi gambar ini saat Generate."
                className={cx(inputCls, 'py-2 text-[13px] leading-relaxed')}
              />
              <span className="text-xs text-muted">Arahan gerak video ada di bagian Gerak (klik gambarnya).</span>
            </div>
          )}
        </>
      )}
      {count > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <Menu
            trigger={(open) => (
              <Button size="sm" icon={<Sparkles className="size-4" />} loading={planning === 'clip'} disabled={planning !== null} onClick={open}>
                {planning === 'clip' ? `Menyusun alur${elapsed ? ` · ${elapsed}` : ''}` : 'Susun alur gambar'}
              </Button>
            )}
            items={[
              { label: `Susun ulang 1–${count}`, icon: <Sparkles className="size-4" />, run: () => void planClip(false) },
              { label: 'Gambar 1 tetap', icon: <Pencil className="size-4" />, run: () => void planClip(true) }
            ]}
          />
          <span className="text-xs text-muted">AI membagi narasi ke tiap gambar lalu membuat ulang gambarnya.</span>
        </div>
      )}
      {clips.length > 1 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <button type="button" onClick={() => void applyToAll()} className="text-xs font-semibold text-accent-dark hover:underline">
            Pakai {count} gambar di semua klip
          </button>
          {planning === 'all' ? (
            <span className="text-xs font-semibold text-sun-ink">
              Menyusun alur {allProgress ? `${allProgress.done}/${allProgress.total}` : ''}
              {elapsed ? ` · ${elapsed}` : ''}
            </span>
          ) : (
            <Menu
              trigger={(open) => (
                <button
                  type="button"
                  disabled={planning !== null}
                  onClick={open}
                  className="text-xs font-semibold text-accent-dark hover:underline disabled:opacity-50"
                >
                  Susun alur semua klip
                </button>
              )}
              items={[
                { label: 'Susun ulang semua', icon: <Sparkles className="size-4" />, run: () => void planAll(false) },
                { label: 'Gambar 1 tetap', icon: <Pencil className="size-4" />, run: () => void planAll(true) }
              ]}
            />
          )}
        </div>
      )}
    </div>
  )
}
