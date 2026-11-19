import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import { visualSourceOf } from '@shared/script'
import {
  MAX_SHOTS,
  MIN_ITEM_MS,
  clipCaptionWords,
  clipShots,
  splitNarration,
  toClipShot,
  usesShots,
  voiceSpan,
  wordGapNear,
  type ShotSpan
} from '@shared/timeline'
import type { Asset, Clip, ClipShot, ProjectBundle, ShotEdit } from '@shared/types'
import { emit } from './events'
import { assetAbsPath, binPath } from './paths'
import { attachToClip } from './generation'
import { clipsOf, getAsset, getBundle, getClip, insertAsset, insertClipAfter, patchClip, patchClipText, touchProject } from './repo'

/**
 * Timeline edits that touch files or several clips at once: splitting a clip in two and taking a voice off
 * a clip. Simple trims and moves are saved by the editor itself.
 */

function cutAudio(src: string, out: string, fromSec: number, toSec: number | null): Promise<void> {
  const range = toSec == null ? `atrim=start=${fromSec.toFixed(4)}` : `atrim=start=${fromSec.toFixed(4)}:end=${toSec.toFixed(4)}`
  return new Promise((resolve, reject) => {
    execFile(
      binPath(ffmpegStatic!),
      ['-hide_banner', '-y', '-i', src, '-af', `${range},asetpts=PTS-STARTPTS`, '-c:a', 'pcm_s16le', out],
      { windowsHide: true },
      (err, _o, stderr) => (err ? reject(new Error(`Gagal memotong suara: ${String(stderr).trim().split('\n').pop()}`)) : resolve())
    )
  })
}

async function voicePart(audio: Asset, clipId: string, fromMs: number, toMs: number | null, prompt: string): Promise<Asset> {
  const rel = `audio/${randomUUID()}.wav`
  const abs = assetAbsPath(audio.projectId, rel)
  mkdirSync(dirname(abs), { recursive: true })
  await cutAudio(assetAbsPath(audio.projectId, audio.localPath), abs, fromMs / 1000, toMs == null ? null : toMs / 1000)
  const lo = fromMs / 1000
  const hi = toMs == null ? Infinity : toMs / 1000
  const words = (audio.meta.words ?? []).filter((w) => w.start >= lo && w.start < hi).map((w) => ({ ...w, start: w.start - lo, end: Math.min(w.end, hi) - lo }))
  // The punchlines move with the cut, so a narrator effect still leaves them alone in each half.
  const punchSpans = (audio.meta.punchSpans ?? []).filter((p) => p.to > lo && p.from < hi).map((p) => ({ from: Math.max(p.from, lo) - lo, to: Math.min(p.to, hi) - lo }))
  const asset = insertAsset({
    projectId: audio.projectId,
    clipId,
    kind: 'audio',
    provider: audio.provider,
    model: audio.model,
    prompt,
    localPath: rel,
    durationMs: (toMs ?? audio.durationMs ?? fromMs) - fromMs,
    meta: { ...audio.meta, words, ...(punchSpans.length ? { punchSpans } : { punchSpans: undefined }) }
  })
  emit.asset(asset)
  return asset
}

/**
 * The pictures each part of a split clip keeps: those shown before the cut stay in the first part, the one on
 * screen at the cut and those after it go to the second. Empty when the clip shows a single picture or a video.
 */
function splitPictures(clip: Clip, atMs: number): { a: Partial<Clip>; b: Partial<Clip> } {
  if (!usesShots(clip)) return { a: {}, b: {} }
  const audio = getAsset(clip.audioAssetId)
  const words = audio ? clipCaptionWords(clip, audio.meta.words ?? [], audio.durationMs ?? 10 * 60 * 1000).words : []
  const spans = clipShots(clip, words)
  if (spans.length < 2) return { a: {}, b: {} }
  const sec = atMs / 1000
  const part = (list: ShotSpan[]): Partial<Clip> => {
    const [first, ...rest] = list
    const shots = rest.map((s) => clip.shots.find((x) => x.id === s.shotId) ?? toClipShot({ id: randomUUID(), imageAssetId: s.imageAssetId, videoAssetId: s.videoAssetId }))
    // Picture 1 keeps the clip's own picture and video (the second part's video already continues at the cut).
    if (first.index === 0) return { shots }
    // A further picture on screen at the cut becomes the second part's own picture, with its move; its video continues there.
    return {
      shots,
      imageAssetId: first.imageAssetId,
      videoAssetId: first.videoAssetId,
      motionType: first.videoAssetId ? 'video' : 'camera',
      cameraPreset: first.cameraPreset,
      motionStrength: first.motionStrength,
      cameraFocus: first.cameraFocus,
      cropPos: first.cropPos,
      mediaInMs: first.videoAssetId ? Math.round((sec - first.start) * 1000) : 0
    }
  }
  return { a: part(spans.filter((s) => s.start < sec)), b: part(spans.filter((s) => s.end > sec)) }
}

/**
 * Splits a clip at `atMs` into two clips that play back exactly as before. The second clip shows the same
 * picture (a video continues where the first part stopped; of several pictures, the one on screen at the cut), and the narration is divided between them:
 * the audio file is cut at the pause between two words nearest to the cut, and so is the narration text,
 * so each part can later be re-voiced on its own. The first part ends in a cut, the second keeps the
 * original transition.
 */
export async function splitClip(clipId: string, atMs: number): Promise<ProjectBundle> {
  const clip = getClip(clipId)
  if (clip.durationMs < MIN_ITEM_MS * 2) throw new Error('Klip ini terlalu pendek untuk dipotong.')
  let at = Math.round(Math.min(clip.durationMs - MIN_ITEM_MS, Math.max(MIN_ITEM_MS, atMs)))
  const audio = getAsset(clip.audioAssetId)
  const newId = randomUUID()

  let narrationA = clip.narration
  let narrationB = ''
  let voiceA: Partial<Clip> = {}
  let voiceB: Pick<Clip, 'audioAssetId' | 'voiceInMs' | 'voiceOutMs' | 'voiceStartMs'> = { audioAssetId: null, voiceInMs: 0, voiceOutMs: null, voiceStartMs: 0 }

  if (audio) {
    const span = voiceSpan(clip, audio.durationMs ?? 0)
    const words = audio.meta.words ?? []
    if (at <= span.startMs) {
      // The voice starts after the cut: all of it goes with the second part.
      voiceA = { audioAssetId: null, voiceInMs: 0, voiceOutMs: null, voiceStartMs: 0 }
      voiceB = { audioAssetId: audio.id, voiceInMs: clip.voiceInMs, voiceOutMs: clip.voiceOutMs, voiceStartMs: span.startMs - at }
      narrationA = ''
      narrationB = clip.narration
    } else if (at < span.startMs + span.playMs) {
      // Cut the voice between two words when one is close, and move the picture cut with it.
      let cutIn = span.inMs + (at - span.startMs)
      const gap = wordGapNear(words, cutIn / 1000)
      if (gap !== null) {
        const snapped = Math.round(span.startMs + (gap * 1000 - span.inMs))
        if (snapped >= MIN_ITEM_MS && snapped <= clip.durationMs - MIN_ITEM_MS) {
          at = snapped
          cutIn = Math.round(gap * 1000)
        }
      }
      const spokenBefore = words.filter((w) => w.start * 1000 < cutIn).length
      ;[narrationA, narrationB] = splitNarration(clip.narration, spokenBefore)
      const partA = await voicePart(audio, clip.id, 0, cutIn, narrationA)
      const partB = await voicePart(audio, newId, cutIn, null, narrationB)
      voiceA = { audioAssetId: partA.id, voiceInMs: span.inMs, voiceOutMs: null, voiceStartMs: span.startMs }
      voiceB = {
        audioAssetId: partB.id,
        voiceInMs: 0,
        voiceOutMs: clip.voiceOutMs != null ? Math.max(MIN_ITEM_MS, clip.voiceOutMs - cutIn) : null,
        voiceStartMs: 0
      }
    }
    // Otherwise the voice ends before the cut and stays with the first part.
  }

  const pictures = splitPictures(clip, at)
  const b: Clip = {
    ...clip,
    id: newId,
    title: `${clip.title} (2)`,
    story: '',
    narration: narrationB,
    visualSource: '',
    durationMs: clip.durationMs - at,
    mediaInMs: clip.mediaInMs + at,
    // After the in-point: a further picture that becomes this part's own starts its video at the cut instead.
    ...pictures.b,
    ...voiceB
  }
  b.visualSource = visualSourceOf(b)
  insertClipAfter(clip.id, b)

  // The first part keeps its picture (or the pictures before the cut) and plays up to the cut.
  const a = { ...clip, narration: narrationA }
  patchClipText(clip.id, { narration: narrationA, visualSource: visualSourceOf(a), transition: 'cut' })
  patchClip(clip.id, { durationMs: at, ...voiceA, ...pictures.a })
  touchProject(clip.projectId)
  return getBundle(clip.projectId)
}

/**
 * The clip's further pictures as the storyboard arranges them: which there are, in what order, and what each shows.
 * Their images stay as the main process last set them, so a picture that finished while the user typed is kept.
 * Not sent back as an event: the storyboard already shows what it sent, and an echo would undo newer typing.
 */
export function setShots(clipId: string, list: ShotEdit[]): ClipShot[] {
  const clip = getClip(clipId)
  const have = new Map(clip.shots.map((s) => [s.id, s]))
  const shots = list
    .filter((s) => s && typeof s.id === 'string')
    .slice(0, MAX_SHOTS - 1)
    .map((s) => toClipShot({ ...s, imageAssetId: have.get(s.id)?.imageAssetId ?? null, videoAssetId: have.get(s.id)?.videoAssetId ?? null }))
  patchClip(clipId, { shots })
  touchProject(clip.projectId)
  return shots
}

/** Takes the imported video off one of the clip's further pictures, so its image shows again. */
export function removeShotVideo(clipId: string, shotId: string): void {
  const clip = getClip(clipId)
  const shots = clip.shots.map((s) => (s.id === shotId ? { ...s, videoAssetId: null, motionType: 'camera' as const } : s))
  patchClip(clipId, { shots })
  emit.clip({ clipId, patch: { shots } })
  touchProject(clip.projectId)
}

/** Takes the voice off a clip (the audio stays in the clip's history and can be picked again). */
export function detachVoice(clipId: string): void {
  const patch: Partial<Clip> = { audioAssetId: null, voiceInMs: 0, voiceOutMs: null, voiceStartMs: 0 }
  patchClip(clipId, patch)
  emit.clip({ clipId, patch })
}

/**
 * Puts the clip's picture on the clip before (-1) or after (1) it, as a new version there, with the same motion:
 * its AI video when the clip shows one, otherwise its camera move. The copy shares the file, which is only
 * deleted with the whole project.
 */
export function copyVisual(clipId: string, direction: -1 | 1): void {
  const clip = getClip(clipId)
  const clips = clipsOf(clip.projectId)
  const target = clips[clips.findIndex((c) => c.id === clipId) + direction]
  if (!target) throw new Error(direction < 0 ? 'Ini klip pertama, tidak ada klip di kirinya.' : 'Ini klip terakhir, tidak ada klip di kanannya.')
  const copy = (id: string | null): Asset | null => {
    const a = getAsset(id)
    if (!a) return null
    const c = insertAsset({ ...a, id: undefined, clipId: target.id, characterId: null })
    emit.asset(c)
    return c
  }
  const image = copy(clip.imageAssetId)
  if (!image) throw new Error('Klip ini belum punya gambar untuk disalin.')
  attachToClip(clip.projectId, target.id, image)
  const video = clip.motionType === 'video' ? copy(clip.videoAssetId) : null
  if (video) attachToClip(clip.projectId, target.id, video)
  // The clip's further pictures (and their videos) come along, so the copy changes pictures at the same moments.
  const shots = clip.shots.map((s) => ({
    ...s,
    id: randomUUID(),
    imageAssetId: copy(s.imageAssetId)?.id ?? null,
    videoAssetId: copy(s.videoAssetId)?.id ?? null
  }))
  const patch: Partial<Clip> = video
    ? { shots }
    : { motionType: 'camera', cameraPreset: clip.cameraPreset, motionStrength: clip.motionStrength, cameraFocus: clip.cameraFocus, cropPos: clip.cropPos, shots }
  patchClip(target.id, patch)
  emit.clip({ clipId: target.id, patch })
  touchProject(clip.projectId)
}
