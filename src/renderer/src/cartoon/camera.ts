import { vesselPointAt } from '@shared/cartoonTow'
import { isDetailedVessel, VESSEL_SIZE } from '@shared/cartoonVessels'
import { CARTOON_WHIP_IN_SEC, CARTOON_WHIP_OUT_SEC, cartoonPropBox, propChangeAt, type CartoonActor, type CartoonBuild, type CartoonFraming, type CartoonPlan, type CartoonProp, type CartoonShot } from '@shared/cartoon'
import { partsOf } from './sets'
import { actorMotionAt, modeAt } from '@shared/cartoonPerformance'

export const CARTOON_FPS = 30

export type V3 = [number, number, number]
export interface CameraPose {
  pos: V3
  look: V3
  fov: number
  roll: number
}

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x))
/** Symmetric ease of the source's camera moves: attack equals release, no snap at either end. */
const glide = (u: number): number => {
  const x = clamp01(u)
  return x * x * x * (x * (6 * x - 15) + 10)
}

/**
 * How much of the height the frame shows, where it aims and how high the lens sits (metres). The model picks a
 * framing word instead of coordinates, because raw camera numbers from a model are the usual cause of a lens inside a
 * wall or a head cut in half.
 */
const FRAMING: Record<CartoonFraming, { view: number; lookY: number; camY: number; blur: number }> = {
  closeup: { view: 1.3, lookY: 1.46, camY: 1.46, blur: 13 },
  medium: { view: 1.9, lookY: 1.08, camY: 1.3, blur: 11 },
  full: { view: 2.9, lookY: 0.98, camY: 1.15, blur: 7 },
  low: { view: 2.6, lookY: 1.2, camY: 0.32, blur: 7 },
  // Well above a standing head, looking down: the person reads small, judged or struggling.
  high: { view: 3.2, lookY: 1.15, camY: 3.2, blur: 6 },
  // Through a character's eyes: their head height, a little narrower than a medium.
  pov: { view: 2.4, lookY: 1.25, camY: 1.58, blur: 9 },
  wide: { view: 11, lookY: 2, camY: 2.6, blur: 0 },
  aerial: { view: 22, lookY: 0.5, camY: 24, blur: 0 },
  insert: { view: 1.4, lookY: 0.7, camY: 1.1, blur: 15 },
  // Scale shots: the subject small in a big world, the lens high enough to read the horizon around it.
  extreme: { view: 34, lookY: 2, camY: 7, blur: 0 },
  // As close as the lens may go; on a big prop it shows one region of it rather than the whole.
  macro: { view: 0.45, lookY: 0.6, camY: 0.7, blur: 18 },
  // Straight down for layouts and positions; the lens sits a few degrees off vertical so lookAt never degenerates.
  top: { view: 16, lookY: 0, camY: 30, blur: 0 }
}

/**
 * The near plane stays fixed: the lens blur and the ink read the camera's near and far once, when their passes are
 * made, so changing them per frame would put the depth of field in the wrong place. Instead no lens ever gets closer
 * to what it frames than MIN_REACH, and every lens is kept out of the props (see clearLens).
 */
export const CAMERA_NEAR = 0.2
export const CUTAWAY_SLANT = 35
const MIN_REACH = 0.6
/** Room kept between the lens and a prop's box, so the near plane never slices into it. */
const LENS_MARGIN = 0.45

const ROOM_REACH = 7.2
/** Over the shoulder: how far behind the near actor the lens stands and how high (metres), a little above the head. */
const OTS_BACK = 2.4
const OTS_HEIGHT = 2.0
/** Centre of an adult's head on the card (the closeup framing aims here). */
const HEAD_Y = 1.47
/**
 * Where the two things land on screen, as fractions of the half frame from its centre: the near head low in one corner,
 * the subject above the middle on the other side. A 9:16 frame is so narrow that a head 2.4 m from the lens is wider
 * than half of it, so there the near head goes further into the corner and the frame is never tighter than OTS_TALL_VIEW.
 */
const OTS_PLACE = { wide: { nearX: 0.62, nearY: 0.5, subjectX: 0.12, subjectY: 0.2 }, tall: { nearX: 0.9, nearY: 0.86, subjectX: 0.16, subjectY: 0.12 } }
/** Metres of height a 9:16 over-the-shoulder shot shows at the subject, at least: closer, the near head hid the face. */
const OTS_TALL_VIEW = 2.6
/** Margin kept on both sides when a frame is widened to keep everyone in it. */
const FIT_MARGIN = 0.7

const move0 = (shot: CartoonShot): string => shot.move ?? 'hold'

export function actorAt(a: CartoonActor, t: number): { x: number; z: number } {
  return actorMotionAt(a, t)
}

/** Where the camera aims: the named actor or prop, else the middle of whoever is in the shot. */
function subjectAt(plan: CartoonPlan, shot: CartoonShot, t: number): { x: number; z: number; prop: boolean; height: number; tilt?: number; base?: number; span?: number; size?: number } {
  const actor = shot.actors.find((a) => a.id === shot.subject)
  if (actor) return { ...actorAt(actor, t), prop: false, height: 0, tilt: Math.round((actor.tilt ?? 0) / 5) * 5 }
  const prop = plan.sets.find((s) => s.id === shot.set)?.props.find((p) => p.id === shot.subject)
  // A travelling prop is followed, so a torpedo running at a ship stays in its shot.
  if (prop) {
    const moved = propChangeAt(shot, prop.id, t)
    // While it travels the frame widens and aims a little behind it, so the bubble or smoke trail it leaves is in shot too.
    const run = (shot.changes ?? []).find((c) => c.target === prop.id && Math.hypot((c.toX ?? 0) - (c.fromX ?? 0), (c.toZ ?? 0) - (c.fromZ ?? 0)) > 0.5)
    const dx = run ? (run.toX ?? 0) - (run.fromX ?? 0) : 0, dz = run ? (run.toZ ?? 0) - (run.fromZ ?? 0) : 0, len = Math.hypot(dx, dz) || 1
    const span = (isDetailedVessel(prop.kind) ? VESSEL_SIZE[prop.kind].length : KIND_SPAN[prop.kind] ?? 0) * prop.scale, back = run && !isDetailedVessel(prop.kind) ? Math.max(span, 2) * 0.12 : 0
    const box = propBox(prop)
    return { x: prop.x + moved.x - (dx / len) * back, z: prop.z + moved.z - (dz / len) * back, prop: true, height: propHeight(prop.kind, prop.parts) * prop.scale, base: prop.y ?? 0, span: run && !isDetailedVessel(prop.kind) ? span * 1.6 : span,
      size: Math.max(box.hx * 2, box.hz * 2, box.y1 - box.y0) * prop.scale * Math.max(moved.scale, 0.01) }
  }
  if (!shot.actors.length) return { x: 0, z: 0, prop: false, height: 0 }
  const points = shot.actors.map((a) => actorAt(a, t))
  return { x: points.reduce((n, p) => n + p.x, 0) / points.length, z: points.reduce((n, p) => n + p.z, 0) / points.length, prop: false, height: 0 }
}

/** Length of the long built-in props: a wide or full shot must show the whole ship across a narrow 9:16 frame. */
const KIND_SPAN: Record<string, number> = { warship: 28, cargoship: 31, submarine: 22, torpedo: 11 }

const KIND_HEIGHT: Record<string, number> = {
  house: 9, tree: 7, pine: 8, palm: 7.6, bush: 1.4, hedge: 1.4, rock: 1.4, lamp: 4, fence: 1.1, crate: 0.9, barrel: 1, table: 0.9, chair: 1, bench: 0.9, sign: 2.2, tower: 16, boat: 2, car: 1.6,
  cart: 1.1, foodcart: 2.2, stall: 2.6, motorbike: 1.15, bicycle: 1, warship: 9, cargoship: 10, submarine: 4, periscope: 3.5, torpedo: 1.6, buoy: 2.4, anchor: 3.7,
  truck: 3.2, pickup: 1.76, ambulance: 2.5, excavator: 4.2, log: 0.6, mudflow: 2.1, kite: 3.8, bird: 2.5,
  priceboard: 2.7, moneysack: 1.6, piggybank: 1.3, cashpile: 2.05, chartbar: 4.85
}

function propHeight(kind: string, parts: { y: number; h: number }[]): number {
  if (isDetailedVessel(kind)) return VESSEL_SIZE[kind].top
  if (kind === 'custom') return Math.max(1, ...parts.map((p) => p.y + p.h / 2))
  return KIND_HEIGHT[kind] ?? 1.5
}

/** A prop's box in its own frame (before yaw and scale); the table lives in shared so the plan reader uses it too. */
export const propBox = cartoonPropBox

type Shift = { x: number; z: number; lift: number; scale: number }
type Box = ReturnType<typeof propBox>

/** How far the subject's arrows reach out of its box: sideways (left, right, inward) and vertically (up, down). */
function arrowRoom(plan: CartoonPlan, shot: CartoonShot): { side: number; vertical: number } | null {
  const prop = plan.sets.find((s) => s.id === shot.set)?.props.find((p) => p.id === shot.subject)
  const own = (shot.arrows ?? []).filter((a) => !a.target || a.target === shot.subject)
  if (!prop || !own.length) return null
  const b = propBox(prop), reach = (size: number): number => Math.max(0.9, Math.max(b.hx * 2, b.hz * 2, b.y1 - b.y0) * prop.scale * 0.32) * size
  const side = Math.max(0, ...own.filter((a) => a.dir === 'left' || a.dir === 'right' || a.dir === 'inward').map((a) => reach(a.size)))
  const vertical = Math.max(0, ...own.filter((a) => a.dir === 'up' || a.dir === 'down' || a.dir === 'inward').map((a) => reach(a.size)))
  return { side, vertical }
}

/** Width the subject prop shows across the frame from the shot's angle, in metres. */
function acrossView(plan: CartoonPlan, shot: CartoonShot): number {
  const prop = plan.sets.find((s) => s.id === shot.set)?.props.find((p) => p.id === shot.subject)
  if (!prop) return 0
  const b = propBox(prop), rel = ((prop.yaw - shot.angle) * Math.PI) / 180
  return 2 * (Math.abs(b.hx * Math.cos(rel)) + Math.abs(b.hz * Math.sin(rel))) * prop.scale
}

/** The smallest outside part of the subject prop on the camera's side, in world space; null for props without parts. */
function macroSpot(plan: CartoonPlan, shot: CartoonShot, t: number): { x: number; y: number; z: number; size: number } | null {
  const prop = plan.sets.find((s) => s.id === shot.set)?.props.find((p) => p.id === shot.subject)
  const parts = prop ? (partsOf(prop) ?? []).filter((p) => !p.inner) : []
  if (!prop || parts.length < 2) return null
  const c = propChangeAt(shot, prop.id, t), s = prop.scale * c.scale, yaw = (prop.yaw * Math.PI) / 180, a = (shot.angle * Math.PI) / 180
  const world = (p: { x: number; z: number }): { x: number; z: number } => ({ x: prop.x + c.x + (p.x * Math.cos(yaw) + p.z * Math.sin(yaw)) * s, z: prop.z + c.z + (-p.x * Math.sin(yaw) + p.z * Math.cos(yaw)) * s })
  const centre = world({ x: parts.reduce((n, p) => n + p.x, 0) / parts.length, z: parts.reduce((n, p) => n + p.z, 0) / parts.length })
  // Toward the camera means toward the side the plan's angle puts the lens on.
  const facing = (p: { x: number; z: number }): number => { const w = world(p); return (w.x - centre.x) * Math.sin(a) + (w.z - centre.z) * Math.cos(a) }
  const bySize = [...parts].sort((p, q) => p.w * p.h * p.d - q.w * q.h * q.d)
  const best = bySize.find((p) => facing(p) > -0.05) ?? bySize[0]
  const at = world(best)
  return { x: at.x, z: at.z, y: (prop.y ?? 0) + c.lift + best.y * s, size: Math.max(best.w, best.h, best.d) * s }
}

/** Height of the middle of a prop's inner parts in the world, or null when it has none to aim at. */
function innerLevel(plan: CartoonPlan, shot: CartoonShot): number | null {
  const prop = plan.sets.find((s) => s.id === shot.set)?.props.find((p) => p.id === shot.subject)
  const inner = prop ? (partsOf(prop) ?? []).filter((p) => p.inner) : []
  if (!prop || !inner.length) return null
  return (prop.y ?? 0) + (inner.reduce((n, p) => n + p.y, 0) / inner.length) * prop.scale
}

/** A point in a prop's own frame: undoes its position, yaw and scale. */
function toLocal(prop: CartoonProp, shift: Shift, p: V3): V3 {
  const s = prop.scale * Math.max(0.01, shift.scale), a = (-prop.yaw * Math.PI) / 180
  const x = p[0] - prop.x - shift.x, z = p[2] - prop.z - shift.z
  return [(x * Math.cos(a) + z * Math.sin(a)) / s, (p[1] - (prop.y ?? 0) - shift.lift) / s, (-x * Math.sin(a) + z * Math.cos(a)) / s]
}

function insideBox(prop: CartoonProp, b: Box, shift: Shift, p: V3, margin: number): boolean {
  const q = toLocal(prop, shift, p), m = margin / (prop.scale * Math.max(0.01, shift.scale))
  return Math.abs(q[0] - b.cx) < b.hx + m && Math.abs(q[2] - b.cz) < b.hz + m && q[1] > b.y0 - m && q[1] < b.y1 + m
}

/**
 * Props people are seen across or under: only these slabs (heights in the prop's own frame) stop a sight line, not the
 * whole box. A seller is meant to be seen over a cart's counter and under its roof.
 */
const SOLID: Record<string, [number, number][]> = {
  foodcart: [[0, 1.4], [2.2, 2.32]], stall: [[0, 1.1], [2.4, 2.5]], table: [[0.8, 0.92]], fence: [[0, 1.1]], bench: [[0, 0.95]], lamp: [[0, 0.3], [3.8, 4.8]], sign: [[1.2, 2.3]], banner: [[1.55, 3.25]]
}

/** Does the straight line from the lens to a point pass through this prop (sampled; the boxes are metres wide)? */
function blocks(prop: CartoonProp, b: Box, shift: Shift, from: V3, to: V3): boolean {
  if (insideBox(prop, b, shift, to, 0)) return false
  const slabs = SOLID[prop.kind]
  for (let k = 1; k < 24; k++) {
    const u = k / 24, p: V3 = [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u, from[2] + (to[2] - from[2]) * u]
    if (!insideBox(prop, b, shift, p, 0)) continue
    if (!slabs) return true
    const y = toLocal(prop, shift, p)[1]
    if (slabs.some(([y0, y1]) => y > y0 && y < y1)) return true
  }
  return false
}

/**
 * Keeps the lens out of the plan's props: a lens inside a hull shows its inside walls, and one behind a crate shows only
 * the crate. A lens inside a box steps back along its line of sight and a little up; a line of sight through another
 * prop is lifted over it, the way a crane clears the foreground. The subject never lifts the lens, so a chosen framing
 * still aims where it was meant to.
 */
function clearLens(plan: CartoonPlan, shot: CartoonShot, t: number, pose: CameraPose): CameraPose {
  const props = plan.sets.find((s) => s.id === shot.set)?.props ?? []
  if (!props.length) return pose
  const shifted = props.map((prop) => ({ prop, box: propBox(prop), shift: propChangeAt(shot, prop.id, t) }))
  let pos: V3 = [...pose.pos]
  const look = pose.look
  for (let step = 0; step < 14 && shifted.some(({ prop, box, shift }) => insideBox(prop, box, shift, pos, LENS_MARGIN)); step++)
    pos = [look[0] + (pos[0] - look[0]) * 1.18, pos[1] + Math.max(0.15, (pos[1] - look[1]) * 0.18), look[2] + (pos[2] - look[2]) * 1.18]
  // Five sight lines across the middle of the frame, not only the centre one: a prop in a lower corner near the lens
  // covers a third of the picture without crossing the centre line.
  const sights = (from: V3): V3[] => {
    const fx = look[0] - from[0], fy = look[1] - from[1], fz = look[2] - from[2], reach = Math.hypot(fx, fy, fz) || 1
    const half = reach * Math.tan((pose.fov * Math.PI) / 360) * 0.6, flat = Math.hypot(fx, fz) || 1
    const rx = -fz / flat, rz = fx / flat
    return [look, [look[0], look[1] - half, look[2]], [look[0], look[1] + half, look[2]], [look[0] + rx * half, look[1], look[2] + rz * half], [look[0] - rx * half, look[1], look[2] - rz * half]]
  }
  // A counter or a cart in the lower part of a close frame is foreground, not a reason to leave: only a blocked centre
  // line or most of the frame lifts the lens, and a close framing lifts at most 3 m. Lifting up to 12 m for any blocked
  // line turned a seller behind a cart into a shot straight down at the cart's lid.
  const hidden = (from: V3): { centre: boolean; count: number } => {
    const lines = sights(from)
    const hit = lines.map((to) => shifted.some(({ prop, box, shift }) => prop.id !== shot.subject && blocks(prop, box, shift, from, to)))
    return { centre: hit[0], count: hit.filter(Boolean).length }
  }
  const far = ['wide', 'extreme', 'aerial', 'top'].includes(shot.framing)
  const settled = (h: { centre: boolean; count: number }): boolean => !h.centre && h.count <= (far ? 0 : 2)
  if (!settled(hidden(pos))) {
    const start: V3 = [...pos]
    let lifted = false
    for (let step = 1; step <= (far ? 12 : 3); step++) {
      pos = [start[0], start[1] + step, start[2]]
      if (settled(hidden(pos))) { lifted = true; break }
    }
    if (!lifted) pos = start
  }
  return pos.every((v, i) => v === pose.pos[i]) ? pose : { ...pose, pos }
}

/** Head height of a cast member's card centre: kids are shorter, so a close frame aims lower. */
function headOf(plan: CartoonPlan, id: string): number {
  const build = plan.cast.find((c) => c.id === id)?.build
  return build === 'kid' ? HEAD_Y * 0.78 : build === 'tall' ? HEAD_Y * 1.06 : HEAD_Y
}

/** How far the head drops when a person sits (vendor/toon.ts folds the legs under the torso), per build, in metres. */
const SIT_DROP: Record<CartoonBuild, number> = { adult: 0.59, stout: 0.56, slim: 0.6, tall: 0.7, kid: 0.34 }

/** How far a sitting head is below a standing one: on the ground, or less on a seat (the legs are about 0.1 m longer than the ground drop). */
export function sitDrop(build: CartoonBuild, seat = 0): number {
  return seat > 0 ? Math.max(0.05, SIT_DROP[build] + 0.1 - seat) : SIT_DROP[build]
}

/** Head height at time t: a seated person's face is lower (about 0.6 m on the ground), so a close-up on them aims there, not at the air. */
function headAt(plan: CartoonPlan, actor: CartoonActor, t: number): number {
  const build = plan.cast.find((c) => c.id === actor.id)?.build ?? 'adult'
  return headOf(plan, actor.id) - (modeAt(actor, t) === 'sit' ? sitDrop(build, actor.seat) : 0)
}

/** Does the line from the lens to a point pass through a standing person (a flat card, about 0.6 m across)? */
function personBlocks(at: { x: number; z: number }, tall: number, from: V3, to: V3): boolean {
  for (let k = 1; k < 24; k++) {
    const u = k / 24, x = from[0] + (to[0] - from[0]) * u, y = from[1] + (to[1] - from[1]) * u, z = from[2] + (to[2] - from[2]) * u
    if (y < tall && Math.hypot(x - at.x, z - at.z) < 0.3) return true
  }
  return false
}

const TURNS = [0, 25, -25, 45, -45, 70, -70]
const turnByShot = new WeakMap<CartoonShot, number>()

/**
 * Degrees added to the plan's angle so the faces the shot is about are not hidden behind a cart, a stall or another
 * person. A model places people for the story, not for the lens, and a seller behind a counter or a bystander between
 * the camera and the hero was the most common broken frame. Decided once per shot from its opening and middle frames,
 * the smallest turn that clears every face, so the camera never hunts during the shot.
 */
function clearTurn(plan: CartoonPlan, shot: CartoonShot, aspect: number): number {
  const known = turnByShot.get(shot)
  if (known !== undefined) return known
  turnByShot.set(shot, 0)
  let best = 0
  const framesAll = !shot.subject || !shot.actors.some((a) => a.id === shot.subject) && !plan.sets.find((s) => s.id === shot.set)?.props.some((p) => p.id === shot.subject)
  const faces = shot.actors.filter((a) => a.id === shot.subject || (framesAll && a.id !== shot.over))
  // A shot of a thing with people around it has no face to keep clear, but the same two failures: someone standing
  // between the lens and the thing, or right against the lens once the camera moves in (a dolly toward a stack of
  // parcels ended on a blurred face filling half the frame).
  const thing = !faces.length && shot.actors.length > 0 && !!plan.sets.find((s) => s.id === shot.set)?.props.some((p) => p.id === shot.subject)
  if ((faces.length || thing) && !shot.over && !['aerial', 'top', 'extreme', 'wide', 'pov'].includes(shot.framing)) {
    const props = plan.sets.find((s) => s.id === shot.set)?.props ?? []
    let fewest = Infinity
    for (const turn of TURNS) {
      let hidden = 0
      for (const k of [0, 1 / 3, 2 / 3, 1]) {
        const t = shot.start + (shot.end - shot.start) * k - (k === 1 ? 1e-3 : 0)
        const pose = baseCamera(plan, shot, t, aspect, turn, false)
        // Someone walking past right in front of the lens fills the frame with a blurred face: as bad as a hidden one.
        const fx = pose.look[0] - pose.pos[0], fz = pose.look[2] - pose.pos[2], fl = Math.hypot(fx, fz) || 1
        for (const o of shot.actors) {
          if (o.id === shot.subject || o.id === shot.over) continue
          const p = actorAt(o, t), dx = p.x - pose.pos[0], dz = p.z - pose.pos[2]
          const near = Math.hypot(dx, dz)
          if (near < 1.7 && (dx * fx + dz * fz) / fl > -0.8 * near) hidden += 2
        }
        if (thing) {
          const at = subjectAt(plan, shot, t), to: V3 = [at.x, (at.base ?? 0) + at.height * 0.5, at.z]
          if (shot.actors.some((o) => personBlocks(actorAt(o, t), headAt(plan, o, t) + 0.25, pose.pos, to))) hidden += 2
        }
        for (const face of faces) {
          const at = actorAt(face, t), head = headAt(plan, face, t)
          for (const y of [head, head * 0.72]) {
            const to: V3 = [at.x, y, at.z]
            if (props.some((p) => p.id !== shot.subject && blocks(p, propBox(p), propChangeAt(shot, p.id, t), pose.pos, to))) hidden++
            else if (shot.actors.some((o) => o !== face && personBlocks(actorAt(o, t), headAt(plan, o, t) + 0.25, pose.pos, to))) hidden++
          }
        }
      }
      if (hidden < fewest) { fewest = hidden; best = turn }
      if (!hidden) break
    }
  }
  turnByShot.set(shot, best)
  return best
}

/** A shot's camera before any move from the previous shot. Pure function of the plan and the time. */
function baseCamera(plan: CartoonPlan, shot: CartoonShot, t: number, aspect: number, extraTurn?: number, clear = true): CameraPose {
  const frame = FRAMING[shot.framing]
  const start = Math.round(shot.start * CARTOON_FPS)
  const elapsed = Math.max(0, t * CARTOON_FPS - start)
  const riding = shot.follow ? followCamera(plan, shot, t, aspect, elapsed) : null
  if (riding) return riding.room || !clear ? riding.pose : clearLens(plan, shot, t, riding.pose)
  const subject = subjectAt(plan, shot, t)
  // A prop keeps the same headroom as a person of its height.
  const lengthwise = subject.span && (shot.framing === 'wide' || shot.framing === 'full') ? (subject.span * (shot.framing === 'wide' ? 0.95 : 0.7)) / Math.min(1, aspect) : 0
  // A prop floating overhead (a hull seen from the seabed) sits in the top of the frame with the seabed below it, so the
  // view takes in both and aims halfway up.
  const overhead = subject.prop && (subject.base ?? 0) > 3 ? subject.base! : 0
  const size = subject.size ?? subject.height
  let view = subject.prop && shot.framing !== 'aerial' ? Math.max(frame.view, subject.height * 1.6, lengthwise, overhead * 1.2) : frame.view
  // A prop off the ground is aimed at where it floats, not at its foot; one far overhead is aimed halfway up to it.
  let lookY = overhead ? overhead * 0.5 + frame.lookY : (subject.prop && shot.framing !== 'aerial' ? Math.max(frame.lookY, subject.height * 0.5) : frame.lookY) + (subject.base ?? 0)
  if (subject.prop && shot.framing === 'extreme') view = Math.max(frame.view, (size * 2.6) / Math.min(1, aspect), subject.height * 5)
  // Close and macro on a prop look at part of it: the whole of a 26 m hull is not a close-up. Aimed low on the body,
  // where hulls, bases and mechanisms are, rather than at a mast tip.
  // Macro looks at the smallest part on the camera's side (a valve, a joint, a gauge), where the detail is: the middle of a
  // big casing is a blank wall.
  const spot = subject.prop && shot.framing === 'macro' ? macroSpot(plan, shot, t) : null
  if (spot) { view = Math.max(0.3, spot.size * 1.8); lookY = spot.y; subject.x = spot.x; subject.z = spot.z }
  else if (subject.prop && shot.framing === 'macro') { view = Math.max(0.3, size * 0.18); lookY = (subject.base ?? 0) + subject.height * 0.3 }
  // An extreme close-up of a person is their eyes and mouth, not their knees.
  const subjectActor = subject.prop ? undefined : shot.actors.find((x) => x.id === shot.subject)
  const faceOf = subjectActor ? headAt(plan, subjectActor, t) : 0
  if (faceOf && shot.framing === 'macro') { view = 0.75; lookY = faceOf }
  if (faceOf && shot.framing === 'closeup') lookY = faceOf * (frame.lookY / HEAD_Y)
  if (subject.prop && shot.framing === 'closeup' && size > 4) { view = Math.max(frame.view, size * 0.38); lookY = (subject.base ?? 0) + subject.height * 0.35 }
  // The everyday look hangs a gold tag over heads: its close and medium shots keep room above the crown for it, the way
  // the office-life shorts frame a face with its salary over it.
  if (faceOf && plan.cast.find((c) => c.id === shot.subject)?.figure === 'round') {
    if (shot.framing === 'closeup') { view *= 1.25; lookY += 0.2 }
    else if (shot.framing === 'medium') { view *= 1.12; lookY += 0.26 }
  }
  if (subject.prop && shot.framing === 'top') view = Math.max(frame.view, (size * 1.5) / Math.min(1, aspect))
  // A cutaway or x-ray is about what is inside, so the lens aims at the inner parts (a hull's insides sit at the
  // waterline, below the containers that set the prop's middle) and comes down to their level.
  const inside = subject.prop && (shot.view === 'cutaway' || shot.view === 'xray') ? innerLevel(plan, shot) : null
  if (inside !== null) lookY = inside
  // Parts of an exploded prop spread to about one and a half times its size, mostly upward: the frame makes room first.
  if (subject.prop && shot.view === 'exploded') { view *= 1.75; lookY += subject.height * 0.3 }
  // A long prop seen side-on (a cart, a train car, a bridge) must fit across a narrow vertical frame at full and wide.
  // Ships keep their own measured framing above (full shows about 70 percent of the hull, as in the reference shorts).
  // Looking up or down at a thing is still a look at the whole thing: sized by its height alone, a low shot of a wide
  // rock or a hill stood so close that one flat surface filled the frame.
  const fit = subject.prop && !subject.span && ['full', 'wide', 'low', 'high'].includes(shot.framing) ? acrossView(plan, shot) : 0
  // A long low thing (a mudflow, a log, a pickup) shown whole from its side is a thin strip in a 9:16 frame, so a full
  // shot may crop its ends, down to 62 percent of its length, until it stands about a fifth of the frame high.
  const crop = shot.framing === 'full' && fit ? Math.max(0.62, Math.min(1, (2.4 * subject.height) / fit)) : 1
  if (fit) view = Math.max(view, (fit * crop * (shot.framing === 'wide' ? 1.6 : 1.15)) / Math.min(1, aspect))
  // Diagram arrows stand outside their target, so the frame leaves room for them beside or below it.
  const arrowsReach = subject.prop ? arrowRoom(plan, shot) : null
  if (arrowsReach) view = Math.max(view, ((acrossView(plan, shot) + arrowsReach.side * 2.2) * 1.1) / Math.min(1, aspect), (subject.height + arrowsReach.vertical * 1.2) * 1.1)
  const room = plan.sets.find((s) => s.id === shot.set)?.setting === 'room'
  const a = ((shot.angle + (extraTurn ?? clearTurn(plan, shot, aspect))) * Math.PI) / 180
  const set = plan.sets.find((set) => set.id === shot.set)
  const vessel = set?.props.find((p) => p.id === shot.subject && isDetailedVessel(p.kind))
  if (vessel && (shot.framing === 'wide' || shot.framing === 'full')) {
    const ids = new Set([vessel.id])
    if (shot.framing === 'wide') for (const link of shot.tows ?? []) {
      if (link.from === vessel.id || link.to === vessel.id) { ids.add(link.from); ids.add(link.to) }
    }
    const corners = set!.props.filter((p) => ids.has(p.id) && isDetailedVessel(p.kind)).flatMap((p) => {
      const b = propBox(p), points: V3[] = []
      for (const x of [-b.hx, b.hx]) for (const z of [-b.hz, b.hz]) for (const y of [b.y0, b.y1]) points.push(vesselPointAt(p, shot, t, [x, y, z]))
      return points
    })
    const swing = shot.move === 'orbit' ? (-30 + 60 * glide((t - shot.start) / Math.max(.1, shot.end - shot.start))) * Math.PI / 180 : 0
    const viewAngle = a + swing + (shot.view === 'cutaway' ? CUTAWAY_SLANT * Math.PI / 180 : 0)
    const rights = corners.map(([x, , z]) => x * Math.cos(viewAngle) - z * Math.sin(viewAngle))
    const fronts = corners.map(([x, , z]) => x * Math.sin(viewAngle) + z * Math.cos(viewAngle))
    const loR = Math.min(...rights), hiR = Math.max(...rights), loF = Math.min(...fronts), hiF = Math.max(...fronts)
    const r = (loR + hiR) / 2, f = (loF + hiF) / 2
    subject.x = r * Math.cos(viewAngle) + f * Math.sin(viewAngle); subject.z = -r * Math.sin(viewAngle) + f * Math.cos(viewAngle)
    const ys = corners.map((p) => p[1]), low = Math.min(...ys), high = Math.max(...ys)
    lookY = (low + high) / 2
    const margin = shot.framing === 'wide' ? 1.22 : 1.12
    view = Math.max(view, ((hiR - loR) / aspect + (hiF - loF) * Math.tan(Math.PI / 9)) * margin, (high - low) * margin)
  }
  const over = shot.over ? shot.actors.find((x) => x.id === shot.over) : undefined
  if (over && shot.framing === 'pov') return pointOfView(plan, shot, over, subject, view, lookY, t)
  if (over) {
    const near = actorAt(over, t)
    const ots = overShoulder(shot, near, subject, view, lookY, elapsed, room, aspect, headAt(plan, over, t))
    if (ots) return ots
  }
  // Everyone in a shot that frames the whole action stays inside it: a fixed width cut people off at the edges.
  const framesAll = !subject.prop && !shot.actors.some((x) => x.id === shot.subject)
  const participants = shot.actors.filter((x) => x.role !== 'background')
  if (!subject.prop && shot.framing !== 'aerial' && shot.framing !== 'insert' && participants.length > 1 && (framesAll || shot.framing === 'full' || shot.framing === 'wide' || shot.framing === 'low')) {
    const across = participants.map((x) => { const p = actorAt(x, t); return (p.x - subject.x) * Math.cos(a) - (p.z - subject.z) * Math.sin(a) })
    const lo = Math.min(0, ...across), hi = Math.max(0, ...across)
    view = Math.max(view, (hi - lo + 2 * FIT_MARGIN) / Math.min(1, aspect))
    // Fitting the group's width while still aiming at its leftmost person left the other speaker outside the frame.
    if (framesAll || shot.framing === 'full' || shot.framing === 'wide') {
      const mid = (lo + hi) / 2
      subject.x += Math.cos(a) * mid
      subject.z -= Math.sin(a) * mid
    }
  }
  // A wide shot of a thing, or the pull-back that reveals it, is about the thing and the people around it: the frame
  // takes them in (up to 1.8 times wider) and aims between them. Sized for the thing alone, a 9:16 frame cut the
  // villagers standing beside the boulder off at its edge, which is the one picture the opening shot is for.
  if (subject.prop && participants.length && !shot.over && (shot.framing === 'wide' || (shot.framing === 'full' && move0(shot) === 'dollyOut'))) {
    const half = acrossView(plan, shot) / 2
    const across = participants.map((x) => { const p = actorAt(x, t); return (p.x - subject.x) * Math.cos(a) - (p.z - subject.z) * Math.sin(a) })
    const lo = Math.min(-half, ...across), hi = Math.max(half, ...across)
    const wider = Math.min(view * 1.8, (hi - lo + 2 * FIT_MARGIN) / Math.min(1, aspect))
    if (wider > view) {
      view = wider
      const mid = Math.max(-half, Math.min(half, (lo + hi) / 2))
      subject.x += Math.cos(a) * mid
      subject.z -= Math.sin(a) * mid
    }
  }
  let fov = aspect < 1 ? 40 : 30
  let dist = Math.max(MIN_REACH, view / (2 * Math.tan((fov * Math.PI) / 360)))
  if (room && dist > ROOM_REACH * 0.8) {
    dist = ROOM_REACH * 0.8
    fov = Math.min(75, (2 * Math.atan(view / (2 * dist)) * 180) / Math.PI)
  }
  // The source never holds still: a frozen frame reads as a bug, so every hold creeps in and punch lines push harder.
  const move = shot.move ?? 'hold'
  const creep = move === 'hold' ? Math.min(vessel && (shot.framing === 'wide' || shot.framing === 'full') ? .06 : .22, 0.0022 * elapsed + (shot.punch ? 0.004 * Math.min(elapsed, 30) : 0)) : 0
  // Moves run over the whole shot with the same symmetric ease as a glide, so they start and land without a jolt.
  const u = glide((t - shot.start) / Math.max(0.1, shot.end - shot.start))
  // A push is slower and shorter than a dolly: it should be felt more than seen. A reveal settles in a little as it lands.
  const reach = move === 'dollyIn' ? 1.3 + (0.78 - 1.3) * u : move === 'dollyOut' ? 0.78 + (1.3 - 0.78) * u : move === 'crane' ? 1.1 - 0.15 * u
    : move === 'push' ? 1.08 + (0.84 - 1.08) * u : move === 'reveal' ? 1.12 - 0.14 * u : 1
  dist = Math.max(MIN_REACH, dist * (1 - creep) * reach)
  // A whole ship reads best from a little above, as in the reference shorts, not from water level.
  let camY = room ? Math.min(frame.camY, 4) : lengthwise ? Math.max(frame.camY, view * 0.16) : frame.camY
  if (shot.framing === 'extreme') camY = Math.max(camY, view * 0.22)
  // From a little above, so the lens looks down into the opened body and its floor and walls read in depth.
  if (inside !== null) camY = inside + Math.max(1, view * 0.3)
  // A crane rises from near the ground to well above the subject while it keeps aiming at it.
  if (move === 'crane') camY = Math.max(0.6, camY * 0.35) + (Math.max(camY * 1.8, lookY + view * 0.2) - Math.max(0.6, camY * 0.35)) * u
  // An orbit swings 60 degrees round the subject; the angle the plan chose is the middle of the swing.
  const orbit = move === 'orbit' ? ((-30 + 60 * u) * Math.PI) / 180 : 0
  // A leaning figure is drawn rotated about its hips (about 0.75 m up), so the face moves sideways on screen. Follow it
  // along the camera's right, or a close frame cuts the head off. The same tilt step as the drawing keeps them in line.
  const sway = subject.tilt ? Math.max(0, lookY - 0.75) * Math.sin((subject.tilt * Math.PI) / 180) : 0
  subject.x += Math.cos(a) * sway
  subject.z -= Math.sin(a) * sway
  // A cutaway faces the plan's angle, and the lens stands 35 degrees off it: seen square-on the opened body was one flat
  // wall, seen at a slant the cut edges, the floor and the walls inside read in depth.
  const slant = shot.view === 'cutaway' && subject.prop ? (CUTAWAY_SLANT * Math.PI) / 180 : 0
  const turn = a + orbit + slant
  // Tracking slides the lens sideways past the subject while the aim slides half as far, so the background parallaxes.
  const slide = move === 'track' ? (-0.2 + 0.4 * u) * view : 0
  const rightX = Math.cos(turn), rightZ = -Math.sin(turn)
  // A reveal opens aimed off to one side of the subject and swings onto it over the first 60 percent of the shot, so
  // the subject enters the frame on the word that names it rather than being there from the first frame.
  const away = move === 'reveal' ? (1 - glide((t - shot.start) / Math.max(0.1, (shot.end - shot.start) * 0.6))) * 0.85 * view * (shot.angle < 0 ? -1 : 1) : 0
  const look: V3 = [subject.x + rightX * (slide * 0.5 + away), lookY, subject.z + rightZ * (slide * 0.5 + away)]
  if (shot.framing === 'top') {
    // Straight above, a hair off vertical toward the plan's angle, which becomes the bottom of the picture.
    const pos: V3 = [subject.x + Math.sin(turn) * dist * 0.03 + rightX * slide, lookY + dist, subject.z + Math.cos(turn) * dist * 0.03 + rightZ * slide]
    return clearLens(plan, shot, t, { pos, look, fov, roll: (shot.roll * Math.PI) / 180 })
  }
  let x = subject.x + Math.sin(turn) * dist + rightX * slide
  let z = subject.z + Math.cos(turn) * dist + rightZ * slide
  if (room) {
    x = Math.max(-ROOM_REACH, Math.min(ROOM_REACH, x))
    z = Math.max(-ROOM_REACH, Math.min(ROOM_REACH, z))
  }
  const pose: CameraPose = { pos: [x, shot.framing === 'aerial' ? camY * (1 - creep) : Math.max(camY, 0.25), z], look, fov, roll: (shot.roll * Math.PI) / 180 }
  // A room's walls already bound the lens, and its props are furniture the lens is meant to look past.
  return room || !clear ? pose : clearLens(plan, shot, t, pose)
}

/**
 * Follow target: the lens rides with one person for the whole shot, keeping its place relative to the way they go
 * (their walk, or the way they face when they stand): behind them looking where they head, ahead of them looking back at
 * their face, alongside in profile with room ahead, or just over their shoulder toward the shot's subject (or the road
 * ahead). The framing word still sets how much of them fills the frame, and push or dolly moves still close in or out.
 */
function followCamera(plan: CartoonPlan, shot: CartoonShot, t: number, aspect: number, elapsed: number): { pose: CameraPose; room: boolean } | null {
  const follow = shot.follow
  const actor = follow ? shot.actors.find((a) => a.id === follow.target) : undefined
  if (!follow || !actor) return null
  const frame = FRAMING[shot.framing]
  const p = actorAt(actor, t)
  const travels = actor.toX !== actor.x || actor.toZ !== actor.z
  const facing = (actor.facing * Math.PI) / 180
  let hx = travels ? actor.toX - actor.x : Math.sin(facing), hz = travels ? actor.toZ - actor.z : Math.cos(facing)
  const hl = Math.hypot(hx, hz) || 1
  hx /= hl; hz /= hl
  // Right of the person as seen from behind them; a negative plan angle rides on their left instead.
  const side = shot.angle < 0 ? -1 : 1
  const rx = -hz * side, rz = hx * side
  const head = headAt(plan, actor, t)
  const close = shot.framing === 'closeup' || shot.framing === 'macro'
  const view = shot.framing === 'macro' ? 0.75 : frame.view
  const lookY = close ? head * (frame.lookY / HEAD_Y) : shot.framing === 'wide' || shot.framing === 'extreme' || shot.framing === 'aerial' ? Math.min(frame.lookY, 1.6) : frame.lookY
  const fov = aspect < 1 ? 40 : 30
  const u = glide((t - shot.start) / Math.max(0.1, shot.end - shot.start))
  const move = shot.move ?? 'hold'
  const reach = move === 'dollyIn' ? 1.3 + (0.78 - 1.3) * u : move === 'dollyOut' ? 0.78 + (1.3 - 0.78) * u : move === 'push' ? 1.08 + (0.84 - 1.08) * u : 1
  const creep = move === 'hold' ? Math.min(0.12, 0.0014 * elapsed) : 0
  const dist = Math.max(MIN_REACH, (view / (2 * Math.tan((fov * Math.PI) / 360))) * reach * (1 - creep))
  const camY = Math.max(0.6, Math.min(4, shot.framing === 'low' ? 0.4 : shot.framing === 'high' ? 3.2 : Math.max(lookY + 0.15, Math.min(frame.camY, 3))))
  const room = plan.sets.find((s) => s.id === shot.set)?.setting === 'room'
  const fence = (v: number): number => (room ? Math.max(-ROOM_REACH, Math.min(ROOM_REACH, v)) : v)
  const roll = (shot.roll * Math.PI) / 180
  if (follow.mode === 'shoulder') {
    const target = shot.subject && shot.subject !== actor.id ? subjectAt(plan, shot, t) : null
    if (target && Math.hypot(target.x - p.x, target.z - p.z) >= 1.5) {
      const ots = overShoulder(shot, p, target, view, lookY, elapsed, room, aspect)
      if (ots) return { pose: ots, room }
    }
    // Nobody else to look at: over the shoulder down the way they go.
    const ahead = 6
    const pos: V3 = [fence(p.x - hx * OTS_BACK + rx * 0.55), OTS_HEIGHT, fence(p.z - hz * OTS_BACK + rz * 0.55)]
    const look: V3 = [p.x + hx * ahead, Math.max(1, lookY), p.z + hz * ahead]
    const span = ahead + OTS_BACK
    return { pose: { pos, look, fov: Math.max(30, Math.min(60, (2 * Math.atan(Math.max(view, 3) / (2 * span)) * 180) / Math.PI * 1.6)), roll }, room }
  }
  // Behind keeps a little of the road ahead in the frame; front and side aim at the person, side with room to walk into.
  const lead = follow.mode === 'behind' ? view * 0.6 : follow.mode === 'side' ? view * 0.15 : 0
  const [ox, oz] = follow.mode === 'behind' ? [-hx, -hz] : follow.mode === 'front' ? [hx, hz] : [rx, rz]
  const pos: V3 = [fence(p.x + ox * dist), camY, fence(p.z + oz * dist)]
  const look: V3 = [p.x + hx * lead, lookY, p.z + hz * lead]
  return { pose: { pos, look, fov, roll }, room }
}

/**
 * Through a character's eyes: the lens sits at their head (they are not drawn in this shot), looking at the subject,
 * with the slight breathing sway of a hand-held camera so it reads as someone's view and not a tripod.
 */
function pointOfView(plan: CartoonPlan, shot: CartoonShot, viewer: CartoonActor, subject: { x: number; z: number }, view: number, lookY: number, t: number): CameraPose {
  const eye = actorAt(viewer, t), height = headAt(plan, viewer, t) + 0.08
  const dx = subject.x - eye.x, dz = subject.z - eye.z, len = Math.hypot(dx, dz) || 1
  const fov = Math.max(24, Math.min(62, (2 * Math.atan(view / (2 * Math.max(1, len))) * 180) / Math.PI))
  const push = shot.move === 'push' || shot.move === 'dollyIn' ? glide((t - shot.start) / Math.max(0.1, shot.end - shot.start)) * Math.min(0.8, len * 0.25) : 0
  const sway = (k: number, f: number): number => Math.sin(t * f + k) * 0.012
  const pos: V3 = [eye.x + (dx / len) * push + sway(1, 1.7), height + sway(2, 2.3), eye.z + (dz / len) * push + sway(3, 1.3)]
  return { pos, look: [subject.x + sway(4, 1.1) * 3, lookY, subject.z], fov, roll: (shot.roll * Math.PI) / 180 }
}

/**
 * The reference's over-the-shoulder shot: the lens just behind one actor's head, looking past it at the subject, so the
 * near actor fills a corner big and out of focus (the lens blur's near field) while the subject stays sharp. The field of
 * view is chosen so the subject keeps its framing size. Null when the two stand too close for it to read.
 */
function overShoulder(shot: CartoonShot, near: { x: number; z: number }, subject: { x: number; z: number }, view: number, lookY: number,
  elapsed: number, room: boolean, aspect: number, nearHead = HEAD_Y): CameraPose | null {
  const dx = subject.x - near.x, dz = subject.z - near.z, len = Math.hypot(dx, dz)
  if (len < 1.5) return null
  const ux = dx / len, uz = dz / len, side = shot.angle < 0 ? -1 : 1
  const tall = aspect < 1, place = tall ? OTS_PLACE.tall : OTS_PLACE.wide
  const reach = len + OTS_BACK
  // Tangents of half the lens angle, up and across. The floor keeps the near head from filling the frame when the
  // subject is far (a ship on the horizon); the ceiling keeps the subject from shrinking to a dot.
  const up = Math.max(tall ? 0.23 : 0.27, Math.min(0.57, Math.max(view, tall ? OTS_TALL_VIEW : 0) / (2 * reach))), across = up * aspect
  // The lens stands beside the line of sight and turns back toward it by the angle that puts the near head and the
  // subject at their two places across the frame; its height and tilt do the same up and down. Solved with small
  // angles, which hold here (the turn stays under 15 degrees). The old version aimed straight at the subject from a
  // fixed height: two people 3 m apart are almost level, so the near head landed in the middle and hid the face.
  const turn = (across * (place.subjectX * reach + place.nearX * OTS_BACK)) / len
  const offset = OTS_BACK * turn + place.nearX * OTS_BACK * across
  const height = Math.max(1.6, Math.min(3.4, (nearHead / OTS_BACK - lookY / reach + (place.nearY + place.subjectY) * up) / (1 / OTS_BACK - 1 / reach)))
  const slope = (lookY - height) / reach - place.subjectY * up
  // Right of the line of sight (seen from behind the near actor), so a positive angle looks past the right shoulder.
  const rx = -uz * side, rz = ux * side
  let x = near.x - ux * OTS_BACK + rx * offset
  let z = near.z - uz * OTS_BACK + rz * offset
  if (room) {
    x = Math.max(-ROOM_REACH, Math.min(ROOM_REACH, x))
    z = Math.max(-ROOM_REACH, Math.min(ROOM_REACH, z))
  }
  const fx = ux * Math.cos(turn) - rx * Math.sin(turn), fz = uz * Math.cos(turn) - rz * Math.sin(turn)
  // The same slow creep as every other hold, as a narrowing lens: walking the camera in would push it through the head.
  const creep = Math.min(0.12, 0.0014 * elapsed + (shot.punch ? 0.003 * Math.min(elapsed, 30) : 0))
  const fov = ((2 * Math.atan(up) * 180) / Math.PI) * (1 - creep)
  return { pos: [x, height, z], look: [x + fx * reach, height + slope * reach, z + fz * reach], fov, roll: (shot.roll * Math.PI) / 180 }
}

const mix = (a: CameraPose, b: CameraPose, k: number): CameraPose => ({
  pos: a.pos.map((v, i) => v + (b.pos[i] - v) * k) as V3,
  look: a.look.map((v, i) => v + (b.look[i] - v) * k) as V3,
  fov: a.fov + (b.fov - a.fov) * k,
  roll: a.roll + (b.roll - a.roll) * k
})

/**
 * Whip: the lens swings away at the end of the outgoing shot and lands on the new one from the same side, at the same
 * angular speed across the cut (out θ = A·u², in θ = A·(1−u)³ both leave/arrive at 3A/T ≈ 400°/s), so the eye reads one
 * fast pan rather than two moves. Measured on a reference short: about 0.2 s out and 0.3 s in, landing on the new
 * sentence's first word.
 */
const WHIP_OUT_SEC = CARTOON_WHIP_OUT_SEC
const WHIP_IN_SEC = CARTOON_WHIP_IN_SEC
const WHIP_DEG = 40
/** Snap: a fast push to the new framing that brakes hard and holds, the reference's "move on the word, then rest". */
const SNAP_SEC = 12 / CARTOON_FPS
const snapEase = (u: number): number => 1 - Math.pow(1 - clamp01(u), 4)

/** Alternates by shot so consecutive whips do not all swing the same way. */
const whipSide = (shotIndex: number): number => (shotIndex % 2 ? 1 : -1)

function yawLook(pose: CameraPose, degrees: number): CameraPose {
  if (!degrees) return pose
  const r = (degrees * Math.PI) / 180
  const dx = pose.look[0] - pose.pos[0], dz = pose.look[2] - pose.pos[2]
  return { ...pose, look: [pose.pos[0] + dx * Math.cos(r) + dz * Math.sin(r), pose.look[1], pose.pos[2] - dx * Math.sin(r) + dz * Math.cos(r)] }
}

/** Degrees the lens is turned away from its subject by a whip into or out of this shot at time t. */
function whipYaw(plan: CartoonPlan, shotIndex: number, t: number): number {
  const shot = plan.shots[shotIndex]
  const next = plan.shots[shotIndex + 1]
  let yaw = 0
  if (shotIndex > 0 && shot.transition === 'whip' && t < shot.start + WHIP_IN_SEC)
    yaw += -whipSide(shotIndex) * WHIP_DEG * Math.pow(1 - clamp01((t - shot.start) / WHIP_IN_SEC), 3)
  if (next?.transition === 'whip' && t > shot.end - WHIP_OUT_SEC)
    yaw += whipSide(shotIndex + 1) * WHIP_DEG * Math.pow(clamp01((t - (shot.end - WHIP_OUT_SEC)) / WHIP_OUT_SEC), 2)
  return yaw
}

/** A film camera's 180-degree shutter: open for half of each frame. */
const SHUTTER_SEC = 0.5 / CARTOON_FPS

/**
 * How far the picture smears during the shutter at time t: `dx` is the sideways travel as a share of the frame width
 * (a whip turns the lens, which slides the whole picture), `zoom` the scale change across the shutter (a snap pushes
 * in). Rendering several 3D sub-frames instead left visible copies at a whip's 400°/s, about 45 px apart, so the smear
 * is drawn in 2D from this measured speed. Zero on every other frame, so ordinary frames cost nothing extra.
 */
export function motionSmearAt(plan: CartoonPlan, t: number, aspect: number): { dx: number; zoom: number } {
  const i = plan.shots.findIndex((s) => t >= s.start && t < s.end)
  const shot = plan.shots[i]
  if (!shot) return { dx: 0, zoom: 1 }
  // Both ends are read inside this shot, so a whip's swing out and swing in are never mistaken for one 80-degree jump.
  const before = Math.max(shot.start, t - SHUTTER_SEC / 2), after = Math.min(shot.end - 1e-4, t + SHUTTER_SEC / 2)
  if (after <= before) return { dx: 0, zoom: 1 }
  const scale = SHUTTER_SEC / (after - before)
  const fov = cameraAt(plan, i, t, aspect).fov
  const hfov = (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * aspect) * 180) / Math.PI
  const dx = ((whipYaw(plan, i, after) - whipYaw(plan, i, before)) * scale) / hfov
  let zoom = 1
  if (i > 0 && shot.transition === 'snap' && plan.shots[i - 1].set === shot.set && t < shot.start + SNAP_SEC) {
    const reach = (p: CameraPose): number => Math.hypot(p.pos[0] - p.look[0], p.pos[1] - p.look[1], p.pos[2] - p.look[2])
    zoom = Math.pow(reach(cameraAt(plan, i, before, aspect)) / reach(cameraAt(plan, i, after, aspect)), scale)
  }
  return { dx, zoom }
}

/** Impacts: seven frames of shake that flip direction every frame and die out, never a hand-held float. */
function kick(shot: CartoonShot, t: number): number {
  const f = t * CARTOON_FPS
  let out = 0
  for (const at of shot.kicks) {
    const k = Math.floor(f - at * CARTOON_FPS)
    if (k >= 0 && k < 7) out += (k % 2 ? -1 : 1) * (1 - k / 7)
  }
  return out
}

const blockersByShot = new WeakMap<CartoonShot, ReadonlySet<string>>()

/**
 * Props still standing between the lens and the faces a shot is about after the camera has done what it can (turning,
 * lifting): the engine leaves them out of that shot, the way a film crew moves a plant out of a close-up. A sign hanging
 * in front of a head, or a cart in front of a follow camera, was the most common spoiled frame left. Decided once per
 * shot from five moments, so nothing pops in or out during it; the subject itself and props the shot animates stay.
 */
export function blockingProps(plan: CartoonPlan, shotIndex: number, aspect: number): ReadonlySet<string> {
  const shot = plan.shots[shotIndex]
  const known = blockersByShot.get(shot)
  if (known) return known
  const out = new Set<string>()
  blockersByShot.set(shot, out)
  const props = (plan.sets.find((s) => s.id === shot.set)?.props ?? []).filter((p) => p.id !== shot.subject && !(shot.changes ?? []).some((c) => c.target === p.id))
  const subjectActor = shot.actors.some((a) => a.id === shot.subject)
  const subjectProp = !subjectActor && plan.sets.find((s) => s.id === shot.set)?.props.some((p) => p.id === shot.subject)
  // A shot about a prop keeps the props around it; a shot about nobody in particular keeps every face clear.
  const faces = subjectProp ? [] : shot.actors.filter((a) => (subjectActor ? a.id === shot.subject : a.id !== shot.over))
  if (!props.length || !faces.length || ['aerial', 'top', 'extreme'].includes(shot.framing)) return out
  for (const k of [0, 0.25, 0.5, 0.75, 1]) {
    const t = shot.start + (shot.end - shot.start) * k - (k === 1 ? 1e-3 : 0)
    const pose = cameraAt(plan, shotIndex, t, aspect, false)
    for (const face of faces) {
      const at = actorAt(face, t), head = headAt(plan, face, t)
      for (const y of [head, head * 0.72]) {
        const to: V3 = [at.x, y, at.z]
        for (const p of props) if (!out.has(p.id) && blocks(p, propBox(p), propChangeAt(shot, p.id, t), pose.pos, to)) out.add(p.id)
      }
    }
  }
  return out
}

/** The final camera for a shot at time t, including the glide in from the previous shot. */
export function cameraAt(plan: CartoonPlan, shotIndex: number, t: number, aspect: number, swing = true): CameraPose {
  const shot = plan.shots[shotIndex]
  let pose = baseCamera(plan, shot, t, aspect)
  const previous = plan.shots[shotIndex - 1]
  if (previous && shot.transition === 'glide' && previous.set === shot.set) {
    const dur = Math.min(40, Math.max(18, (shot.end - shot.start) * CARTOON_FPS * 0.4)) / CARTOON_FPS
    if (t < shot.start + dur) pose = mix(baseCamera(plan, previous, shot.start, aspect), pose, glide((t - shot.start) / dur))
  }
  // Across sets there is no path to push along, so a snap there plays as a cut.
  if (swing && previous && shot.transition === 'snap' && previous.set === shot.set && t < shot.start + SNAP_SEC)
    pose = mix(baseCamera(plan, previous, shot.start, aspect), pose, snapEase((t - shot.start) / SNAP_SEC))
  // `swing` false (also skipping the snap above) is the shot as framed, for choices that hold for the whole shot (sun,
  // which scenery to leave out): a whip or a snap only changes how the shot is entered, never how it looks once landed.
  if (swing) pose = yawLook(pose, whipYaw(plan, shotIndex, t))
  const shake = kick(shot, t)
  if (shake) {
    const amount = shake * 0.012 * Math.hypot(pose.pos[0] - pose.look[0], pose.pos[2] - pose.look[2])
    pose = { ...pose, pos: [pose.pos[0] + amount, pose.pos[1] + amount * 0.6, pose.pos[2]], look: [pose.look[0] + amount, pose.look[1] + amount * 0.6, pose.look[2]] }
  }
  return pose
}

/** Lens blur at infinity for this framing, in pixels at 1080x1920. Wide shots stay sharp. */
export function blurOf(shot: CartoonShot): number {
  // Over the shoulder always gets some lens blur, so the near figure is a little soft even when the subject is a far ship.
  return shot.over ? 5 : FRAMING[shot.framing].blur
}

/** Which shots to draw at time t and how opaque: a fade stacks two, everything else is one. */
export function layersAt(plan: CartoonPlan, t: number): { index: number; alpha: number }[] {
  const half = 4 / CARTOON_FPS
  for (let i = 1; i < plan.shots.length; i++) {
    const s = plan.shots[i]
    if (s.transition === 'fade' && t >= s.start - half && t < s.start + half)
      return [{ index: i - 1, alpha: 1 }, { index: i, alpha: (t - (s.start - half)) / (2 * half) }]
  }
  const found = plan.shots.findIndex((s) => t >= s.start && t < s.end)
  return [{ index: found < 0 ? plan.shots.length - 1 : found, alpha: 1 }]
}

/** Strength of the white flash at time t, for shots that open with one. */
export function flashAt(plan: CartoonPlan, t: number): number {
  const steps = [1, 0.75, 0.45, 0.2]
  for (const s of plan.shots) {
    const k = Math.floor((t - s.start) * CARTOON_FPS)
    if (s.transition === 'flash' && k >= 0 && k < steps.length) return steps[k]
  }
  return 0
}

/**
 * Lightning lights the picture rather than covering it: a screen blend in cold white lifts the dark parts most, so
 * a night storm flashes into view and a bright frame barely changes. lightningAt gives the strength.
 */
export function drawLightning(c: CanvasRenderingContext2D, strength: number, width: number, height: number): void {
  if (strength <= 0) return
  c.save()
  c.globalCompositeOperation = 'screen'
  c.globalAlpha = 0.45 * strength
  c.fillStyle = '#dfe8ff'
  c.fillRect(0, 0, width, height)
  c.restore()
}

/** Every lens position of a set, so scenery standing in front of one can be left out when the set is built. */
export function cameraPaths(plan: CartoonPlan, setId: string, aspect: number): CameraPose[] {
  const out: CameraPose[] = []
  plan.shots.forEach((shot, i) => {
    if (shot.set !== setId) return
    for (const u of [0, 0.25, 0.5, 0.75, 1]) out.push(cameraAt(plan, i, shot.start + (shot.end - shot.start) * u, aspect, false))
  })
  return out
}
