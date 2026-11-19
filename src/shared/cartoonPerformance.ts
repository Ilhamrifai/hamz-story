import type { CartoonActor, CartoonActionCue, CartoonMode, CartoonPlan, CartoonProp, CartoonShot } from './cartoon'
import { CARTOON_KITE, cartoonKiteSide, propChangeAt } from './cartoon'
import type { WordTiming } from './types'

export const CARTOON_DRAW_UNIT = 0.00216
export const CARTOON_STRIDE_PX = 370
/** Two planted half-cycles travel exactly the distance drawn by the side-view feet. */
export const CARTOON_STRIDE_METERS = 2 * CARTOON_STRIDE_PX * CARTOON_DRAW_UNIT
const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v))
const smooth = (u: number): number => { const k = clamp(u); return k * k * (3 - 2 * k) }

export const CARTOON_PERFORMANCE_RULES = [
  'Performance is narrated cause and effect. Give every visible named person a role: lead (the current subject), support (someone involved in this beat), or background (an extra with no story beat). Keep their ids, clothes and carried objects consistent across shots; do not add a named character just to fill space.',
  'Each actor has actions: a chronological, non-overlapping list of start/end/action/target within the shot, in seconds from the section start. Use [] when the base mode is enough. Supported actions: stand, walk, march, sit, fall, wave, point, saw, hammer, talk, listen, nod, shake, type. A person can walk, stop, listen, then point in the SAME shot: put those beats in actions, never duplicate their id. The base mode resumes in the gaps.',
  'Locomotion uses x,z to toX,toZ during moveStart..moveEnd, only in walk/march beats. Use roughly 0.8 to 1.5 metres per second of actual walking time, keeping paths clear of furniture and people. Shorten the distance instead of making feet rush. No teleporting, no walking while seated. The engine derives the steps and their sounds from distance.',
  'Attention: lookAt is an actor or prop id in this shot, or empty for forward. An action target overrides it while that action runs. point targets the thing being explained so the correct hand points toward it. listen/nod/shake target the speaker; background people do not stare at the viewer or copy the lead.',
  'Use talk ONLY when this person visibly speaks (quoted dialogue, a presentation, or direct address); narration describing their thoughts or walking does not make every mouth move. Other people listen or react mildly. Talk is stylised mouth motion, not phoneme lip sync. type means seated keyboard work: place a desk/laptop in reach. Do not request unsupported handoffs, precise finger motion or free-form physical stunts.',
  'Expressions belong to their owner and change on the word that motivates them: the person who hears bad news becomes worried, the person noticing an answer becomes oh, the listener may nod after the sentence. A meaningful still reaction is allowed; never manufacture a new face every word. Hold a reaction for 0.4 to 0.8 seconds and keep the face unobstructed.',
  // From the cartoon-stage reference: a figure reads as stiff when it only stands, however good the drawing.
  'Nobody stands like a post through a shot. The subject of every shot of 1.5 seconds or more does at least one small thing on the word that motivates it: point at what is named, nod, shake the head, wave, take one or two steps toward or away, sit down, lift what they hold, or change face. When two people share a shot the other one answers within a second (a nod, a shake, a new face). Keep it small and single: one action per sentence, never a string of gestures.',
  'Shot activity controls office life: auto for ordinary workdays, busy for explicitly busy places, quiet for an attentive meeting or calm room, empty for a deserted office, secrecy, after-hours solitude or a story saying nobody is there. Respect the narration and user direction. Private bossroom/bedroom shots do not acquire anonymous coworkers automatically. A quiet meeting has seated listeners, not a stream of walkers. With empty use no crowds; named story participants are still allowed.',
  'Background extras support the story: a few standing/working coworkers and one or two quiet passers-by in a busy office or lobby. Keep them behind the lead, away from the face, not a row of identical clones. The engine supplies bounded staggered lanes and breathing, so do not describe every blink, footstep or turn in narration.'
].join('\n')

/** Correct small planner timing errors against measured words; estimated captions never enter this pass. */
export function alignPerformanceWords(plan: CartoonPlan, words: WordTiming[] = []): CartoonPlan {
  if (!words.length) return plan
  const snap = (value: number, marks: number[], from: number, to: number): number => {
    const nearest = marks.reduce((best, at) => Math.abs(value - at) < Math.abs(value - best) ? at : best, value + 0.121)
    return clamp(Math.abs(nearest - value) <= 0.12 ? nearest : value, from, to)
  }
  return {
    ...plan,
    shots: plan.shots.map((s) => {
      const relevant = words.filter((w) => w.end > s.start && w.start < s.end)
      const starts = relevant.map((w) => w.start), ends = relevant.map((w) => w.end)
      return {
        ...s,
        actors: s.actors.map((a) => {
          const moveStart = snap(a.moveStart, starts, s.start, s.end)
          return {
            ...a,
            faces: a.faces.map((f) => ({ ...f, at: snap(f.at, starts, s.start, s.end) })),
            moveStart, moveEnd: snap(a.moveEnd, ends, moveStart, s.end),
            actions: (a.actions ?? []).map((cue) => ({ ...cue, start: snap(cue.start, starts, s.start, s.end), end: snap(cue.end, ends, s.start, s.end) }))
              .reduce<CartoonActionCue[]>((out, cue) => {
                const start = Math.max(cue.start, out.at(-1)?.end ?? s.start)
                if (cue.end > start) out.push({ ...cue, start })
                return out
              }, [])
          }
        })
      }
    })
  }
}

export function actionAt(actor: CartoonActor, t: number): CartoonActionCue | undefined {
  return actor.actions?.find((cue) => t >= cue.start && t < cue.end)
}

export function modeAt(actor: CartoonActor, t: number): CartoonMode {
  const action = actionAt(actor, t)?.action
  if (!action) return actor.mode
  if (action === 'type') return 'sit'
  if (action === 'listen' || action === 'talk' || action === 'nod' || action === 'shake') return actor.mode === 'sit' ? 'sit' : 'stand'
  return action
}

export function performanceSegments(actor: CartoonActor, start: number, end: number): { start: number; end: number; mode: CartoonMode }[] {
  const marks = [...new Set([start, end, ...(actor.actions ?? []).flatMap((c) => [c.start, c.end])])]
    .filter((t) => t >= start && t <= end).sort((a, b) => a - b)
  return marks.slice(0, -1).map((at, i) => ({ start: at, end: marks[i + 1], mode: modeAt(actor, (at + marks[i + 1]) / 2) }))
}

interface Travel { start: number; end: number }
export function travelWindows(actor: CartoonActor): Travel[] {
  if (actor.moveEnd <= actor.moveStart || (actor.x === actor.toX && actor.z === actor.toZ)) return []
  const marks = [...new Set([actor.moveStart, actor.moveEnd,
    ...(actor.actions ?? []).flatMap((a) => [a.start, a.end]).filter((t) => t > actor.moveStart && t < actor.moveEnd)
  ])].sort((a, b) => a - b)
  const windows: Travel[] = []
  for (let i = 0; i < marks.length - 1; i++) {
    const start = marks[i], end = marks[i + 1], mode = modeAt(actor, (start + end) / 2)
    if (mode !== 'walk' && mode !== 'march') continue
    const previous = windows.at(-1)
    if (previous?.end === start) previous.end = end
    else windows.push({ start, end })
  }
  return windows
}

/** Integral of a trapezoidal speed curve: starts/stops gently while keeping the exact destination. */
function travelFraction(t: number, window: Travel): { u: number; speed: number } {
  const length = window.end - window.start, ramp = Math.min(0.18, length * 0.2)
  const elapsed = clamp(t - window.start, 0, length), area = length - ramp
  const distance = elapsed < ramp ? elapsed * elapsed / (2 * ramp)
    : elapsed > length - ramp ? area - (length - elapsed) ** 2 / (2 * ramp) : elapsed - ramp / 2
  return { u: distance / area, speed: Math.min(1, elapsed / ramp, (length - elapsed) / ramp) / area }
}

export function actorMotionAt(actor: CartoonActor, t: number): { x: number; z: number; phase: number; speed: number; moving: boolean; gait: number } {
  const windows = travelWindows(actor), total = windows.reduce((n, w) => n + w.end - w.start, 0)
  const distance = Math.hypot(actor.toX - actor.x, actor.toZ - actor.z)
  let progress = 0, velocity = 0
  for (const w of windows) {
    const f = travelFraction(t, w), share = (w.end - w.start) / total
    progress += share * f.u
    if (t >= w.start && t < w.end) velocity = share * f.speed * distance
  }
  const marching = modeAt(actor, t) === 'march'
  const moving = velocity > 0.0001 || marching
  const phase = distance && total ? progress * distance / CARTOON_STRIDE_METERS : marching ? (t - actor.moveStart) * 0.9 : 0
  return { x: actor.x + (actor.toX - actor.x) * progress, z: actor.z + (actor.toZ - actor.z) * progress,
    phase: ((phase % 1) + 1) % 1, speed: velocity, moving, gait: marching ? 1 : smooth(velocity / 0.6) }
}

/** Contact times are derived from the same distance clock as the drawings, including pauses between actions. */
export function actorFootsteps(actor: CartoonActor, start: number, end: number): { at: number; foot: 0 | 1 }[] {
  if (actor.role === 'background') return []
  const windows = travelWindows(actor), length = Math.hypot(actor.toX - actor.x, actor.toZ - actor.z)
  const out: { at: number; foot: 0 | 1 }[] = []
  if (!windows.length) {
    const marks = [...new Set([start, end, ...(actor.actions ?? []).flatMap((c) => [c.start, c.end])])].filter((t) => t >= start && t <= end).sort((a, b) => a - b)
    for (let i = 0; i < marks.length - 1; i++) {
      if (modeAt(actor, (marks[i] + marks[i + 1]) / 2) !== 'march') continue
      for (let n = Math.ceil((marks[i] - actor.moveStart) * 1.8); actor.moveStart + n / 1.8 < marks[i + 1]; n++)
        out.push({ at: actor.moveStart + n / 1.8, foot: Math.abs(n % 2) as 0 | 1 })
    }
    return out
  }
  for (let n = 1; n * CARTOON_STRIDE_METERS / 2 < length - 0.001 && n <= 240; n++) {
    const wanted = n * CARTOON_STRIDE_METERS / 2
    let lo = windows[0].start, hi = windows.at(-1)!.end
    for (let i = 0; i < 36; i++) {
      const mid = (lo + hi) / 2, p = actorMotionAt(actor, mid)
      if (Math.hypot(p.x - actor.x, p.z - actor.z) < wanted) lo = mid
      else hi = mid
    }
    const at = (lo + hi) / 2
    if (at >= start && at < end) out.push({ at, foot: (n % 2) as 0 | 1 })
  }
  return out
}

/** Where a kite prop's kite is, as opposed to the foot of its string: what people look and point at. */
const kiteBody = (prop: CartoonProp, x: number): number => x + cartoonKiteSide(prop) * CARTOON_KITE.dx * prop.scale

/**
 * The kite whose string this person holds, as the place its kite flies: they are the nearest named person standing at
 * its base. The engine stretches their arm toward it whenever they just stand, so a flyer reads as flying a kite
 * without the planner posing them; a model asked to pose the flyer left the arm pointing at whoever spoke next.
 */
function heldKite(actor: CartoonActor, shot: CartoonShot, props: CartoonProp[], t: number): { x: number; z: number } | undefined {
  if (actor.role === 'background' || !props.some((p) => p.kind === 'kite')) return undefined
  const me = actorMotionAt(actor, t)
  for (const prop of props) {
    if (prop.kind !== 'kite') continue
    const c = propChangeAt(shot, prop.id, t), x = prop.x + c.x, z = prop.z + c.z, mine = Math.abs(me.x - x)
    if (mine > 1.1 || Math.abs(me.z - z) > 1.5) continue
    if (shot.actors.some((o) => o !== actor && o.role !== 'background' && Math.abs(actorMotionAt(o, t).x - x) < mine)) continue
    return { x: kiteBody(prop, x), z }
  }
  return undefined
}

export function performanceAt(actor: CartoonActor, shot: CartoonShot, plan: CartoonPlan, t: number): {
  mode: CartoonMode; clock: number; look: number; headTilt: number; headBob: number; mouthOpen: number; typing: number; working: boolean; gesture: number; target?: { x: number; z: number }
  /** Set while this person holds a kite's string: where the kite is. */
  string?: { x: number; z: number }
} {
  const cue = actionAt(actor, t)
  const segment = performanceSegments(actor, shot.start, shot.end).find((s) => t >= s.start && t < s.end)
  const elapsed = t - (cue?.start ?? segment?.start ?? shot.start)
  const envelope = cue ? Math.min(smooth(elapsed / 0.16), smooth((cue.end - t) / 0.16)) : 0
  const targetId = cue?.target || actor.lookAt
  const person = shot.actors.find((a) => a.id === targetId)
  const props = plan.sets.find((s) => s.id === shot.set)?.props ?? []
  const prop = props.find((p) => p.id === targetId)
  const change = prop ? propChangeAt(shot, prop.id, t) : null
  const target = person ? actorMotionAt(person, t) : prop && change ? { x: prop.kind === 'kite' ? kiteBody(prop, prop.x + change.x) : prop.x + change.x, z: prop.z + change.z } : undefined
  const nod = cue?.action === 'nod' ? Math.sin(elapsed * Math.PI * 3) * envelope : 0
  const shake = cue?.action === 'shake' ? Math.sin(elapsed * Math.PI * 4) * envelope : 0
  const string = heldKite(actor, shot, props, t)
  return {
    ...(string ? { string } : {}),
    mode: modeAt(actor, t), clock: elapsed, target,
    look: shake * 0.8, headTilt: nod * 2 + shake * 5, headBob: nod * 4,
    // Stylised speaking only on an explicit speaking beat; this does not claim phoneme alignment.
    mouthOpen: cue?.action === 'talk' ? (0.25 + 0.75 * Math.abs(Math.sin(elapsed * Math.PI * 5))) * envelope : 0,
    typing: cue?.action === 'type' ? Math.sin(elapsed * Math.PI * 8) * envelope : 0,
    working: cue?.action === 'type',
    gesture: cue?.action === 'wave' || cue?.action === 'point' ? envelope : cue ? 0 : 1
  }
}
