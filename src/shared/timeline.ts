import { CAMERA_PRESETS, MOTION_STRENGTHS, shotCamera, toCameraFocus } from './motion'
import type { CameraFocus, CameraPresetId, Clip, ClipShot, EditorSettings, MotionStrength, WordTiming } from './types'

/**
 * Editing rules shared by the editor preview and the export, so a trimmed or split timeline plays the same
 * in both. A clip's voice belongs to the clip (like the sound of a video clip): it can be trimmed and moved
 * inside the clip, and whatever runs past the clip's end is cut.
 */

/** Shortest clip, voice or overlay the editor makes by dragging, in milliseconds. */
export const MIN_ITEM_MS = 300

/** Where a clip's voice plays: from `startMs` into the clip, source audio `inMs` to `inMs + playMs`. */
export interface VoiceSpan {
  startMs: number
  inMs: number
  /** The trimmed length, before the clip end cuts it. */
  lengthMs: number
  /** What is heard: the trimmed length, cut at the clip's end. */
  playMs: number
}

export function voiceSpan(clip: Pick<Clip, 'durationMs' | 'voiceInMs' | 'voiceOutMs' | 'voiceStartMs'>, audioMs: number): VoiceSpan {
  const inMs = Math.min(Math.max(0, clip.voiceInMs ?? 0), audioMs)
  const outMs = Math.min(audioMs, Math.max(inMs, clip.voiceOutMs ?? audioMs))
  const startMs = Math.max(0, clip.voiceStartMs ?? 0)
  const lengthMs = outMs - inMs
  return { startMs, inMs, lengthMs, playMs: Math.max(0, Math.min(lengthMs, clip.durationMs - startMs)) }
}

/**
 * The caption words a clip shows, in clip time: the words inside the trimmed voice, moved to where the voice
 * plays, without those past the clip's end. `offset` is the first word's index in the voice's own word list.
 */
export function clipCaptionWords(
  clip: Pick<Clip, 'durationMs' | 'voiceInMs' | 'voiceOutMs' | 'voiceStartMs'>,
  words: WordTiming[],
  audioMs: number
): { words: WordTiming[]; offset: number } {
  const span = voiceSpan(clip, audioMs)
  const lo = span.inMs / 1000
  const hi = (span.inMs + span.playMs) / 1000
  const shift = span.startMs / 1000 - lo
  let first = -1
  const out: WordTiming[] = []
  words.forEach((w, i) => {
    if (w.end <= lo || w.start >= hi) return
    if (first < 0) first = i
    out.push({ text: w.text, start: Math.max(lo, w.start) + shift, end: Math.min(hi, w.end) + shift })
  })
  return { words: out, offset: Math.max(0, first) }
}

/** Most pictures one clip shows: its own plus two more. */
export const MAX_SHOTS = 3
/** Shortest time a picture stays on screen, so a short clip shows fewer of its pictures. */
export const MIN_SHOT_SEC = 1.5
/** Cross-fade from one picture of a clip to the next. */
export const SHOT_FADE_SEC = 0.35

/** One picture of a clip, in clip seconds. The next picture fades in from `end` over SHOT_FADE_SEC. */
export interface ShotSpan {
  /** The file shown: the picture's video when it has one, else its image. */
  assetId: string
  imageAssetId: string | null
  videoAssetId: string | null
  /** Where the video starts playing, in seconds into its file (the clip's own trim for picture 1). */
  mediaInSec: number
  /** The further picture (ClipShot id) this is; null for the clip's own picture. */
  shotId: string | null
  /** The camera move over the image (unused while a video plays). */
  cameraPreset: CameraPresetId
  /** Where a focus move heads (CameraFocus); null is the middle. */
  cameraFocus: CameraFocus | null
  /** Which part of the picture shows when it does not fit the frame (cropCss); null is the middle. */
  cropPos: CameraFocus | null
  motionStrength: MotionStrength
  /** 0 is the first picture shown. */
  index: number
  start: number
  end: number
}

/**
 * A further picture with every field valid, from what was stored or sent; anything unknown falls back to the
 * defaults (camera motion unless it has a video, the automatic camera move, the clip's strength).
 */
export function toClipShot(v: { id: string } & { [K in keyof ClipShot]?: unknown }): ClipShot {
  const text = (x: unknown): string => (typeof x === 'string' ? x : '')
  const ref = (x: unknown): string | null => (typeof x === 'string' && x ? x : null)
  const videoAssetId = ref(v.videoAssetId)
  return {
    id: v.id,
    prompt: text(v.prompt),
    videoPrompt: text(v.videoPrompt),
    imageAssetId: ref(v.imageAssetId),
    videoAssetId,
    motionType: v.motionType === 'camera' || v.motionType === 'video' ? v.motionType : videoAssetId ? 'video' : 'camera',
    cameraPreset: CAMERA_PRESETS.some((c) => c.id === v.cameraPreset) ? (v.cameraPreset as CameraPresetId) : null,
    cameraFocus: toCameraFocus(v.cameraFocus),
    cropPos: toCameraFocus(v.cropPos),
    motionStrength: MOTION_STRENGTHS.some((m) => m.id === v.motionStrength) ? (v.motionStrength as MotionStrength) : null
  }
}

/**
 * Whether a clip plays its pictures one after another. Without further pictures a clip keeps the single-visual
 * behaviour: its image with a camera move, or its whole AI video with the video camera move.
 */
export function usesShots(clip: Pick<Clip, 'shots'>): boolean {
  return (clip.shots ?? []).some((s) => s.imageAssetId || s.videoAssetId)
}

/**
 * The pictures a clip shows one after another: its own picture (its video in video mode), then each further one
 * that has an image or an imported video, sharing the clip's length evenly. A change moves to the pause between
 * two words near that point, so a picture never changes mid-word. `words` are the clip's caption words in clip
 * time (clipCaptionWords).
 */
export function clipShots(
  clip: Pick<Clip, 'durationMs' | 'imageAssetId' | 'shots' | 'motionType' | 'videoAssetId' | 'mediaInMs' | 'cameraPreset' | 'motionStrength' | 'cameraFocus' | 'cropPos'>,
  words: WordTiming[] = []
): ShotSpan[] {
  const pics = [
    {
      shotId: null as string | null,
      imageAssetId: clip.imageAssetId,
      videoAssetId: clip.motionType === 'video' ? clip.videoAssetId : null,
      mediaInSec: (clip.mediaInMs ?? 0) / 1000,
      cameraPreset: clip.cameraPreset as CameraPresetId | null,
      cameraFocus: clip.cameraFocus ?? null,
      cropPos: clip.cropPos ?? null,
      motionStrength: clip.motionStrength
    },
    ...(clip.shots ?? []).map((s) => ({
      shotId: s.id as string | null,
      imageAssetId: s.imageAssetId,
      // A picture set to camera motion still plays its video when it has no image to move.
      videoAssetId: s.videoAssetId && (s.motionType !== 'camera' || !s.imageAssetId) ? s.videoAssetId : null,
      mediaInSec: 0,
      cameraPreset: s.cameraPreset ?? null,
      cameraFocus: s.cameraFocus ?? null,
      cropPos: s.cropPos ?? null,
      motionStrength: s.motionStrength ?? clip.motionStrength
    }))
  ]
    .filter((p) => p.imageAssetId || p.videoAssetId)
    .slice(0, MAX_SHOTS)
  if (!pics.length) return []
  const dur = clip.durationMs / 1000
  const n = Math.max(1, Math.min(pics.length, Math.floor(dur / MIN_SHOT_SEC)))
  const bounds = [0]
  for (let k = 1; k < n; k++) {
    const even = (dur * k) / n
    const gap = wordGapNear(words, even, 0.6)
    const lo = bounds[k - 1] + MIN_SHOT_SEC
    const hi = dur - MIN_SHOT_SEC * (n - k)
    bounds.push(gap !== null && gap >= lo && gap <= hi ? gap : even)
  }
  bounds.push(dur)
  return pics.slice(0, n).map((p, index) => ({
    ...p,
    assetId: (p.videoAssetId ?? p.imageAssetId)!,
    // Without its own move, every other picture runs the clip's move backwards (shotCamera).
    cameraPreset: p.cameraPreset ?? shotCamera(clip.cameraPreset, index),
    index,
    start: bounds[index],
    end: bounds[index + 1]
  }))
}

/**
 * When each of the clip's pictures would show once all of them have an image: what the storyboard shows for empty
 * slots and what the pictures' story is planned against. Index k is picture k + 1.
 */
export function plannedShots(clip: Parameters<typeof clipShots>[0], words: WordTiming[] = []): ShotSpan[] {
  return clipShots(
    { ...clip, imageAssetId: clip.imageAssetId ?? 'picture-1', shots: (clip.shots ?? []).map((s) => ({ ...s, imageAssetId: s.imageAssetId ?? s.id })) },
    words
  )
}

/** Background music on the timeline: from `startSec` to `endSec`, starting `inSec` into the song. */
export function musicSpan(editor: Pick<EditorSettings, 'musicStartMs' | 'musicEndMs' | 'musicInMs'>, totalSec: number): { startSec: number; endSec: number; inSec: number } {
  const startSec = Math.min(Math.max(0, (editor.musicStartMs ?? 0) / 1000), Math.max(0, totalSec - 0.1))
  const endSec = Math.max(startSec + 0.1, Math.min(totalSec, editor.musicEndMs != null ? editor.musicEndMs / 1000 : totalSec))
  return { startSec, endSec, inSec: Math.max(0, (editor.musicInMs ?? 0) / 1000) }
}

/**
 * Splits narration text after its `k`-th spoken word, keeping voice tags (<short pause>) with the words
 * around them. Returns the two halves.
 */
export function splitNarration(text: string, k: number): [string, string] {
  if (k <= 0) return ['', text.trim()]
  const re = /<[^>]*>|\S+/g
  let seen = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m[0].startsWith('<')) continue
    seen++
    if (seen === k) {
      const cut = m.index + m[0].length
      return [text.slice(0, cut).trim(), text.slice(cut).trim()]
    }
  }
  return [text.trim(), '']
}

/** The middle of the pause between two words nearest to `t` (seconds), if one is within `reach`. */
export function wordGapNear(words: WordTiming[], t: number, reach = 0.4): number | null {
  let best: number | null = null
  for (let i = 0; i < words.length - 1; i++) {
    const gap = (words[i].end + words[i + 1].start) / 2
    if (Math.abs(gap - t) <= reach && (best === null || Math.abs(gap - t) < Math.abs(best - t))) best = gap
  }
  return best
}
