import type { CartoonActor, CartoonExpression, CartoonShot } from './cartoon'
import { modeAt, travelWindows } from './cartoonPerformance'

// Squash, stretch and lean on the drawn card, computed from the plan alone: preview and export call the same function
// with the same time, so they cannot drift. The drawings stay cached because none of this changes the picture itself.

export interface Acting {
  /** Height multiplier around the feet; the width follows inversely so the body keeps its volume. */
  stretch: number
  /** Tilt into the direction of travel, in radians; positive leans forward. */
  lean: number
}

/** A wind-up this long before a walk starts: 6 frames reads as intent without delaying the move. */
const ANTICIPATION_SEC = 0.2
/** Squash held on the impact frame and two more before the recoil, the hit-stop of hand-drawn animation. */
const HIT_HOLD_SEC = 3 / 30
const BREATH_SEC = 2.6
/** A body at rest rocks about one degree every 1.7 s, on its own phase, a little more while it speaks. */
const SWAY_SEC = 1.7
const SWAY_RAD = (1.1 * Math.PI) / 180
/** Faces that read as a "take": the body jumps with them. */
const TAKES: ReadonlySet<CartoonExpression> = new Set(['shock', 'pained', 'dazed', 'laugh', 'nervous'])

/** A damped wobble from 1 at u = 0 settling to 0 within about 0.4 s. */
function spring(u: number): number {
  return u < 0 ? 0 : Math.exp(-u / 0.12) * Math.cos((2 * Math.PI * u) / 0.3)
}

function ease(u: number): number {
  const c = Math.max(0, Math.min(1, u))
  return c * c * (3 - 2 * c)
}

/** Impacts that land on this actor: effects aimed at them, and the shot's camera kicks when they are its subject or alone. */
function impactsOn(a: CartoonActor, shot: CartoonShot): number[] {
  const own = shot.fx.filter((f) => f.target === a.id).map((f) => f.at)
  const kicked = shot.subject === a.id || shot.actors.length === 1 ? shot.kicks : []
  return [...own, ...kicked]
}

export function cartoonActing(a: CartoonActor, shot: CartoonShot, t: number, seed: number): Acting {
  if (modeAt(a, t) === 'fall') return { stretch: 1, lean: 0 }
  // Holds never freeze: a slow breath keeps a standing figure alive between beats.
  let stretch = 1 + 0.012 * Math.sin(2 * Math.PI * (t / BREATH_SEC + seed))
  // Never two people in step: the period differs a little per person as well as the phase.
  const speaking = a.actions?.some((cue) => cue.action === 'talk' && t >= cue.start && t < cue.end)
  let lean = SWAY_RAD * (speaking ? 1.6 : 1) * Math.sin(2 * Math.PI * (t / (SWAY_SEC * (0.85 + 0.3 * seed)) + seed * 3.7))
  // Speech has a pulse: a small bounce on each syllable-sized beat, so a talker is not a still card with a moving mouth.
  if (speaking) stretch += 0.012 * Math.abs(Math.sin(t * Math.PI * 2.5))
  for (const window of travelWindows(a)) {
    const before = window.start - t
    if (before > 0 && before <= ANTICIPATION_SEC) {
      const u = ease(1 - before / ANTICIPATION_SEC)
      stretch -= 0.07 * u
      lean -= 0.05 * u
    }
    if (t >= window.start && t <= window.end) {
      stretch += 0.05 * spring(t - window.start)
      lean += 0.07 * ease((t - window.start) / 0.25)
    }
    // Stopping overshoots forward, then settles back to upright.
    if (t > window.end) lean += 0.07 * spring(t - window.end)
  }
  for (const at of impactsOn(a, shot)) {
    const u = t - at
    if (u < 0 || u > 0.6) continue
    stretch += u < HIT_HOLD_SEC ? -0.12 : -0.12 * spring(u - HIT_HOLD_SEC) * 0.8
  }
  let previous = a.faces[0]?.expr
  for (const face of a.faces.slice(1)) {
    const changed = face.expr !== previous
    previous = face.expr
    if (!changed) continue
    const u = t - face.at
    const big = TAKES.has(face.expr)
    // A take winds down for three frames, then springs up past rest and settles.
    if (big && u < 0 && u > -HIT_HOLD_SEC) stretch -= 0.05 * ease(1 + u / HIT_HOLD_SEC)
    if (u >= 0 && u < 0.6) stretch += (big ? 0.08 : 0.03) * spring(u)
  }
  return { stretch: Math.max(0.82, Math.min(1.15, stretch)), lean: Math.max(-0.15, Math.min(0.15, lean)) }
}

/** Crowds only breathe; each person on its own phase so a group never pulses in unison. */
export function crowdBreath(t: number, seed: number): number {
  return 1 + 0.01 * Math.sin(2 * Math.PI * (t / BREATH_SEC + seed))
}

// Tool actions run on their own clock from the start of the shot, shared by the drawing and the sound cues so every
// "srek" lands on a push of the saw and every knock on a strike of the hammer.

/** Back-and-forth strokes per second: a calm, readable rhythm rather than a real carpenter's speed. */
export const SAW_HZ = 1.4
export const HAMMER_HZ = 1.2

/** Saw position from -1 (pulled back) to 1 (pushed through); each push starts at an even half-cycle. */
export function sawStroke(t: number, start: number): number {
  return -Math.cos(2 * Math.PI * SAW_HZ * Math.max(0, t - start))
}

/** Hammer from 0 (raised) to 1 (struck): a slow lift, then a fast blow landing on each whole cycle. */
export function hammerStrike(t: number, start: number): number {
  const c = ((Math.max(0, t - start) * HAMMER_HZ) % 1 + 1) % 1
  return c < 0.75 ? 1 - c / 0.75 : (c - 0.75) / 0.25
}

/** When the tool sounds within [start, end): every saw stroke (both ways rasp) or every hammer blow. */
export function toolBeats(kind: 'saw' | 'hammer', start: number, end: number): number[] {
  const step = kind === 'saw' ? 1 / (2 * SAW_HZ) : 1 / HAMMER_HZ
  const out: number[] = []
  // The first hammer blow lands after one lift; the saw starts moving at once.
  for (let at = start + (kind === 'saw' ? 0 : step); at < end - 0.05; at += step) out.push(Math.round(at * 1000) / 1000)
  return out
}
