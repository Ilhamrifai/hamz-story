import { MOTION_SOUND_LABELS, type MotionSoundKind } from './motionSound'
import { SOUND_LIBRARY } from './soundLibrary'
import type { Asset } from './types'

// How far the background music dips under the narrator and under ambience effects. One curve, computed here from the
// timeline, is what the preview applies to its music element and what the export turns into a volume expression, so
// both dip at the same moments by the same amount.

/** The same dip the preview always used under the narrator (a gain of about 0.35). */
export const VOICE_DUCK_DB = -9
/** Lighter than under the voice: an ambience bed only needs room, it does not need to be understood. */
export const AMBIENCE_DUCK_DB = -7
/** Going down starts this early, so the music is already low when the voice or ambience begins. */
export const DUCK_ATTACK_SEC = 0.15
export const DUCK_RELEASE_SEC = 0.5
/** Pauses between sentences are shorter than this; rising and falling in each one would make the music pump. */
export const DUCK_HOLD_SEC = 1

/** Long background beds that compete with music. Short hits never move it, so a whoosh cannot pump the song. */
export const AMBIENCE_KINDS: ReadonlySet<MotionSoundKind> = new Set<MotionSoundKind>(['harbor', 'underwater', 'drone', 'wind', 'rain', 'engine', 'wake', 'lapping'])

export interface DuckSpan { start: number; end: number; db: number }
export interface DuckPoint { t: number; db: number }

const LABEL_KINDS: [string, MotionSoundKind][] = [
  ...SOUND_LIBRARY.map((e) => [e.label, e.kinds[0]] as [string, MotionSoundKind]),
  ...(Object.entries(MOTION_SOUND_LABELS) as [MotionSoundKind, string][]).map(([kind, label]) => [label, kind] as [string, MotionSoundKind])
]

/**
 * Which kind of sound an effect file is. Library files placed by hand before `soundKind` existed are recognised by the
 * "<label>: <file>" name they were given.
 */
export function soundKindOf(asset: Pick<Asset, 'prompt' | 'meta'>): MotionSoundKind | null {
  if (asset.meta.motionSound) return asset.meta.motionSound
  if (asset.meta.soundKind) return asset.meta.soundKind
  const prompt = asset.prompt ?? ''
  return LABEL_KINDS.find(([label]) => prompt.startsWith(`${label}:`))?.[1] ?? null
}

/**
 * The music's dip over time as a piecewise-linear curve in dB. Overlapping spans take the deeper dip, a gap too short
 * to rise and fall again stays down (the music would only pump), and each change ramps: down before the span starts,
 * up after it ends.
 */
export function duckPoints(spans: DuckSpan[]): DuckPoint[] {
  const clean = spans.filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start && s.db < 0)
  if (!clean.length) return []
  const cuts = [...new Set(clean.flatMap((s) => [s.start, s.end]))].sort((a, b) => a - b)
  let steps: { start: number; end: number; db: number }[] = []
  for (let i = 0; i < cuts.length - 1; i++) {
    const [start, end] = [cuts[i], cuts[i + 1]]
    const db = Math.min(0, ...clean.filter((s) => s.start < end && s.end > start).map((s) => s.db))
    const prev = steps[steps.length - 1]
    if (prev && prev.db === db) prev.end = end
    else steps.push({ start, end, db })
  }
  // A short rise between two dips would only pump the music, so it holds the shallower of the two.
  steps = steps.map((s, i) => {
    const before = steps[i - 1], after = steps[i + 1]
    return s.db === 0 && before && after && s.end - s.start < DUCK_HOLD_SEC ? { ...s, db: Math.max(before.db, after.db) } : s
  })
  const merged: typeof steps = []
  for (const s of steps) {
    const prev = merged[merged.length - 1]
    if (prev && prev.db === s.db) prev.end = s.end
    else merged.push({ ...s })
  }
  const points: DuckPoint[] = [{ t: 0, db: 0 }]
  let level = 0
  for (let i = 0; i < merged.length; i++) {
    const s = merged[i]
    if (s.db === level) continue
    // Ramps never reach past half of the neighbouring stretch, so consecutive changes cannot cross.
    const room = Math.min(i > 0 ? (merged[i - 1].end - merged[i - 1].start) / 2 : s.start, (s.end - s.start) / 2)
    const going = s.db < level ? Math.min(DUCK_ATTACK_SEC, room) : Math.min(DUCK_RELEASE_SEC, room)
    const from = s.db < level ? Math.max(0, s.start - going) : s.start
    const to = s.db < level ? s.start : s.start + going
    points.push({ t: from, db: level }, { t: to, db: s.db })
    level = s.db
  }
  if (level !== 0) {
    const end = merged[merged.length - 1].end
    points.push({ t: end, db: level }, { t: end + DUCK_RELEASE_SEC, db: 0 })
  }
  // Strictly increasing times: the export's slope sum cannot express a jump, so a zero-length ramp gets a millisecond.
  const out: DuckPoint[] = []
  for (const p of points) {
    const prev = out[out.length - 1]
    if (prev && p.t <= prev.t) {
      if (p.db === prev.db) continue
      out.push({ t: prev.t + 0.001, db: p.db })
    } else out.push(p)
  }
  return out
}

export function duckDbAt(points: DuckPoint[], t: number): number {
  if (!points.length || t <= points[0].t) return points[0]?.db ?? 0
  let lo = 0, hi = points.length - 1
  if (t >= points[hi].t) return points[hi].db
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (points[mid].t <= t) lo = mid
    else hi = mid
  }
  const a = points[lo], b = points[hi]
  return b.t === a.t ? b.db : a.db + ((b.db - a.db) * (t - a.t)) / (b.t - a.t)
}

/**
 * The same curve as an FFmpeg `volume` expression in timeline seconds: a sum of slope changes, max(0, t - tk), which
 * grows with the number of changes instead of nesting one if() per point.
 */
export function duckVolumeExpr(points: DuckPoint[]): string | null {
  if (points.length < 2) return null
  const n = (x: number): string => String(Math.round(x * 1e6) / 1e6)
  let expr = n(points[0].db)
  let slope = 0
  for (let k = 0; k < points.length; k++) {
    const next = points[k + 1]
    const s = next && next.t > points[k].t ? (next.db - points[k].db) / (next.t - points[k].t) : 0
    const change = s - slope
    if (Math.abs(change) > 1e-9) expr += `${change < 0 ? '-' : '+'}${n(Math.abs(change))}*max(0,t-${n(points[k].t)})`
    slope = s
  }
  return `pow(10,(${expr})/20)`
}

/** The spans that dip the music, from where voices and ambience effects actually play on the timeline (seconds). */
export function musicDuckSpans(opts: {
  voices: { start: number; end: number }[]
  effects: { start: number; end: number; kind: MotionSoundKind | null }[]
  duckVoice: boolean
  duckAmbience: boolean
}): DuckSpan[] {
  return [
    ...(opts.duckVoice ? opts.voices.map((v) => ({ ...v, db: VOICE_DUCK_DB })) : []),
    ...(opts.duckAmbience ? opts.effects.filter((e) => e.kind && AMBIENCE_KINDS.has(e.kind)).map((e) => ({ start: e.start, end: e.end, db: AMBIENCE_DUCK_DB })) : [])
  ]
}
