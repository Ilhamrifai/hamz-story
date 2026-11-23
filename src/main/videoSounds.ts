import { execFile } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import { MOTION_PROFILE_FPS, soundDensityOf, videoSoundRules, videoSoundSchema, findMotionPeaks, footageToRecheck, footageWithOwnAudio, readVideoSoundCues, videoNeedsSounds, videosAwaitingSounds, type MotionSoundCue } from '@shared/motionSound'
import { extraSoundRules } from '@shared/soundLibrary'
import type { Asset } from '@shared/types'
import { emit } from './events'
import { ensureMotionSoundBank } from './motionSounds'
import { installedExtraKinds } from './soundLibrary'
import { assetAbsPath, binPath } from './paths'
import { getAsset, getBundle, getProject, insertAsset, updateAssetMeta } from './repo'
import { probeDurationMs } from './services/audio'
import { generateJson } from './services/llm'
import type { VisionImage } from './services/vision'

const PROFILE_WIDTH = 64
const PROFILE_HEIGHT = 36
const PROFILE_MAX_SEC = 120
const FRAME_STEP_SEC = 0.5
const MAX_EVEN_FRAMES = 24
const MAX_PEAK_FRAMES = 6
/** A peak frame this close to an even one shows nothing the model has not already seen. */
const SAME_FRAME_SEC = 0.12
/** A seek this close to the end can land after the last frame, and FFmpeg then returns no picture. */
const LAST_FRAME_SEC = 0.1
const ANALYSIS_TIMEOUT_MS = 5 * 60 * 1000

function ffmpegBytes(args: string[], signal: AbortSignal): Promise<Buffer> {
  if (!ffmpegStatic) return Promise.reject(new Error('FFmpeg tidak ditemukan di aplikasi.'))
  return new Promise((resolve, reject) => {
    execFile(binPath(ffmpegStatic!), ['-nostdin', '-v', 'error', ...args], { windowsHide: true, encoding: null, signal, timeout: 60_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
      if (error) reject(new Error('Video tidak bisa dibaca oleh FFmpeg. Coba buat ulang videonya.'))
      else resolve(stdout)
    })
  })
}

/** Mean pixel change per frame on a tiny gray copy: enough to see when something happens, cheap enough to run on every video. */
export async function motionEnergy(path: string, signal: AbortSignal): Promise<number[]> {
  const bytes = await ffmpegBytes(['-i', path, '-map', '0:v:0', '-t', String(PROFILE_MAX_SEC), '-vf', `fps=${MOTION_PROFILE_FPS},scale=${PROFILE_WIDTH}:${PROFILE_HEIGHT},format=gray`, '-f', 'rawvideo', 'pipe:1'], signal)
  const size = PROFILE_WIDTH * PROFILE_HEIGHT
  const energy: number[] = []
  for (let frame = 0; (frame + 1) * size <= bytes.length; frame++) {
    let total = 0
    if (frame > 0) for (let i = 0; i < size; i++) total += Math.abs(bytes[frame * size + i] - bytes[(frame - 1) * size + i])
    energy.push(total / size)
  }
  return energy
}

/** Even coverage so slow events are seen, plus the strongest peaks so a blink-long one is not missed between samples. */
function frameTimes(duration: number, peaks: { at: number; strength: number }[]): number[] {
  const step = Math.max(FRAME_STEP_SEC, duration / MAX_EVEN_FRAMES)
  // Counted, not summed: adding the step up drifted just under the duration on a long clip and asked for one more frame
  // at the very end, where there is none, and that empty picture failed the whole video.
  const last = duration - LAST_FRAME_SEC
  const times = Array.from({ length: Math.ceil(duration / step - 1e-6) }, (_, i) => i * step).filter((t) => t <= last)
  const strongest = [...peaks].sort((a, b) => b.strength - a.strength).slice(0, MAX_PEAK_FRAMES)
  for (const { at } of strongest) if (at <= last && times.every((t) => Math.abs(t - at) > SAME_FRAME_SEC)) times.push(at)
  return times.sort((a, b) => a - b)
}

export async function frameAt(path: string, at: number, signal: AbortSignal): Promise<VisionImage> {
  const bytes = await ffmpegBytes(['-ss', at.toFixed(3), '-i', path, '-map', '0:v:0', '-frames:v', '1', '-vf', "scale=w='min(512,iw)':h='min(512,ih)':force_original_aspect_ratio=decrease", '-q:v', '6', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'], signal)
  return { label: `Frame at ${at.toFixed(2)} s`, mimeType: 'image/jpeg', data: bytes.toString('base64') }
}

async function lookForSounds(asset: Asset, signal: AbortSignal): Promise<MotionSoundCue[]> {
  const path = assetAbsPath(asset.projectId, asset.localPath)
  const energy = await motionEnergy(path, signal)
  const duration = asset.durationMs ? asset.durationMs / 1000 : energy.length / MOTION_PROFILE_FPS
  if (!(duration > 0)) return []
  const peaks = findMotionPeaks(energy)
  const images: VisionImage[] = []
  // One at a time: this can run beside a video render, and a few sequential seeks take well under a second each.
  // A stored duration can be a little longer than the picture; a seek with no frame is skipped, not sent.
  for (const at of frameTimes(duration, peaks)) { const image = await frameAt(path, at, signal); if (image.data) images.push(image) }
  const extra = installedExtraKinds()
  const density = soundDensityOf(getProject(asset.projectId).editor?.motionSound?.density)
  const answer = await generateJson<{ sounds?: unknown }>({
    name: 'video_sounds',
    signal,
    images,
    system: [videoSoundRules(density), extraSoundRules(extra)].filter(Boolean).join(' '),
    prompt: JSON.stringify({ durationSeconds: duration, motionPeaks: peaks.map((p) => Number(p.at.toFixed(2))), direction: asset.prompt ?? '' }),
    schema: videoSoundSchema(extra)
  })
  return readVideoSoundCues(answer?.sounds, duration, peaks.map((p) => p.at), extra)
}

/** Quieter than this at its loudest, a track is a muted one and no use as a soundtrack. */
const SILENT_TRACK_DB = -50

function loudestDb(path: string, signal: AbortSignal): Promise<number | null> {
  if (!ffmpegStatic) return Promise.resolve(null)
  return new Promise((resolve) => {
    execFile(binPath(ffmpegStatic!), ['-nostdin', '-hide_banner', '-i', path, '-map', '0:a:0', '-af', 'volumedetect', '-f', 'null', '-'], { windowsHide: true, signal, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 }, (error, _stdout, stderr) => {
      const match = /max_volume: (-?[\d.]+) dB/.exec(String(stderr))
      resolve(!error && match ? Number(match[1]) : null)
    })
  })
}

/**
 * A cooking video's sound comes from the video itself when the generator made any. Export drops the audio of the picture, so
 * it is copied out and played on the effects track. Generators often return no track at all, and then the caller falls back
 * to looking for sounds.
 */
async function adoptOwnAudio(video: Asset, signal: AbortSignal): Promise<boolean> {
  if (!getProject(video.projectId).editor?.cooking) return false
  const path = assetAbsPath(video.projectId, video.localPath)
  const loudest = await loudestDb(path, signal)
  if (loudest === null || loudest < SILENT_TRACK_DB) return false
  const rel = `sound-effects/own-${video.id}.wav`
  const abs = assetAbsPath(video.projectId, rel)
  mkdirSync(dirname(abs), { recursive: true })
  await ffmpegBytes(['-y', '-i', path, '-map', '0:a:0', '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', abs], signal)
  const durationMs = await probeDurationMs(abs)
  if (!durationMs) return false
  emit.asset(insertAsset({ projectId: video.projectId, kind: 'audio', provider: 'local', prompt: 'Suara asli video', localPath: rel, durationMs, meta: { ownAudioOf: video.localPath } }))
  const latest = getAsset(video.id)
  if (latest) {
    // Looked at: with a soundtrack of its own, synthesized sounds on top would only clutter it.
    const meta = { ...latest.meta, motionSounds: [] }
    updateAssetMeta(video.id, meta)
    emit.asset({ ...latest, meta })
  }
  return true
}

const inFlight = new Map<string, Promise<number>>()
let queue: Promise<unknown> = Promise.resolve()

/**
 * One video at a time, in the order they finished: a long storyboard finishing together must not burst the user's rate
 * limit. A video already being looked at is shared, so a click during an automatic run cannot pay for it twice.
 */
function analyzeVideoSounds(assetId: string, again = false, overOwnAudio = false): Promise<number> {
  const running = inFlight.get(assetId)
  if (running) return running
  const task = queue.then(async () => {
    const asset = getAsset(assetId)
    if (!asset || (!again && !videoNeedsSounds(asset))) return 0
    const signal = AbortSignal.timeout(ANALYSIS_TIMEOUT_MS)
    // Over its own soundtrack the copy already exists; adopting it again would add a second, doubled track.
    if (!overOwnAudio && await adoptOwnAudio(asset, signal)) return 1
    const cues = await lookForSounds(asset, signal)
    // The project may have been deleted or the meta changed during the wait for the model.
    const latest = getAsset(assetId)
    if (!latest) return 0
    await ensureMotionSoundBank(latest.projectId, cues.map((c) => c.kind))
    const meta = { ...latest.meta, motionSounds: cues }
    updateAssetMeta(assetId, meta)
    emit.asset({ ...latest, meta })
    return cues.length
  }).finally(() => inFlight.delete(assetId))
  // The queue itself must survive a failed video.
  queue = task.catch(() => undefined)
  inFlight.set(assetId, task)
  return task
}

/** After a new video lands. Failing here costs only its sounds, and the panel keeps offering the retry. */
export function queueVideoSounds(assetId: string): void {
  const asset = getAsset(assetId)
  if (!asset || getProject(asset.projectId).editor?.motionSound?.off) return
  void analyzeVideoSounds(assetId).catch((e) => console.warn('[video sounds]', (e as Error).message))
}

/**
 * `again` looks at every video on the timeline, including ones that already have cues, so kinds from newly filled library
 * folders can be found in old projects. `'ownAudio'` looks only at videos playing their own soundtrack and lays sounds on top
 * of it. The ids come back because edits are stored per cue id, and a new list reuses ids.
 */
export async function analyzeProjectVideoSounds(projectId: string, again?: boolean | 'ownAudio'): Promise<{ videos: number; sounds: number; failed: number; error: string | null; videoIds: string[] }> {
  if (typeof projectId !== 'string' || !projectId) throw new Error('Proyek tidak valid.')
  const { clips, assets } = getBundle(projectId)
  const byId = Object.fromEntries(assets.map((a) => [a.id, a]))
  const overOwnAudio = again === 'ownAudio'
  const waiting = overOwnAudio ? footageWithOwnAudio(clips, byId) : again === true ? footageToRecheck(clips, byId) : videosAwaitingSounds(clips, byId)
  const results = await Promise.allSettled(waiting.map((a) => analyzeVideoSounds(a.id, again === true || overOwnAudio, overOwnAudio)))
  const failures = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
  return {
    videos: waiting.length,
    sounds: results.reduce((total, r) => total + (r.status === 'fulfilled' ? r.value : 0), 0),
    failed: failures.length,
    error: failures[0] ? (failures[0].reason as Error).message : null,
    videoIds: waiting.filter((_, i) => results[i].status === 'fulfilled').map((a) => a.id)
  }
}
