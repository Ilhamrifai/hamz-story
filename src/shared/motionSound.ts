import type { CartoonPlan } from './cartoon'
import { clipCaptionWords, clipShots, usesShots } from './timeline'
import type { Asset, Clip, EditorSettings, MotionSoundEdit, SoundEffect } from './types'

// Sounds belong to the video file, not to a timeline position: a rendered motion has fixed events, so its cues follow the
// clip through moves, trims, splits and version changes without anything being rewritten. Preview and export both read
// them through allSoundEffects, and the renderer can keep editing while a render finishes in the background.

export const MOTION_SOUND_KINDS = ['thud', 'burst', 'splash', 'puff', 'stars', 'ring', 'notes', 'creak', 'step1', 'step2', 'whoosh', 'flash', 'shock', 'pop', 'tick'] as const
export type MotionSoundKind = (typeof MOTION_SOUND_KINDS)[number]

/** What a model may ask for: events it can place on a moment in its own code. */
export const CODE_SOUND_KINDS = ['whoosh', 'pop', 'tick', 'thud', 'ring', 'stars'] as const

export interface MotionSoundCue {
  /** Stable within one video file; edits are stored against it. */
  id: string
  kind: MotionSoundKind
  /** Milliseconds into the video file. */
  atMs: number
}

export const MOTION_SOUND_LABELS: Record<MotionSoundKind, string> = {
  thud: 'Dentuman', burst: 'Ledakan kecil', splash: 'Cipratan', puff: 'Kepulan', stars: 'Denting bintang', ring: 'Lonceng', notes: 'Nada',
  creak: 'Derit', step1: 'Langkah kaki', step2: 'Langkah kaki', whoosh: 'Whoosh', flash: 'Kilat', shock: 'Kaget', pop: 'Pop', tick: 'Tik'
}

/** Under the narrator: effects are mixed after music ducking, so nothing else makes room for the voice. */
const VOLUME_DB: Record<MotionSoundKind, number> = {
  thud: -11, burst: -12, splash: -13, puff: -17, stars: -16, ring: -15, notes: -18, creak: -18, step1: -25, step2: -25, whoosh: -19, flash: -17, shock: -16, pop: -15, tick: -18
}

const MAX_CUES = 160
const NO_EDITS: Record<string, MotionSoundEdit> = {}

/** The drawing's stride cycle, from `phase` in cartoon/actors.ts; both feet land once per cycle. */
const STEP_SEC = 1 / (0.9 * 2)
/** Same-kind events closer than this are one sound to the ear, and stacking them only makes it louder. */
const SAME_KIND_GAP_MS = 60

const FX_SOUND: Record<CartoonPlan['shots'][number]['fx'][number]['kind'], MotionSoundKind> = {
  burst: 'burst', splash: 'splash', puff: 'puff', stars: 'stars', ring: 'ring', notes: 'notes', creak: 'creak'
}

/** Every timed event a cartoon plan draws, on the frame it is drawn. Pure, so a saved plan can be scored after the fact. */
export function cartoonSoundCues(plan: CartoonPlan): MotionSoundCue[] {
  const events: { kind: MotionSoundKind; at: number }[] = []
  const add = (kind: MotionSoundKind, at: number): void => { events.push({ kind, at }) }
  plan.shots.forEach((shot, i) => {
    const previous = plan.shots[i - 1]
    if (previous && shot.transition === 'flash') add('flash', shot.start)
    // A glide only moves the lens inside one set; camera.ts ignores it across sets.
    if (previous && shot.transition === 'glide' && previous.set === shot.set) add('whoosh', shot.start)
    for (const f of shot.fx) add(FX_SOUND[f.kind], f.at)
    for (const k of shot.kicks) add('thud', k)
    for (const a of shot.actors) {
      const before = previous?.actors.find((p) => p.id === a.id)
      if (a.mode === 'fall' && before?.mode !== 'fall' && !shot.kicks.some((k) => Math.abs(k - shot.start) < 0.25)) add('thud', shot.start)
      let last = before?.faces.at(-1)?.expr
      for (const f of a.faces) {
        if (f.expr === 'shock' && last !== 'shock') add('shock', f.at)
        last = f.expr
      }
    }
    // Everyone shares one stride clock, so one stream of steps fits every walker in the shot.
    const walks = shot.actors.flatMap((a) => {
      if (a.mode === 'march') return [[shot.start, shot.end]]
      return a.mode === 'walk' && (a.toX !== a.x || a.toZ !== a.z) ? [[Math.max(shot.start, a.moveStart), Math.min(shot.end, a.moveEnd)]] : []
    })
    if (!walks.length && shot.crowds.some((c) => c.count > 0 && (c.mode === 'march' || c.mode === 'walk'))) walks.push([shot.start, shot.end])
    for (let n = Math.ceil(shot.start / STEP_SEC); n * STEP_SEC < shot.end; n++) {
      const at = n * STEP_SEC
      if (walks.some(([from, to]) => at >= from && at < to)) add(n % 2 ? 'step2' : 'step1', at)
    }
  })
  return numberCues(events, plan.duration)
}

function numberCues(events: { kind: MotionSoundKind; at: number }[], duration: number): MotionSoundCue[] {
  const lastAt = new Map<string, number>()
  const count = new Map<string, number>()
  const cues: MotionSoundCue[] = []
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    const atMs = Math.round(e.at * 1000)
    if (!(atMs >= 0 && atMs < duration * 1000)) continue
    const family = e.kind.startsWith('step') ? 'step' : e.kind
    const previous = lastAt.get(family)
    if (previous !== undefined && atMs - previous < SAME_KIND_GAP_MS) continue
    lastAt.set(family, atMs)
    const n = (count.get(family) ?? 0) + 1
    count.set(family, n)
    cues.push({ id: `${family}-${n}`, kind: e.kind, atMs })
  }
  // Keeps the loudest moments when a long walk would otherwise crowd them out of the limit.
  return cues.length <= MAX_CUES ? cues : [...cues.filter((c) => !c.kind.startsWith('step')), ...cues.filter((c) => c.kind.startsWith('step'))].slice(0, MAX_CUES).sort((a, b) => a.atMs - b.atMs)
}

/** Sound cues returned by a model next to its animation code. Untrusted: anything unusable is dropped, never fatal. */
export function readCodeSoundCues(value: unknown, duration: number): MotionSoundCue[] {
  const events = (Array.isArray(value) ? value : []).flatMap((raw): { kind: MotionSoundKind; at: number }[] => {
    const item = raw as { kind?: unknown; at?: unknown } | null
    const at = typeof item?.at === 'number' ? item.at : NaN
    return (CODE_SOUND_KINDS as readonly unknown[]).includes(item?.kind) && Number.isFinite(at) ? [{ kind: item!.kind as MotionSoundKind, at }] : []
  })
  return numberCues(events.slice(0, MAX_CUES), duration)
}

export const CODE_SOUND_SCHEMA = {
  type: 'array',
  description: 'Sound effects for visual events in this animation.',
  items: {
    type: 'object', additionalProperties: false,
    properties: { kind: { type: 'string', enum: CODE_SOUND_KINDS }, at: { type: 'number', description: 'Value of t in seconds at which the event starts in the code.' } },
    required: ['kind', 'at']
  }
}

export const CODE_SOUND_RULES = [
  'Also return sounds: effects for the visual events your code draws. Each at must equal the t your code uses for the start of that event, so read the numbers from your own timing.',
  'whoosh = a wipe, slide or fast move starting. pop = text or a shape landing. tick = a small label or a counter step. thud = one heavy hit. ring = the final takeaway appearing. stars = a small highlight.',
  'Use one sound per clear event, at most one every 0.4 seconds, and leave quiet stretches. Never add a sound for something the code does not draw. Use an empty list if nothing suits a sound.'
].join(' ')

/** Which video files a clip plays and over which part of the clip, by the same rules the picture follows. */
function playedVideos(clip: Clip, assets: Record<string, Asset>): { asset: Asset; fromMs: number; toMs: number; mediaInMs: number }[] {
  const video = clip.videoAssetId ? assets[clip.videoAssetId] : undefined
  if (clip.motionType === 'video' && video && !usesShots(clip)) return [{ asset: video, fromMs: 0, toMs: clip.durationMs, mediaInMs: clip.mediaInMs ?? 0 }]
  const audio = clip.audioAssetId ? assets[clip.audioAssetId] : undefined
  const words = audio ? clipCaptionWords(clip, audio.meta.words ?? [], audio.durationMs ?? 10 * 60 * 1000).words : []
  return clipShots(clip, words).flatMap((s) => {
    const asset = s.videoAssetId ? assets[s.videoAssetId] : undefined
    return asset ? [{ asset, fromMs: s.start * 1000, toMs: s.end * 1000, mediaInMs: s.mediaInSec * 1000 }] : []
  })
}

/** Everything that plays on the effects track: what the user added, plus the sounds of the motion videos on screen. */
export function allSoundEffects(editor: Pick<EditorSettings, 'soundEffects' | 'motionSound'>, clips: Clip[], assets: Record<string, Asset>): SoundEffect[] {
  const manual = editor.soundEffects ?? []
  if (editor.motionSound?.off) return manual
  const bank = new Map<unknown, Asset>()
  for (const a of Object.values(assets)) if (a.kind === 'audio' && a.meta.motionSound && a.durationMs) bank.set(a.meta.motionSound, a)
  if (!bank.size) return manual
  const edits = editor.motionSound?.edits ?? NO_EDITS
  const used = new Map<string, number>()
  const derived: SoundEffect[] = []
  let clipStart = 0
  for (const clip of clips) {
    for (const played of playedVideos(clip, assets)) {
      for (const cue of played.asset.meta.motionSounds ?? []) {
        const sound = bank.get(cue.kind)
        const inClip = played.fromMs + cue.atMs - played.mediaInMs
        if (!sound || inClip < played.fromMs || inClip >= played.toMs) continue
        const key = `${played.asset.id}:${cue.id}`
        const edit = edits[key]
        if (edit?.removed) continue
        const seen = used.get(key) ?? 0
        used.set(key, seen + 1)
        const baseMs = Math.round(clipStart + inClip)
        derived.push({
          // The same file can play twice (two clips sharing it); ids must still be unique on the track.
          id: `auto:${key}${seen ? `~${seen}` : ''}`,
          assetId: sound.id,
          startMs: Math.max(0, baseMs + (edit?.shiftMs ?? 0)),
          inMs: edit?.inMs ?? 0,
          durationMs: edit?.durationMs ?? sound.durationMs!,
          volumeDb: edit?.volumeDb ?? VOLUME_DB[cue.kind],
          fadeInMs: edit?.fadeInMs ?? 0,
          fadeOutMs: edit?.fadeOutMs ?? 0,
          auto: { key, baseMs }
        })
      }
    }
    clipStart += clip.durationMs
  }
  return [...manual, ...derived]
}

/** The editor patch for a change to one effect; a derived one stores only what differs from its video's cue. */
export function patchSoundEffect(editor: Pick<EditorSettings, 'soundEffects' | 'motionSound'>, effect: SoundEffect, patch: Partial<SoundEffect>): Partial<EditorSettings> {
  if (!effect.auto) return { soundEffects: (editor.soundEffects ?? []).map((e) => (e.id === effect.id ? { ...e, ...patch } : e)) }
  const { key, baseMs } = effect.auto
  const edits = editor.motionSound?.edits ?? NO_EDITS
  const edit: MotionSoundEdit = { ...edits[key] }
  if (patch.startMs !== undefined) edit.shiftMs = patch.startMs - baseMs
  if (patch.inMs !== undefined) edit.inMs = patch.inMs
  if (patch.durationMs !== undefined) edit.durationMs = patch.durationMs
  if (patch.volumeDb !== undefined) edit.volumeDb = patch.volumeDb
  if (patch.fadeInMs !== undefined) edit.fadeInMs = patch.fadeInMs
  if (patch.fadeOutMs !== undefined) edit.fadeOutMs = patch.fadeOutMs
  return { motionSound: { ...editor.motionSound, edits: { ...edits, [key]: edit } } }
}

export function removeSoundEffect(editor: Pick<EditorSettings, 'soundEffects' | 'motionSound'>, effect: SoundEffect): Partial<EditorSettings> {
  if (!effect.auto) return { soundEffects: (editor.soundEffects ?? []).filter((e) => e.id !== effect.id) }
  const edits = editor.motionSound?.edits ?? NO_EDITS
  return { motionSound: { ...editor.motionSound, edits: { ...edits, [effect.auto.key]: { removed: true } } } }
}
