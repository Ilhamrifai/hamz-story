import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import {
  CAPTION_BOX_PAD,
  CAPTION_BOX_RADIUS,
  CAPTION_MARGIN,
  CAPTION_MAX_WIDTH,
  captionBlockAt,
  captionFontFile,
  captionScaleOf,
  captionWordsOf,
  layoutCaptionLines,
  roundedRectPath,
  POPPINS_CELL,
  displayWord,
  resolveCaption,
  timelineChunks,
  toCaptionPlace,
  type CaptionChunk,
  type CaptionPlace,
  type ResolvedCaption
} from '@shared/captions'
import { cameraPerspective, cropOffset, TRANSITIONS, transitionSecOf } from '@shared/motion'
import { getStyle } from '@shared/styles'
import { getVoiceFx } from '@shared/voiceFx'
import { audioFadeFilters, musicFades, soundEffectLanes } from '@shared/audioMix'
import { allSoundEffects } from '@shared/motionSound'
import { hikmahExportProblem } from '@shared/hikmahCheck'
import { gameplayBackground, gameplayFocus, gameplaySourceSec } from '@shared/gameplay'
import { duckPoints, duckVolumeExpr, musicDuckSpans, soundKindOf } from '@shared/ducking'
import { SHOT_FADE_SEC, clipCaptionWords, clipShots, musicSpan, usesShots, voiceSpan } from '@shared/timeline'
import { anchorOffset, contrastColor, overlayEnd, overlayFxOf, overlayMotionExprs, resolveOverlayCues, sceneLabelOverlays, textEffects } from '@shared/overlays'
import type { Asset, CameraFocus, Clip, ExportOptions, ImageOverlay, Job, ProjectBundle, TextOverlay } from '@shared/types'
import { emit } from './events'
import { runJob, type TaskCtx } from './jobs'
import { fontMeasure } from './fontMetrics'
import { assetAbsPath, binPath, dataDir, fontsDir } from './paths'
import { clipsOf, getBundle, getProject, insertJob, touchProject } from './repo'
import { prepareMotionSounds } from './motionSounds'
import { copyThumbnailNextTo } from './thumbnail'
import { upscaleImage, upscalerReady } from './upscaler'
import { voiceWithFx } from './voiceFx'
import { writeSourceNotes } from './research'
import { writeUploadKit } from './uploadKit'
import { chooseVideoEncoder, cpuVideoEncoder, segmentVideoEncoder, SEGMENT_THREADS, type VideoEncoder } from './videoEncoder'

export function ffmpegPath(): string {
  if (!ffmpegStatic) throw new Error('FFmpeg tidak ditemukan di aplikasi')
  return binPath(ffmpegStatic)
}

function outputSize(aspect: '16:9' | '9:16', res: ExportOptions['resolution']): { w: number; h: number } {
  const long = res === 720 ? 1280 : res === 1080 ? 1920 : res === 1440 ? 2560 : 3840
  const short = res
  return aspect === '16:9' ? { w: long, h: short } : { w: short, h: long }
}

const EXPORT_BATCH_SIZE = 8

class FfmpegError extends Error {
  constructor(message: string, readonly details: string) {
    super(message)
  }
}

function hardwareEncoderFailed(error: unknown): boolean {
  return error instanceof FfmpegError
    && !/no space left|permission denied|error opening input|no such file or directory/i.test(error.details)
    && /h264_(amf|qsv|nvenc)|\bAMF\b|\bMFX\b|\bNVENC\b|device.*(lost|failed)|no capable devices/i.test(error.details)
}

/** Runs ffmpeg in `cwd`, reporting progress from its `time=` output against `totalSec`. */
export function runFfmpeg(args: string[], cwd: string, signal: AbortSignal, totalSec?: number, onProgress?: (f: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error('Dibatalkan'))
    // Decoder threads multiply per input, otherwise a large project starts hundreds of H.264 workers.
    const bounded = args.flatMap((arg) => arg === '-i' ? ['-threads', '1', arg] : [arg])
    const p = spawn(ffmpegPath(), ['-hide_banner', '-y', '-filter_threads', '2', '-filter_complex_threads', '2', ...bounded], { cwd, windowsHide: true })
    let tail = ''
    const onAbort = (): void => {
      p.kill('SIGKILL')
    }
    signal.addEventListener('abort', onAbort)
    p.stderr.on('data', (d: Buffer) => {
      const s = d.toString()
      tail = (tail + s).slice(-16000)
      if (totalSec && onProgress) {
        const m = [...tail.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)].at(-1)
        if (m) onProgress(Math.min(1, (+m[1] * 3600 + +m[2] * 60 + +m[3]) / totalSec))
      }
    })
    p.on('error', reject)
    p.on('close', (code) => {
      signal.removeEventListener('abort', onAbort)
      if (signal.aborted) return reject(new Error('Dibatalkan'))
      if (code === 0) resolve()
      else if (/cannot allocate memory|could not allocate memory|out of memory/i.test(tail)) {
        reject(new Error('Memori tidak cukup saat merender video. Tutup aplikasi lain yang berat atau coba ekspor dengan resolusi lebih rendah.'))
      } else reject(new FfmpegError(`FFmpeg gagal (kode ${code}): ${tail.split('\n').slice(-6).join(' ').trim()}`, tail))
    })
  })
}

// ---------- captions ----------

const FONT_BY_WEIGHT: Record<number, { name: string; bold: number }> = {
  500: { name: 'Poppins Medium', bold: 0 },
  600: { name: 'Poppins SemiBold', bold: 0 },
  700: { name: 'Poppins', bold: -1 },
  800: { name: 'Poppins ExtraBold', bold: 0 }
}

/** #RRGGBB + opacity → ASS &HAABBGGRR */
export function assColor(hex: string, opacity = 1): string {
  const h = hex.replace('#', '')
  const a = Math.round((1 - opacity) * 255)
    .toString(16)
    .padStart(2, '0')
  return `&H${a}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase()
}

export function assInlineColor(hex: string): string {
  const h = hex.replace('#', '')
  return `&H${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}&`.toUpperCase()
}

export function assTime(sec: number): string {
  const cs = Math.max(0, Math.round(sec * 100))
  const h = Math.floor(cs / 360000)
  const m = Math.floor((cs % 360000) / 6000)
  const s = Math.floor((cs % 6000) / 100)
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}

function srtTime(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000))
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`
}

export const escapeAss = (t: string): string => t.replace(/\\/g, '\\\\').replace(/[{}]/g, '')

export interface CaptionTrack {
  chunks: CaptionChunk[]
  style: ResolvedCaption
  pos: string
  /** A dragged spot; when set it replaces pos. */
  place: CaptionPlace | null
  sizeScale: number
}

/** Overlay text styles; each line then sets its own size, colors and position with override tags. */
const OVERLAY_STYLES = [
  'Style: OvPlain,Poppins,48,&H00FFFFFF,&H00FFFFFF,&H00000000,&H8F000000,-1,0,0,0,100,100,0,0,1,0,2,5,0,0,0,1',
  'Style: OvOutline,Poppins,48,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,3,0,5,0,0,0,1',
  'Style: OvBox,Poppins,48,&H00FFFFFF,&H00FFFFFF,&HFF000000,&H26000000,-1,0,0,0,100,100,0,0,4,12,0,5,0,0,0,1'
]

/** One Dialogue line per text overlay, placed with \an (anchor) and \pos like the editor preview. */
function overlayEvents(texts: TextOverlay[], total: number, w: number, h: number): string[] {
  const out: string[] = []
  for (const o of texts) {
    const end = overlayEnd(o, total)
    if (end <= o.start || !o.text.trim()) continue
    const px = o.size * h
    const fs = Math.max(8, Math.round(px * POPPINS_CELL))
    const fx = textEffects(o.style, px)
    const style = o.style === 'box' ? 'OvBox' : o.style === 'outline' ? 'OvOutline' : 'OvPlain'
    const tags = [
      `\\an${o.anchor}`,
      `\\pos(${Math.round(o.x * w)},${Math.round(o.y * h)})`,
      '\\q2',
      `\\fs${fs}`,
      o.bold ? '\\fnPoppins\\b1' : '\\fnPoppins Medium\\b0',
      `\\c${assInlineColor(o.color)}`
    ]
    if (o.style === 'box') tags.push(`\\bord${fx.pad}`, `\\4c${assInlineColor(contrastColor(o.color))}`, '\\4a&H26&')
    if (o.style === 'outline') tags.push(`\\bord${fx.outline}`, `\\3c${assInlineColor(contrastColor(o.color))}`)
    if (o.style === 'plain') tags.push('\\bord0', `\\shad${fx.shadow}`)
    const text = escapeAss(o.text).replace(/\r?\n/g, '\\N')
    out.push(`Dialogue: 2,${assTime(o.start)},${assTime(end)},${style},,0,0,0,,{${tags.join('')}}${text}`)
  }
  return out
}

/**
 * The subtitle file burned into the video: optional captions (box on layer 0, text on 1) and overlay text above them
 * (layer 2). `extra` adds a caller's own styles and events (the Clipper's translated line).
 */
export function buildAss(captions: CaptionTrack | null, texts: TextOverlay[], total: number, w: number, h: number, extra: { styles: string[]; events: string[] } = { styles: [], events: [] }): string {
  const lines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${w}`,
    `PlayResY: ${h}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    ...(captions ? captionStyleLines(captions, w, h) : []),
    ...OVERLAY_STYLES,
    ...extra.styles,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...(captions ? captionEvents(captions, w, h) : []),
    ...overlayEvents(texts, total, w, h),
    ...extra.events
  ]
  return lines.join('\n') + '\n'
}

/** Caption size in pixels (one em), the vertical margin and the box padding for a frame of height h. */
function captionMetrics({ style, sizeScale }: CaptionTrack, h: number): { px: number; marginV: number; pad: number } {
  const px = style.size * h * sizeScale
  return { px, marginV: Math.round(h * CAPTION_MARGIN), pad: style.box ? px * CAPTION_BOX_PAD : 0 }
}

function captionStyleLines(track: CaptionTrack, w: number, h: number): string[] {
  const { style, pos } = track
  // Poppins comes in several weight files; the other caption fonts have a single one.
  const font = style.fontInfo.id === 'poppins' ? (FONT_BY_WEIGHT[style.weight] ?? FONT_BY_WEIGHT[700]) : { name: style.fontInfo.family, bold: 0 }
  const { px, marginV } = captionMetrics(track, h)
  const size = Math.round(px * style.fontInfo.cell)
  const boxed = !!style.box
  const align = pos === 'atas' ? 8 : pos === 'tengah' ? 5 : 2
  // A boxed caption is plain text over its own rounded box (CapBox); libass can only draw square boxes.
  const outline = boxed ? 0 : Math.max(1, Math.round(style.outline * h))
  const outlineColor = boxed ? '&HFF000000' : assColor(style.outlineColor)
  const side = Math.round((w * (1 - CAPTION_MAX_WIDTH)) / 2)
  const lines = [
    `Style: Cap,${font.name},${size},${assColor(style.color)},${assColor(style.color)},${outlineColor},&HFF000000,${font.bold},0,0,0,100,100,0,0,1,${outline},0,${align},${side},${side},${marginV},1`
  ]
  if (boxed) lines.push(`Style: CapBox,${font.name},${size},${assColor(style.box!, style.boxAlpha)},&H00FFFFFF,&HFF000000,&HFF000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`)
  return lines
}

function captionEvents(track: CaptionTrack, w: number, h: number): string[] {
  const { chunks, style, pos, place } = track
  const { px, marginV, pad } = captionMetrics(track, h)
  const measure = fontMeasure(join(fontsDir(), captionFontFile(style)))
  const lineH = px * style.fontInfo.cell
  const lines: string[] = []
  const base = assInlineColor(style.color)
  const hl = assInlineColor(style.highlight)
  const highlight = style.highlight.toLowerCase() !== style.color.toLowerCase()
  chunks.forEach((c, i) => {
    const next = chunks[i + 1]
    const holdUntil = next ? Math.min(next.start, c.end + 0.6) : c.end + 0.6
    const shown = c.words.map((x) => displayWord(x.text, style))
    // The same line breaks as the preview, written out so libass does not wrap on its own.
    const layout = layoutCaptionLines(shown, (t) => measure(t) * px, w * CAPTION_MAX_WIDTH)
    const breaks = new Set<number>()
    let count = 0
    for (const l of layout.slice(0, -1)) breaks.add((count += l.length))
    const words = shown.map((t) => escapeAss(t))
    const textW = Math.max(...layout.map((l) => measure(l.join(' ')) * px))
    const textH = layout.length * lineH
    // A dragged caption is centred on its block with \an5, the way the preset middle position already lines up.
    const at = place ? captionBlockAt(place, { w: textW, h: textH, pad }, { w, h }) : null
    const anchor = at ? `{\\an5\\pos(${Math.round(at.left + textW / 2)},${Math.round(at.top + textH / 2)})}` : ''
    const textOf = (color: (k: number) => string): string =>
      anchor + words.map((_, k) => `${k === 0 ? '' : breaks.has(k) ? '\\N' : ' '}${color(k)}`).join('')

    if (style.box) {
      const top = at ? at.top : pos === 'atas' ? marginV : pos === 'tengah' ? (h - textH) / 2 : h - marginV - textH
      const left = at ? at.left : w / 2 - textW / 2
      const path = roundedRectPath(left - pad, top - pad, left + textW + pad, top + textH + pad, px * CAPTION_BOX_RADIUS)
      lines.push(`Dialogue: 0,${assTime(c.start)},${assTime(holdUntil)},CapBox,,0,0,0,,{\\an7\\pos(0,0)\\p1}${path}`)
    }
    if (!highlight) {
      lines.push(`Dialogue: 1,${assTime(c.start)},${assTime(holdUntil)},Cap,,0,0,0,,${textOf((k) => words[k])}`)
      return
    }
    c.words.forEach((wd, j) => {
      const start = j === 0 ? c.start : wd.start
      const end = j + 1 < c.words.length ? c.words[j + 1].start : holdUntil
      if (end <= start) return
      lines.push(`Dialogue: 1,${assTime(start)},${assTime(end)},Cap,,0,0,0,,${textOf((k) => (k === j ? `{\\c${hl}}${words[k]}{\\c${base}}` : words[k]))}`)
    })
  })
  return lines
}

function buildSrt(chunks: CaptionChunk[]): string {
  return (
    chunks
      .map((c, i) => {
        const next = chunks[i + 1]
        const end = next ? Math.min(next.start, c.end + 0.6) : c.end + 0.6
        return `${i + 1}\n${srtTime(c.start)} --> ${srtTime(end)}\n${c.words.map((w) => w.text).join(' ')}\n`
      })
      .join('\n') + '\n'
  )
}

// ---------- timeline ----------

interface Segment {
  clip: Clip
  start: number
  own: number
  overlap: number
  /** Extra frames rendered past the transition, so xfade never runs out of the first clip. */
  pad: number
  transition: string
}

/**
 * Places clips on whole frames. xfade stops the whole video when the first clip ends before the transition
 * offset, which happens with a one-frame cut whose offset falls between two frames. Frame-aligned starts
 * plus two spare frames per segment keep every transition inside the footage.
 */
function planSegments(clips: Clip[], fps: number): Segment[] {
  let t = 0
  const frames = clips.map((clip) => {
    const startF = Math.round(t * fps)
    t += clip.durationMs / 1000
    return { startF, endF: Math.max(startF + 1, Math.round(t * fps)) }
  })
  return clips.map((clip, i) => {
    const { startF, endF } = frames[i]
    const last = i === clips.length - 1
    const tr = TRANSITIONS.find((x) => x.id === clip.transition)
    let overlapF = 0
    if (!last) {
      // The clip's own transition length, never longer than either clip it joins.
      const room = Math.max(1, Math.min(endF - startF, frames[i + 1].endF - frames[i + 1].startF) - 1)
      overlapF = tr?.ffmpeg ? Math.min(room, Math.max(1, Math.round(transitionSecOf(clip) * fps))) : 1
    }
    return {
      clip,
      start: startF / fps,
      own: (endF - startF) / fps,
      overlap: overlapF / fps,
      pad: last ? 0 : 2 / fps,
      transition: tr?.ffmpeg ?? 'fade'
    }
  })
}

/**
 * The size a camera move is rendered at before the final scale: the source's own detail, cropped to the frame,
 * so the move resamples real pixels once. Never below the output size, and at most twice it.
 */
function workSize(srcW: number | null | undefined, srcH: number | null | undefined, size: { w: number; h: number }): { w: number; h: number } {
  if (!srcW || !srcH) return size
  const aspect = size.w / size.h
  const cropW = srcW / srcH > aspect ? srcH * aspect : srcW
  const f = Math.min(2, Math.max(1, cropW / size.w))
  return { w: Math.round((size.w * f) / 2) * 2, h: Math.round((size.h * f) / 2) * 2 }
}

/** Scale and crop to the work size, the camera move, then down to the output size. */
function cameraChain(
  cam: string | null,
  work: { w: number; h: number },
  size: { w: number; h: number },
  between: string[] = [],
  crop: CameraFocus | null = null
): string {
  return [
    `scale=${work.w}:${work.h}:force_original_aspect_ratio=increase:flags=lanczos`,
    // Which part of a picture that does not fit shows, as in the preview's object-position (cropCss).
    `crop=${work.w}:${work.h}:${cropOffset(crop)}`,
    'setsar=1',
    ...between,
    ...(cam ? [cam] : []),
    ...(work.w !== size.w || work.h !== size.h ? [`scale=${size.w}:${size.h}:flags=lanczos`, 'setsar=1'] : []),
    'format=yuv420p'
  ].join(',')
}

/** An audio length to assume when an older asset never recorded its duration. */
const UNKNOWN_AUDIO_MS = 10 * 60 * 1000

function assetOf(bundle: ProjectBundle, id: string | null): Asset | undefined {
  return id ? bundle.assets.find((a) => a.id === id) : undefined
}

async function renderSegment(
  bundle: ProjectBundle,
  seg: Segment,
  index: number,
  opts: ExportOptions,
  size: { w: number; h: number },
  tmp: string,
  signal: AbortSignal,
  sharp: Map<string, Sharpened>,
  encoder: VideoEncoder,
  sample = false
): Promise<string> {
  const { clip } = seg
  const out = `seg_${String(index).padStart(3, '0')}${sample ? '-sample' : ''}.mp4`
  const len = seg.own + seg.overlap + seg.pad
  const frames = Math.max(1, Math.round(len * opts.fps))
  const outputFrames = sample ? Math.min(frames, 2 * opts.fps) : frames
  // A clip with further pictures plays them in turn below, its own video being picture 1.
  const video = clip.motionType === 'video' && !usesShots(clip) ? assetOf(bundle, clip.videoAssetId) : undefined
  const enc = ['-an', ...encoder.args, '-r', String(opts.fps)]
  if (video) {
    const cam = cameraPerspective(clip.videoCamera, clip.videoStrength, Math.max(2, Math.round(seg.own * opts.fps)), opts.fps)
    const work = cam ? workSize(video.width, video.height, size) : size
    const vf = cameraChain(cam, work, size, [`fps=${opts.fps}`, `tpad=stop_mode=clone:stop_duration=${len.toFixed(3)}`], clip.cropPos)
    // A video trimmed on the timeline starts that far into its file.
    const from = clip.mediaInMs > 0 ? ['-ss', (clip.mediaInMs / 1000).toFixed(3)] : []
    await runFfmpeg([...from, '-i', assetAbsPath(bundle.project.id, video.localPath), '-vf', vf, '-frames:v', String(outputFrames), ...enc, out], tmp, signal)
    return out
  }
  // The clip's pictures one after another, changing where the preview changes them (shared clipShots).
  const audio = assetOf(bundle, clip.audioAssetId)
  const words = audio ? clipCaptionWords(clip, audio.meta.words ?? [], audio.durationMs ?? UNKNOWN_AUDIO_MS).words : []
  const shots = clipShots(clip, words)
  const name = `Klip ${String(index + 1).padStart(2, '0')} (“${clip.title}”)`
  // A Roblox Story clip without its own picture shows the gameplay recording, continuing where the last clip left it.
  const bg = gameplayBackground(bundle.project.editor)
  const bgAsset = bg ? assetOf(bundle, bg.assetId) : undefined
  if (!shots.length && bg && bgAsset) {
    const from = gameplaySourceSec(bg, bgAsset.durationMs, seg.start)
    const vf = cameraChain(null, size, size, [`fps=${opts.fps}`], gameplayFocus(bg))
    await runFfmpeg(['-stream_loop', '-1', '-ss', from.toFixed(3), '-i', assetAbsPath(bundle.project.id, bgAsset.localPath), '-vf', vf, '-frames:v', String(outputFrames), ...enc, out], tmp, signal)
    return out
  }
  if (!shots.length) throw new Error(`${name} belum punya gambar.`)
  const ownFrames = Math.max(2, Math.round(seg.own * opts.fps))
  const fadeF = Math.max(1, Math.round(SHOT_FADE_SEC * opts.fps))
  const inputs: string[] = []
  const chains: string[] = []
  const offsets: number[] = []
  shots.forEach((s, k) => {
    const image = assetOf(bundle, s.assetId)
    if (!image) throw new Error(`Gambar ${k + 1} ${name} tidak ditemukan.`)
    const last = k === shots.length - 1
    const startF = Math.round(s.start * opts.fps)
    const endF = last ? ownFrames : Math.round(s.end * opts.fps)
    // Each picture runs past its end by the cross-fade, and the last one to the end of the segment.
    const lenF = last ? frames - startF : endF - startF + fadeF
    if (s.videoAssetId) {
      // An imported video plays from its in-point as it is (no camera move); a short one holds its last frame.
      const lenSec = (lenF / opts.fps).toFixed(3)
      inputs.push(...(s.mediaInSec > 0 ? ['-ss', s.mediaInSec.toFixed(3)] : []), '-t', lenSec, '-i', assetAbsPath(bundle.project.id, image.localPath))
      chains.push(cameraChain(null, size, size, [`fps=${opts.fps}`, `tpad=stop_mode=clone:stop_duration=${lenSec}`], s.cropPos))
      if (k > 0) offsets.push(startF / opts.fps)
      return
    }
    const cam = cameraPerspective(s.cameraPreset, s.motionStrength, Math.max(2, endF - startF), opts.fps, s.cameraFocus)
    // The Real-ESRGAN copy has the same picture with more detail; the frame and camera move do not change.
    const src = sharp.get(image.id)
    inputs.push('-loop', '1', '-framerate', String(opts.fps), '-t', (lenF / opts.fps).toFixed(3), '-i', src?.path ?? assetAbsPath(bundle.project.id, image.localPath))
    chains.push(cameraChain(cam, cam ? workSize(src?.w ?? image.width, src?.h ?? image.height, size) : size, size, [], s.cropPos))
    if (k > 0) offsets.push(startF / opts.fps)
  })
  const filter =
    shots.length === 1
      ? ['-vf', chains[0]]
      : [
          '-filter_complex',
          [
            ...chains.map((c, k) => `[${k}:v]${c}[s${k}]`),
            ...offsets.map(
              (o, k) => `[${k === 0 ? 's0' : `x${k}`}][s${k + 1}]xfade=transition=fade:duration=${(fadeF / opts.fps).toFixed(4)}:offset=${o.toFixed(4)}[x${k + 1}]`
            )
          ].join(';'),
          '-map',
          `[x${offsets.length}]`
        ]
  await runFfmpeg([...inputs, ...filter, '-frames:v', String(outputFrames), ...enc, out], tmp, signal)
  return out
}

/** A Real-ESRGAN copy of a clip picture and its size. */
type Sharpened = { path: string; w: number; h: number }

type VideoPart = Pick<Segment, 'start' | 'own' | 'overlap' | 'pad' | 'transition'> & { file: string }

/** Rebase transition offsets for a batch without changing the frame plan or its trailing transition footage. */
function transitionGraph(parts: VideoPart[]): { graph: string[]; output: string } {
  const graph: string[] = []
  let output = '[0:v]'
  parts.slice(0, -1).forEach((part, i) => {
    const label = `[x${i}]`
    graph.push(`${output}[${i + 1}:v]xfade=transition=${part.transition}:duration=${part.overlap.toFixed(6)}:offset=${(parts[i + 1].start - parts[0].start).toFixed(6)}${label}`)
    output = label
  })
  return { graph, output }
}

/** Keep at most eight video decoders open, even for projects with hundreds of clips. */
async function groupVideoParts(parts: VideoPart[], opts: ExportOptions, tmp: string, ctx: TaskCtx): Promise<VideoPart[]> {
  let level = 0
  let levels = 0
  for (let count = parts.length; count > EXPORT_BATCH_SIZE; count = Math.ceil(count / EXPORT_BATCH_SIZE)) levels++
  const totalWork = parts.reduce((sum, part) => sum + part.own, 0) * levels
  let completedWork = 0
  while (parts.length > EXPORT_BATCH_SIZE) {
    const grouped: VideoPart[] = []
    for (let i = 0; i < parts.length; i += EXPORT_BATCH_SIZE) {
      const batch = parts.slice(i, i + EXPORT_BATCH_SIZE)
      if (batch.length === 1) {
        grouped.push(batch[0])
        completedWork += batch[0].own
        continue
      }
      const last = batch[batch.length - 1]
      const own = last.start + last.own - batch[0].start
      const len = own + last.overlap + last.pad
      const file = `joined_${level}_${i}.mp4`
      const { graph, output } = transitionGraph(batch)
      // xfade works in 4:4:4. Lossless intermediate files preserve those pixels through further batches.
      graph.push(`${output}format=yuv444p[vout]`)
      const message = `Menggabungkan kelompok klip ${Math.floor(i / EXPORT_BATCH_SIZE) + 1} dari ${Math.ceil(parts.length / EXPORT_BATCH_SIZE)} (tahap ${level + 1})`
      const progress = (f: number): void => ctx.progress(0.53 + 0.07 * Math.min(1, (completedWork + own * f) / totalWork), message)
      progress(0)
      await runFfmpeg([
        ...batch.flatMap((part) => ['-i', part.file]), '-filter_complex', graph.join(';'), '-map', '[vout]',
        '-an', '-c:v', 'libx264', '-threads', String(SEGMENT_THREADS), '-preset', 'veryfast', '-crf', '0', '-pix_fmt', 'yuv444p',
        '-r', String(opts.fps), '-t', len.toFixed(6), file
      ], tmp, ctx.signal, len, progress)
      progress(1)
      completedWork += own
      grouped.push({ file, start: batch[0].start, own, overlap: last.overlap, pad: last.pad, transition: last.transition })
      for (const part of batch) rmSync(join(tmp, part.file), { force: true })
    }
    parts = grouped
    level++
  }
  ctx.progress(0.60, 'Menyiapkan suara dan caption')
  return parts
}

/** Mix short stretches of narration, so each adelay buffers only its batch rather than the entire movie. */
async function renderNarration(bundle: ProjectBundle, segs: Segment[], withFx: Map<string, string>, tmp: string, ctx: TaskCtx): Promise<string | null> {
  const voices = segs.flatMap((s) => {
    const audio = assetOf(bundle, s.clip.audioAssetId)
    if (!audio) return []
    const span = voiceSpan(s.clip, audio.durationMs ?? UNKNOWN_AUDIO_MS)
    if (span.playMs <= 0) return []
    return [{ s, audio, span, start: Math.round(s.start * 1000 + span.startMs) * 48 }]
  })
  if (!voices.length) return null
  const files: string[] = []
  for (let i = 0; i < segs.length; i += EXPORT_BATCH_SIZE) {
    const batch = segs.slice(i, i + EXPORT_BATCH_SIZE)
    const first = Math.round(batch[0].start * 48000)
    const last = batch[batch.length - 1]
    const end = Math.round((last.start + last.own) * 48000)
    const args: string[] = []
    const graph: string[] = []
    const labels: string[] = []
    for (const { s, audio, span, start } of voices) {
      const voiceEnd = start + Math.round(span.playMs * 48)
      if (voiceEnd <= first || start >= end) continue
      const index = labels.length
      args.push('-i', withFx.get(audio.id) ?? assetAbsPath(bundle.project.id, audio.localPath))
      const cut = span.playMs < span.lengthMs ? `,afade=t=out:st=${Math.max(0, span.playMs / 1000 - 0.06).toFixed(3)}:d=0.06` : ''
      const db = (bundle.project.editor.voiceVolumeDb ?? 0) + (s.clip.voiceGainDb ?? 0)
      const gain = Math.abs(db) > 0.01 ? `,volume=${db.toFixed(2)}dB` : ''
      // Include a voice crossing a batch edge on both sides, at the same sample position and fade phase.
      const skip = Math.max(0, first - start)
      const delay = Math.max(0, start - first)
      graph.push(`[${index}:a]atrim=start=${(span.inMs / 1000).toFixed(3)}:end=${((span.inMs + span.playMs) / 1000).toFixed(3)},asetpts=PTS-STARTPTS${cut},aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo${gain},atrim=start_sample=${skip},asetpts=PTS-STARTPTS,adelay=${delay}S|${delay}S[a${index}]`)
      labels.push(`[a${index}]`)
    }
    const samples = end - first
    graph.push(labels.length
      ? `${labels.join('')}amix=inputs=${labels.length}:normalize=0:dropout_transition=0,apad,atrim=end_sample=${samples}[out]`
      : `anullsrc=r=48000:cl=stereo,atrim=end_sample=${samples}[out]`)
    const file = `voice_${i}.wav`
    ctx.progress(0.60 + 0.035 * (i / segs.length), `Menyiapkan narasi ${Math.min(i + EXPORT_BATCH_SIZE, segs.length)} dari ${segs.length} klip`)
    await runFfmpeg([...args, '-filter_complex', graph.join(';'), '-map', '[out]', '-c:a', 'pcm_f32le', '-ar', '48000', file], tmp, ctx.signal)
    files.push(file)
  }
  writeFileSync(join(tmp, 'voices.txt'), files.map((file) => `file '${file}'`).join('\n'), 'utf8')
  const out = 'narration.wav'
  await runFfmpeg(['-f', 'concat', '-safe', '0', '-i', 'voices.txt', '-c:a', 'copy', out], tmp, ctx.signal)
  for (const file of files) rmSync(join(tmp, file), { force: true })
  return out
}

/** Render effects in short windows and bounded input groups; long timelines must not buffer every delay. */
async function renderSoundEffects(bundle: ProjectBundle, total: number, tmp: string, ctx: TaskCtx): Promise<string | null> {
  const assets = Object.fromEntries(bundle.assets.map((a) => [a.id, a]))
  const effects = soundEffectLanes(allSoundEffects(bundle.project.editor, bundle.clips, assets), assets, total).flat()
  if (!effects.length) return null
  const files: string[] = []
  const totalSamples = Math.round(total * 48000)
  const windowSamples = 30 * 48000
  for (let first = 0; first < totalSamples; first += windowSamples) {
    const end = Math.min(totalSamples, first + windowSamples)
    const samples = end - first
    const active = effects.filter(({ span }) => Math.round(span.startSec * 48000) < end && Math.round(span.endSec * 48000) > first)
    let previous: string | null = null
    for (let offset = 0; offset < Math.max(1, active.length); offset += EXPORT_BATCH_SIZE - 1) {
      const args: string[] = []
      const graph: string[] = []
      const labels: string[] = []
      if (previous) {
        args.push('-i', previous)
        graph.push('[0:a]anull[a0]')
        labels.push('[a0]')
      }
      for (const { effect, span } of active.slice(offset, offset + EXPORT_BATCH_SIZE - 1)) {
        const index = labels.length
        const start = Math.round(span.startSec * 48000)
        const skip = Math.max(0, first - start)
        const delay = Math.max(0, start - first)
        args.push('-i', assetAbsPath(bundle.project.id, assets[effect.assetId].localPath))
        const filters = [
          'aresample=48000', 'aformat=sample_fmts=fltp:channel_layouts=stereo',
          `atrim=start_sample=${Math.round(span.inSec * 48000)}:end_sample=${Math.round((span.inSec + span.endSec - span.startSec) * 48000)}`,
          'asetpts=PTS-STARTPTS', `volume=${span.volumeDb}dB`, ...audioFadeFilters(span),
          `atrim=start_sample=${skip}`, 'asetpts=PTS-STARTPTS', `adelay=${delay}S|${delay}S`
        ]
        graph.push(`[${index}:a]${filters.join(',')}[a${index}]`)
        labels.push(`[a${index}]`)
      }
      graph.push(labels.length
        ? `${labels.join('')}amix=inputs=${labels.length}:normalize=0:dropout_transition=0,apad,atrim=end_sample=${samples}[out]`
        : `anullsrc=r=48000:cl=stereo,atrim=end_sample=${samples}[out]`)
      const file = `effects_${first}_${offset}.wav`
      ctx.progress(0.635, `Menyiapkan efek suara ${Math.round(first / 48000)}–${Math.round(end / 48000)} dtk`)
      await runFfmpeg([...args, '-filter_complex', graph.join(';'), '-map', '[out]', '-c:a', 'pcm_f32le', '-ar', '48000', file], tmp, ctx.signal)
      if (previous) rmSync(join(tmp, previous), { force: true })
      previous = file
    }
    files.push(previous!)
  }
  writeFileSync(join(tmp, 'effects.txt'), files.map((file) => `file '${file}'`).join('\n'), 'utf8')
  const output = 'sound-effects.wav'
  await runFfmpeg(['-f', 'concat', '-safe', '0', '-i', 'effects.txt', '-c:a', 'copy', output], tmp, ctx.signal)
  for (const file of files) rmSync(join(tmp, file), { force: true })
  return output
}

/** The exported file, plus where each clip starts in it (for chapters) and its length. */
interface Rendered {
  outPath: string
  bundle: ProjectBundle
  starts: number[]
  total: number
}

async function renderProject(ctx: TaskCtx, projectId: string, opts: ExportOptions): Promise<Rendered> {
  // Exporting without opening the editor must still include the motion sounds; a missing sound never blocks a video.
  try {
    await prepareMotionSounds(projectId)
  } catch (e) {
    console.warn('[export] motion sounds', (e as Error).message)
  }
  const bundle = getBundle(projectId)
  if (!bundle.clips.length) throw new Error('Proyek belum punya klip')
  const size = outputSize(bundle.project.aspectRatio, opts.resolution)
  const tmp = join(dataDir(), 'tmp', `export-${ctx.jobId}`)
  mkdirSync(tmp, { recursive: true })
  try {
    const segs = planSegments(bundle.clips, opts.fps)
    const total = segs.reduce((n, s) => n + s.own, 0)

    // 0. pictures smaller than the output, redrawn sharper by Real-ESRGAN; one at a time, as each fills the GPU
    const sharp = new Map<string, Sharpened>()
    if (opts.upscale && upscalerReady()) {
      const realistic = getStyle(bundle.project.styleId).category === 'realistis'
      const ids = [
        // Only pictures shown as stills; one that plays a video needs no sharper image.
        ...new Set(
          segs.flatMap((s) => [
            ...(s.clip.motionType === 'video' && assetOf(bundle, s.clip.videoAssetId) ? [] : [s.clip.imageAssetId]),
            ...s.clip.shots.filter((x) => !x.videoAssetId).map((x) => x.imageAssetId)
          ])
        )
      ].filter((id): id is string => !!id)
      for (const [k, id] of ids.entries()) {
        ctx.progress(0.01 + 0.2 * (k / ids.length), `Mempertajam gambar ${k + 1} dari ${ids.length} (Real-ESRGAN)`)
        const image = assetOf(bundle, id)
        const r = image ? await upscaleImage(image, size, realistic, ctx.signal) : null
        if (r) sharp.set(id, r)
      }
    }
    const from = sharp.size ? 0.21 : 0.03

    // 1. Probe the segment profile, then time the real camera/filter chain before choosing its encoder.
    ctx.progress(from, 'Memeriksa akselerasi render klip')
    let segmentEncoder = await chooseVideoEncoder(ffmpegPath(), tmp, ctx.signal, size, opts.fps, opts.hardwareEncoding !== false, 'segment')
    const cpuSegment = segmentVideoEncoder(cpuVideoEncoder(opts.resolution))
    if (segmentEncoder.codec !== 'libx264') {
      const benchmark = async (selected: VideoEncoder): Promise<number> => {
        ctx.progress(from, `Menguji kecepatan render klip (${selected.label})`)
        const start = performance.now()
        const sample = await renderSegment(bundle, segs[0], 0, opts, size, tmp, ctx.signal, sharp, selected, true)
        rmSync(join(tmp, sample), { force: true })
        return performance.now() - start
      }
      try {
        const gpuMs = await benchmark(segmentEncoder)
        const cpuMs = await benchmark(cpuSegment)
        console.info(`[export] Uji encoder klip ${segmentEncoder.label}: ${Math.round(gpuMs)} ms; CPU: ${Math.round(cpuMs)} ms.`)
        if (cpuMs < gpuMs * 0.9) segmentEncoder = cpuSegment
      } catch (error) {
        if (ctx.signal.aborted || !hardwareEncoderFailed(error)) throw error
        console.warn(`[export] Uji encoder klip ${segmentEncoder.label} gagal; memakai CPU.`)
        segmentEncoder = cpuSegment
      } finally {
        rmSync(join(tmp, 'seg_000-sample.mp4'), { force: true })
      }
    }
    console.info(`[export] Encoder klip: ${segmentEncoder.label}.`)
    const files: string[] = new Array(segs.length)
    let done = 0
    let next = 0
    let segmentFailed = false
    const worker = async (): Promise<void> => {
      try {
        while (next < segs.length && !segmentFailed) {
          const i = next++
          const selected = segmentEncoder
          try {
            files[i] = await renderSegment(bundle, segs[i], i, opts, size, tmp, ctx.signal, sharp, selected)
          } catch (error) {
            if (ctx.signal.aborted || selected.codec === 'libx264' || !hardwareEncoderFailed(error)) throw error
            console.warn(`[export] Encoder klip ${selected.label} gagal; mengulang klip ${i + 1} dengan CPU.`)
            segmentEncoder = cpuSegment
            files[i] = await renderSegment(bundle, segs[i], i, opts, size, tmp, ctx.signal, sharp, cpuSegment)
          }
          done++
          ctx.progress(from + (0.53 - from) * (done / segs.length), `Merender klip ${done} dari ${segs.length} (${segmentEncoder.label})`)
        }
      } catch (error) {
        segmentFailed = true
        throw error
      }
    }
    // Let both encoders close before cleaning their files after an error or cancellation.
    const workers = await Promise.allSettled([worker(), worker()])
    for (const result of workers) if (result.status === 'rejected') throw result.reason

    // 2. captions
    const style = resolveCaption(bundle.project.editor)
    // Captions follow each clip's voice as trimmed and placed on the timeline.
    const spoken = segs.map((s) => {
      const audio = assetOf(bundle, s.clip.audioAssetId)
      if (!audio) return { start: s.start, words: [] }
      const shown = clipCaptionWords(s.clip, audio.meta.words ?? [], audio.durationMs ?? UNKNOWN_AUDIO_MS)
      return { start: s.start, words: shown.words, key: audio.id, offset: shown.offset }
    })
    const chunks = timelineChunks(spoken, captionWordsOf(bundle.project.editor))
    // The .srt is for YouTube's subtitle track, where one word per line would be unreadable: it keeps full lines.
    const srtChunks = timelineChunks(spoken)
    const burn = opts.burnCaptions && !!style && chunks.length > 0
    // Overlays are part of the picture, so they are drawn even when captions are left out; scene labels too.
    const labels = bundle.project.editor.sceneLabels
      ? sceneLabelOverlays(
          segs.map((s) => ({ clipId: s.clip.id, title: s.clip.title, start: s.start, end: s.start + s.own })),
          size.w / size.h
        )
      : []
    // Pictures pinned to a sentence move to where that sentence is spoken now (same words as the captions above).
    const overlays = resolveOverlayCues([...(bundle.project.editor.overlays ?? []), ...labels], spoken.map((x, i) => ({ id: segs[i].clip.id, start: x.start, words: x.words })))
    const texts = overlays.filter((o): o is TextOverlay => o.kind === 'text' && !!o.text.trim() && o.start < total)
    const images = overlays
      .filter((o): o is ImageOverlay => o.kind === 'image' && o.start < total)
      .map((o) => ({ o, asset: assetOf(bundle, o.assetId) }))
      .filter((x): x is { o: ImageOverlay; asset: Asset } => !!x.asset && existsSync(assetAbsPath(projectId, x.asset.localPath)))
    const useAss = burn || texts.length > 0
    if (useAss) {
      const captions = burn
        ? {
            chunks,
            style: style!,
            pos: bundle.project.editor.captionPosition,
            place: toCaptionPlace(bundle.project.editor.captionPlace),
            sizeScale: captionScaleOf(bundle.project.editor)
          }
        : null
      writeFileSync(join(tmp, 'captions.ass'), buildAss(captions, texts, total, size.w, size.h), 'utf8')
      mkdirSync(join(tmp, 'fonts'), { recursive: true })
      for (const f of readdirSync(fontsDir()).filter((x) => x.endsWith('.ttf'))) copyFileSync(join(fontsDir(), f), join(tmp, 'fonts', f))
    }

    // 3. Bound the transition graph before adding captions, overlays and the final audio mix.
    const videoParts = await groupVideoParts(segs.map((s, i) => ({ ...s, file: files[i] })), opts, tmp, ctx)
    const args: string[] = []
    videoParts.forEach((part) => args.push('-i', part.file))
    const transitions = transitionGraph(videoParts)
    const graph = transitions.graph
    let v = transitions.output
    // Logos and watermarks sit on the picture, under captions and overlay text.
    images.forEach(({ o, asset }, k) => {
      const end = overlayEnd(o, total)
      const video = asset.kind === 'video'
      const fx = overlayFxOf(o)
      // A video plays from its own start when the overlay appears and loops while it shows (shared/overlays overlayVideoSec).
      if (video) args.push('-stream_loop', '-1', '-t', (end - o.start + 0.5).toFixed(3))
      // A picture with an effect fades over time, so its still image becomes a stream that lasts until it leaves.
      else if (fx) args.push('-loop', '1', '-framerate', String(opts.fps), '-t', (end + 0.5).toFixed(3))
      args.push('-i', assetAbsPath(projectId, asset.localPath))
      const iw = Math.max(2, Math.round((o.width * size.w) / 2) * 2)
      const ih = Math.max(2, Math.round((iw * (asset.height || iw)) / (asset.width || iw) / 2) * 2)
      const { ax, ay } = anchorOffset(o.anchor)
      const x = Math.round(o.x * size.w - ax * iw)
      const y = Math.round(o.y * size.h - ay * ih)
      const move = overlayMotionExprs(o, end, x, y, size.w, size.h)
      const timed = video ? `fps=${opts.fps},setpts=PTS-STARTPTS+${o.start.toFixed(3)}/TB,` : ''
      graph.push(`[${videoParts.length + k}:v]${timed}format=rgba,scale=${iw}:${ih},colorchannelmixer=aa=${o.opacity.toFixed(2)}${move.fade ? `,${move.fade}` : ''}[ov${k}]`)
      graph.push(`${v}[ov${k}]overlay=x='${move.x}':y='${move.y}':enable='between(t,${o.start.toFixed(3)},${end.toFixed(3)})'[vo${k}]`)
      v = `[vo${k}]`
    })
    graph.push(`${v}${useAss ? 'ass=captions.ass:fontsdir=fonts,' : ''}format=yuv420p[vout]`)

    // The narrator effect is a rendered file per voice (cached), the same one the preview plays.
    const withFx = new Map<string, string>()
    if (getVoiceFx(bundle.project.editor.voiceFx).filter) {
      ctx.progress(0.60, 'Menerapkan efek suara narator')
      for (const s of segs) {
        const voice = assetOf(bundle, s.clip.audioAssetId)
        if (!voice || withFx.has(voice.id)) continue
        const rel = await voiceWithFx(voice, bundle.project.editor.voiceFx)
        if (rel) withFx.set(voice.id, assetAbsPath(projectId, rel))
      }
    }

    let inputIndex = videoParts.length + images.length
    const narration = await renderNarration(bundle, segs, withFx, tmp, ctx)
    const soundEffects = await renderSoundEffects(bundle, total, tmp, ctx)
    const music = assetOf(bundle, bundle.project.editor.musicAssetId)
    let aout: string | null = null
    if (narration) {
      args.push('-i', narration)
      graph.push(`[${inputIndex}:a]anull[voice]`)
      aout = '[voice]'
      inputIndex++
    }
    const bg = gameplayBackground(bundle.project.editor)
    const bgAsset = bg ? assetOf(bundle, bg.assetId) : undefined
    const bgSound = !!bg && !!bgAsset && bgAsset.meta.hasAudio === true
    let duck: string | null = null
    if (music || bgSound) {
      // The preview's dip curve, applied after adelay so its t is timeline time, in 5 ms frames so a ramp moves smoothly. It replaced a sidechain compressor, whose
      // depth followed the voice's loudness and so never matched what the preview played.
      const assets = Object.fromEntries(bundle.assets.map((a) => [a.id, a]))
      duck = duckVolumeExpr(duckPoints(musicDuckSpans({
        voices: segs.flatMap((s) => {
          const audio = assetOf(bundle, s.clip.audioAssetId)
          const vs = audio ? voiceSpan(s.clip, audio.durationMs ?? UNKNOWN_AUDIO_MS) : null
          return vs && vs.playMs > 0 ? [{ start: s.start + vs.startMs / 1000, end: s.start + (vs.startMs + vs.playMs) / 1000 }] : []
        }),
        effects: soundEffectLanes(allSoundEffects(bundle.project.editor, bundle.clips, assets), assets, total).flat()
          .map(({ effect, span }) => ({ start: span.startSec, end: span.endSec, kind: assets[effect.assetId] ? soundKindOf(assets[effect.assetId]) : null })),
        duckVoice: opts.duckMusic,
        duckAmbience: opts.duckAmbience ?? bundle.project.editor.duckAmbience ?? true
      })))
    }
    if (music) {
      // The music's stretch of the timeline: it starts `inSec` into the song, loops if needed and fades out.
      const span = musicSpan(bundle.project.editor, total)
      const len = span.endSec - span.startSec
      const delay = Math.round(span.startSec * 1000)
      const fades = audioFadeFilters({ ...span, ...musicFades(bundle.project.editor, len) })
      args.push('-stream_loop', '-1', '-i', assetAbsPath(projectId, music.localPath))
      graph.push(
        `[${inputIndex}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=start=${span.inSec.toFixed(3)},asetpts=PTS-STARTPTS,atrim=0:${len.toFixed(3)},volume=${bundle.project.editor.musicVolumeDb}dB${fades.length ? `,${fades.join(',')}` : ''}${delay ? `,adelay=${delay}|${delay}` : ''}${duck ? `,asetnsamples=n=240,volume=volume='${duck}':eval=frame` : ''}[mus]`
      )
      inputIndex++
      if (aout) {
        graph.push('[voice][mus]amix=inputs=2:normalize=0:dropout_transition=0[mix]')
        aout = '[mix]'
      } else aout = '[mus]'
    }
    if (bgSound) {
      // The gameplay's own sound under the story, from the same second the picture starts, dipping like the music.
      args.push('-stream_loop', '-1', '-ss', gameplaySourceSec(bg!, bgAsset!.durationMs, 0).toFixed(3), '-i', assetAbsPath(projectId, bgAsset!.localPath))
      graph.push(`[${inputIndex}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${total.toFixed(3)},asetpts=PTS-STARTPTS,volume=${bg!.volumeDb}dB${duck ? `,asetnsamples=n=240,volume=volume='${duck}':eval=frame` : ''}[game]`)
      inputIndex++
      if (aout) {
        graph.push(`${aout}[game]amix=inputs=2:normalize=0:dropout_transition=0[withGame]`)
        aout = '[withGame]'
      } else aout = '[game]'
    }
    // Effects are mixed after ducking so a whoosh never turns the background music down.
    if (soundEffects) {
      args.push('-i', soundEffects)
      graph.push(`[${inputIndex}:a]anull[effects]`)
      if (aout) {
        graph.push(`${aout}[effects]amix=inputs=2:normalize=0:dropout_transition=0[withEffects]`)
        aout = '[withEffects]'
      } else aout = '[effects]'
      inputIndex++
    }
    if (aout) {
      // loudnorm works at 192 kHz and can leave mixed float WAVs without a negotiated layout before apad.
      graph.push(`${aout}${opts.normalizeAudio ? 'loudnorm=I=-14:LRA=11:TP=-1.5,' : ''}aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=0:${total.toFixed(3)}[aout]`)
    } else {
      graph.push(`anullsrc=r=48000:cl=stereo,atrim=0:${total.toFixed(3)}[aout]`)
    }
    writeFileSync(join(tmp, 'graph.txt'), graph.join(';\n'), 'utf8')

    const folder = opts.folder
    mkdirSync(folder, { recursive: true })
    const base = (opts.fileName.trim() || 'video').replace(/[<>:"/\\|?*]+/g, '-').replace(/\.mp4$/i, '')
    let outPath = join(folder, `${base}.mp4`)
    for (let n = 2; existsSync(outPath); n++) outPath = join(folder, `${base}-${n}.mp4`)

    ctx.progress(0.64, 'Memeriksa akselerasi ekspor')
    let encoder = await chooseVideoEncoder(ffmpegPath(), tmp, ctx.signal, size, opts.fps, opts.hardwareEncoding !== false)
    let finalProgress = 0
    const finalArgs = (selected: VideoEncoder, benchmark = false): string[] => [
      ...args,
      '-filter_complex_script',
      'graph.txt',
      '-map',
      '[vout]',
      '-map',
      '[aout]',
      ...selected.args,
      '-r',
      String(opts.fps),
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      ...(benchmark
        ? ['-t', Math.min(2, total).toFixed(3), '-f', 'null', '-']
        : ['-movflags', '+faststart', '-t', total.toFixed(3), outPath])
    ]
    if (encoder.codec !== 'libx264') {
      const cpu = cpuVideoEncoder(opts.resolution)
      const benchmark = async (selected: VideoEncoder): Promise<number> => {
        ctx.progress(0.64, `Menguji kecepatan ekspor (${selected.label})`)
        const start = performance.now()
        await runFfmpeg(finalArgs(selected, true), tmp, ctx.signal)
        return performance.now() - start
      }
      try {
        // Some drivers copy software-filtered frames slowly. Compare the real graph before a long render.
        const gpuMs = await benchmark(encoder)
        const cpuMs = await benchmark(cpu)
        console.info(`[export] Uji encoder ${encoder.label}: ${Math.round(gpuMs)} ms; CPU: ${Math.round(cpuMs)} ms.`)
        if (cpuMs < gpuMs * 0.9) encoder = cpu
      } catch (error) {
        if (ctx.signal.aborted || !hardwareEncoderFailed(error)) throw error
        encoder = cpu
      }
    }
    const renderFinal = (): Promise<void> => runFfmpeg(
      finalArgs(encoder),
      tmp,
      ctx.signal,
      total,
      (f) => {
        finalProgress = Math.max(finalProgress, f)
        ctx.progress(0.64 + 0.34 * finalProgress, `Menggabungkan klip, suara, dan caption (${encoder.label})`)
      }
    )
    try {
      await renderFinal()
    } catch (error) {
      // Keep the rendered segments: a lost GPU session only needs the last pass repeated on the CPU.
      if (ctx.signal.aborted || encoder.codec === 'libx264' || !hardwareEncoderFailed(error)) throw error
      console.warn(`[export] Encoder ${encoder.label} gagal; mengulang tahap akhir dengan CPU.`)
      encoder = cpuVideoEncoder(opts.resolution)
      ctx.progress(0.64 + 0.34 * finalProgress, 'Akselerasi GPU gagal; mengulang tahap akhir dengan CPU')
      await renderFinal()
    }
    if (opts.writeSrt && srtChunks.length) writeFileSync(outPath.replace(/\.mp4$/i, '.srt'), buildSrt(srtChunks), 'utf8')
    return { outPath, bundle, starts: segs.map((s) => s.start), total }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

export function startExport(projectId: string, opts: ExportOptions): Job {
  // The dialog shows the same check; refusing here keeps an unverified hadith video from leaving any other way.
  const hikmah = hikmahExportProblem(getProject(projectId).editor, clipsOf(projectId))
  if (hikmah) throw new Error(hikmah)
  const job = insertJob({ projectId, kind: 'export', provider: 'ffmpeg', payload: { ...opts } })
  emit.job(job)
  return runJob(job, 'export', async (ctx) => {
    const r = await renderProject(ctx, projectId, opts)
    // Always, not only with the upload kit: the sources belong with the video wherever it goes.
    try {
      writeSourceNotes(r.bundle, r.outPath, r.starts)
    } catch (e) {
      console.warn('[sources]', (e as Error).message)
    }
    if (opts.uploadKit) {
      let thumbnail: string | null = null
      try {
        thumbnail = copyThumbnailNextTo(r.bundle, r.outPath)
      } catch (e) {
        console.warn('[thumbnail]', (e as Error).message)
      }
      // Chapters use the same frame-aligned clip starts as the file, so the timestamps match the video.
      ctx.progress(0.99, 'Menyusun paket upload (judul, deskripsi, chapter)')
      await writeUploadKit(r.bundle, r.outPath, r.starts, r.total, opts.writeSrt, thumbnail).catch((e) =>
        console.warn('[upload kit]', (e as Error).message)
      )
    }
    touchProject(projectId, { status: 'exported' })
    return { message: r.outPath }
  })
}
