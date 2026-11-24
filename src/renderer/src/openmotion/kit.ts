import * as THREE from 'three'
import { OPEN_MOTION_ANOMALIES, OPEN_MOTION_EXTRA_ACTIVITIES, OPEN_MOTION_EXTRA_KINDS } from '@shared/openMotion'

/**
 * Ready-made models for OpenMotion scenes, in the look of the diorama Shorts users bring as references: people with a
 * round white head, a capsule body in a plain or batik shirt and thin black limbs, standing in a small 3D world of
 * garden beds, clay pots, bamboo fences and village houses.
 *
 * A planner asked to build all of this from primitives spent its whole answer on geometry, drew every person
 * differently from clip to clip, and often ran out of output before the story began. With the kit a scene is a few
 * calls, the same person is the same call in every clip, and the answer goes to staging and motion.
 *
 * Everything here is deterministic: no clocks and no Math.random, so render(t) gives the same picture for the same t.
 */

const INK = 0x1c1620

/** Heads of the people in the scene now on stage, for the app's framing check; emptied when a scene loads. */
export const kitPeople: { head: THREE.Object3D; radius: number; refresh(): void; root: THREE.Object3D; extra?: boolean }[] = []
// What the last kit.shot was asked to show and what it could show, for the host's framing checks. `close` marks the
// two close moves, whose target has to stay in the picture.
export const kitShot: { focus: { target: THREE.Object3D; asked: string; used: string; close: boolean } | null; tight: boolean } = { focus: null, tight: false }
// Things held upright in a hand (person.hold). The host runs these just before each draw, after every pose and turn
// of the frame is set, so a bowl keeps its opening up whatever the arm does.
export const kitHolds: ((camera?: THREE.Camera) => void)[] = []
// Who holds what, so a shot of a face can tell when the thing in that person's hand is in front of it.
export const kitHeld: { owner: THREE.Object3D; thing: THREE.Object3D }[] = []
// Every text plate made by kit.label, so the host can measure how long each text can be read on screen.
export const kitLabels: { plate: THREE.Object3D; width: number; height: number; passing: boolean; text(): string }[] = []
// The time being drawn. The host sets it before each render(t), so blinking, breathing and a talking mouth follow t
// without the scene's code having to animate them: the first finished film stood still between its poses.
let clock = 0
export function setKitClock(t: number): void { clock = t; kitShot.focus = null; kitShot.tight = false; for (const person of kitPeople) person.refresh() }
/** One background person made by kit.extra, for the host's checks: who it is, how it is dressed, and why the kit hid it in the last draw. */
export interface KitExtra { id: string; kind: string; role: string; look: string; anomaly: string; person: KitPerson; manual: boolean; floor: number; hidden: string; /** Drawn and inside the frame in the last draw. */ seen: boolean; /** Far from the lens they cast no shadow. */ shade(on: boolean): void }
export const kitExtras: KitExtra[] = []
/** The grounds a scene built, so the host can tell when a background person has walked off the world. */
export const kitGrounds: { ground: THREE.Object3D; radius: number }[] = []
// What moves the background people: run just before each draw, after the scene's own code has posed everyone, so a
// head that follows a main person follows where that person is in this frame and the same t gives the same picture.
const kitDrivers: ((camera?: THREE.Camera) => void)[] = []
// What the host tells the kit before a scene is built: how the video's known background people are dressed, how
// lively they move, how many may show at once, and a switch that hides them all (for comparing a scene with and without).
let remembered = new Map<string, string>(), liveliness = 1, most = 5, noExtras = false
// Beats a background person sits out, measured by the host's test run: they leave and come back on a cut.
let absences: { id: string; from: number; to: number }[] = []
export function setKitCast(cast: { id: string; look: string }[] = [], motion = 1, limit = 5, off = false, hides: { id: string; from: number; to: number }[] = []): void {
  absences = (Array.isArray(hides) ? hides : []).filter((h) => h && typeof h.id === 'string' && Number.isFinite(h.from) && Number.isFinite(h.to))
  remembered = new Map(cast.filter((c) => c && typeof c.id === 'string' && typeof c.look === 'string').map((c) => [c.id, c.look]))
  liveliness = Number.isFinite(motion) ? Math.max(0.3, Math.min(2, motion)) : 1
  most = Number.isFinite(limit) ? Math.max(0, Math.min(8, Math.round(limit))) : 5
  noExtras = off
}
/** Empties what kit.extra and kit.ground registered; called when a scene loads. */
export function resetKitExtras(): void { kitExtras.length = 0; kitGrounds.length = 0; kitDrivers.length = 0 }
// Shapes shared by every person: five background people would otherwise each upload their own copy of the same sphere.
const shapes = new Map<string, THREE.BufferGeometry>()
const shape = <T extends THREE.BufferGeometry>(key: string, make: () => T): T => { let made = shapes.get(key) as T | undefined; if (!made) { made = make(); shapes.set(key, made) } return made }
const mat = (color: THREE.ColorRepresentation, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...extra })

/** A small seeded generator, for scatter that must look the same on every run. */
function seeded(seed: number): () => number {
  let a = (Math.floor(seed) || 1) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function canvasTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

const shells = new Map<number, THREE.MeshBasicMaterial>()
/** A black material whose surface is pushed out along its normals by `thickness` metres and shows only its inside. */
function shellMaterial(thickness: number): THREE.MeshBasicMaterial {
  const key = Math.round(thickness * 1000)
  let made = shells.get(key)
  if (!made) {
    made = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide })
    made.onBeforeCompile = (shader) => { shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${(key / 1000).toFixed(4)};`) }
    made.customProgramCacheKey = () => `kit-shell-${key}`
    shells.set(key, made)
  }
  return made
}

/**
 * The dark line round a shape: a copy pushed out along its normals that only shows its inside faces. `grow` 0.03 is a
 * line about 1.5 cm thick. The first version scaled the copy up from the mesh's origin instead: on a planner's own
 * cart or bowl, whose geometry was large or off-centre, the copy became a black slab over half the picture.
 */
function outline<T extends THREE.Mesh>(mesh: T, grow = 0.035): T {
  const shell = new THREE.Mesh(mesh.geometry, shellMaterial(Math.max(0.004, Math.min(0.03, grow * 0.5))))
  mesh.add(shell)
  return mesh
}

const shadowed = <T extends THREE.Object3D>(object: T): T => {
  object.traverse((o) => { if ((o as THREE.Mesh).isMesh && !(((o as THREE.Mesh).material as THREE.Material).side === THREE.BackSide)) { o.castShadow = true; o.receiveShadow = true } })
  return object
}

export type KitFace = 'neutral' | 'smile' | 'laugh' | 'shock' | 'worried' | 'sad' | 'angry' | 'smug' | 'think'
const FACES: KitFace[] = ['neutral', 'smile', 'laugh', 'shock', 'worried', 'sad', 'angry', 'smug', 'think']

function drawFace(g: CanvasRenderingContext2D, face: KitFace, moustache: boolean, closed = false, open = false): void {
  const s = 256
  g.clearRect(0, 0, s, s)
  g.lineCap = 'round'
  g.strokeStyle = '#1c1620'
  g.fillStyle = '#1c1620'
  const eye = (x: number, y: number, kind: 'dot' | 'arc' | 'wide' | 'line'): void => {
    g.lineWidth = 9
    g.beginPath()
    if (kind === 'dot') { g.ellipse(x, y, 9, 13, 0, 0, Math.PI * 2); g.fill() }
    else if (kind === 'wide') { g.fillStyle = '#ffffff'; g.ellipse(x, y, 17, 21, 0, 0, Math.PI * 2); g.fill(); g.stroke(); g.fillStyle = '#1c1620'; g.beginPath(); g.arc(x, y + 2, 7, 0, Math.PI * 2); g.fill() }
    else if (kind === 'arc') { g.arc(x, y + 8, 15, Math.PI * 1.15, Math.PI * 1.85); g.stroke() }
    else { g.moveTo(x - 14, y); g.lineTo(x + 14, y); g.stroke() }
  }
  const brow = (x: number, y: number, tilt: number): void => { g.lineWidth = 8; g.beginPath(); g.moveTo(x - 20, y + tilt); g.lineTo(x + 20, y - tilt); g.stroke() }
  const left = 92, right = 164, eyes = 112
  const kind = face === 'laugh' || face === 'smile' ? 'arc' : closed ? 'line' : face === 'shock' ? 'wide' : face === 'smug' ? 'line' : 'dot'
  eye(left, eyes, kind); eye(right, eyes, kind)
  if (face === 'angry') { brow(left, 82, -9); brow(right, 82, 9) }
  else if (face === 'worried' || face === 'sad') { brow(left, 80, 8); brow(right, 80, -8) }
  else if (face === 'shock') { brow(left, 70, 3); brow(right, 70, -3) }
  else if (face === 'think') { brow(left, 84, 0); brow(right, 76, -6) }
  else if (face === 'smug') { brow(left, 86, -4); brow(right, 80, 6) }
  // A soft blush keeps the white head from reading as a blank ball.
  g.fillStyle = 'rgba(240,140,140,0.5)'
  for (const x of [66, 190]) { g.beginPath(); g.ellipse(x, 142, 16, 9, 0, 0, Math.PI * 2); g.fill() }
  g.fillStyle = '#1c1620'
  g.lineWidth = 8
  const my = 172
  g.beginPath()
  if (open && face !== 'shock') { g.ellipse(128, my + 6, face === 'laugh' ? 20 : 12, face === 'laugh' ? 15 : 10, 0, 0, Math.PI * 2); g.fillStyle = '#7a2330'; g.fill(); g.stroke() }
  else if (face === 'laugh') { g.moveTo(100, my - 6); g.quadraticCurveTo(128, my + 44, 156, my - 6); g.closePath(); g.fillStyle = '#7a2330'; g.fill(); g.stroke() }
  else if (face === 'smile' || face === 'smug') { g.moveTo(104, my); g.quadraticCurveTo(128, my + 22, 152, my); g.stroke() }
  else if (face === 'shock') { g.ellipse(128, my + 8, 13, 18, 0, 0, Math.PI * 2); g.fillStyle = '#7a2330'; g.fill(); g.stroke() }
  else if (face === 'sad' || face === 'worried') { g.moveTo(106, my + 12); g.quadraticCurveTo(128, my - 8, 150, my + 12); g.stroke() }
  else if (face === 'angry') { g.moveTo(108, my + 8); g.lineTo(148, my + 4); g.stroke() }
  else if (face === 'think') { g.moveTo(112, my + 6); g.lineTo(140, my + 2); g.stroke() }
  else { g.moveTo(110, my + 4); g.quadraticCurveTo(128, my + 10, 146, my + 4); g.stroke() }
  if (moustache) {
    g.fillStyle = '#1c1620'
    g.beginPath(); g.moveTo(128, 150); g.quadraticCurveTo(100, 142, 92, 160); g.quadraticCurveTo(112, 160, 128, 156); g.quadraticCurveTo(144, 160, 164, 160); g.quadraticCurveTo(156, 142, 128, 150); g.fill()
  }
}

function batik(color: string, motif: string): THREE.CanvasTexture {
  const texture = canvasTexture(128, 128, (g) => {
    g.fillStyle = color
    g.fillRect(0, 0, 128, 128)
    g.strokeStyle = motif
    g.fillStyle = motif
    g.lineWidth = 5
    for (let y = 16; y < 128; y += 32) for (let x = 16; x < 128; x += 32) {
      g.beginPath(); g.moveTo(x - 9, y - 9); g.lineTo(x + 9, y + 9); g.moveTo(x + 9, y - 9); g.lineTo(x - 9, y + 9); g.stroke()
      g.beginPath(); g.arc(x, y, 3.5, 0, Math.PI * 2); g.fill()
    }
  })
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(4, 3)
  return texture
}

export interface KitPerson {
  /** Place and turn this: feet at its origin, facing +z. */
  group: THREE.Group
  /** Leans from the hips (rotation.x forward, rotation.z sideways). */
  body: THREE.Group
  /** Turns and nods on the neck. */
  head: THREE.Group
  /** Shoulders: rotation.z raises the arm sideways, rotation.x swings it forward. Elbows bend with rotation.x. */
  armL: THREE.Group
  armR: THREE.Group
  elbowL: THREE.Group
  elbowR: THREE.Group
  /** Add a tool to a hand so it swings with the arm (a hoe, a spoon). */
  handL: THREE.Group
  handR: THREE.Group
  /**
   * Puts a thing to carry or show in a hand ("R" by default) and keeps it upright, facing the way the person faces
   * and clear of the body whatever the arm does. It stays life size unless it would be too small to read on a phone
   * (under about 30 cm), and is then enlarged by at most 1.6; `size` sets the factor yourself. Returns the thing.
   */
  hold(thing: THREE.Object3D, hand?: 'L' | 'R', size?: number): THREE.Object3D
  /**
   * Stretches that arm out in front toward the lens, for a beat that films the held thing alone: the thing is then
   * clear of the head. Call it after pose; `amount` 0..1 blends from the pose.
   */
  present(hand?: 'L' | 'R', amount?: number): void
  /** Hips: rotation.x swings the leg for a step. */
  legL: THREE.Group
  legR: THREE.Group
  /** Total height in metres. */
  height: number
  /** Shows a feeling; `talking` true moves the mouth as if speaking. Blinking is added by the kit. */
  face(expression: KitFace, talking?: boolean): void
  /** A whole pose from a few numbers (radians); anything left out returns to rest. */
  pose(p: KitPose): void
  /** A walk cycle at `phase` (0 to 1 per two steps), `amount` 0 to 1. */
  walk(phase: number, amount?: number, style?: KitGait): void
  /**
   * Walks from [x, z] to [x, z] between `start` and `end` seconds: moves and turns the person, and takes the steps from
   * the ground covered, so the feet do not slide. Returns true while walking; outside that time it leaves the pose alone.
   */
  walkTo(from: [number, number], to: [number, number], t: number, start: number, end: number, style?: KitGait): boolean
}

export interface KitPose {
  lean?: number; sway?: number; bob?: number
  headTurn?: number; headNod?: number; headTilt?: number
  armL?: [raise: number, forward?: number, bend?: number]
  armR?: [raise: number, forward?: number, bend?: number]
  /** A number swings the leg from the hip; [swing, knee] also folds the knee. */
  legL?: number | [number, number?]; legR?: number | [number, number?]
  /** Turns the body round its upright axis, as shoulders do in a stride. */
  twist?: number
}

/** How someone walks: an easy stroll, an ordinary walk, a brisk one, or a run. */
export type KitGait = 'santai' | 'normal' | 'cepat' | 'lari'
/** Per gait: hip swing, knee fold, arm swing and elbow bend (radians), forward lean, dip per footfall and metres per two steps. */
const GAITS: Record<string, { stride: number; knee: number; arms: number; elbow: number; lean: number; bob: number; step: number }> = {
  santai: { stride: 0.36, knee: 0.7, arms: 0.3, elbow: 0.15, lean: 0.03, bob: 0.03, step: 1.05 },
  normal: { stride: 0.48, knee: 0.9, arms: 0.45, elbow: 0.25, lean: 0.06, bob: 0.035, step: 1.35 },
  cepat: { stride: 0.6, knee: 1.05, arms: 0.65, elbow: 0.5, lean: 0.12, bob: 0.04, step: 1.7 },
  lari: { stride: 0.85, knee: 1.5, arms: 0.95, elbow: 1.25, lean: 0.26, bob: 0.07, step: 2.4 }
}

export interface KitPersonOptions {
  shirt?: string
  /** batik prints a motif on the shirt; buttons adds a row of light buttons down the front. */
  pattern?: 'plain' | 'batik' | 'buttons'
  motif?: string
  hat?: 'none' | 'peci' | 'hair' | 'caping' | 'hijab'
  hatColor?: string
  moustache?: boolean
  /** 1 is an adult of about 1.9 m; a child is about 0.65. */
  scale?: number
  build?: 'slim' | 'normal' | 'stout'
}

let sharedLimb: THREE.MeshStandardMaterial | undefined

/** A person in the reference look: round white head, capsule body, thin black limbs with joints. */
function person(options: KitPersonOptions = {}, lite = false): KitPerson {
  const shirt = options.shirt ?? '#1f9e8f', pattern = options.pattern ?? 'plain'
  const wide = options.build === 'stout' ? 0.36 : options.build === 'slim' ? 0.25 : 0.3
  const group = new THREE.Group(), body = new THREE.Group()
  const legTop = 0.62
  body.position.y = legTop
  group.add(body)
  const torsoMaterial = pattern === 'batik' ? mat('#ffffff', { map: batik(shirt, options.motif ?? '#e8b23a') }) : mat(shirt)
  const torso = outline(new THREE.Mesh(shape(`torso${wide}${lite}`, () => new THREE.CapsuleGeometry(wide, 0.42, lite ? 5 : 8, lite ? 14 : 20)), torsoMaterial), 0.045)
  torso.position.y = 0.42
  body.add(torso)
  if (pattern === 'buttons') for (let i = 0; i < 4; i++) {
    const button = new THREE.Mesh(shape('button', () => new THREE.SphereGeometry(0.028, 10, 8)), mat('#f4efe2'))
    button.position.set(0, 0.62 - i * 0.13, wide + 0.005)
    body.add(button)
  }
  const head = new THREE.Group()
  head.position.y = 1.16
  body.add(head)
  const skull = outline(new THREE.Mesh(shape(`skull${lite}`, () => new THREE.SphereGeometry(0.42, lite ? 20 : 32, lite ? 14 : 24)), mat('#fbfaf6', { roughness: 0.6 })), 0.03)
  head.add(skull)
  // Each expression is drawn when first shown, with eyes open or shut and the mouth closed or speaking.
  const faces = new Map<string, THREE.CanvasTexture>()
  const faceOf = (f: KitFace, closed: boolean, open: boolean): THREE.CanvasTexture => {
    const key = `${f}${closed ? 1 : 0}${open ? 1 : 0}`
    let made = faces.get(key)
    if (!made) { made = canvasTexture(256, 256, (g) => drawFace(g, FACES.includes(f) ? f : 'neutral', !!options.moustache, closed, open)); faces.set(key, made) }
    return made
  }
  // Each person blinks and sways on their own beat, or a crowd moves like one puppet.
  const beat = kitPeople.length * 1.7 + 0.4
  let feeling: KitFace = 'neutral', talking = false
  const refresh = (): void => {
    const blink = (clock + beat * 1.3) % 3.4 < 0.13
    const open = talking && Math.sin(clock * 21) + Math.sin(clock * 13 + beat) > 0.1
    const map = faceOf(feeling, blink, open)
    if (faceMaterial.map !== map) { faceMaterial.map = map; faceMaterial.needsUpdate = true }
  }
  const faceMaterial = new THREE.MeshBasicMaterial({ map: faceOf('neutral', false, false), transparent: true, depthWrite: false })
  // A cap of the sphere just outside the skull, so the face wraps the head and turns with it.
  const facePatch = new THREE.Mesh(shape('face', () => new THREE.SphereGeometry(0.426, 24, 16, Math.PI / 2 - 0.75, 1.5, Math.PI / 2 - 0.72, 1.44)), faceMaterial)
  head.add(facePatch)
  const hat = options.hat ?? 'none', hatColor = options.hatColor ?? '#15131a'
  if (hat === 'peci') {
    const cap = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.36, 0.26, 28), mat(hatColor, { roughness: 0.5 })), 0.03)
    cap.position.y = 0.37
    cap.rotation.x = -0.12
    head.add(cap)
  } else if (hat === 'hair') {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.435, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.36), mat(hatColor, { roughness: 0.55 }))
    hair.rotation.x = -0.5
    head.add(hair)
  } else if (hat === 'caping') {
    const cone = outline(new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.34, 28), mat(options.hatColor ?? '#d9b46a')), 0.02)
    cone.position.y = 0.46
    head.add(cone)
  } else if (hat === 'hijab') {
    const veil = new THREE.Mesh(new THREE.SphereGeometry(0.45, 28, 20, Math.PI / 2 + 0.85, Math.PI * 2 - 1.7), mat(options.hatColor ?? '#c9536b'))
    head.add(veil)
    const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 0.34, 24, 1, true), mat(options.hatColor ?? '#c9536b', { side: THREE.DoubleSide }))
    drape.position.y = -0.42
    head.add(drape)
  }
  const limb = lite ? (sharedLimb ??= mat(INK, { roughness: 0.6 })) : mat(INK, { roughness: 0.6 })
  const arm = (side: number): { shoulder: THREE.Group; elbow: THREE.Group; hand: THREE.Group } => {
    const shoulder = new THREE.Group(), elbow = new THREE.Group(), hand = new THREE.Group()
    shoulder.position.set(side * (wide + 0.01), 0.66, 0)
    const upper = new THREE.Mesh(shape('upper', () => new THREE.CylinderGeometry(0.026, 0.026, 0.34, 10)), limb)
    upper.position.y = -0.17
    elbow.position.y = -0.34
    const lower = new THREE.Mesh(shape('lower', () => new THREE.CylinderGeometry(0.024, 0.024, 0.32, 10)), limb)
    lower.position.y = -0.16
    hand.position.y = -0.34
    hand.add(new THREE.Mesh(shape('hand', () => new THREE.SphereGeometry(0.05, 12, 10)), limb))
    elbow.add(lower, hand)
    shoulder.add(upper, elbow)
    body.add(shoulder)
    return { shoulder, elbow, hand }
  }
  const left = arm(-1), right = arm(1)
  // A leg in two pieces with a knee: a single stick swung from the hip looked like a compass, never like a step.
  const leg = (side: number): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group(), knee = new THREE.Group(), half = legTop / 2
    hip.position.set(side * 0.1, legTop + 0.04, 0)
    const thigh = new THREE.Mesh(shape('leg', () => new THREE.CylinderGeometry(0.028, 0.028, half, 10)), limb)
    thigh.position.y = -half / 2
    knee.position.y = -half
    const shin = new THREE.Mesh(shape('leg', () => new THREE.CylinderGeometry(0.028, 0.028, half, 10)), limb)
    shin.position.y = -half / 2
    const foot = new THREE.Mesh(shape('foot', () => new THREE.BoxGeometry(0.09, 0.05, 0.2)), limb)
    foot.position.set(0, -half - 0.015, 0.06)
    knee.add(shin, foot)
    hip.add(thigh, knee)
    group.add(hip)
    return { hip, knee }
  }
  const left2 = leg(-1), right2 = leg(1), legL = left2.hip, legR = right2.hip
  const scale = options.scale ?? 1
  group.scale.setScalar(scale)
  shadowed(group)
  const rest = 0.12
  const api: KitPerson = {
    group, body, head, armL: left.shoulder, armR: right.shoulder, elbowL: left.elbow, elbowR: right.elbow, handL: left.hand, handR: right.hand, legL, legR,
    height: 2.2 * scale,
    face(expression, speaking = false) { feeling = expression; talking = speaking; refresh() },
    hold(thing, hand = 'R', size) {
      // A thing added straight to the hand turned with the forearm: a bowl held out was drawn bottom first.
      const grip = new THREE.Group(), palm = hand === 'L' ? left.hand : right.hand
      thing.updateMatrixWorld(true)
      const dim = new THREE.Box3().setFromObject(thing).getSize(new THREE.Vector3())
      // Life size when that already reads on a phone. Only a small thing (a glass, a spoonful, a brick) grows, and
      // never past 1.6: beyond that a bowl reads as a basin and the thing changes its meaning.
      const grow = size ?? Math.max(1, Math.min(1.6, 0.3 / Math.max(dim.x, dim.y, dim.z, 1e-3)))
      thing.scale.multiplyScalar(grow)
      const radius = (Math.max(dim.x, dim.z) / 2) * grow
      grip.add(thing)
      palm.add(grip)
      kitHeld.push({ owner: group, thing })
      const turned = new THREE.Quaternion(), facing = new THREE.Quaternion(), at = new THREE.Vector3(), core = new THREE.Vector3(), size3 = new THREE.Vector3()
      kitHolds.push(() => {
        if (!grip.parent) return
        grip.quaternion.copy(palm.getWorldQuaternion(turned).invert()).multiply(group.getWorldQuaternion(facing))
        // Held against the chest, a wide thing would sink into the body: it is slid outward on the palm by what is
        // missing, never by more than most of its own radius, so it stays on the hand.
        grip.position.set(0, 0, 0)
        palm.getWorldPosition(at)
        body.getWorldPosition(core)
        const s = group.getWorldScale(size3).x, dx = at.x - core.x, dz = at.z - core.z, gap = Math.hypot(dx, dz), need = (wide + radius * 0.9) * s
        if (gap < need && at.y > core.y - 0.15 * s && at.y < core.y + 0.95 * s) {
          const push = Math.min(need - gap, radius * 0.8 * s)
          if (gap > 1e-4) at.set(at.x + (dx / gap) * push, at.y, at.z + (dz / gap) * push)
          else at.add(group.getWorldDirection(core).multiplyScalar(push))
          grip.position.copy(palm.worldToLocal(at))
        }
        grip.updateMatrixWorld(true)
      })
      return thing
    },
    present(hand = 'R', amount = 1) {
      const side = hand === 'L' ? left : right, sign = hand === 'L' ? -1 : 1, u = clamp01(amount)
      side.shoulder.rotation.x += (-0.95 - side.shoulder.rotation.x) * u
      side.shoulder.rotation.z += (sign * (0.06 + rest) - side.shoulder.rotation.z) * u
      side.elbow.rotation.x += (-0.3 - side.elbow.rotation.x) * u
    },
    pose(p) {
      // Breath, a slow shift of weight and a head that is never quite still are laid over every pose; a speaker nods
      // along with the words.
      body.rotation.set(p.lean ?? 0, 0, (p.sway ?? 0) + Math.sin(clock * 0.8 + beat) * 0.012)
      body.position.y = legTop + (p.bob ?? 0) + Math.sin(clock * 1.9 + beat) * 0.006
      head.rotation.set((p.headNod ?? 0) + Math.sin(clock * 1.3 + beat * 2) * 0.025 + (talking ? Math.sin(clock * 9 + beat) * 0.04 : 0),
        (p.headTurn ?? 0) + Math.sin(clock * 0.7 + beat) * 0.04, (p.headTilt ?? 0) + Math.sin(clock * 0.9 + beat * 3) * 0.02)
      const set = (shoulder: THREE.Group, elbow: THREE.Group, side: number, v?: [number, number?, number?]): void => {
        shoulder.rotation.set(-(v?.[1] ?? 0), 0, side * ((v?.[0] ?? 0) + rest))
        elbow.rotation.set(-(v?.[2] ?? 0), 0, 0)
      }
      set(left.shoulder, left.elbow, -1, p.armL)
      set(right.shoulder, right.elbow, 1, p.armR)
      const swing = (v: number | [number, number?] | undefined): [number, number] => (Array.isArray(v) ? [v[0], v[1] ?? 0] : [v ?? 0, 0])
      const [l, lk] = swing(p.legL), [r, rk] = swing(p.legR)
      legL.rotation.x = l; left2.knee.rotation.x = lk
      legR.rotation.x = r; right2.knee.rotation.x = rk
      body.rotation.y = p.twist ?? 0
    },
    walk(phase, amount = 1, style = 'normal') {
      const g = GAITS[style] ?? GAITS.normal, a = phase * Math.PI * 2
      // Each leg swings from the hip and folds at the knee while it travels forward, so the foot clears the ground;
      // the arms swing against the legs, the body dips at each footfall and turns a little with the stride.
      const one = (shift: number): [number, number] => [Math.sin(a + shift) * g.stride * amount, Math.max(0, -Math.cos(a + shift)) * g.knee * amount]
      const arm = (shift: number): [number, number, number] => [0.04, -Math.sin(a + shift) * g.arms * amount, g.elbow * amount]
      api.pose({ legL: one(0), legR: one(Math.PI), armL: arm(Math.PI), armR: arm(0), lean: g.lean * amount,
        bob: -Math.abs(Math.sin(a)) * g.bob * amount, twist: Math.sin(a) * 0.07 * amount, headTurn: -Math.sin(a) * 0.05 * amount })
    },
    walkTo(from, to, t, start, end, style = 'normal') {
      const g = GAITS[style] ?? GAITS.normal
      const dx = to[0] - from[0], dz = to[1] - from[1], distance = Math.hypot(dx, dz)
      const u = Math.max(0, Math.min(1, (t - start) / Math.max(1e-6, end - start)))
      // A short ease at each end, steady in between: steps are taken from the ground covered, so feet never slide.
      const ramp = 0.12, travelled = u < ramp ? (u * u) / (2 * ramp) : u > 1 - ramp ? 1 - ramp + (u - (1 - ramp)) - ((u - (1 - ramp)) ** 2) / (2 * ramp) : u - ramp / 2
      const share = Math.max(0, Math.min(1, travelled / (1 - ramp)))
      group.position.x = from[0] + dx * share
      group.position.z = from[1] + dz * share
      if (distance > 1e-6) group.rotation.y = Math.atan2(dx, dz)
      const walking = t > start && t < end && distance > 1e-6
      if (walking) api.walk((distance * share) / (g.step * scale), Math.min(1, u / 0.08, (1 - u) / 0.08), style)
      return walking
    }
  }
  api.pose({})
  kitPeople.push({ head, radius: 0.42, refresh, root: group, ...(lite ? { extra: true } : {}) })
  return api
}

/** Sky colours, sun and soft fill light for a mood, with shadows on. Returns the lights for further tuning. */
function sky(scene: THREE.Scene, renderer: THREE.WebGLRenderer | null, mood: 'day' | 'golden' | 'night' | 'overcast' = 'day'): { sun: THREE.DirectionalLight; fill: THREE.HemisphereLight } {
  const looks = {
    day: ['#3f8fe0', '#c9e8fb', 0xfff1d6, 3.4, 0xdff1ff, 0xb08a5a, 1.7],
    golden: ['#e79a4f', '#fbe3a8', 0xffd09a, 3.0, 0xffe3b8, 0x8a5a35, 1.3],
    night: ['#101a3a', '#34427a', 0x9fb4ff, 1.2, 0x6f82c8, 0x1a1c30, 0.9],
    overcast: ['#8fa3b5', '#d5dde3', 0xe9eef2, 1.7, 0xe2e8ee, 0x80786c, 1.6]
  } as const
  const [top, bottom, sunColor, sunPower, skyColor, groundColor, fillPower] = looks[mood]
  scene.background = canvasTexture(8, 256, (g) => {
    const gradient = g.createLinearGradient(0, 0, 0, 256)
    gradient.addColorStop(0, top); gradient.addColorStop(0.75, bottom); gradient.addColorStop(1, bottom)
    g.fillStyle = gradient
    g.fillRect(0, 0, 8, 256)
  })
  const fill = new THREE.HemisphereLight(skyColor, groundColor, fillPower)
  const sun = new THREE.DirectionalLight(sunColor, sunPower)
  sun.position.set(6, 10, 7)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  const reach = 16
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: 50 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  scene.add(fill, sun, sun.target)
  if (renderer) {
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    // The reference films are warm and soft, never the hard clipped white of an untreated WebGL picture.
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = mood === 'night' ? 0.9 : 1.15
  }
  // A low haze toward the horizon gives the little world depth.
  scene.fog = new THREE.Fog(bottom, 38, 120)
  // Hills and clouds all round, far enough that any camera in the garden sees them behind the action.
  const far = new THREE.Group(), random = seeded(11)
  const hillColor = mood === 'night' ? '#24345a' : mood === 'golden' ? '#9db04f' : mood === 'overcast' ? '#7f9a78' : '#7fc45f'
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2 + random() * 0.3, reach = 46 + random() * 14
    const hill = new THREE.Mesh(new THREE.SphereGeometry(10 + random() * 9, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(hillColor, { roughness: 1 }))
    hill.scale.y = 0.32 + random() * 0.25
    hill.position.set(Math.cos(angle) * reach, -0.2, Math.sin(angle) * reach)
    far.add(hill)
  }
  if (mood !== 'night') for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + random() * 0.5, one = cloud(2.2 + random() * 2.4)
    one.position.set(Math.cos(angle) * 62, 16 + random() * 14, Math.sin(angle) * 62)
    one.lookAt(0, one.position.y, 0)
    far.add(one)
  }
  scene.add(far)
  return { sun, fill }
}

/** A round island of ground with a warm rim, so the world ends in a soft edge instead of a flat horizon line. */
function ground(options: { radius?: number; color?: string; rim?: string } = {}): THREE.Group {
  const radius = options.radius ?? 30, group = new THREE.Group()
  const base = options.color ?? '#b9763f'
  const soil = canvasTexture(512, 512, (g) => {
    g.fillStyle = base
    g.fillRect(0, 0, 512, 512)
    const random = seeded(23)
    // Darker and lighter flecks, small stones and a few cracks: enough for the ground to read as earth in a close shot.
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = random() < 0.5 ? 'rgba(70,38,16,0.10)' : 'rgba(255,214,160,0.09)'
      const r = 2 + random() * 9
      g.beginPath(); g.ellipse(random() * 512, random() * 512, r, r * (0.4 + random() * 0.6), random() * 3, 0, Math.PI * 2); g.fill()
    }
    g.strokeStyle = 'rgba(70,38,16,0.16)'
    g.lineWidth = 1.5
    for (let i = 0; i < 40; i++) { const x = random() * 512, y = random() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (random() - 0.5) * 60, y + (random() - 0.5) * 60); g.stroke() }
  })
  soil.wrapS = soil.wrapT = THREE.RepeatWrapping
  soil.repeat.set(radius / 3.5, radius / 3.5)
  const top = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), mat('#ffffff', { map: soil, roughness: 0.95 }))
  top.rotation.x = -Math.PI / 2
  top.receiveShadow = true
  group.add(top)
  const far = new THREE.Mesh(new THREE.RingGeometry(radius, radius * 4, 64), mat(options.rim ?? '#8fc46a', { roughness: 1 }))
  far.rotation.x = -Math.PI / 2
  far.position.y = -0.02
  group.add(far)
  kitGrounds.push({ ground: group, radius })
  return group
}

/** A raised garden bed along x, `length` metres long. */
function bed(length = 6, color = '#7a4a2a'): THREE.Group {
  const group = new THREE.Group()
  // A capsule on its side, flattened to a low mound.
  const mound = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, length, 6, 14), mat(color, { roughness: 1 }))
  mound.rotation.z = Math.PI / 2
  mound.scale.set(0.5, 1, 1.05)
  mound.position.y = 0.02
  mound.castShadow = mound.receiveShadow = true
  const top = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, length - 0.2, 6, 12), mat('#5e3820', { roughness: 1 }))
  top.rotation.z = Math.PI / 2
  top.scale.set(0.5, 1, 1)
  top.position.y = 0.075
  top.receiveShadow = true
  group.add(mound, top)
  return group
}

/** A leafy plant about `height` metres tall; `fruit` hangs small coloured fruit on it (chili red by default). */
function plant(options: { height?: number; color?: string; fruit?: string | boolean; seed?: number } = {}): THREE.Group {
  const height = options.height ?? 0.9, random = seeded(options.seed ?? 7), group = new THREE.Group()
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, height, 6), mat('#3f8a3a'))
  stem.position.y = height / 2
  group.add(stem)
  const leafMaterial = mat(options.color ?? '#3fae4a', { side: THREE.DoubleSide, roughness: 0.7 })
  const darkLeaf = mat('#2f8f3e', { side: THREE.DoubleSide, roughness: 0.7 })
  const leafShape = new THREE.Shape()
  leafShape.moveTo(0, 0); leafShape.quadraticCurveTo(0.1, 0.14, 0, 0.36); leafShape.quadraticCurveTo(-0.1, 0.14, 0, 0)
  const leaf = new THREE.ShapeGeometry(leafShape)
  const blades = 22
  for (let i = 0; i < blades; i++) {
    const blade = new THREE.Mesh(leaf, i % 3 ? leafMaterial : darkLeaf)
    const up = 0.2 + (i / blades) * 0.8
    blade.position.y = height * up
    blade.rotation.set(0.95 + random() * 0.5, i * 2.4, 0)
    blade.scale.setScalar((1.05 + random() * 0.6) * (1.35 - up * 0.5) * (height / 0.9))
    group.add(blade)
  }
  if (options.fruit) {
    const fruitMaterial = mat(typeof options.fruit === 'string' ? options.fruit : '#d9342b', { roughness: 0.45 })
    for (let i = 0; i < 4; i++) {
      const fruit = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.16, 8), fruitMaterial)
      fruit.rotation.x = Math.PI
      fruit.position.set(Math.cos(i * 1.7) * 0.14, height * (0.45 + random() * 0.3), Math.sin(i * 1.7) * 0.14)
      group.add(fruit)
    }
  }
  return shadowed(group)
}

/** `count` plants in a line along x, `gap` metres apart, centred on the origin, each a little different. */
function plantRow(count = 6, gap = 0.9, options: Parameters<typeof plant>[0] = {}): THREE.Group {
  const group = new THREE.Group()
  for (let i = 0; i < count; i++) {
    const one = plant({ ...options, seed: (options.seed ?? 3) * 31 + i })
    one.position.x = (i - (count - 1) / 2) * gap
    one.rotation.y = i * 1.3
    group.add(one)
  }
  return group
}

/** A clay pot (kendi), about `height` metres tall, with a lid named 'lid'. `buried` sinks it to its neck. */
function pot(options: { height?: number; color?: string; lid?: boolean; buried?: boolean } = {}): THREE.Group {
  const height = options.height ?? 0.6, group = new THREE.Group()
  const profile = [[0.0, 0], [0.16, 0], [0.3, 0.14], [0.34, 0.36], [0.28, 0.6], [0.14, 0.76], [0.12, 0.9], [0.17, 1.0]].map(([x, y]) => new THREE.Vector2(x * height, y * height))
  const body = outline(new THREE.Mesh(new THREE.LatheGeometry(profile, 28), mat(options.color ?? '#c2643a', { roughness: 0.9, side: THREE.DoubleSide })), 0.03)
  group.add(body)
  if (options.lid !== false) {
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.19 * height, 0.17 * height, 0.06 * height, 20), mat('#a9532f', { roughness: 0.9 }))
    lid.position.y = height * 1.03
    lid.name = 'lid'
    group.add(lid)
  }
  if (options.buried) for (const child of group.children) child.position.y -= height * 0.78
  return shadowed(group)
}

/** A bamboo fence along x: posts every 1.2 m and two rails. */
function fence(length = 6, height = 1.1): THREE.Group {
  const group = new THREE.Group(), bamboo = mat('#d2b25a', { roughness: 0.6 })
  const posts = Math.max(2, Math.round(length / 1.2) + 1)
  for (let i = 0; i < posts; i++) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, height, 10), bamboo)
    post.position.set(-length / 2 + (i * length) / (posts - 1), height / 2, 0)
    group.add(post)
  }
  for (const y of [height * 0.45, height * 0.85]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, length + 0.3, 10), bamboo)
    rail.rotation.z = Math.PI / 2
    rail.position.y = y
    group.add(rail)
  }
  return shadowed(group)
}

/** A small village house on short stilts with a hip roof, its door toward +z; about 3 m wide. */
function house(options: { wall?: string; roof?: string; scale?: number } = {}): THREE.Group {
  const group = new THREE.Group(), wall = mat(options.wall ?? '#f0d79a'), wood = mat('#7a4a2a')
  const walls = new THREE.Mesh(new THREE.BoxGeometry(3, 1.7, 2.4), wall)
  walls.position.y = 1.25
  group.add(walls)
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.3, 4), mat(options.roof ?? '#c2552f', { roughness: 0.9 }))
  roof.rotation.y = Math.PI / 4
  roof.scale.set(1, 1, 0.85)
  roof.position.y = 2.75
  group.add(roof)
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.15, 0.06), wood)
  door.position.set(0, 0.98, 1.22)
  group.add(door)
  for (const x of [-0.95, 0.95]) {
    const window = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.06), mat('#6fb6d9'))
    window.position.set(x, 1.4, 1.22)
    group.add(window)
  }
  for (const [x, z] of [[-1.3, -1], [1.3, -1], [-1.3, 1], [1.3, 1]]) {
    const stilt = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.4, 8), wood)
    stilt.position.set(x, 0.2, z)
    group.add(stilt)
  }
  group.scale.setScalar(options.scale ?? 1)
  return shadowed(group)
}

/** A round-topped tree about `height` metres tall. */
function tree(height = 3.2, leaf = '#3f9a45'): THREE.Group {
  const group = new THREE.Group()
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, height * 0.5, 10), mat('#7a5230'))
  trunk.position.y = height * 0.25
  group.add(trunk)
  for (const [x, y, z, r] of [[0, 0.72, 0, 0.36], [-0.26, 0.6, 0.1, 0.27], [0.27, 0.62, -0.08, 0.28], [0.05, 0.9, 0.05, 0.24]]) {
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(r * height, 1), mat(leaf, { roughness: 0.95, flatShading: true }))
    crown.position.set(x * height, y * height, z * height)
    group.add(crown)
  }
  return shadowed(group)
}

/** A coconut palm about `height` metres tall. */
function palm(height = 4.5): THREE.Group {
  const group = new THREE.Group(), trunkMaterial = mat('#9a7448')
  for (let i = 0; i < 7; i++) {
    const piece = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, height / 7 + 0.02, 8), trunkMaterial)
    piece.position.set(Math.sin(i * 0.22) * 0.5, (i + 0.5) * (height / 7), 0)
    piece.rotation.z = -0.07 * i * 0.3
    group.add(piece)
  }
  const frondShape = new THREE.Shape()
  frondShape.moveTo(0, 0); frondShape.quadraticCurveTo(0.34, 0.9, 0, 2); frondShape.quadraticCurveTo(-0.34, 0.9, 0, 0)
  const frond = new THREE.ShapeGeometry(frondShape), green = mat('#3f9a4a', { side: THREE.DoubleSide })
  for (let i = 0; i < 8; i++) {
    const blade = new THREE.Mesh(frond, green)
    blade.position.set(Math.sin(6 * 0.22) * 0.5, height, 0)
    blade.rotation.set(1.15 + (i % 2) * 0.25, (i / 8) * Math.PI * 2, 0)
    blade.scale.setScalar(height / 5)
    group.add(blade)
  }
  return shadowed(group)
}

/** A board on two posts with words on it (a price board, a garden sign): `text` lines are split by a newline. */
function board(text: string, options: { width?: number; height?: number; color?: string; ink?: string; post?: number } = {}): THREE.Group {
  const width = options.width ?? 1.8, height = options.height ?? 1, post = options.post ?? 1.1, group = new THREE.Group()
  const lines = String(text).split('\n').slice(0, 3)
  const texture = canvasTexture(768, Math.round((768 * height) / width), (g) => {
    const w = g.canvas.width, h = g.canvas.height
    g.fillStyle = options.color ?? '#234b3a'
    g.fillRect(0, 0, w, h)
    g.fillStyle = options.ink ?? '#f4efe2'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    lines.forEach((line, i) => {
      let size = Math.min((h * (i === 0 ? 0.42 : 0.26)) / (lines.length === 1 ? 0.8 : 1), 220)
      g.font = `800 ${size}px "Poppins", "Segoe UI", sans-serif`
      const fit = (w * 0.88) / Math.max(1, g.measureText(line).width)
      if (fit < 1) { size *= fit; g.font = `800 ${size}px "Poppins", "Segoe UI", sans-serif` }
      g.fillText(line, w / 2, h * (lines.length === 1 ? 0.5 : 0.3 + i * (0.5 / Math.max(1, lines.length - 1))))
    })
  })
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture }))
  face.position.set(0, post + height / 2, 0.035)
  const frame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.12, height + 0.12, 0.06), mat('#7a4a2a'))
  frame.position.set(0, post + height / 2, 0)
  group.add(frame, face)
  if (post > 0) for (const x of [-width * 0.36, width * 0.36]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, post, 0.08), mat('#7a4a2a'))
    leg.position.set(x, post / 2, 0)
    group.add(leg)
  }
  return shadowed(group)
}

/** A hoe to put in a hand: add it to person.handR and it follows the arm. */
function hoe(): THREE.Group {
  const group = new THREE.Group()
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.3, 8), mat('#b9864f'))
  handle.position.y = -0.45
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.03), mat('#8fa0b0', { roughness: 0.4, metalness: 0.3 }))
  blade.position.set(0, -1.1, 0.12)
  blade.rotation.x = 0.9
  group.add(handle, blade)
  return shadowed(group)
}

/** A red clay brick, sized for a hand: add it to person.handL or handR. */
function brick(color = '#b5482f'): THREE.Group {
  const group = new THREE.Group()
  const block = outline(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.11), mat(color, { roughness: 0.95 })), 0.02)
  block.position.y = -0.03
  group.add(block)
  return shadowed(group)
}

/** A bucket with a handle, to hang from a hand; `fill` is the colour of what is in it, or false for empty. */
function bucket(options: { color?: string; fill?: string | false } = {}): THREE.Group {
  const group = new THREE.Group()
  const pail = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.24, 18), mat(options.color ?? '#8fa0b0', { roughness: 0.4, metalness: 0.3 })), 0.03)
  pail.position.y = -0.26
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.008, 6, 16, Math.PI), mat('#3a3f48'))
  handle.position.y = -0.14
  group.add(pail, handle)
  if (options.fill) {
    const inside = new THREE.Mesh(new THREE.CircleGeometry(0.13, 18), mat(options.fill))
    inside.rotation.x = -Math.PI / 2
    inside.position.y = -0.145
    group.add(inside)
  }
  return shadowed(group)
}

/** A soft white cloud to hang in the sky. */
function cloud(scale = 1): THREE.Group {
  const group = new THREE.Group(), white = new THREE.MeshBasicMaterial({ color: 0xffffff })
  for (const [x, y, r] of [[0, 0, 1], [1.1, -0.1, 0.75], [-1.1, -0.15, 0.7], [0.5, 0.45, 0.7]]) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), white)
    puff.position.set(x, y, 0)
    puff.scale.y = 0.7
    group.add(puff)
  }
  group.scale.setScalar(scale)
  return group
}

/** A wooden table, its top `height` metres up: what a close shot of a small thing stands on. */
function table(options: { width?: number; depth?: number; height?: number; color?: string } = {}): THREE.Group {
  const width = options.width ?? 1.4, depth = options.depth ?? 0.8, height = options.height ?? 0.75, group = new THREE.Group()
  const wood = mat(options.color ?? '#a8703f')
  const top = outline(new THREE.Mesh(new THREE.BoxGeometry(width, 0.07, depth), wood), 0.02)
  top.position.y = height - 0.035
  group.add(top)
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, height - 0.07, 0.07), mat('#7a4a2a'))
    leg.position.set(x * (width / 2 - 0.08), (height - 0.07) / 2, z * (depth / 2 - 0.08))
    group.add(leg)
  }
  return shadowed(group)
}

/** A low stool or bench seat. */
function stool(height = 0.45, color = '#a8703f'): THREE.Group {
  const group = table({ width: 0.42, depth: 0.42, height, color })
  return group
}

/** A bowl about `width` metres across, open at the top; `fill` is the colour of what is in it (soup, rice), or false for empty. */
function bowl(options: { width?: number; color?: string; fill?: string | false } = {}): THREE.Group {
  const width = options.width ?? 0.3, r = width / 2, group = new THREE.Group()
  const profile = [[0.25, 0], [0.42, 0.04], [0.8, 0.3], [1, 0.62], [0.94, 0.62], [0.74, 0.32], [0.38, 0.1], [0, 0.08]].map(([x, y]) => new THREE.Vector2(x * r, y * r))
  group.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 28), mat(options.color ?? '#f4efe2', { side: THREE.DoubleSide, roughness: 0.5 })))
  if (options.fill !== false) {
    const inside = new THREE.Mesh(new THREE.CircleGeometry(r * 0.86, 24), mat(options.fill ?? '#c98a4a', { roughness: 0.6 }))
    inside.rotation.x = -Math.PI / 2
    inside.position.y = r * 0.5
    group.add(inside)
  }
  return shadowed(group)
}

/** A drinking glass; `fill` is the colour of the drink, or false for empty. */
function glass(options: { height?: number; fill?: string | false } = {}): THREE.Group {
  const height = options.height ?? 0.16, group = new THREE.Group()
  group.add(new THREE.Mesh(new THREE.CylinderGeometry(height * 0.3, height * 0.24, height, 18, 1, true), mat('#dff1f7', { transparent: true, opacity: 0.45, side: THREE.DoubleSide, roughness: 0.2 })))
  if (options.fill !== false) group.add(new THREE.Mesh(new THREE.CylinderGeometry(height * 0.27, height * 0.22, height * 0.7, 18), mat(options.fill ?? '#b5622a', { roughness: 0.4 })))
  group.children.forEach((c, i) => { c.position.y = i ? height * 0.37 : height / 2 })
  return group
}

/**
 * A street vendor's push cart (gerobak) about 1.6 m wide, its serving side toward +z: a box body on two wheels, a glass
 * case, a roof on four posts and a name board. `text` is the word on the board.
 */
function cart(options: { color?: string; roof?: string; text?: string } = {}): THREE.Group {
  const group = new THREE.Group(), paint = mat(options.color ?? '#1f8f86'), wood = mat('#7a4a2a')
  const body = outline(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 0.8), paint), 0.02)
  body.position.y = 0.75
  group.add(body)
  const counter = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 0.9), mat('#c98a4a'))
  counter.position.y = 1.08
  group.add(counter)
  const showcase = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.6), mat('#dff1f7', { transparent: true, opacity: 0.4, roughness: 0.2 }))
  showcase.position.set(0.4, 1.33, 0)
  group.add(showcase)
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.34, 18), mat('#b8bec6', { roughness: 0.35, metalness: 0.4 }))
  pot.position.set(-0.42, 1.28, 0)
  group.add(pot)
  for (const [x, z] of [[-0.78, -0.38], [0.78, -0.38], [-0.78, 0.38], [0.78, 0.38]]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.95, 0.05), wood)
    post.position.set(x, 1.57, z)
    group.add(post)
  }
  const roof = outline(new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 1.1), mat(options.roof ?? '#e2603a')), 0.02)
  roof.position.y = 2.08
  group.add(roof)
  for (const x of [-0.5, 0.5]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 20), mat('#2b2b30'))
    wheel.rotation.x = Math.PI / 2
    wheel.position.set(x, 0.28, 0.42)
    const other = wheel.clone()
    other.position.z = -0.42
    group.add(wheel, other)
  }
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 8), wood)
  handle.rotation.x = Math.PI / 2
  handle.position.set(-0.95, 0.95, 0)
  group.add(handle)
  if (options.text) {
    const sign = board(options.text, { width: 0.9, height: 0.3, color: '#fff4d6', ink: '#234b3a', post: 0 })
    sign.position.set(0, 0.6, 0.41)
    group.add(sign)
  }
  return shadowed(group)
}

/** A motorbike about 1.9 m long, its front toward +x. */
function motorbike(color = '#d9342b'): THREE.Group {
  const group = new THREE.Group(), tyre = mat('#2b2b30')
  for (const x of [-0.62, 0.62]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.07, 10, 22), tyre)
    wheel.position.set(x, 0.33, 0)
    group.add(wheel)
  }
  const body = outline(new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.7, 6, 14), mat(color, { roughness: 0.5 })), 0.03)
  body.rotation.z = Math.PI / 2
  body.position.set(-0.05, 0.62, 0)
  group.add(body)
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.26), mat('#2b2b30'))
  seat.position.set(-0.3, 0.84, 0)
  group.add(seat)
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 8), mat('#8d949c', { metalness: 0.4, roughness: 0.4 }))
  fork.position.set(0.55, 0.68, 0)
  fork.rotation.z = -0.35
  group.add(fork)
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.56, 8), tyre)
  bar.rotation.x = Math.PI / 2
  bar.position.set(0.44, 1.04, 0)
  group.add(bar)
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), mat('#fff1b0', { emissive: '#fff1b0', emissiveIntensity: 0.4 }))
  lamp.position.set(0.58, 0.92, 0)
  group.add(lamp)
  return shadowed(group)
}

/** A strip of asphalt road along x with a dashed centre line and kerbs, `length` by `width` metres. */
function road(length = 30, width = 5): THREE.Group {
  const group = new THREE.Group()
  const asphalt = new THREE.Mesh(new THREE.BoxGeometry(length, 0.04, width), mat('#4a4d55', { roughness: 0.95 }))
  asphalt.position.y = 0.02
  asphalt.receiveShadow = true
  group.add(asphalt)
  for (let x = -length / 2 + 1; x < length / 2; x += 2.4) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.01, 0.14), mat('#f4efe2'))
    dash.position.set(x, 0.045, 0)
    group.add(dash)
  }
  for (const z of [-width / 2 - 0.15, width / 2 + 0.15]) {
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(length, 0.16, 0.3), mat('#c9c4b8'))
    kerb.position.set(0, 0.08, z)
    kerb.castShadow = kerb.receiveShadow = true
    group.add(kerb)
  }
  return group
}

/** A two-storey shophouse (ruko) about 4 m wide with a striped awning and a name board, its front toward +z. */
function shop(options: { text?: string; wall?: string; awning?: string; floors?: number } = {}): THREE.Group {
  const group = new THREE.Group(), floors = Math.max(1, Math.min(3, options.floors ?? 2)), tall = 2.9 * floors
  const walls = outline(new THREE.Mesh(new THREE.BoxGeometry(4, tall, 3.4), mat(options.wall ?? '#f2e2c4')), 0.02)
  walls.position.y = tall / 2
  group.add(walls)
  const opening = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 0.06), mat('#3a2f2a'))
  opening.position.set(0, 1.05, 1.71)
  group.add(opening)
  for (let i = 0; i < 6; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 1.1), mat(i % 2 ? '#fbf6ea' : options.awning ?? '#d9433a'))
    stripe.position.set(-1.55 + i * 0.62, 2.45, 2.15)
    stripe.rotation.x = 0.28
    group.add(stripe)
  }
  for (let floor = 1; floor < floors; floor++) for (const x of [-1.1, 1.1]) {
    const window = new THREE.Mesh(new THREE.BoxGeometry(1, 1.1, 0.06), mat('#7fbfdc', { roughness: 0.3 }))
    window.position.set(x, 2.9 * floor + 1.5, 1.71)
    group.add(window)
  }
  if (options.text) {
    const sign = board(options.text, { width: 3.2, height: 0.6, color: '#23408e', ink: '#ffffff', post: 0 })
    sign.position.set(0, 2.75, 1.74)
    group.add(sign)
  }
  return shadowed(group)
}

/** A street lamp about `height` metres tall; its lamp glows. */
function streetLamp(height = 4): THREE.Group {
  const group = new THREE.Group(), metal = mat('#3a3f48', { roughness: 0.5 })
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, height, 10), metal)
  pole.position.y = height / 2
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.06), metal)
  arm.position.set(0.42, height, 0)
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), mat('#fff1b0', { emissive: '#ffe08a', emissiveIntensity: 1.2 }))
  lamp.position.set(0.85, height - 0.1, 0)
  group.add(pole, arm, lamp)
  return shadowed(group)
}

/**
 * A room seen from its open front (+z): a floor, a back wall and two side walls, with a window in the back wall and a
 * door in the left one. `width` by `depth` metres, walls `height` tall. Put it at the origin and stand people on its floor.
 */
function room(options: { width?: number; depth?: number; height?: number; wall?: string; floor?: string } = {}): THREE.Group {
  const width = options.width ?? 6, depth = options.depth ?? 5, height = options.height ?? 3, group = new THREE.Group()
  const wall = mat(options.wall ?? '#f0e2c8', { side: THREE.DoubleSide }), wood = mat('#7a4a2a')
  const floorTexture = canvasTexture(256, 256, (g) => {
    g.fillStyle = options.floor ?? '#c9955a'
    g.fillRect(0, 0, 256, 256)
    g.strokeStyle = 'rgba(70,38,16,0.35)'
    g.lineWidth = 2
    for (let y = 0; y <= 256; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke() }
  })
  floorTexture.wrapS = floorTexture.wrapT = THREE.RepeatWrapping
  floorTexture.repeat.set(width / 2, depth / 2)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat('#ffffff', { map: floorTexture }))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = 0.01
  floor.receiveShadow = true
  const back = new THREE.Mesh(new THREE.PlaneGeometry(width, height), wall)
  back.position.set(0, height / 2, -depth / 2)
  const left = new THREE.Mesh(new THREE.PlaneGeometry(depth, height), wall)
  left.rotation.y = Math.PI / 2
  left.position.set(-width / 2, height / 2, 0)
  const right = left.clone()
  right.rotation.y = -Math.PI / 2
  right.position.x = width / 2
  for (const side of [back, left, right]) side.receiveShadow = true
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 0.08), wood)
  frame.position.set(width * 0.2, height * 0.58, -depth / 2 + 0.03)
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.9), new THREE.MeshBasicMaterial({ color: '#a9dcf5' }))
  pane.position.set(width * 0.2, height * 0.58, -depth / 2 + 0.08)
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2, 0.9), wood)
  door.position.set(-width / 2 + 0.04, 1, -depth * 0.15)
  const skirting = new THREE.Mesh(new THREE.BoxGeometry(width, 0.12, 0.04), wood)
  skirting.position.set(0, 0.06, -depth / 2 + 0.03)
  group.add(floor, back, left, right, frame, pane, door, skirting)
  return group
}

/** Even indoor light for kit.room: a warm ceiling lamp and soft fill, with a plain background colour. Use instead of kit.sky indoors. */
function indoorLight(scene: THREE.Scene, renderer: THREE.WebGLRenderer | null, color = '#2a2530'): { lamp: THREE.PointLight; fill: THREE.HemisphereLight } {
  scene.background = new THREE.Color(color)
  const fill = new THREE.HemisphereLight(0xfff3df, 0x8a7460, 1.7)
  const lamp = new THREE.PointLight(0xffe2b0, 60, 30, 1.6)
  lamp.position.set(0, 2.7, 1)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(1024, 1024)
  lamp.shadow.bias = -0.002
  scene.add(fill, lamp)
  if (renderer) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1 }
  return { lamp, fill }
}

/**
 * A slab of ground cut open toward +z for an explanation shot: grass on top, soil below with stones in it. `width` by
 * `height` metres, its top at y = 0 so things planted on it sit at the surface. Put a potSection and roots in front of
 * its face (z a little above depth / 2).
 */
function soilSection(options: { width?: number; height?: number; depth?: number; soil?: string } = {}): THREE.Group {
  const width = options.width ?? 6, height = options.height ?? 3, depth = options.depth ?? 1.2, group = new THREE.Group()
  const face = canvasTexture(512, Math.round((512 * height) / width), (g) => {
    const w = g.canvas.width, h = g.canvas.height, random = seeded(41)
    const gradient = g.createLinearGradient(0, 0, 0, h)
    gradient.addColorStop(0, options.soil ?? '#8a5a34'); gradient.addColorStop(1, '#5e3a22')
    g.fillStyle = gradient
    g.fillRect(0, 0, w, h)
    for (let i = 0; i < 260; i++) {
      g.fillStyle = random() < 0.6 ? 'rgba(40,22,10,0.28)' : 'rgba(230,200,160,0.3)'
      const r = 2 + random() * 6
      g.beginPath(); g.ellipse(random() * w, random() * h, r, r * 0.7, random() * 3, 0, Math.PI * 2); g.fill()
    }
  })
  const block = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), [mat('#6b4428'), mat('#6b4428'), mat('#6fb04a'), mat('#5e3a22'), mat('#ffffff', { map: face }), mat('#6b4428')])
  block.position.y = -height / 2
  block.receiveShadow = true
  const turf = new THREE.Mesh(new THREE.BoxGeometry(width, 0.1, depth + 0.02), mat('#6fb04a'))
  turf.position.y = -0.05
  group.add(block, turf)
  return group
}

/**
 * A clay pot sliced in half, its open side toward +z, for showing what is inside: `setWater(level)` (0 empty to 1 full)
 * moves the water surface, so a level that falls over time is one call in render(t). `height` is the pot's height.
 */
function potSection(options: { height?: number; color?: string; water?: string } = {}): THREE.Group & { setWater(level: number): void } {
  const height = options.height ?? 1.2, group = new THREE.Group() as THREE.Group & { setWater(level: number): void }
  // Half outlines from the middle outward, as fractions of the height: the clay outside and the hollow inside.
  const outer: [number, number][] = [[0, 0], [0.16, 0], [0.3, 0.14], [0.34, 0.36], [0.28, 0.6], [0.14, 0.76], [0.12, 0.9], [0.17, 1]]
  const inner: [number, number][] = [[0, 0.05], [0.13, 0.05], [0.26, 0.16], [0.3, 0.36], [0.24, 0.6], [0.1, 0.76], [0.08, 0.9], [0.13, 1]]
  // A flat shape from a half outline and its mirror image.
  const sheet = (half: [number, number][], color: THREE.ColorRepresentation, z: number, opacity = 1): THREE.Mesh => {
    const points = [...half.map(([x, y]) => new THREE.Vector2(x * height, y * height)), ...half.slice().reverse().map(([x, y]) => new THREE.Vector2(-x * height, y * height))]
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(points)), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: opacity < 1, opacity }))
    mesh.position.z = z
    return mesh
  }
  // The back half of the pot gives the slice some depth; the cut itself is drawn flat like a diagram.
  const back = new THREE.Mesh(new THREE.LatheGeometry(outer.map(([x, y]) => new THREE.Vector2(x * height, y * height)), 28, Math.PI / 2, Math.PI), mat(options.color ?? '#c2643a', { side: THREE.DoubleSide, roughness: 0.9 }))
  group.add(back, sheet(outer, '#a9532f', 0.002), sheet(inner, '#3a241a', 0.004))
  let water: THREE.Mesh | null = null
  group.setWater = (level: number): void => {
    if (water) { group.remove(water); water.geometry.dispose() }
    water = null
    if (level <= 0.01) return
    // The hollow's outline up to the water line, with the point where the line meets the wall.
    const top = 0.05 + clamp01(level) * 0.7, half: [number, number][] = []
    for (let i = 0; i < inner.length; i++) {
      const [x, y] = inner[i]
      if (y <= top) { half.push([x, y]); continue }
      const [x0, y0] = inner[i - 1]
      half.push([x0 + ((x - x0) * (top - y0)) / Math.max(1e-6, y - y0), top])
      break
    }
    water = sheet(half, options.water ?? '#3aa0e0', 0.006, 0.9)
    group.add(water)
  }
  group.setWater(0.6)
  return group
}

/** A root system hanging down from the origin, about `depth` metres deep, flat toward +z for a section view. */
function roots(depth = 1.4, color = '#e8dcc0'): THREE.Group {
  const group = new THREE.Group(), random = seeded(17), material = mat(color)
  const grow = (x: number, y: number, angle: number, length: number, thick: number, level: number): void => {
    const piece = new THREE.Mesh(new THREE.CylinderGeometry(thick * 0.6, thick, length, 6), material)
    piece.position.set(x + Math.sin(angle) * length / 2, y - Math.cos(angle) * length / 2, 0)
    piece.rotation.z = angle
    group.add(piece)
    if (level >= 3) return
    const ex = x + Math.sin(angle) * length, ey = y - Math.cos(angle) * length
    for (const turn of [-0.5 - random() * 0.4, 0.4 + random() * 0.5]) grow(ex, ey, angle + turn, length * 0.68, thick * 0.62, level + 1)
  }
  grow(0, 0, 0, depth * 0.42, depth * 0.035, 0)
  return group
}

/**
 * Drops travelling along a path, for water seeping or anything flowing: `points` are [x, y, z] in order, and
 * `set(phase)` moves the drops along it (phase grows with time, for example t * 0.4; it wraps by itself).
 */
function flow(points: [number, number, number][], options: { count?: number; color?: string; size?: number } = {}): THREE.Group & { set(phase: number): void } {
  const group = new THREE.Group() as THREE.Group & { set(phase: number): void }
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)))
  const count = options.count ?? 8, material = new THREE.MeshBasicMaterial({ color: options.color ?? '#5cc0ff' })
  const drops = Array.from({ length: count }, () => new THREE.Mesh(new THREE.SphereGeometry(options.size ?? 0.05, 10, 8), material))
  group.add(...drops)
  group.set = (phase: number): void => { drops.forEach((drop, i) => drop.position.copy(curve.getPointAt((((phase + i / count) % 1) + 1) % 1))) }
  group.set(0)
  return group
}

/**
 * A flat plate of text to fix on a thing (a price on a cart, a name on a pot, a count beside a diagram), so words and
 * numbers live in the scene instead of floating over it. `title` adds a coloured band on top, as on a calendar page.
 * set(text) rewrites it, so a number can count through a beat. Up to three lines, split with \n. `passing` marks a
 * sign that is only set dressing, which the read-time check then leaves alone.
 */
function label(text: string, options: { width?: number; height?: number; color?: string; ink?: string; title?: string; accent?: string; passing?: boolean } = {}): THREE.Group & { set(text: string): void } {
  const width = options.width ?? 1.4, height = options.height ?? 0.5, group = new THREE.Group()
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = Math.max(64, Math.round((768 * height) / width))
  const g = canvas.getContext('2d')!
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  let shown: string | null = null
  const font = (size: number): string => `800 ${size}px "Poppins", "Segoe UI", sans-serif`
  const write = (line: string, y: number, room: number, color: string): void => {
    let size = room
    g.font = font(size)
    const fit = (canvas.width * 0.88) / Math.max(1, g.measureText(line).width)
    if (fit < 1) { size *= fit; g.font = font(size) }
    g.fillStyle = color
    g.fillText(line, canvas.width / 2, y)
  }
  const set = (value: string): void => {
    if (value === shown) return
    shown = value
    const w = canvas.width, h = canvas.height
    g.fillStyle = options.color ?? '#fbe9b8'
    g.fillRect(0, 0, w, h)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    let top = 0
    if (options.title) {
      top = h * 0.26
      g.fillStyle = options.accent ?? '#d2232a'
      g.fillRect(0, 0, w, top)
      write(options.title, top / 2, top * 0.62, '#fff4e0')
    }
    const lines = String(value).split('\n').slice(0, 3), room = (h - top) / lines.length
    lines.forEach((line, i) => write(line, top + room * (i + 0.5), room * (i === 0 && lines.length > 1 ? 0.62 : 0.74), options.ink ?? '#2a1a12'))
    texture.needsUpdate = true
  }
  set(text)
  const back = new THREE.Mesh(new THREE.BoxGeometry(width + 0.07, height + 0.07, 0.03), new THREE.MeshBasicMaterial({ color: INK }))
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture }))
  plate.position.z = 0.02
  group.add(back, plate)
  kitLabels.push({ plate, width, height, passing: options.passing === true, text: () => shown ?? '' })
  return Object.assign(group, { set })
}

/**
 * The wall of an explainer insert: a flat patterned backdrop, upright and facing +z with its middle at the origin,
 * unlit so the diagram in front of it reads like a printed page. Stand it far from the story's set, add the diagram's
 * pieces to it a little in front (z 0.1 or more), and film it with kit.shot(..., 'explainer_insert', backdrop).
 */
function explainer(options: { width?: number; height?: number; color?: string; pattern?: 'checker' | 'plain' | 'soil' } = {}): THREE.Group {
  const width = options.width ?? 18, height = options.height ?? 30, color = new THREE.Color(options.color ?? '#e0a544')
  const pattern = options.pattern ?? 'checker', rand = seeded(11)
  const texture = canvasTexture(256, 256, (g) => {
    g.fillStyle = `#${color.getHexString()}`
    g.fillRect(0, 0, 256, 256)
    g.fillStyle = `#${color.clone().multiplyScalar(0.86).getHexString()}`
    if (pattern === 'checker') { g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128) }
    else if (pattern === 'soil') for (let i = 0; i < 40; i++) { g.beginPath(); g.ellipse(rand() * 256, rand() * 256, 3 + rand() * 7, 2 + rand() * 4, 0, 0, Math.PI * 2); g.fill() }
  })
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(width / (pattern === 'soil' ? 3 : 1.2), height / (pattern === 'soil' ? 3 : 1.2))
  const group = new THREE.Group()
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture })))
  return group
}

/**
 * A brick cut open, flat and facing +z with its middle at the origin: its pores show as dark specks, and setHeat(0..1)
 * makes the pores and the body glow, for showing heat soaked up and given back slowly.
 */
function brickSection(options: { width?: number; height?: number; color?: string } = {}): THREE.Group & { setHeat(level: number): void } {
  const width = options.width ?? 3, height = options.height ?? 1.3, rand = seeded(7)
  const w = 768, h = Math.round((768 * height) / width)
  const pores = Array.from({ length: 70 }, () => [40 + rand() * (w - 80), 40 + rand() * (h - 80), 5 + rand() * 11])
  const shape = (g: CanvasRenderingContext2D): void => { g.beginPath(); g.roundRect(8, 8, w - 16, h - 16, 26) }
  const cold = canvasTexture(w, h, (g) => {
    shape(g); g.fillStyle = options.color ?? '#c4502c'; g.fill()
    g.lineWidth = 14; g.strokeStyle = '#1c1620'; g.stroke()
    g.fillStyle = '#6e2412'
    for (const [x, y, r] of pores) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill() }
  })
  const hot = canvasTexture(w, h, (g) => {
    shape(g); g.fillStyle = 'rgba(255,170,30,0.62)'; g.fill()
    for (const [x, y, r] of pores) {
      const halo = g.createRadialGradient(x, y, 0, x, y, r * 2.6)
      halo.addColorStop(0, 'rgba(255,250,200,1)'); halo.addColorStop(0.4, 'rgba(255,225,90,0.9)'); halo.addColorStop(1, 'rgba(255,200,40,0)')
      g.fillStyle = halo; g.beginPath(); g.arc(x, y, r * 2.6, 0, Math.PI * 2); g.fill()
    }
  })
  const group = new THREE.Group()
  const glow = new THREE.MeshBasicMaterial({ map: hot, transparent: true, opacity: 0, depthWrite: false })
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: cold, transparent: true }))
  const warm = new THREE.Mesh(new THREE.PlaneGeometry(width, height), glow)
  warm.position.z = 0.01
  group.add(face, warm)
  return Object.assign(group, { setHeat(level: number) { glow.opacity = clamp01(level) } })
}

/**
 * Rising heat (or steam, or a smell): wavy lines with arrowheads on a flat sheet facing +z, its bottom edge at the
 * origin. set(phase, amount) moves them upward as phase grows (t * 0.5 is a calm rise) and fades them with amount 0..1,
 * so heat given off slowly is a small amount held for a long beat.
 */
function heat(width = 2, height = 1.4, color = '#ff8a2a'): THREE.Group & { set(phase: number, amount?: number): void } {
  const texture = canvasTexture(256, 256, (g) => {
    g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 12; g.lineCap = 'round'
    for (const cx of [43, 128, 213]) {
      g.beginPath()
      for (let y = 256; y >= 0; y -= 4) { const x = cx + Math.sin((y / 256) * Math.PI * 2) * 16; if (y === 256) g.moveTo(x, y); else g.lineTo(x, y) }
      g.stroke()
      g.beginPath(); g.moveTo(cx - 20, 84); g.lineTo(cx + 6, 46); g.lineTo(cx + 30, 86); g.closePath(); g.fill()
    }
  })
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(Math.max(1, Math.round(width / 1.4)), Math.max(1, Math.round(height / 1.4)))
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false })
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material)
  sheet.position.y = height / 2
  const group = new THREE.Group()
  group.add(sheet)
  return Object.assign(group, { set(phase: number, amount = 1) { texture.offset.y = phase % 1; material.opacity = clamp01(amount) } })
}

/** A clock face, flat and facing +z with its middle at the origin; set(hours) turns the hand, for time passing in a beat. */
function dial(size = 1.2, options: { color?: string; ink?: string } = {}): THREE.Group & { set(hours: number): void } {
  const ink = options.ink ?? '#2a1a12'
  const texture = canvasTexture(256, 256, (g) => {
    g.beginPath(); g.arc(128, 128, 116, 0, Math.PI * 2); g.fillStyle = options.color ?? '#fbe9b8'; g.fill()
    g.lineWidth = 12; g.strokeStyle = ink; g.stroke()
    g.lineWidth = 8; g.lineCap = 'round'
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.moveTo(128 + Math.sin(a) * 92, 128 - Math.cos(a) * 92); g.lineTo(128 + Math.sin(a) * 104, 128 - Math.cos(a) * 104); g.stroke() }
  })
  const group = new THREE.Group(), hand = new THREE.Group()
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: texture, transparent: true })))
  const needle = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.06, size * 0.36), new THREE.MeshBasicMaterial({ color: ink }))
  needle.position.y = size * 0.16
  hand.position.z = 0.01
  hand.add(needle)
  group.add(hand)
  return Object.assign(group, { set(hours: number) { hand.rotation.z = -(hours / 12) * Math.PI * 2 } })
}

/**
 * The materials of a thing, each made its own on first use so that changing one does not change everything else built
 * with it, and its outline shells: those are left alone (a copy loses the push along the normals that makes them a
 * line) and are hidden while the thing is cut open or seen through, when their inside would show as a black slab.
 */
function ownMaterials(thing: THREE.Object3D): { materials: THREE.Material[]; shells: THREE.Object3D[] } {
  const materials: THREE.Material[] = [], shells: THREE.Object3D[] = []
  thing.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || !mesh.material) return
    if (!Array.isArray(mesh.material) && mesh.material.side === THREE.BackSide && (mesh.material as THREE.MeshBasicMaterial).isMeshBasicMaterial) { shells.push(mesh); return }
    if (!mesh.userData.kitOwn) { mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone(); mesh.userData.kitOwn = true }
    materials.push(...(Array.isArray(mesh.material) ? mesh.material : [mesh.material]))
  })
  return { materials, shells }
}

/**
 * Cuts any solid open so its inside shows: the half toward +z (or +x, +y) is not drawn. set(amount) slides the cut in
 * from nothing (0) to the middle (1). The general form of soilSection and potSection, for things the kit has no
 * ready-made section of.
 */
function cutaway(thing: THREE.Object3D, renderer: THREE.WebGLRenderer, options: { axis?: 'x' | 'y' | 'z' } = {}): { set(amount: number): void } {
  renderer.localClippingEnabled = true
  const axis = options.axis ?? 'z', plane = new THREE.Plane(new THREE.Vector3(axis === 'x' ? -1 : 0, axis === 'y' ? -1 : 0, axis === 'z' ? -1 : 0), 0)
  const { materials, shells } = ownMaterials(thing), box = new THREE.Box3()
  for (const material of materials) { material.clippingPlanes = [plane]; material.side = THREE.DoubleSide; material.clipShadows = true }
  const set = (amount: number): void => {
    thing.updateWorldMatrix(true, true)
    box.setFromObject(thing)
    const low = box.min[axis], high = box.max[axis], u = clamp01(amount)
    plane.constant = high + 0.01 - (high - low) * 0.5 * u
    for (const shell of shells) shell.visible = u <= 0.01
  }
  set(1)
  return { set }
}

/** Makes a thing see-through (amount 0..1) so what is inside it shows while it stays whole. */
function xray(thing: THREE.Object3D, amount: number): void {
  const { materials, shells } = ownMaterials(thing), u = clamp01(amount)
  for (const material of materials) { material.transparent = u > 0.01; material.opacity = 1 - 0.78 * u; material.depthWrite = u < 0.5 }
  for (const shell of shells) shell.visible = u <= 0.01
}

/** Turns a thing into a dark shape (amount 1) and back to its colours (0): a question first, its answer after. */
function silhouette(thing: THREE.Object3D, amount: number): void {
  const dark = new THREE.Color(INK), u = clamp01(amount)
  for (const material of ownMaterials(thing).materials as (THREE.Material & { color?: THREE.Color })[]) {
    if (!material.color) continue
    material.userData.kitColor ??= material.color.clone()
    material.color.copy(material.userData.kitColor as THREE.Color).lerp(dark, u)
  }
}

/** Makes the part being talked about glow and pulse a little (amount 0..1). */
function highlight(thing: THREE.Object3D, amount: number, color: THREE.ColorRepresentation = '#ffd34d'): void {
  const u = clamp01(amount)
  for (const material of ownMaterials(thing).materials as (THREE.Material & { emissive?: THREE.Color; emissiveIntensity?: number })[]) {
    if (!material.emissive) continue
    material.emissive.set(color)
    material.emissiveIntensity = u * (0.55 + 0.2 * Math.sin(clock * 6))
  }
}

/** Moves the parts of a group apart from its middle (amount 0 together, 1 apart by `spread` metres), for what a thing is made of. */
function explode(group: THREE.Object3D, amount: number, spread = 1): void {
  const middle = new THREE.Vector3()
  for (const part of group.children) { part.userData.kitHome ??= part.position.clone(); middle.add(part.userData.kitHome as THREE.Vector3) }
  middle.divideScalar(Math.max(1, group.children.length))
  group.children.forEach((part, i) => {
    const home = part.userData.kitHome as THREE.Vector3, way = home.clone().sub(middle)
    // A part that sits at the middle has no direction of its own; it is lifted, each a little differently.
    if (way.lengthSq() < 1e-6) way.set(Math.sin(i * 2.4) * 0.3, 1, Math.cos(i * 2.4) * 0.3)
    part.position.copy(home).addScaledVector(way.normalize(), spread * clamp01(amount))
  })
}

/**
 * A flat cloud of dots for what is too small to see (heat, air, water, smell), facing +z with its middle at the
 * origin. set(phase, energy, drift): phase is t times a speed, energy 0..1 is how hard the dots shake, and drift
 * [x, y] carries them steadily that way, wrapping inside the box.
 */
function particles(options: { count?: number; width?: number; height?: number; color?: THREE.ColorRepresentation; size?: number; seed?: number } = {}): THREE.Group & { set(phase: number, energy?: number, drift?: [number, number]): void } {
  const count = Math.min(160, options.count ?? 60), width = options.width ?? 1, height = options.height ?? 1, group = new THREE.Group()
  const random = seeded(options.seed ?? 7), material = new THREE.MeshBasicMaterial({ color: options.color ?? '#ff7a1a' }), shape = new THREE.CircleGeometry(options.size ?? 0.045, 12)
  const dots = Array.from({ length: count }, () => {
    const dot = new THREE.Mesh(shape, material)
    group.add(dot)
    return { dot, x: random() - 0.5, y: random() - 0.5, a: random() * 6.28, f: 2 + random() * 3 }
  })
  const wrap = (v: number): number => v - Math.floor(v + 0.5)
  const set = (phase: number, energy = 1, drift: [number, number] = [0, 0]): void => {
    for (const p of dots) {
      const shake = 0.05 * clamp01(energy)
      p.dot.position.set((wrap(p.x + drift[0] * phase) + Math.sin(phase * p.f + p.a) * shake) * width, (wrap(p.y + drift[1] * phase) + Math.cos(phase * p.f * 1.3 + p.a) * shake) * height, 0)
    }
  }
  set(0)
  return Object.assign(group, { set })
}

const X_AXIS = new THREE.Vector3(1, 0, 0)
/** An arrow from one point to another; set(progress) draws it out from its start, so it grows as the cause reaches the effect. */
function arrow(from: [number, number, number], to: [number, number, number], options: { color?: THREE.ColorRepresentation; width?: number } = {}): THREE.Group & { set(progress: number): void } {
  const a = new THREE.Vector3(...from), way = new THREE.Vector3(...to).sub(a), length = Math.max(0.05, way.length()), width = options.width ?? 0.07, group = new THREE.Group()
  const material = new THREE.MeshBasicMaterial({ color: options.color ?? '#d2232a' }), tip = Math.min(length * 0.4, width * 3.2)
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(1, width, width * 0.5), material), head = new THREE.Mesh(new THREE.ConeGeometry(width * 1.6, tip, 16), material)
  head.rotation.z = -Math.PI / 2
  group.add(shaft, head)
  group.position.copy(a)
  group.quaternion.setFromUnitVectors(X_AXIS, way.normalize())
  const set = (progress: number): void => {
    const reach = length * clamp01(progress), body = Math.max(0.001, reach - tip)
    group.visible = reach > tip * 0.6
    shaft.scale.x = body
    shaft.position.x = body / 2
    head.position.x = body + tip / 2
  }
  set(1)
  return Object.assign(group, { set })
}

/** A dimension line between two points with a short text, for a size or a distance compared with something known. */
function measure(from: [number, number, number], to: [number, number, number], text: string, options: { color?: THREE.ColorRepresentation } = {}): THREE.Group {
  const a = new THREE.Vector3(...from), way = new THREE.Vector3(...to).sub(a), length = Math.max(0.05, way.length()), group = new THREE.Group(), rule = new THREE.Group()
  const material = new THREE.MeshBasicMaterial({ color: options.color ?? INK })
  const bar = new THREE.Mesh(new THREE.BoxGeometry(length, 0.03, 0.03), material)
  bar.position.x = length / 2
  rule.add(bar)
  for (const x of [0, length]) { const tick = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.24, 0.03), material); tick.position.x = x; rule.add(tick) }
  const upright = Math.abs(way.clone().normalize().y) > 0.7
  rule.quaternion.setFromUnitVectors(X_AXIS, way.clone().normalize())
  const plate = label(text, { width: Math.max(0.7, Math.min(1.5, text.length * 0.16)), height: 0.3 })
  plate.position.copy(way).multiplyScalar(0.5).add(new THREE.Vector3(upright ? 0.55 : 0, upright ? 0 : 0.3, 0.03))
  group.add(rule, plate)
  group.position.copy(a)
  return group
}

/** Up to five stages down a rail, flat and facing +z; set(progress) brings them in one after another (0 none, 1 all). */
function timeline(steps: string[], options: { height?: number; color?: THREE.ColorRepresentation } = {}): THREE.Group & { set(progress: number): void } {
  const list = steps.slice(0, 5), height = options.height ?? 3.2, group = new THREE.Group(), gap = list.length > 1 ? height / (list.length - 1) : 0
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, list.length > 1 ? height : 0.3, 0.02), new THREE.MeshBasicMaterial({ color: INK }))
  rail.position.x = -0.95
  group.add(rail)
  const rows = list.map((text, i) => {
    const row = new THREE.Group(), dot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 24), new THREE.MeshBasicMaterial({ color: options.color ?? '#d2232a' }))
    row.position.y = list.length > 1 ? height / 2 - i * gap : 0
    dot.position.set(-0.95, 0, 0.03)
    const plate = label(text, { width: 1.5, height: 0.36 })
    plate.position.set(0.02, 0, 0.02)
    row.add(dot, plate)
    group.add(row)
    return row
  })
  const set = (progress: number): void => rows.forEach((row, i) => {
    const u = clamp01(clamp01(progress) * list.length - i)
    row.visible = u > 0.02
    row.scale.setScalar(0.6 + 0.4 * u)
  })
  set(1)
  return Object.assign(group, { set })
}

/**
 * A small label joined by a line to the thing it names. It follows the thing as it moves and always faces the lens,
 * so text sits beside what it explains instead of on a panel of its own. Add it to the scene, not to the thing.
 */
function callout(target: THREE.Object3D, text: string, options: Parameters<typeof label>[1] & { offset?: [number, number, number] } = {}): THREE.Group & { set(text: string): void } {
  const plate = label(text, { width: Math.max(0.7, Math.min(1.5, text.length * 0.16)), height: 0.32, ...options }), group = new THREE.Group()
  const [ox, oy, oz] = options.offset ?? [0.7, 0.6, 0]
  const line = new THREE.Mesh(new THREE.BoxGeometry(1, 0.025, 0.025), new THREE.MeshBasicMaterial({ color: INK }))
  group.add(line, plate)
  const at = new THREE.Vector3(), spot = new THREE.Vector3(), to = new THREE.Vector3()
  kitHolds.push((camera) => {
    if (!group.parent) return
    target.getWorldPosition(at)
    group.position.copy(group.parent.worldToLocal(spot.set(at.x + ox, at.y + oy, at.z + oz)))
    if (camera) plate.quaternion.copy(camera.quaternion)
    group.updateWorldMatrix(true, false)
    group.worldToLocal(to.copy(at))
    const length = to.length()
    line.visible = length > 0.2
    line.position.copy(to).multiplyScalar(0.5)
    line.scale.x = Math.max(0.01, length - 0.12)
    line.quaternion.setFromUnitVectors(X_AXIS, to.normalize())
    group.updateMatrixWorld(true)
  })
  return Object.assign(group, { set: plate.set })
}

/**
 * Draws two views in one picture, for two conditions compared (with and without, before and after): one above the
 * other in a portrait frame, side by side in a landscape one, the first on top or on the left. Call it in place of
 * renderer.render, after a kit.shot for each camera.
 */
function splitScreen(renderer: THREE.WebGLRenderer, first: [THREE.Scene, THREE.PerspectiveCamera], second: [THREE.Scene, THREE.PerspectiveCamera], options: { gap?: number; color?: THREE.ColorRepresentation } = {}): void {
  const size = renderer.getSize(new THREE.Vector2()), tall = size.y >= size.x, gap = options.gap ?? Math.round(Math.min(size.x, size.y) * 0.008)
  const wide = tall ? size.x : (size.x - gap) / 2, high = tall ? (size.y - gap) / 2 : size.y
  const before = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha()
  renderer.setScissorTest(false)
  renderer.setViewport(0, 0, size.x, size.y)
  renderer.setClearColor(options.color ?? INK, 1)
  renderer.clear()
  renderer.setClearColor(before, alpha)
  renderer.setScissorTest(true)
  ;[first, second].forEach(([scene, camera], i) => {
    const x = tall ? 0 : i * (wide + gap), y = tall ? (1 - i) * (high + gap) : 0
    renderer.setViewport(x, y, wide, high)
    renderer.setScissor(x, y, wide, high)
    camera.aspect = wide / high
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
  })
  renderer.setScissorTest(false)
  renderer.setViewport(0, 0, size.x, size.y)
}

/** Moves the sun kit.sky returned across the sky for an hour of the day (6 sunrise, 12 noon, 18 sunset), for time passing. */
function daylight(lights: { sun: THREE.DirectionalLight; fill: THREE.HemisphereLight }, hours: number): void {
  const angle = ((hours - 6) / 12) * Math.PI, day = clamp01(Math.sin(angle))
  lights.sun.userData.kitPower ??= lights.sun.intensity
  lights.fill.userData.kitPower ??= lights.fill.intensity
  lights.sun.position.set(Math.cos(angle) * 12, Math.max(0.8, Math.sin(angle) * 12), 6)
  lights.sun.intensity = (lights.sun.userData.kitPower as number) * (0.1 + 0.9 * day)
  lights.fill.intensity = (lights.fill.userData.kitPower as number) * (0.35 + 0.65 * day)
}

type ShotTarget = THREE.Object3D | THREE.Vector3 | [number, number, number]
const sightline = new THREE.Ray(), bounds = new THREE.Box3(), reached = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)
// Half the width of the cone in front of a face that the lens may stand in.
const CONE = Math.PI / 4
const pointOf = (target: ShotTarget): THREE.Vector3 =>
  Array.isArray(target) ? new THREE.Vector3(...target) : target instanceof THREE.Vector3 ? target.clone() : target.getWorldPosition(new THREE.Vector3())

/**
 * One camera move for one beat of narration, between `start` and `end` seconds, aimed at `target` (a thing, a hand, a
 * head, or [x, y, z]). The move is chosen by what the line is about, and the lens never stands still: every type keeps
 * travelling for the whole beat.
 *
 * - action_close_up_follow: closes in on the tool or thing a hand is working with, following it as it moves.
 * - lateral_pan_reveal: slides sideways from `target` to `options.to` (from one person, past what divides them, to another).
 * - medium_reaction_push: a slow push toward a face while the body gestures.
 * - cutaway_vertical_dive: sinks from above the ground down to `target` below it, for what is hidden underneath.
 * - crane_pull_back: rises and pulls away to show the whole place.
 *
 * `side` is the angle round the target the lens stands at, in radians from the front of the thing filmed (0 is
 * straight in front of a person or of a kit thing's +z side, positive toward its left as seen from the lens);
 * `distance` is how far it starts.
 */
function shot(camera: THREE.PerspectiveCamera, t: number, start: number, end: number, type: string, target: ShotTarget, options: { to?: ShotTarget; side?: number; distance?: number; fromBehind?: boolean; frame?: 'face' | 'object' | 'both' | 'detail' } = {}): void {
  const raw = clamp01((t - start) / Math.max(1e-6, end - start))
  // Held things are stood upright and every position brought up to date first: the lens is placed from where things
  // are in this frame, and a matrix left over from the frame drawn before made the same t give two pictures.
  for (const drive of kitDrivers) drive()
  for (const steady of kitHolds) steady(camera)
  if (!Array.isArray(target) && !(target instanceof THREE.Vector3)) target.updateWorldMatrix(true, true)
  const a = pointOf(target), b = options.to ? pointOf(options.to) : a
  // Everyone on stage: the child of the scene each person belongs to, and the way their face points.
  // Background people have no say in where the lens stands, unless one of them is what is being filmed: they walk,
  // and a lens that followed their faces or stepped round them leapt in the middle of a beat.
  const filmedExtra = (root: THREE.Object3D): boolean => { for (let o: THREE.Object3D | null = Array.isArray(target) || target instanceof THREE.Vector3 ? null : target; o; o = o.parent) if (o === root) return true; return false }
  const cast = kitPeople.flatMap(({ head, extra: background, root }) => {
    if (background && !filmedExtra(root)) return []
    let top: THREE.Object3D = head
    for (let o: THREE.Object3D | null = head; o; o = o.parent) { if (!o.visible) return []; if (o.parent && !o.parent.parent) top = o }
    const stage = top.parent
    if (!stage || !(stage as THREE.Scene).isScene) return []
    return [{ head, top, stage }]
  })
  // The thing filmed and the scene it stands in, for checking that nothing stands between it and the lens.
  let own: THREE.Object3D | null = null
  if (!Array.isArray(target) && !(target instanceof THREE.Vector3)) {
    own = target
    while (own.parent && own.parent.parent) own = own.parent
  }
  const world: THREE.Object3D | null = own?.parent ?? cast[0]?.stage ?? null
  // The target is a head, or part of one: the shot is of a face.
  let facing = false
  if (own) for (let o: THREE.Object3D | null = target as THREE.Object3D; o; o = o.parent) if (kitPeople.some((p) => p.head === o)) facing = true
  const blocked = (look: THREE.Vector3, from: THREE.Vector3): boolean => {
    if (!world) return false
    // A bowl lifted to the chest hid the chin of the seller it belonged to in a shot of his face: the things a person
    // holds count as in the way of their own head, tested to the middle of the face and to the chin.
    if (facing && own) for (const chin of [0, 0.32]) {
      const point = look.clone().setY(look.y - chin), ray = from.clone().sub(point), far = ray.length()
      sightline.set(point, ray.normalize())
      if (kitHeld.some((h) => h.owner === own && h.thing.visible && !!sightline.intersectBox(bounds.setFromObject(h.thing), reached) && reached.distanceTo(point) < far)) return true
    }
    const way = from.clone().sub(look), length = way.length()
    sightline.set(look, way.normalize())
    // Whole things are tested by their box, not by their triangles: a ray slips between the rails of a fence and
    // past the tip of a roof, and the picture is still filmed through them.
    return world.children.some((thing) => {
      if (thing === own || !thing.visible || thing.userData.kitExtra) return false
      const box = bounds.setFromObject(thing)
      // The ground, a road, a sky dome or a room hold the whole shot; they are not in its way. A cart the person leans
      // on does count, though the hand filmed is inside its box.
      if (box.isEmpty() || box.max.y - box.min.y < 0.3 || (box.containsPoint(look) && box.containsPoint(from))) return false
      const hit = sightline.intersectBox(box, reached)
      return !!hit && hit.distanceTo(look) < length
    })
  }
  const flat = (o: THREE.Object3D): THREE.Vector3 => { const d = o.getWorldDirection(new THREE.Vector3()); d.y = 0; return d.lengthSq() > 1e-6 ? d.normalize() : d.set(0, 0, 1) }
  // The hero is the person filmed, or the one nearest to the point looked at.
  // Someone far from what is filmed (the people on the set while the lens is at a diagram or a thing shown apart) has
  // no say in where the lens stands: a pan across a thing once followed the face of a person eighty metres away.
  const near = cast.slice().sort((p, q) => p.head.getWorldPosition(new THREE.Vector3()).distanceTo(a) - q.head.getWorldPosition(new THREE.Vector3()).distanceTo(a))[0]
  const hero = cast.find((p) => p.top === own) ?? (near && near.head.getWorldPosition(new THREE.Vector3()).distanceTo(a) < 12 ? near : undefined)
  const close = type === 'action_close_up_follow' || type === 'medium_reaction_push'
  // The lens stands in front of what it films, measured from the way the thing faces and not from the world's +z:
  // in the first real scene every person happened to face away from +z and each shot showed the back of a white head.
  let front = own ? Math.atan2(flat(own).x, flat(own).z) : 0
  const person = !!hero && (hero.top === own || !own)
  const diagram = type === 'cutaway_vertical_dive' || type === 'explainer_insert'
  if (hero && (!close || !own) && !diagram) {
    // A wide shot ends on the side most faces point to, the hero's counting double. When people face each other the
    // faces cancel out; the lens then takes the edge of the hero's cone, on the side nearer +z so it stays put.
    const sum = new THREE.Vector3()
    for (const p of cast) sum.addScaledVector(flat(p.head), p === hero ? 2 : 1)
    const mine = flat(hero.head), forward = Math.atan2(mine.x, mine.z)
    if (sum.length() / (cast.length + 1) > 0.5) front = Math.atan2(sum.x, sum.z)
    else front = Math.cos(forward + CONE) >= Math.cos(forward - CONE) ? forward + CONE : forward - CONE
  }
  if (options.fromBehind) front += Math.PI
  // A person is filmed from inside the cone in front of the face (45 degrees each way), never in profile or from behind.
  const cone = (offset: number): number => (person || hero?.top === own) && !diagram ? Math.max(-CONE, Math.min(CONE, offset)) : offset
  const offset = options.side ?? (diagram ? 0 : 0.45)
  // A hand or a thing held, filmed with its holder: the head of the person it belongs to, unless the head is the target.
  let holder: THREE.Object3D | null = null
  if (hero && hero.top === own && !Array.isArray(target) && !(target instanceof THREE.Vector3)) {
    holder = hero.head
    for (let o: THREE.Object3D | null = target; o; o = o.parent) if (o === hero.head) holder = null
  }
  // What the picture has to show of someone holding a thing: the face, the thing with its holder (both), the thing
  // large with the face out of the picture (object), or the thing alone (detail). A portrait frame is too narrow to
  // hold a whole head and a small thing in one close shot, so the last two are inserts: the lens stands above and
  // in front and looks down at the thing, at the first height from which the holder's head is wholly outside the
  // frame. When the arm is held so that no height works, the shot falls back to both and says so.
  const asked = options.frame ?? (type === 'medium_reaction_push' ? 'face' : 'both')
  let used: string = asked
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
  let insert: { reach: number; dir: THREE.Vector3; look: THREE.Vector3 } | null = null
  if (type === 'action_close_up_follow' && holder && (asked === 'object' || asked === 'detail')) {
    const head = holder.getWorldPosition(new THREE.Vector3()), skull = 0.46 * holder.getWorldScale(new THREE.Vector3()).x
    const box = new THREE.Box3().setFromObject(target as THREE.Object3D), size = box.getSize(new THREE.Vector3())
    const look = box.isEmpty() ? a.clone() : box.getCenter(new THREE.Vector3()), radius = Math.max(0.12, Math.max(size.x, size.y, size.z) / 2)
    const view = front + cone(offset * 0.6 + 0.2), apart = head.clone().sub(look), gap = apart.length()
    let best = Infinity
    for (const fill of asked === 'detail' ? [0.8, 0.62] : [0.55]) {
      const reach = Math.max(0.8, Math.min(2.6, radius / (fill * half * Math.min(1, camera.aspect))))
      for (const rise of [0.6, 0.9, 0.3]) {
        // The lens looks across the line from the thing to the head, which puts the head as far from the middle of
        // the picture as it can be. A kit head is nearly a metre wide and a hand is seldom farther from it than
        // that, so any other direction leaves half a face in the frame.
        const dir = new THREE.Vector3(Math.sin(view) * Math.cos(rise), Math.sin(rise), Math.cos(view) * Math.cos(rise))
        if (gap > 1e-3) dir.addScaledVector(apart, -dir.dot(apart) / (gap * gap))
        if (dir.lengthSq() < 1e-4 || dir.y < 0.05) continue
        dir.normalize()
        const from = look.clone().addScaledVector(dir, reach), ahead = dir.clone().negate()
        const right = new THREE.Vector3().crossVectors(ahead, UP).normalize(), up = new THREE.Vector3().crossVectors(right, ahead)
        const to = head.clone().sub(from), depth = to.dot(ahead)
        const beside = depth <= 0.05 || Math.abs(to.dot(right)) - skull > depth * half * camera.aspect
        // How far the head reaches into the picture from its edge, as a share of half the frame's height.
        const enters = beside ? 0 : Math.max(0, 1 - (Math.abs(to.dot(up)) - skull) / (depth * half))
        if (enters < best - 0.02 && !blocked(look, from)) { best = enters; insert = { reach, dir, look } }
      }
      if (best <= 0) break
    }
    // A chin at the top edge still reads as an insert; more of the head than that is half a face.
    if (best > (asked === 'detail' ? 0.25 : 0.4)) insert = null
    if (!insert) used = 'both'
  }
  // Where the move stands at a share of its length: what it looks at, the angle round it, how far and how high.
  const pose = (share: number): { look: THREE.Vector3; turn: number; reach: number; height: number } => {
    const v = share * share * (3 - 2 * share)
    if (type === 'action_close_up_follow' && insert) {
      const reach = insert.reach * (1.1 - 0.1 * v)
      return { look: insert.look, turn: offset * 0.6 + 0.2, reach, height: insert.look.y }
    }
    if (type === 'action_close_up_follow' && holder && asked === 'face') {
      const head = holder.getWorldPosition(new THREE.Vector3()), reach = Math.max(2.6, 4 * (1 - 0.28 * v))
      return { look: head, turn: offset - 0.16 * share, reach, height: head.y - 0.3 }
    }
    if (type === 'action_close_up_follow' && holder) {
      // The thing in the hand is shown with the face of whoever holds it. Aimed at the hand alone from two metres, a
      // portrait frame (under a metre wide there) cut the holder's body and head in half. The lens stands back just
      // far enough for the whole head and the hand to fit, a little above so a bowl shows what is in it.
      const head = holder.getWorldPosition(new THREE.Vector3()), look = a.clone().lerp(head, 0.5)
      // Only the gap across the picture costs width: a hand held out toward the lens is no farther from the head on
      // screen, so an arm brought in front of the chest lets the lens come much closer than one held out sideways.
      const view = front + cone(offset * 0.6 + 0.2)
      const across = Math.abs((head.x - a.x) * Math.cos(view) - (head.z - a.z) * Math.sin(view))
      const tall = Math.abs(head.y - a.y) / 2 + 0.55, wide = across / 2 + 0.52
      const fit = Math.max(2.2, Math.min(4.6, Math.max(tall / half, wide / (half * camera.aspect))))
      return { look, turn: offset * 0.6 + 0.2 * share, reach: fit * (1.18 - 0.18 * v), height: look.y + fit * 0.22 }
    }
    if (type === 'action_close_up_follow') {
      // Never closer than arm's length: nearer than that, a hand is lost behind the body it belongs to.
      const reach = Math.max(1.5, Math.min(3.4, options.distance ?? 3.2) * (1 - 0.34 * v))
      return { look: a, turn: offset + 0.3 * share, reach, height: a.y + reach * 0.22 }
    }
    if (type === 'lateral_pan_reveal') {
      const look = a.clone().lerp(b, v), reach = options.distance ?? 7
      return { look, turn: Math.max(-1.2, Math.min(1.2, offset)) * (1 - 2 * v) * 0.5, reach, height: look.y + reach * 0.16 + 0.3 * share }
    }
    if (type === 'medium_reaction_push') {
      // A face fills the frame and is seen from a little below, as the reference films it; a scene that asked for
      // eight metres showed a doll in a field instead of a reaction.
      const reach = Math.max(2.6, Math.min(4.2, options.distance ?? 4) * (1 - 0.28 * v))
      return { look: a, turn: offset - 0.16 * share, reach, height: a.y - 0.3 }
    }
    if (type === 'explainer_insert') {
      // Square on to the page, easing in: a diagram is read, so the lens neither swings nor tilts.
      const reach = (options.distance ?? 7) * (1 - 0.14 * v), look = a.clone().lerp(b, v)
      return { look, turn: offset, reach, height: look.y }
    }
    if (type === 'cutaway_vertical_dive') {
      const reach = (options.distance ?? 7) * (1 - 0.22 * v)
      return { look: new THREE.Vector3(a.x, a.y + 1.6 * (1 - v), a.z), turn: offset + 0.06 * share, reach, height: a.y + 2.6 * (1 - v) + 0.15 }
    }
    if (type === 'orbit_showcase') {
      // A slow circle at three quarters, a little above: for a thing shown from several sides (taken apart, seen through).
      // A kit thing has its base at its origin, so the lens looks at the middle of the thing, not at the ground under it.
      const reach = options.distance ?? 4, middle = !Array.isArray(target) && !(target instanceof THREE.Vector3) ? new THREE.Box3().setFromObject(target) : null
      const look = middle && !middle.isEmpty() ? middle.getCenter(new THREE.Vector3()) : a
      return { look, turn: offset - 0.35 + 0.7 * share, reach, height: look.y + reach * 0.3 }
    }
    // crane_pull_back, and the fallback for a name the kit does not know: rise and widen.
    const reach = (options.distance ?? 5) * (1 + 1.1 * v)
    return { look: a, turn: offset * (1 - 0.6 * v), reach, height: a.y + 0.8 + reach * 0.42 * v }
  }
  // Ways round something in the line of sight: step round it (inside the cone for a person), then rise and look down
  // over it, which keeps the face of a seller behind a cart or of someone at a table or a fence in the picture.
  const ways: { step: number; lift: number }[] = [{ step: 0, lift: 0 }]
  for (const step of hero?.top === own || person ? [0.35, -0.35, 0.7, -0.7] : [0.5, -0.5, 1, -1, 1.5, -1.5]) ways.push({ step, lift: 0 })
  for (const lift of [0.45, 0.65]) for (const step of [0, 0.35, -0.35]) ways.push({ step, lift })
  const spot = (at: ReturnType<typeof pose>, way: { step: number; lift: number }, swing = 0): THREE.Vector3 => {
    const angle = front + cone(at.turn + way.step) + swing, out = way.lift ? at.reach * Math.sqrt(1 - way.lift * way.lift) : at.reach
    return new THREE.Vector3(at.look.x + Math.sin(angle) * out, way.lift ? Math.max(at.height, at.look.y + at.reach * way.lift) : at.height, at.look.z + Math.cos(angle) * out)
  }
  // The lens must not stand inside a house or a tree either: a wide shot swung to the faces' side can land in one.
  const inside = (look: THREE.Vector3, from: THREE.Vector3): boolean => !!world && world.children.some((thing) => {
    if (thing === own || !thing.visible || thing.userData.kitExtra) return false
    const box = bounds.setFromObject(thing)
    return !box.isEmpty() && box.max.y - box.min.y >= 0.3 && box.containsPoint(from) && !box.containsPoint(look)
  })
  // The way is chosen for where the move ends and kept for its whole length, so the lens does not jump mid-move.
  let way = ways[0]
  if (!diagram) {
    // The end of the move has to see its target; the start only has to stand outside every house and tree.
    const first = pose(0), last = pose(1)
    const clear = (tried: { step: number; lift: number }, sight: boolean): boolean => {
      const from = spot(last, tried)
      return !inside(last.look, from) && !inside(first.look, spot(first, tried)) && (!sight || !blocked(last.look, from))
    }
    way = ways.find((tried) => clear(tried, true)) ?? ways.slice(-6).find((tried) => clear(tried, false)) ?? ways[ways.length - 6]
  }
  const now = pose(raw)
  // Each new beat is whipped into from the side for a fifth of a second, and the lens then drifts a little like a
  // hand-held camera, so a cut lands with the narrator's phrase and no frame is quite still.
  const whip = start > 0.05 && type !== 'explainer_insert' ? 0.4 * (1 - clamp01((t - start) / 0.22)) ** 3 : 0
  // An insert stands exactly where it was measured to keep the head out, not at a spot found round an obstacle.
  if (insert) camera.position.copy(insert.look).addScaledVector(insert.dir.clone().applyAxisAngle(UP, whip), now.reach)
  else camera.position.copy(spot(now, way, whip))
  camera.position.x += Math.sin(t * 1.1) * now.reach * 0.006
  camera.position.y += Math.sin(t * 1.7 + 1) * now.reach * 0.005
  camera.lookAt(now.look)
  kitShot.focus = !Array.isArray(target) && !(target instanceof THREE.Vector3) ? { target, asked, used, close } : null
  // A close shot, an insert or a diagram has no room for a crowd behind it.
  kitShot.tight = close || diagram || used === 'object' || used === 'detail'
}

type KitLook = { shirt: string; pattern: 'plain' | 'batik' | 'buttons'; motif: string; hat: 'none' | 'peci' | 'hair' | 'caping' | 'hijab'; hatColor: string; moustache: boolean; scale: number; build: 'slim' | 'normal' | 'stout' }
const hashOf = (text: string): number => { let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) } return h >>> 0 }
// The same lists the planner is given and the plan is checked against.
const EXTRA_KINDS: readonly string[] = OPEN_MOTION_EXTRA_KINDS, EXTRA_ACTIVITIES: readonly string[] = OPEN_MOTION_EXTRA_ACTIVITIES, EXTRA_ANOMALIES: readonly string[] = OPEN_MOTION_ANOMALIES
const SHIRTS = ['#c9536b', '#3d7fc4', '#e0a43a', '#5a9e58', '#8a62b8', '#d9713a', '#3aa6a0', '#7d8a96', '#b8443a', '#4f6fae']

/**
 * How a background person is dressed. An id the video already knows keeps the look it was first given (`known`, the
 * signature the host remembered), whatever this scene's code passes: asked in words to "keep the same buyer", a
 * planner drew a different shirt in every clip. A new id takes what the code gives and fills the rest from the id
 * itself, so the same name is the same person even when nothing was passed.
 */
function lookOf(id: string, role: string, given: unknown, known?: string): KitLook {
  const random = seeded(hashOf(id) || 1), pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]
  let raw: Record<string, unknown> = {}
  if (known) { try { raw = JSON.parse(known) as Record<string, unknown> } catch { /* An unreadable memory falls back to the id's own look. */ } }
  else if (given && typeof given === 'object') raw = given as Record<string, unknown>
  const colour = (v: unknown, fallback: string): string => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : fallback)
  const one = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => ((allowed as readonly unknown[]).includes(v) ? (v as T) : fallback)
  const shirt = pick(SHIRTS), pattern = pick(['plain', 'plain', 'buttons', 'batik'] as const), build = pick(['slim', 'normal', 'normal', 'stout'] as const)
  const hat = one(raw.hat, ['none', 'peci', 'hair', 'caping', 'hijab'] as const, pick(['none', 'hair', 'hair', 'hair', 'peci', 'hijab', 'caping'] as const))
  const hatColor = hat === 'hair' ? pick(['#2a2018', '#3b2a1c', '#15131a']) : hat === 'hijab' ? pick(['#c9536b', '#5a7fb8', '#6d9e6a']) : hat === 'caping' ? '#d9b46a' : '#15131a'
  const whiskers = random() < 0.3, size = 0.94 + random() * 0.1
  const scale = typeof raw.scale === 'number' && Number.isFinite(raw.scale) ? raw.scale : /\b(anak|bocah|murid|child|kid)\b/i.test(role) ? 0.66 : size
  return { shirt: colour(raw.shirt, shirt), pattern: one(raw.pattern, ['plain', 'batik', 'buttons'] as const, pattern), motif: colour(raw.motif, '#e8b23a'), hat, hatColor: colour(raw.hatColor, hatColor),
    moustache: typeof raw.moustache === 'boolean' ? raw.moustache : hat !== 'hijab' && whiskers, scale: Math.round(Math.max(0.5, Math.min(1.15, scale)) * 100) / 100, build: one(raw.build, ['slim', 'normal', 'stout'] as const, build) }
}

export interface KitExtraOptions {
  kind?: string; role?: string; look?: Partial<KitLook>
  /** Where they stand or start, [x, z]; `to` is the other end of a walk; `facing` the way they look (radians, 0 is +z); `y` the floor's height. */
  at?: [number, number]; to?: [number, number]; facing?: number; y?: number
  activity?: string
  pace?: KitGait; once?: boolean; from?: number
  watch?: ShotTarget; with?: ShotTarget | { group: THREE.Object3D }; carry?: THREE.Object3D; task?: string
  react?: { at: number; how?: string; to?: ShotTarget; hold?: number }[] | { at: number; how?: string; to?: ShotTarget; hold?: number }
  anomaly?: string
}

const blendPose = (a: KitPose, b: KitPose, u: number): KitPose => {
  const n = (x?: number, y?: number): number => (x ?? 0) + ((y ?? 0) - (x ?? 0)) * u
  const arm = (x?: [number, number?, number?], y?: [number, number?, number?]): [number, number, number] => [n(x?.[0], y?.[0]), n(x?.[1], y?.[1]), n(x?.[2], y?.[2])]
  const pair = (v: number | [number, number?] | undefined): [number, number] => (Array.isArray(v) ? [v[0], v[1] ?? 0] : [v ?? 0, 0])
  const leg = (x: KitPose['legL'], y: KitPose['legL']): [number, number] => { const p = pair(x), q = pair(y); return [n(p[0], q[0]), n(p[1], q[1])] }
  return { lean: n(a.lean, b.lean), sway: n(a.sway, b.sway), bob: n(a.bob, b.bob), headTurn: n(a.headTurn, b.headTurn), headNod: n(a.headNod, b.headNod), headTilt: n(a.headTilt, b.headTilt),
    twist: n(a.twist, b.twist), armL: arm(a.armL, b.armL), armR: arm(a.armR, b.armR), legL: leg(a.legL, b.legL), legR: leg(a.legR, b.legR) }
}
/** The shortest way round from one heading to another, as a signed angle. */
const swing = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/**
 * A background person: someone who belongs to the place and is not who the story is about. Built once and then moved
 * by the kit from the time being drawn, so a scene gets a living world from one line and the planner's answer goes to
 * the main action. Everything is computed from t, never accumulated.
 *
 * `activity` is what they do unprompted (idle, walk, sit, watch, carry, chat, work, or manual to pose them from the
 * scene's code); `react` lays timed reactions over it; `anomaly` gives one of them a harmless odd behaviour.
 */
function extra(id: string, options: KitExtraOptions = {}): KitPerson & { id: string } {
  const name = String(id).slice(0, 40), role = String(options.role ?? '').slice(0, 60)
  const kind = EXTRA_KINDS.includes(String(options.kind)) ? String(options.kind) : 'ambient'
  const look = lookOf(name, role, options.look, remembered.get(name)), api = person(look, true), { group } = api, s = look.scale
  group.userData.kitExtra = name
  const number = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
  const spot = (v: unknown, fallback: [number, number]): [number, number] => (Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]) ? [v[0] as number, v[1] as number] : fallback)
  const anomaly = kind === 'anomaly' && EXTRA_ANOMALIES.includes(String(options.anomaly)) ? String(options.anomaly) : ''
  let activity = EXTRA_ACTIVITIES.includes(String(options.activity)) ? String(options.activity) : 'idle'
  // A gag that is a way of walking needs a walk, and a dance needs someone standing.
  if ((anomaly === 'silly_walk' || anomaly === 'backwards') && activity !== 'carry') activity = 'walk'
  if (anomaly === 'dance' || anomaly === 'stretch') activity = 'idle'
  if (anomaly === 'stack') activity = 'carry'
  if (anomaly === 'sleepy' && activity !== 'sit') activity = 'idle'
  const at = spot(options.at, [0, 0]), floor = number(options.y, 0), facing = number(options.facing, 0)
  let to = spot(options.to, at)
  const walks = activity === 'walk' || activity === 'carry'
  if (walks && Math.hypot(to[0] - at[0], to[1] - at[1]) < 0.5) to = [at[0] + Math.sin(facing) * 3, at[1] + Math.cos(facing) * 3]
  const pace: KitGait = options.pace && GAITS[options.pace] ? options.pace : liveliness > 1.2 ? 'normal' : 'santai'
  const metres = { santai: 0.8, normal: 1.2, cepat: 1.8, lari: 3 }[pace] * s
  const phase = ((hashOf(name) % 1000) / 1000) * Math.PI * 2, wide = look.build === 'stout' ? 0.36 : look.build === 'slim' ? 0.25 : 0.3
  const pointOr = (target: KitExtraOptions['with']): (() => THREE.Vector3) | null => {
    if (!target) return null
    const held = target as { group?: THREE.Object3D }
    if (held.group instanceof THREE.Object3D) return () => held.group!.getWorldPosition(new THREE.Vector3())
    if (Array.isArray(target) || target instanceof THREE.Vector3 || target instanceof THREE.Object3D) return () => pointOf(target)
    return null
  }
  const watched = pointOr(options.watch), partner = pointOr(options.with)
  const partnerName = String((options.with as { id?: unknown } | undefined)?.id ?? '')
  // Two people who talk take turns: the one whose name sorts first speaks first, so both agree without being told.
  const turnOf = partnerName && partnerName < name ? 1 : 0, pairPhase = ((hashOf([name, partnerName].sort().join('+')) % 100) / 100) * 2.4
  const task = ['sweep', 'wipe', 'hammer', 'stir', 'lift'].includes(String(options.task)) ? String(options.task) : 'wipe'

  if (activity === 'sit') {
    // The hips come down to the seat; a stool is added so nobody sits on air.
    api.legL.position.y = api.legR.position.y = 0.34
    const seat = stool(0.3)
    seat.position.z = -0.04
    group.add(shadowed(seat))
  }
  let tower: THREE.Object3D | null = null
  if (activity === 'carry') {
    let load = options.carry instanceof THREE.Object3D ? options.carry : null
    if (!load || anomaly === 'stack') {
      load = new THREE.Group()
      // One crate, or for the gag a tower of them, each a little askew.
      for (let i = 0; i < (anomaly === 'stack' ? 5 : 1); i++) {
        const box = outline(new THREE.Mesh(shape('crate', () => new THREE.BoxGeometry(0.46, 0.32, 0.34)), mat(i % 2 ? '#a9773f' : '#b98a4e')), 0.03)
        box.position.set(Math.sin(i * 2.1) * 0.04, 0.16 + i * 0.33, 0)
        box.rotation.y = Math.sin(i * 1.3) * 0.2
        load.add(shadowed(box))
      }
      tower = anomaly === 'stack' ? load : null
    } else {
      // Whatever the scene hands over is carried at a size two arms can hold.
      const size = new THREE.Box3().setFromObject(load).getSize(new THREE.Vector3()), longest = Math.max(size.x, size.y, size.z, 1e-3)
      if (longest > 0.6) load.scale.multiplyScalar(0.6 / longest)
    }
    load.position.set(0, 0.36, wide + 0.26)
    api.body.add(load)
  }
  if (activity === 'work' && (task === 'sweep' || task === 'hammer')) {
    const tool = new THREE.Group(), wood = mat('#a8703f')
    if (task === 'sweep') {
      const stick = new THREE.Mesh(shape('broomStick', () => new THREE.CylinderGeometry(0.018, 0.018, 1.25, 8)), wood)
      stick.position.y = -0.5
      const brush = new THREE.Mesh(shape('broomBrush', () => new THREE.BoxGeometry(0.34, 0.2, 0.07)), mat('#d9b46a'))
      brush.position.y = -1.2
      tool.add(stick, brush)
    } else {
      const grip = new THREE.Mesh(shape('hammerGrip', () => new THREE.CylinderGeometry(0.016, 0.016, 0.34, 8)), wood)
      grip.position.y = -0.14
      const iron = new THREE.Mesh(shape('hammerHead', () => new THREE.BoxGeometry(0.16, 0.08, 0.08)), mat('#6b6f76', { roughness: 0.5 }))
      iron.position.y = -0.32
      tool.add(grip, iron)
    }
    api.handR.add(shadowed(tool))
  }
  if (anomaly === 'umbrella') {
    const shade = new THREE.Group()
    const pole = new THREE.Mesh(shape('umbrellaPole', () => new THREE.CylinderGeometry(0.014, 0.014, 1.15, 8)), mat('#3a3038'))
    pole.position.y = 0.5
    const canopy = new THREE.Mesh(shape('umbrellaCanopy', () => new THREE.SphereGeometry(0.78, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2.7)), mat(SHIRTS[hashOf(name) % SHIRTS.length], { side: THREE.DoubleSide }))
    canopy.position.y = 0.36
    shade.add(pole, canopy)
    api.hold(shadowed(shade), 'R', 1)
  }

  type Reaction = { at: number; how: string; to: (() => THREE.Vector3) | null; hold: number }
  const big = anomaly === 'overreact'
  const reactions: Reaction[] = (Array.isArray(options.react) ? options.react : options.react ? [options.react] : []).slice(0, 6).flatMap((r) => {
    if (!r || typeof r !== 'object' || !Number.isFinite(r.at)) return []
    return [{ at: r.at, how: ['turn', 'shock', 'laugh', 'clap', 'cheer', 'point', 'nod'].includes(String(r.how)) ? String(r.how) : 'turn', to: pointOr(r.to), hold: Math.max(0.6, Math.min(8, number(r.hold, 2.2))) * (big ? 1.5 : 1) }]
  })
  // Someone who overreacts with nothing to react to is startled by nothing at all, now and then.
  if (big && !reactions.length) for (let time = 1.5; time < 60; time += 6) reactions.push({ at: time, how: 'shock', to: null, hold: 2.4 })
  const casters: THREE.Object3D[] = []
  group.traverse((o) => { if (o.castShadow) casters.push(o) })
  const eye = new THREE.Vector3(), here = new THREE.Vector3()
  let distant = false

  const drive = (camera?: THREE.Camera): void => {
    if (activity === 'manual') return
    const t = clock
    // Far from the lens nobody sees a mouth move or a hand fidget, so neither is drawn there.
    // Without a lens (kit.shot poses everyone before it has placed its own) nobody counts as far: a lens that films
    // a background person is placed from this pose, and a pose taken from where the lens stood a frame ago made
    // the same t frame differently.
    distant = !!camera && camera.getWorldPosition(eye).distanceTo(group.getWorldPosition(here)) > 18
    const m = distant ? 0 : liveliness
    // A reaction stops a walk for as long as it lasts: the time spent reacting is taken out of the walk's clock.
    let paused = 0, now: { r: Reaction; u: number } | null = null
    for (const r of reactions) {
      const whole = r.hold + 0.75
      paused += Math.max(0, Math.min(whole, t - r.at))
      const u = t < r.at ? 0 : t < r.at + 0.25 ? (t - r.at) / 0.25 : t < r.at + r.hold ? 1 : Math.max(0, 1 - (t - r.at - r.hold) / 0.5)
      if (u > (now?.u ?? 0)) now = { r, u }
    }
    let x = at[0], z = at[1], turn = facing, walking = false, lift = 0
    let p: KitPose = {}, feel: KitFace = 'neutral', talk = false
    // The steps of a walk, taken again once the face is set: a pose reads whether the person is talking, and that
    // was still the frame before's answer, so the same t once gave two pictures.
    let stride: (() => void) | null = null
    const toward = (point: THREE.Vector3): number => Math.atan2(point.x - x, point.z - z)
    if (walks) {
      const length = Math.hypot(to[0] - at[0], to[1] - at[1]), leg = length / metres, rest = options.once ? 0 : 1.6 + (phase % 1), cycle = 2 * (leg + rest)
      let c = t - paused - number(options.from, 0)
      if (!options.once) c = ((c % cycle) + cycle) % cycle
      const step = (): boolean => (options.once || c < leg + rest ? api.walkTo(at, to, c, 0, leg, pace) : api.walkTo(to, at, c - leg - rest, 0, leg, pace))
      walking = step()
      stride = step
      x = group.position.x; z = group.position.z; turn = group.rotation.y
      if (now && now.u > 0.02) walking = false
      // At each end of the path they stop and look about before turning back.
      if (!walking) p = { headTurn: Math.sin(t * 0.6 + phase) * 0.45 * m }
      else if (anomaly === 'silly_walk') {
        const a = (t - paused) * 7, up = Math.max(0, Math.sin(a)), other = Math.max(0, -Math.sin(a))
        stride = () => api.pose({ legL: [-up * 1.3, up * 1.7], legR: [-other * 1.3, other * 1.7], armL: [1.3 + Math.sin(a * 2) * 0.5, 0.2, 0.4], armR: [1.3 - Math.sin(a * 2) * 0.5, 0.2, 0.4], bob: Math.abs(Math.sin(a)) * 0.05, lean: -0.1, headTilt: Math.sin(a) * 0.2 })
        feel = 'smug'
      }
      if (anomaly === 'backwards') turn += Math.PI
    } else if (activity === 'sit') {
      const seen = watched ? Math.max(-1.1, Math.min(1.1, swing(turn, toward(watched())))) : Math.sin(t * 0.33 + phase) * 0.5 * m
      p = { bob: -0.32, legL: [-1.5, 1.5], legR: [-1.5, 1.5], armL: [0.05, 0.55, 0.5], armR: [0.05, 0.55, 0.5], lean: 0.05, headTurn: seen, headNod: Math.sin(t * 0.5 + phase) * 0.05 * m }
    } else if (activity === 'watch') {
      if (watched) turn = toward(watched())
      p = { armL: [0.2, 0.25, 1.5], armR: [0.25, 0.2, 1.3], sway: Math.sin(t * 0.45 + phase) * 0.03 * m, headNod: Math.sin(t * 0.9 + phase) * 0.06 * m, headTilt: Math.sin(t * 0.3 + phase) * 0.06 * m }
      feel = 'smile'
    } else if (activity === 'chat') {
      if (partner) turn = toward(partner())
      const speaking = Math.floor((t + pairPhase) / 2.4) % 2 === turnOf
      talk = speaking && !distant
      p = speaking ? { armR: [0.5 + Math.sin(t * 4 + phase) * 0.25 * m, 0.7, 0.9 + Math.sin(t * 3 + phase) * 0.3 * m], armL: [0.2, 0.3, 0.6], headNod: Math.sin(t * 2 + phase) * 0.05 * m, sway: Math.sin(t * 1.1 + phase) * 0.03 * m }
        : { armL: [0.1, 0.15, 0.3], armR: [0.1, 0.15, 0.3], headNod: Math.sin(t * 2.2 + phase) * 0.1 * m, headTilt: 0.06 }
      feel = speaking ? 'smile' : 'neutral'
    } else if (activity === 'work') {
      const k = 0.6 + 0.4 * liveliness
      if (task === 'sweep') p = { lean: 0.22, twist: Math.sin(t * 2.4 * k + phase) * 0.25, armR: [0.1, 0.75 + Math.sin(t * 2.4 * k + phase) * 0.22, 0.35], armL: [0.1, 0.5, 0.9], headNod: 0.25 }
      else if (task === 'hammer') { const hit = Math.abs(Math.sin(t * 3.2 * k + phase)); p = { lean: 0.15, armR: [0.15, 1.05, 1.3 - hit * 1.1], armL: [0.1, 0.7, 0.8], headNod: 0.2, bob: -hit * 0.015 } }
      else if (task === 'stir') p = { lean: 0.14, armR: [0.15 + Math.sin(t * 3.4 * k + phase) * 0.1, 0.9, 0.8 + Math.cos(t * 3.4 * k + phase) * 0.12], armL: [0.1, 0.5, 0.7], headNod: 0.2 }
      else if (task === 'lift') { const down = 0.5 - 0.5 * Math.cos(t * 1.5 * k + phase); p = { bob: -0.2 * down, lean: 0.35 * down, armL: [0.1, 0.9 + 0.3 * down, 0.3], armR: [0.1, 0.9 + 0.3 * down, 0.3], legL: [-0.5 * down, 0.9 * down], legR: [-0.5 * down, 0.9 * down], headNod: 0.2 * down } }
      else p = { lean: 0.08, armR: [0.3 + Math.sin(t * 4.2 * k + phase) * 0.2, 1.15, 0.3 + Math.cos(t * 4.2 * k + phase) * 0.2], armL: [0.05, 0.2, 0.2], headNod: 0.12 }
    } else {
      // Standing about: the weight shifts, the head looks round, and now and then a hand goes up to scratch it.
      const itch = (t + phase) % 7.5, scratch = m > 0.6 && itch < 1.4 ? Math.sin((Math.PI * itch) / 1.4) : 0
      p = { sway: Math.sin(t * 0.5 + phase) * 0.05 * m, headTurn: Math.sin(t * 0.37 + phase) * 0.6 * m, headNod: Math.sin(t * 0.23 + phase) * 0.08 * m, armL: [0.02, 0, 0.1], armR: [0.02 + 2.2 * scratch, 0.2 * scratch, 0.1 + 2.1 * scratch] }
    }
    if (anomaly === 'dance' && !walking) {
      const a = t * 6 + phase
      p = { bob: -Math.abs(Math.sin(a)) * 0.07, sway: Math.sin(a / 2) * 0.12, twist: Math.sin(a / 2) * 0.4, armL: [1.2 + Math.sin(a) * 0.8, 0.2, 0.6], armR: [1.2 - Math.sin(a) * 0.8, 0.2, 0.6], legL: [Math.sin(a) * 0.25, Math.max(0, Math.sin(a)) * 0.5], legR: [-Math.sin(a) * 0.25, Math.max(0, -Math.sin(a)) * 0.5], headTilt: Math.sin(a / 2) * 0.15 }
      feel = 'laugh'
    }
    if (anomaly === 'stretch') {
      // Knee bends with the arms swung up overhead, as if the morning exercise class were here.
      const down = 0.5 - 0.5 * Math.cos(t * 2.2 + phase)
      p = { bob: -0.22 * down, lean: 0.12 * down, legL: [-0.7 * down, 1.4 * down], legR: [-0.7 * down, 1.4 * down], armL: [2.7 - 1.3 * down, 0.3 * down, 0.1], armR: [2.7 - 1.3 * down, 0.3 * down, 0.1] }
      feel = 'smile'
    }
    if (anomaly === 'wave' && !walking) {
      // Has seen the camera: turns to it and waves for all they are worth.
      if (camera) turn = toward(camera.getWorldPosition(eye))
      p = { ...p, armR: [2.4 + Math.sin(t * 8 + phase) * 0.35, 0, 0.3], armL: [0.1, 0.1, 0.2], bob: Math.abs(Math.sin(t * 4 + phase)) * 0.03, headTilt: Math.sin(t * 4 + phase) * 0.08 }
      feel = 'laugh'
    }
    if (anomaly === 'sleepy') {
      // The head sinks for three seconds and snaps up again, eyes wide for a moment.
      const cycle = (t + phase) % 4.2, sink = cycle < 3.4 ? cycle / 3.4 : 1 - (cycle - 3.4) / 0.25
      p = { ...p, headNod: 0.6 * Math.max(0, Math.min(1, sink)), headTurn: 0, sway: 0.05 * Math.max(0, sink), lean: (p.lean ?? 0) + 0.08 * Math.max(0, sink) }
      feel = cycle > 3.4 && cycle < 3.9 ? 'shock' : 'smile'
    }
    if (anomaly === 'peek' && !walking) {
      // Leans out sideways from where they stand, looks, and ducks back.
      const k = Math.max(0, Math.sin(t * 1.1 + phase))
      x += Math.cos(turn) * 0.5 * k * s; z -= Math.sin(turn) * 0.5 * k * s
      p = { ...p, sway: (p.sway ?? 0) - 0.35 * k, headTilt: -0.2 * k }
      if (k > 0.5) feel = 'think'
    }
    if (now) {
      const { r, u } = now, amp = big ? 1.8 : 1
      if (r.to) turn += swing(turn, toward(r.to())) * u
      let q: KitPose = {}, mood: KitFace = 'neutral', loud = false
      if (r.how === 'shock') { q = { lean: -0.12 * amp, armL: [0.9 * amp, 0.3, 0.9], armR: [0.9 * amp, 0.3, 0.9], headNod: -0.1 }; mood = 'shock'; lift = Math.max(0, Math.sin(Math.min(1, (t - r.at) / 0.4) * Math.PI)) * 0.06 * amp * amp }
      else if (r.how === 'laugh') { q = { lean: -0.1, bob: Math.sin(t * 14) * 0.02 * amp, armL: [0.2, 0.6, 1.4], armR: [0.3, 0.2, 0.3], headNod: -0.12 }; mood = 'laugh'; loud = true }
      else if (r.how === 'clap') { const beat = Math.sin(t * 16) * 0.12; q = { armL: [0.25 + beat, 1.1, 1], armR: [0.25 + beat, 1.1, 1], headNod: 0.05 }; mood = 'smile' }
      else if (r.how === 'cheer') { q = { armL: [2.6, 0, 0.2], armR: [2.6, 0, 0.2], bob: Math.abs(Math.sin(t * 7)) * 0.08 * amp, headNod: -0.15 }; mood = 'laugh'; loud = true }
      else if (r.how === 'point') { q = { armR: [0.2, 1.45, 0.05], armL: [0.1, 0.1, 0.2], lean: 0.06 }; mood = 'shock' }
      else if (r.how === 'nod') { q = { headNod: 0.1 + Math.sin(t * 6) * 0.2 }; mood = 'smile' }
      else q = { headNod: -0.04 }
      // Someone sitting reacts from the seat: the legs and the height of the body are not the reaction's to change.
      p = blendPose(p, { legL: p.legL, legR: p.legR, ...q, bob: (p.bob ?? 0) + (q.bob ?? 0) }, u)
      if (u > 0.5) { feel = mood; talk = loud && !distant }
    }
    api.face(feel, talk)
    if (walking) stride?.()
    else api.pose(p)
    group.position.set(x, floor + lift, z)
    group.rotation.y = turn
    if (activity === 'carry') {
      // Both arms reach forward under the load, whatever the legs do.
      api.armL.rotation.set(-1, 0, -0.14); api.armR.rotation.set(-1, 0, 0.14)
      api.elbowL.rotation.x = api.elbowR.rotation.x = -0.75
    }
    if (anomaly === 'umbrella') { api.armR.rotation.set(-0.7, 0, 0.14); api.elbowR.rotation.x = -1.4 }
    if (tower) tower.rotation.z = Math.sin(t * 3 + phase) * 0.07
    group.updateMatrixWorld(true)
  }
  kitDrivers.push(drive)
  kitExtras.push({ id: name, kind, role, look: JSON.stringify(look), anomaly, person: api, manual: activity === 'manual', floor, hidden: '', seen: false,
    shade(on) { for (const o of casters) o.castShadow = on } })
  drive()
  return Object.assign(api, { id: name })
}

/** The top of the tree a thing hangs in, or null when it or anything above it is hidden. */
export const stageOf = (thing: THREE.Object3D): THREE.Object3D | null => {
  let top = thing
  for (let o: THREE.Object3D | null = thing; o; o = o.parent) { if (!o.visible) return null; top = o }
  return top
}

/**
 * Keeps the background behind the story, whatever the planner placed where. Run with the lens that is about to draw:
 * a background person who would cover a main face, the thing being filmed or a label is not drawn in that frame, nor
 * is one standing between the lens and the main people; a close shot or a diagram shows at most one; and never more
 * than the video's limit. Why each was hidden is kept for the host, which sends a scene back when it happens for long.
 */
function guardExtras(scene: THREE.Object3D, camera: THREE.Camera): void {
  if (!kitExtras.length) return
  const aspect = (camera as THREE.PerspectiveCamera).aspect || 1
  camera.updateMatrixWorld()
  const eye = camera.getWorldPosition(new THREE.Vector3()), right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
  // Everything is measured in the frame's x units, so a sphere is a circle whatever the frame's shape.
  type Zone = { x0: number; x1: number; y0: number; y1: number; far: number }
  const ball = (centre: THREE.Vector3, radius: number): { x: number; y: number; r: number; ahead: boolean } => {
    const middle = centre.clone().project(camera), edge = centre.clone().addScaledVector(right, radius).project(camera)
    return { x: middle.x, y: middle.y / aspect, r: Math.abs(edge.x - middle.x), ahead: middle.z > -1 && middle.z < 1 }
  }
  const zoneOf = (points: THREE.Vector3[], far: number): Zone | null => {
    const seen = points.map((p) => p.clone().project(camera))
    if (seen.some((p) => p.z > 1 || p.z < -1)) return null
    const xs = seen.map((p) => p.x), ys = seen.map((p) => p.y / aspect)
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), far }
  }
  const guarded: Zone[] = []
  let subject = Infinity
  for (const one of kitPeople) {
    if (one.extra || stageOf(one.head) !== scene) continue
    const centre = one.head.getWorldPosition(new THREE.Vector3()), b = ball(centre, one.radius * one.head.getWorldScale(new THREE.Vector3()).x * 1.1)
    if (!b.ahead || Math.abs(b.x) > 1.2 || Math.abs(b.y) > 1.2 / aspect) continue
    const far = eye.distanceTo(centre)
    guarded.push({ x0: b.x - b.r, x1: b.x + b.r, y0: b.y - b.r, y1: b.y + b.r, far })
    subject = Math.min(subject, far)
  }
  const filmed = kitShot.focus?.target
  // A beat can be about a background person (the buyer's face as she tastes it): the one being filmed is the subject
  // of that shot and is never thinned out, and their own body is not something to keep clear of.
  let starring = ''
  for (let o: THREE.Object3D | null | undefined = filmed; o; o = o.parent) if (typeof o.userData.kitExtra === 'string') starring = o.userData.kitExtra
  if (filmed && !starring && stageOf(filmed) === scene) {
    const box = new THREE.Box3().setFromObject(filmed)
    if (!box.isEmpty()) {
      const far = eye.distanceTo(box.getCenter(new THREE.Vector3()))
      const zone = zoneOf([0, 1, 2, 3, 4, 5, 6, 7].map((n) => new THREE.Vector3(n & 1 ? box.max.x : box.min.x, n & 2 ? box.max.y : box.min.y, n & 4 ? box.max.z : box.min.z)), far)
      if (zone) { guarded.push(zone); subject = far }
    }
  }
  for (const label of kitLabels) {
    if (label.passing || stageOf(label.plate) !== scene) continue
    label.plate.updateWorldMatrix(true, false)
    const centre = label.plate.getWorldPosition(new THREE.Vector3())
    if (label.plate.getWorldDirection(new THREE.Vector3()).dot(eye.clone().sub(centre)) <= 0) continue
    const zone = zoneOf([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => label.plate.localToWorld(new THREE.Vector3((x * label.width) / 2, (y * label.height) / 2, 0))), eye.distanceTo(centre))
    if (zone && zone.x1 > -1 && zone.x0 < 1 && zone.y1 > -1 / aspect && zone.y0 < 1 / aspect) guarded.push(zone)
  }
  const touches = (b: { x: number; y: number; r: number }, zone: Zone): boolean => Math.hypot(b.x - Math.max(zone.x0, Math.min(zone.x1, b.x)), b.y - Math.max(zone.y0, Math.min(zone.y1, b.y))) < b.r
  let shown = 0, background = 0
  for (const one of kitExtras) {
    const { group, head, body } = one.person
    one.hidden = ''
    one.seen = false
    if (stageOf(group) !== scene) continue
    const size = group.getWorldScale(new THREE.Vector3()).x, crown = head.getWorldPosition(new THREE.Vector3()), near = eye.distanceTo(crown)
    const parts = [ball(crown, 0.46 * size), ball(body.getWorldPosition(new THREE.Vector3()).setY(body.getWorldPosition(new THREE.Vector3()).y + 0.42 * size), 0.36 * size), ball(group.getWorldPosition(new THREE.Vector3()).setY(group.getWorldPosition(new THREE.Vector3()).y + 0.3 * size), 0.16 * size)]
    const inFrame = parts.some((b) => b.ahead && Math.abs(b.x) - b.r < 1 && Math.abs(b.y) - b.r < 1 / aspect)
    // Someone the story works with (a helper, a demonstrator) stands where the story put them and is never thinned out.
    const scenery = one.kind === 'ambient' || one.kind === 'reactive' || one.kind === 'anomaly'
    if (noExtras) one.hidden = 'off'
    else if (one.id === starring) one.hidden = ''
    else if (absences.some((h) => h.id === one.id && clock >= h.from - 1e-4 && clock < h.to - 1e-4)) one.hidden = 'beat'
    else if (shown >= most) one.hidden = 'limit'
    else if (inFrame && guarded.some((zone) => near < zone.far - 0.3 && parts.some((b) => b.ahead && touches(b, zone)))) one.hidden = 'cover'
    else if (inFrame && scenery && Number.isFinite(subject) && near < subject * 0.55) one.hidden = 'front'
    else if (kitShot.tight && scenery && background >= 1) one.hidden = 'tight'
    const show = !one.hidden
    for (const child of group.children) child.visible = show
    one.seen = show && inFrame
    if (show) { shown++; if (scenery) background++; one.shade(near < 18) }
  }
}

/** Everything the kit does on its own just before a draw: move the background people, steady held things, then thin the background. */
export function kitBeforeDraw(scene: THREE.Object3D, camera: THREE.Camera): void {
  for (const drive of kitDrivers) drive(camera)
  for (const steady of kitHolds) steady(camera)
  guardExtras(scene, camera)
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

export const kit = {
  person, sky, ground, bed, plant, plantRow, pot, fence, house, tree, palm, board, hoe, cloud, outline, seeded,
  table, stool, bowl, glass, cart, motorbike, brick, bucket, shot, road, shop, streetLamp, room, indoorLight, soilSection, potSection, roots, flow, label, explainer, brickSection, heat, dial,
  cutaway, xray, silhouette, highlight, explode, particles, arrow, measure, timeline, callout, splitScreen, daylight, extra,
  /** 0 before `from`, 1 after `to`, smooth in between: the usual way to turn t into a move. */
  ease: (t: number, from: number, to: number): number => { const u = clamp01((t - from) / Math.max(1e-6, to - from)); return u * u * (3 - 2 * u) },
  mix: (a: number, b: number, u: number): number => a + (b - a) * u
}

export type OpenMotionKit = typeof kit
