import { CARTOON_WHIP_IN_SEC, CARTOON_WHIP_OUT_SEC, propChangeAt, type CartoonActor, type CartoonFraming, type CartoonPlan, type CartoonShot } from '@shared/cartoon'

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
  wide: { view: 11, lookY: 2, camY: 2.6, blur: 0 },
  aerial: { view: 22, lookY: 0.5, camY: 24, blur: 0 },
  insert: { view: 1.4, lookY: 0.7, camY: 1.1, blur: 15 }
}

const ROOM_REACH = 7.2
/** Over the shoulder: how far behind the near actor the lens stands and how high (metres), a little above the head. */
const OTS_BACK = 2.4
const OTS_HEIGHT = 2.0
/** Centre of an adult's head on the card (the closeup framing aims here). */
const HEAD_Y = 1.47
/**
 * Where the two things land on screen, as fractions of the half-frame from the centre: the near head low and to the side,
 * the subject in the upper third, as in the reference's deck shots.
 */
const OTS_HEAD_DOWN = 0.55
const OTS_HEAD_SIDE = 0.62
const OTS_SUBJECT_UP = 0.3
/** Margin kept on both sides when a frame is widened to keep everyone in it. */
const FIT_MARGIN = 0.7

export function actorAt(a: CartoonActor, t: number): { x: number; z: number } {
  const span = a.moveEnd - a.moveStart
  const u = span > 0 ? clamp01((t - a.moveStart) / span) : t >= a.moveEnd ? 1 : 0
  return { x: a.x + (a.toX - a.x) * u, z: a.z + (a.toZ - a.z) * u }
}

/** Where the camera aims: the named actor or prop, else the middle of whoever is in the shot. */
function subjectAt(plan: CartoonPlan, shot: CartoonShot, t: number): { x: number; z: number; prop: boolean; height: number; tilt?: number; base?: number; span?: number } {
  const actor = shot.actors.find((a) => a.id === shot.subject)
  if (actor) return { ...actorAt(actor, t), prop: false, height: 0, tilt: Math.round((actor.tilt ?? 0) / 5) * 5 }
  const prop = plan.sets.find((s) => s.id === shot.set)?.props.find((p) => p.id === shot.subject)
  // A travelling prop is followed, so a torpedo running at a ship stays in its shot.
  if (prop) {
    const moved = propChangeAt(shot, prop.id, t)
    // While it travels the frame widens and aims a little behind it, so the bubble or smoke trail it leaves is in shot too.
    const run = (shot.changes ?? []).find((c) => c.target === prop.id && Math.hypot((c.toX ?? 0) - (c.fromX ?? 0), (c.toZ ?? 0) - (c.fromZ ?? 0)) > 0.5)
    const dx = run ? (run.toX ?? 0) - (run.fromX ?? 0) : 0, dz = run ? (run.toZ ?? 0) - (run.fromZ ?? 0) : 0, len = Math.hypot(dx, dz) || 1
    const span = (KIND_SPAN[prop.kind] ?? 0) * prop.scale, back = run ? Math.max(span, 2) * 0.12 : 0
    return { x: prop.x + moved.x - (dx / len) * back, z: prop.z + moved.z - (dz / len) * back, prop: true, height: propHeight(prop.kind, prop.parts) * prop.scale, base: prop.y ?? 0, span: run ? span * 1.6 : span }
  }
  if (!shot.actors.length) return { x: 0, z: 0, prop: false, height: 0 }
  const points = shot.actors.map((a) => actorAt(a, t))
  return { x: points.reduce((n, p) => n + p.x, 0) / points.length, z: points.reduce((n, p) => n + p.z, 0) / points.length, prop: false, height: 0 }
}

/** Length of the long built-in props: a wide or full shot must show the whole ship across a narrow 9:16 frame. */
const KIND_SPAN: Record<string, number> = { warship: 28, cargoship: 31, submarine: 22, torpedo: 11 }

const KIND_HEIGHT: Record<string, number> = {
  house: 9, tree: 7, pine: 8, bush: 1.4, hedge: 1.4, rock: 1.4, lamp: 4, fence: 1.1, crate: 0.9, barrel: 1, table: 0.9, chair: 1, sign: 2.2, tower: 16, boat: 2, car: 1.6, cart: 1.6,
  warship: 9, cargoship: 10, submarine: 4, periscope: 3.5, torpedo: 1.6, buoy: 2.4, anchor: 3.7
}

function propHeight(kind: string, parts: { y: number; h: number }[]): number {
  if (kind === 'custom') return Math.max(1, ...parts.map((p) => p.y + p.h / 2))
  return KIND_HEIGHT[kind] ?? 1.5
}

/** A shot's camera before any move from the previous shot. Pure function of the plan and the time. */
function baseCamera(plan: CartoonPlan, shot: CartoonShot, t: number, aspect: number): CameraPose {
  const frame = FRAMING[shot.framing]
  const start = Math.round(shot.start * CARTOON_FPS)
  const elapsed = Math.max(0, t * CARTOON_FPS - start)
  const subject = subjectAt(plan, shot, t)
  // A prop keeps the same headroom as a person of its height.
  const lengthwise = subject.span && (shot.framing === 'wide' || shot.framing === 'full') ? (subject.span * (shot.framing === 'wide' ? 0.95 : 0.7)) / Math.min(1, aspect) : 0
  // A prop floating overhead (a hull seen from the seabed) sits in the top of the frame with the seabed below it, so the
  // view takes in both and aims halfway up.
  const overhead = subject.prop && (subject.base ?? 0) > 3 ? subject.base! : 0
  let view = subject.prop && shot.framing !== 'aerial' ? Math.max(frame.view, subject.height * 1.6, lengthwise, overhead * 1.2) : frame.view
  // A prop off the ground is aimed at where it floats, not at its foot; one far overhead is aimed halfway up to it.
  const lookY = overhead ? overhead * 0.5 + frame.lookY : (subject.prop && shot.framing !== 'aerial' ? Math.max(frame.lookY, subject.height * 0.5) : frame.lookY) + (subject.base ?? 0)
  const room = plan.sets.find((s) => s.id === shot.set)?.setting === 'room'
  const a = (shot.angle * Math.PI) / 180
  const over = shot.over ? shot.actors.find((x) => x.id === shot.over) : undefined
  if (over) {
    const near = actorAt(over, t)
    const ots = overShoulder(shot, near, subject, view, lookY, elapsed, room, aspect)
    if (ots) return ots
  }
  // Everyone in a shot that frames the whole action stays inside it: a fixed width cut people off at the edges.
  const framesAll = !subject.prop && !shot.actors.some((x) => x.id === shot.subject)
  if (shot.framing !== 'aerial' && shot.framing !== 'insert' && shot.actors.length > 1 && (framesAll || shot.framing === 'full' || shot.framing === 'wide' || shot.framing === 'low')) {
    const across = shot.actors.map((x) => { const p = actorAt(x, t); return (p.x - subject.x) * Math.cos(a) - (p.z - subject.z) * Math.sin(a) })
    const lo = Math.min(0, ...across), hi = Math.max(0, ...across)
    view = Math.max(view, (hi - lo + 2 * FIT_MARGIN) / Math.min(1, aspect))
    if (framesAll) {
      const mid = (lo + hi) / 2
      subject.x += Math.cos(a) * mid
      subject.z -= Math.sin(a) * mid
    }
  }
  let fov = aspect < 1 ? 40 : 30
  let dist = view / (2 * Math.tan((fov * Math.PI) / 360))
  if (room && dist > ROOM_REACH * 0.8) {
    dist = ROOM_REACH * 0.8
    fov = Math.min(75, (2 * Math.atan(view / (2 * dist)) * 180) / Math.PI)
  }
  // The source never holds still: a frozen frame reads as a bug, so every hold creeps in and punch lines push harder.
  const creep = Math.min(0.22, 0.0022 * elapsed + (shot.punch ? 0.004 * Math.min(elapsed, 30) : 0))
  dist *= 1 - creep
  // A whole ship reads best from a little above, as in the reference shorts, not from water level.
  const camY = room ? Math.min(frame.camY, 4) : lengthwise ? Math.max(frame.camY, view * 0.16) : frame.camY
  // A leaning figure is drawn rotated about its hips (about 0.75 m up), so the face moves sideways on screen. Follow it
  // along the camera's right, or a close frame cuts the head off. The same tilt step as the drawing keeps them in line.
  const sway = subject.tilt ? Math.max(0, lookY - 0.75) * Math.sin((subject.tilt * Math.PI) / 180) : 0
  subject.x += Math.cos(a) * sway
  subject.z -= Math.sin(a) * sway
  let x = subject.x + Math.sin(a) * dist
  let z = subject.z + Math.cos(a) * dist
  if (room) {
    x = Math.max(-ROOM_REACH, Math.min(ROOM_REACH, x))
    z = Math.max(-ROOM_REACH, Math.min(ROOM_REACH, z))
  }
  return { pos: [x, shot.framing === 'aerial' ? camY * (1 - creep) : Math.max(camY, 0.25), z], look: [subject.x, lookY, subject.z], fov, roll: (shot.roll * Math.PI) / 180 }
}

/**
 * The reference's over-the-shoulder shot: the lens just behind one actor's head, looking past it at the subject, so the
 * near actor fills a corner big and out of focus (the lens blur's near field) while the subject stays sharp. The field of
 * view is chosen so the subject keeps its framing size. Null when the two stand too close for it to read.
 */
function overShoulder(shot: CartoonShot, near: { x: number; z: number }, subject: { x: number; z: number }, view: number, lookY: number,
  elapsed: number, room: boolean, aspect: number): CameraPose | null {
  const dx = subject.x - near.x, dz = subject.z - near.z, len = Math.hypot(dx, dz)
  if (len < 1.5) return null
  const ux = dx / len, uz = dz / len, side = shot.angle < 0 ? -1 : 1
  // The lens is tilted and widened so the head and the subject both land where the reference puts them, whatever the
  // distance between them: fixed numbers lost the head off the frame edge once the subject was far away.
  const reachH = len + OTS_BACK
  const headUp = Math.atan2(HEAD_Y - OTS_HEIGHT, OTS_BACK), subjectUp = Math.atan2(lookY - OTS_HEIGHT, reachH)
  const sizeHalf = Math.atan(view / (2 * Math.hypot(reachH, lookY - OTS_HEIGHT)))
  const half = Math.max(0.2, Math.min(0.52, Math.max((subjectUp - headUp) / (OTS_HEAD_DOWN + OTS_SUBJECT_UP), sizeHalf)))
  const tilt = subjectUp - OTS_SUBJECT_UP * half
  const halfWide = Math.atan(Math.tan(half) * aspect)
  const offset = OTS_BACK * Math.tan(OTS_HEAD_SIDE * halfWide)
  // Right of the line of sight (seen from behind the near actor), so a positive angle looks past the right shoulder.
  const rx = -uz * side, rz = ux * side
  let x = near.x - ux * OTS_BACK + rx * offset
  let z = near.z - uz * OTS_BACK + rz * offset
  if (room) {
    x = Math.max(-ROOM_REACH, Math.min(ROOM_REACH, x))
    z = Math.max(-ROOM_REACH, Math.min(ROOM_REACH, z))
  }
  const ahead = Math.hypot(subject.x - x, subject.z - z)
  // The same slow creep as every other hold, as a narrowing lens: walking the camera in would push it through the head.
  const creep = Math.min(0.12, 0.0014 * elapsed + (shot.punch ? 0.003 * Math.min(elapsed, 30) : 0))
  const fov = ((2 * half * 180) / Math.PI) * (1 - creep)
  return { pos: [x, OTS_HEIGHT, z], look: [subject.x, OTS_HEIGHT + Math.tan(tilt) * ahead, subject.z], fov, roll: (shot.roll * Math.PI) / 180 }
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

/** Every lens position of a set, so scenery standing in front of one can be left out when the set is built. */
export function cameraPaths(plan: CartoonPlan, setId: string, aspect: number): CameraPose[] {
  const out: CameraPose[] = []
  plan.shots.forEach((shot, i) => {
    if (shot.set !== setId) return
    for (const u of [0, 0.25, 0.5, 0.75, 1]) out.push(cameraAt(plan, i, shot.start + (shot.end - shot.start) * u, aspect, false))
  })
  return out
}
