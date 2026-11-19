import * as THREE from 'three'
import type { CartoonActor, CartoonCharacter, CartoonCrowd, CartoonExpression, CartoonFx, CartoonLight, CartoonPlan, CartoonRegion, CartoonSetting, CartoonShot } from '@shared/cartoon'
import { propChangeAt } from '@shared/cartoon'
import { cartoonActing, crowdBreath, hammerStrike, sawStroke } from '@shared/cartoonActing'
import { actorMotionAt, CARTOON_DRAW_UNIT, CARTOON_STRIDE_METERS, performanceAt } from '@shared/cartoonPerformance'
import { backgroundStandAt, backgroundWalkAt } from '@shared/cartoonBackground'
import { CARTOON_FPS, actorAt } from './camera'
import { CARD_K, blobMaterial, cardShade } from './vendor/cardshade'
import { NOINK } from './vendor/ink'
import {
  INK, Pen, bodyFront, bodySide, fxBurst, fxContact, fxCreak, fxNote, fxPuff, fxRing, fxShadow, fxSplash, fxStars, townsfolk,
  type FrontOpts, type Outfit, type SideOpts
} from './vendor/toon'

// One canvas per distinct drawing: a walk cycle or a blink reuses what is already drawn.
interface Entry { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; w: number; h: number }
interface Request { key: string; w: number; h: number; k: number; draw: (p: Pen) => void; texture?: THREE.CanvasTexture }

function makeEntry(w: number, h: number): Entry {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return { canvas, texture, w, h }
}

class Pool {
  private live = new Map<string, Entry>()
  private free: Entry[] = []
  private requests: Request[] = []

  request(key: string, w: number, h: number, k: number, draw: (p: Pen) => void): Request {
    const r: Request = { key: `${w}x${h}|${key}`, w, h, k, draw }
    this.requests.push(r)
    return r
  }

  flush(): void {
    const wanted = new Map<string, Request[]>()
    for (const r of this.requests) wanted.set(r.key, [...(wanted.get(r.key) ?? []), r])
    for (const [key, e] of this.live) if (!wanted.has(key)) { this.live.delete(key); this.free.push(e) }
    for (const [key, list] of wanted) {
      let e = this.live.get(key)
      if (!e) {
        const r = list[0], i = this.free.findIndex((x) => x.w === r.w && x.h === r.h)
        e = i >= 0 ? this.free.splice(i, 1)[0] : makeEntry(r.w, r.h)
        const g = e.canvas.getContext('2d')!
        g.setTransform(1, 0, 0, 1, 0, 0)
        g.clearRect(0, 0, e.w, e.h)
        g.setTransform(r.k, 0, 0, r.k, 0, 0)
        r.draw(new Pen(g))
        e.texture.needsUpdate = true
        this.live.set(key, e)
      }
      for (const r of list) r.texture = e.texture
    }
    this.requests = []
  }

  dispose(): void {
    for (const e of [...this.live.values(), ...this.free]) e.texture.dispose()
    this.live.clear()
    this.free = []
  }
}

const blank = (() => {
  const c = document.createElement('canvas')
  c.width = c.height = 2
  return new THREE.CanvasTexture(c)
})()
/** Metres per design unit: the 1000-unit tall design canvas stands 2.16 m. */
const SU = CARTOON_DRAW_UNIT
const BODY = (() => {
  const g = new THREE.PlaneGeometry(600 * SU, 1000 * SU)
  g.translate(0, (975 - 500) * SU, 0)
  return g
})()
const CARD = new THREE.PlaneGeometry(1, 1)

class Actor {
  mesh: THREE.Mesh
  material: THREE.MeshLambertMaterial
  depth: THREE.MeshDepthMaterial
  request: Request | null = null

  constructor(parent: THREE.Object3D) {
    this.material = cardShade(new THREE.MeshLambertMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide }))
    this.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: blank, alphaTest: 0.5, side: THREE.DoubleSide })
    this.mesh = new THREE.Mesh(BODY, this.material)
    this.mesh.customDepthMaterial = this.depth
    // The rim width in the card shader is in output pixels.
    this.mesh.onBeforeRender = (r) => {
      const target = r.getRenderTarget()
      CARD_K.uPx.value = (target ? target.height : r.domElement.height) / 1920
    }
    this.mesh.receiveShadow = true
    this.mesh.visible = false
    this.mesh.rotation.order = 'YXZ'
    this.mesh.renderOrder = 1
    this.mesh.layers.set(NOINK)
    parent.add(this.mesh)
  }

  bind(): void {
    const t = this.request?.texture
    if (t) { this.material.map = t; this.depth.map = t }
  }
}

class Effect {
  mesh: THREE.Mesh
  material: THREE.MeshBasicMaterial
  blob: THREE.MeshBasicMaterial
  /** For an effect on a prop: drawn over it, since the effect sits at the prop's centre, inside a ship's hull. */
  top: THREE.MeshBasicMaterial
  onTop = false
  request: Request | null = null

  constructor(parent: THREE.Object3D) {
    this.material = new THREE.MeshBasicMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide })
    this.blob = blobMaterial(blank)
    this.top = new THREE.MeshBasicMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide, depthTest: false })
    this.mesh = new THREE.Mesh(CARD, this.material)
    this.mesh.visible = false
    this.mesh.layers.set(NOINK)
    parent.add(this.mesh)
  }

  bind(): void {
    const t = this.request?.texture
    if (!t) return
    if (this.request!.key.includes('|blob|')) {
      // Mipmaps average a blob with its white surround at grazing views, and it fades out.
      if (t.generateMipmaps) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true }
      this.blob.map = t
      this.mesh.material = this.blob
      this.mesh.renderOrder = 0.5
    } else if (this.onTop) {
      this.top.map = t
      this.mesh.material = this.top
      this.mesh.renderOrder = 6
    } else {
      this.material.map = t
      this.mesh.material = this.material
      this.mesh.renderOrder = 0
    }
  }
}

/**
 * A travelling prop leaves a trail: bubbles that rise and shrink under the sea, thin smoke puffs elsewhere. One is born every
 * TRAIL_STEP seconds of the run and keeps its identity (its birth index) across frames, so the trail does not flicker.
 * TRAIL_TAIL is how far behind the prop's base the trail starts (metres at scale 1): the stern of a ship, a torpedo's screw.
 */
const TRAIL_STEP = 0.06
const TRAIL_COUNT = 18
const TRAIL_LIFE = 1.2
const TRAIL_TAIL: Record<string, number> = { torpedo: 3.4, submarine: 10, warship: 13, cargoship: 15, boat: 2.5, car: 2, cart: 1.6, truck: 3, pickup: 2.4, ambulance: 2.7, excavator: 3.3, mudflow: 3.3 }

const drawBubble = (p: Pen): void => {
  p.ell(64, 64, 50, 50, '#dff4ff', 7)
  p.dot(46, 44, 11, '#ffffff')
}
const drawSmoke = (p: Pen): void => {
  p.ell(64, 70, 54, 44, '#eceae6', 0)
  p.ell(48, 58, 30, 26, '#f7f6f3', 0)
  p.arc(64, 70, 54, 44, 20, 160, 5, INK)
}

const hash = (i: number, s = 0): number => {
  const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453
  return v - Math.floor(v)
}
const q = (v: number, n = 120): number => Math.round(v * n) / n
const seedOf = (i: number): number => ((i * 5 + 3) % 7) + 1
const LID = [0.5, 1, 1, 0.5]

/** Blinks every 0.5–2.3 s and across each change of expression, so the swap happens behind closed eyes. */
function lidAt(t: number, i: number, swaps: number[]): number {
  const f = Math.round(t * CARTOON_FPS)
  for (const at of swaps) {
    const k = f - Math.round((at - 2 / CARTOON_FPS) * CARTOON_FPS) + 1
    if (k >= 0 && k < 4) return LID[k]
  }
  let s = Math.round(-60 * hash(i, 9))
  for (let n = 0; s <= f && n < 400; n++) {
    const k = f - s
    if (k >= 0 && k < 4) return LID[k]
    s += Math.round(15 + 54 * hash(i * 31 + n, 13))
  }
  return 0
}

/**
 * Background people dressed for the place: a market in Java full of top hats and bonnets was the clearest sign that
 * the world was not made for the story. European keeps the source's townsfolk.
 */
const FOLK: Partial<Record<CartoonRegion, { hats: string[]; coats: string[]; skins: string[]; hair: string[]; scarves: string[] }>> = {
  nusantara: { hats: ['hair', 'hijab', 'peci', 'hair', 'caping', 'hijab', 'cap', 'bun'], coats: ['#2f6a8f', '#a0522d', '#3d7a4f', '#c9a23a', '#7a3b55', '#e6e2d6', '#4a5d8c', '#8f6a3a'], skins: ['#e0b48c', '#c99067', '#d9a77f', '#b9825c'], hair: ['#1f1a17', '#2b211c', '#3a2a20'], scarves: ['#d9a3a0', '#6f8fb3', '#e8d5a8', '#7a9a6a', '#b86b77', '#3f4f6f'] },
  middleeast: { hats: ['hair', 'hijab', 'cap', 'hijab', 'bald', 'hair'], coats: ['#e8e2d4', '#8a7a5c', '#5a6b7a', '#b8865b', '#3d4f3a', '#d9cfb8'], skins: ['#e5bf98', '#d2a07a', '#c08a62'], hair: ['#1f1a17', '#3a2a20', '#6b5a4a'], scarves: ['#2f3b4f', '#6b4f3a', '#e8e2d4', '#7a5c6b'] },
  eastasia: { hats: ['hair', 'bun', 'cap', 'caping', 'hair', 'longhair'], coats: ['#3a5f8a', '#8c3b3b', '#4f6b4f', '#d9c7a0', '#2f2f3a', '#b85c3a'], skins: ['#f2d3b3', '#e8c49e', '#f0caa5'], hair: ['#151313', '#221c1a'], scarves: ['#8c3b3b'] },
  modern: { hats: ['hair', 'cap', 'longhair', 'bun', 'bald', 'hair', 'hijab'], coats: ['#3f6fb5', '#e07a5f', '#81b29a', '#f2cc8f', '#3d405b', '#9a8c98', '#2a9d8f'], skins: ['#f5c9a0', '#ecd0b6', '#c99067', '#8d5a3c', '#e0b48c'], hair: ['#2b211c', '#6b4a2f', '#c9a25a', '#151313'], scarves: ['#3d405b', '#e07a5f', '#81b29a'] }
}

function folk(seed: number, region: CartoonRegion): Outfit {
  const look = FOLK[region]
  if (!look) return townsfolk(seed)
  const at = <T,>(list: T[], k: number): T => list[Math.floor(hash(seed, k) * list.length) % list.length]
  const hat = at(look.hats, 21), hair = at(look.hair, 22)
  const woman = hat === 'hijab' || hat === 'bun' || hat === 'longhair'
  return {
    jacket: at(look.coats, 23), pants: woman ? at(look.coats, 24) : '#3b3f52', boots: '#4a3426', skin: at(look.skins, 25), hat,
    ...(hat === 'hijab' ? { hijab: at(look.scarves, 26) } : hat === 'cap' ? { cap: at(look.coats, 27) } : { hair }),
    ...(woman ? { dress: at(look.coats, 28) } : {}),
    ...(hash(seed, 29) < 0.2 ? { build: 'stout' as const } : hash(seed, 29) > 0.85 ? { build: 'slim' as const } : {}),
    shape: (seed % 97) + 1
  }
}

/**
 * Office crowds for the everyday look: shirts, batik and polka dots, lanyards, a guard now and then, all on round
 * white heads like the cast.
 */
const OFFICE_FOLK = {
  wear: ['shirt', 'batik', 'shirt', 'tshirt', 'shirt', 'batik', 'suit'], cloth: ['none', 'batik', 'stripes', 'none', 'dots', 'batik', 'pinstripe'],
  coats: ['#e8e2d4', '#c9a23a', '#3f6fb5', '#2f8f6f', '#d9e4f2', '#b5653f', '#2b2f45'], prints: ['#7a3b2b', '#3d2a1a', '#ffffff', '#f4f1ea', '#2f5fc9', '#f2c230', '#9aa4b4'],
  hats: ['hair', 'spiky', 'hijab', 'bald', 'bun', 'hair', 'longhair'], hair: ['#1d1a1a', '#2b211c', '#151313'], scarves: ['#d23a35', '#2f6fb5', '#e8d5a8', '#7a9a6a', '#b86b77']
}

function officeFolk(seed: number, skin: string): Outfit {
  const at = <T,>(list: T[], k: number): T => list[Math.floor(hash(seed, k) * list.length) % list.length]
  // Neighbours get different silhouettes and clothes, rather than independent draws accidentally cloning a coworker.
  const i = (seed * 3) % OFFICE_FOLK.wear.length, hat = OFFICE_FOLK.hats[i]
  const woman = hat === 'hijab' || hat === 'bun' || hat === 'longhair'
  return {
    jacket: OFFICE_FOLK.coats[i], pants: woman ? '#3b3f52' : '#2a2c33', boots: '#2a2c33', skin, hat, figure: 'round',
    wear: OFFICE_FOLK.wear[i], cloth: OFFICE_FOLK.cloth[i], clothColor: OFFICE_FOLK.prints[i],
    ...(hat === 'hijab' ? { hijab: at(OFFICE_FOLK.scarves, 33) } : { hair: at(OFFICE_FOLK.hair, 34) }),
    ...(hash(seed, 35) < 0.5 ? { badge: ' ' } : {}),
    shape: (seed % 97) + 1
  }
}

export function outfitOf(c: CartoonCharacter): Outfit {
  const hat = c.hat === 'none' ? null : c.hat
  return {
    ...(c.figure === 'round' ? { figure: 'round' as const } : {}),
    ...(c.outfit && c.outfit !== 'plain' ? { wear: c.outfit } : {}),
    ...(c.cloth && c.cloth !== 'none' ? { cloth: c.cloth } : {}),
    ...(c.clothColor ? { clothColor: c.clothColor } : {}),
    ...(c.lanyard ? { badge: c.name.split(/\s+/).filter((w) => !/^(pak|bu|bapak|ibu|mas|mbak|kak)$/i.test(w))[0] ?? c.name } : {}),
    // A long dress for the robe-like outfits, so a gamis or a daster reaches the ankles.
    ...((c.outfit === 'gamis' || c.outfit === 'daster') && !c.dress ? { dress: c.jacket } : {}),
    ...(c.outfit === 'daster' && (!c.cloth || c.cloth === 'none') ? { cloth: 'floral' } : {}),
    jacket: c.jacket, pants: c.pants, boots: c.boots, skin: c.skin, build: c.build, hat,
    ...(['hair', 'spiky', 'longhair', 'bun', 'bald'].includes(c.hat) ? { hair: c.hatColor } : {}),
    ...(c.hat === 'cap' ? { cap: c.hatColor } : {}),
    ...(c.hat === 'hijab' ? { hijab: c.hatColor } : {}),
    ...(c.dress ? { dress: c.dress } : {}),
    ...(c.moustache ? { moustache: c.moustache } : {}),
    ...(c.beard ? { beard: c.beard } : {}),
    ...(c.glasses ? { glasses: true, ...(c.glassesStyle && c.glassesStyle !== 'round' ? { glassKind: c.glassesStyle } : {}) } : {}),
    ...(c.moustache && c.moustacheStyle && c.moustacheStyle !== 'thick' ? { mstyle: c.moustacheStyle } : {}),
    ...(c.face ? { shape: c.face } : {})
  }
}

function faceAt(a: CartoonActor, t: number): CartoonExpression {
  let expr: CartoonExpression = 'neutral'
  // Reactions land just before their word.
  for (const f of a.faces) if (f.at - 2 / CARTOON_FPS <= t) expr = f.expr
  return expr
}

/** A person for the flat painter: the drawing, its lean (radians, top toward -x when positive) and squash. */
export interface FlatFigure { drawing: Drawing; tilt: number; stretch: number; background: boolean }
/** An effect for the flat painter: a square drawing of `size` design units, `scale` metres wide, centred at x, y, z. */
export interface FlatFx { key: string; size: number; draw: (p: Pen) => void; x: number; y: number; z: number; scale: number; onTop: boolean }

export interface Drawing { key: string; w: number; h: number; k: number; x: number; z: number; mirror: boolean; draw: (p: Pen) => void; standing: boolean }

interface Figure {
  visible?: boolean
  background?: boolean
  performance?: ReturnType<typeof performanceAt>
  gait?: number
  index: number
  outfit: Outfit
  outfitKey: string
  x: number
  z: number
  dx: number
  dz: number
  moving: boolean
  mode: CartoonActor['mode']
  expr: CartoonExpression
  lid: number
  phase: number
  /** Saw or hammer position for the work modes, from the shared tool clock. */
  tool: number
  /** Upper-body lean in degrees from the plan, and what the hands carry. */
  tilt: number
  hold: CartoonActor['hold']
  /** From cartoonActing: squash and stretch around the feet, and a lean into the direction of travel. */
  stretch: number
  lean: number
  /** The near actor of an over-the-shoulder shot, drawn from behind. */
  back: boolean
  /** Seat height in metres when they sit on a chair or bench (from the plan reader). */
  seat?: number
}

export class Stage {
  private pool = new Pool()
  private actors: Actor[] = []
  private effects: Effect[] = []
  private sun = new THREE.Vector3(0.5, 0.75, -0.4)
  private outfits = new Map<string, Outfit>()

  constructor(private parent: THREE.Object3D, private plan: CartoonPlan, private height: number) {
    for (const c of plan.cast) this.outfits.set(c.id, outfitOf(c))
  }

  /** Drawing size by distance. Sizes are for 1920 output, so a small preview also draws small and stays quick. */
  private tier(d: number): [number, number, number] {
    const [w, h, k]: [number, number, number] = d < 3.2 ? [1800, 3000, 3] : d < 6.5 ? [1080, 1800, 1.8] : d < 16 ? [480, 800, 0.8] : [240, 400, 0.4]
    const scale = Math.max(0.34, Math.min(1, this.height / 1920))
    return [Math.round(w * scale), Math.round(h * scale), k * scale]
  }

  private light2D(right: THREE.Vector3, mirror: boolean): number {
    const sx = this.sun.dot(right) * (mirror ? -1 : 1)
    return Math.round(Math.atan2(-this.sun.y, sx) / (Math.PI / 4)) * (Math.PI / 4)
  }

  private drawing(f: Figure, cam: THREE.Vector3, right: THREE.Vector3): Drawing {
    const distance = Math.hypot(cam.x - f.x, cam.y - 1.2, cam.z - f.z)
    const [w, h, k] = this.tier(distance)
    const tx = cam.x - f.x, tz = cam.z - f.z, tl = Math.hypot(tx, tz) || 1
    const c = (tx * f.dx + tz * f.dz) / tl
    const onSide = c < 0.57 && c > -0.57
    // Walking away still shows the face: the source has no back view, and a turned card reads better than none.
    // The side drawing has no hands to carry with, so a carrier always shows the front.
    const gesture = f.performance
    // Holding a kite's string: the arm reaches toward the kite while they just stand, whatever they look at.
    const string = f.mode === 'stand' ? gesture?.string : undefined
    const useSide = !f.back && onSide && f.hold === 'none' && f.tilt === 0 && !string && !gesture?.target && !gesture?.mouthOpen && !gesture?.headTilt && (f.mode === 'walk' || f.mode === 'march' || f.mode === 'stand')
    const mirror = useSide && f.dx * right.x + f.dz * right.z < 0
    const light = this.light2D(right, mirror)
    const seed = seedOf(f.index)
    const foreshorten = q(Math.sqrt(Math.max(0, 1 - c * c)), 20)
    const walking = f.moving && (f.mode === 'walk' || f.mode === 'march')
    const wave = f.mode === 'wave' ? q(Math.sin((gesture?.clock ?? f.phase) * Math.PI * 3) * (gesture?.gesture ?? 1), 8) : undefined
    const frontMode: FrontOpts['mode'] = f.mode === 'sit' ? 'sit' : f.mode === 'fall' ? 'fall' : walking ? (f.mode === 'march' ? 'march' : 'stroll') : 'stand'
    // Quantized so the drawing cache holds a handful of tool positions instead of one per frame.
    const prop: FrontOpts['prop'] = f.mode === 'saw' ? ['saw', q(f.tool, 8)] : f.mode === 'hammer' ? ['hammer', q(f.tool, 8)] : null
    const attention = gesture?.target ? (gesture.target.x - f.x) * right.x + (gesture.target.z - f.z) * right.z : 0
    const look = Math.max(-1, Math.min(1, attention / 2 + (gesture?.look ?? 0)))
    const reach = string ? (string.x - f.x) * right.x + (string.z - f.z) * right.z : attention
    const front: FrontOpts = {
      phase: walking ? q(f.phase, 64) : 0, lift: 60 * (f.gait ?? 1), expr: f.expr, mode: frontMode, blink: f.lid, light, seed, ...(wave !== undefined ? { wave } : {}), ...(prop ? { prop } : {}),
      look: q(look, 8), headTilt: q(gesture?.headTilt ?? 0, 0.5), headBob: q(gesture?.headBob ?? 0, 0.5),
      mouthOpen: q(gesture?.mouthOpen ?? 0, 4), ...(gesture?.working ? { typing: q(gesture.typing, 4) } : {}),
      pointAmount: string ? 1 : q(gesture?.gesture ?? 1, 4), pointSide: reach < -0.1 ? -1 : 1,
      // Steps of 5 degrees keep the drawing cache small; nobody reads a 2-degree difference.
      ...(f.mode === 'sit' && f.seat ? { seat: Math.round(f.seat / CARTOON_DRAW_UNIT / 8) * 8 } : {}),
      ...(f.tilt ? { tilt: Math.round(f.tilt / 5) * 5 } : {}), ...(f.mode === 'point' || string ? { point: true } : {}), ...(f.hold !== 'none' ? { carry: f.hold } : {}), ...(f.back ? { back: true } : {})
    }
    const side: SideOpts = { phase: walking ? q(f.phase, 64) : 0, expr: f.expr, mode: walking ? 'march' : 'stand', blink: f.lid, stride: foreshorten, stomp: f.gait ?? 1, light, seed }
    return {
      key: useSide ? `S|${f.outfitKey}|${JSON.stringify(side)}` : `F|${f.outfitKey}|${JSON.stringify(front)}`,
      w, h, k, x: f.x, z: f.z, mirror,
      standing: f.mode !== 'fall',
      draw: (p) => (useSide ? bodySide(p, f.outfit, side) : bodyFront(p, f.outfit, front))
    }
  }

  private figures(shot: CartoonShot, t: number): Figure[] {
    const out: Figure[] = []
    shot.actors.forEach((a) => {
      const own = this.outfits.get(a.id)
      // Through someone's eyes the lens is inside their head: they are not drawn in that shot.
      if (!own || (shot.framing === 'pov' && a.id === shot.over)) return
      // Clothes for this shot only: the same person in a T-shirt at home and in uniform at work.
      const change = a.outfit && a.outfit !== 'same' ? a.outfit : ''
      const outfit: Outfit = change ? { ...own, wear: change === 'plain' ? undefined : change, ...(change === 'gamis' || change === 'daster' ? { dress: own.dress ?? own.jacket } : {}) } : own
      const index = this.plan.cast.findIndex((c) => c.id === a.id)
      const at = actorMotionAt(a, t)
      const performance = performanceAt(a, shot, this.plan, t)
      const heading = (a.facing * Math.PI) / 180
      const dx = a.toX !== a.x || a.toZ !== a.z ? a.toX - a.x : Math.sin(heading)
      const dz = a.toX !== a.x || a.toZ !== a.z ? a.toZ - a.z : Math.cos(heading)
      const swaps = a.faces.slice(1).map((f) => f.at)
      out.push({
        index, outfit, outfitKey: change ? `${a.id}~${change}` : a.id, x: at.x, z: at.z, dx, dz, moving: at.moving, mode: performance.mode, background: a.role === 'background',
        expr: faceAt(a, t), lid: lidAt(t, index, swaps), phase: at.phase, gait: at.gait, performance,
        tool: performance.mode === 'saw' ? sawStroke(performance.clock, 0) : performance.mode === 'hammer' ? hammerStrike(performance.clock, 0) : 0,
        tilt: a.tilt ?? 0, hold: a.hold ?? 'none', seat: a.seat ?? 0,
        // Seen from behind when the lens stands at their shoulder or rides behind them.
        back: (!!shot.over && a.id === shot.over) || (shot.follow?.target === a.id && (shot.follow.mode === 'behind' || shot.follow.mode === 'shoulder')),
        ...cartoonActing(a, shot, t, hash(index + 7, 5))
      })
    })
    const set = this.plan.sets.find((s) => s.id === shot.set)
    const region = set?.region ?? 'european'
    // Everyone in the street of an everyday-look story is drawn the same way as the cast.
    const round = this.plan.cast.some((c) => c.figure === 'round') ? (this.plan.cast.find((c) => c.figure === 'round')?.skin ?? '#fbf8f2') : ''
    shot.crowds.forEach((crowd, n) => out.push(...this.crowd(crowd, n, t, region, set?.setting, round, shot)))
    return out
  }

  private crowd(crowd: CartoonCrowd, n: number, t: number, region: CartoonRegion, setting: CartoonSetting | undefined, roundSkin: string, shot: CartoonShot): Figure[] {
    // Everyday-look walkers pass across the picture behind the lead, as people do in an office, instead of stepping in
    // place; they go both ways and wrap round well outside the frame.
    const across = roundSkin && crowd.mode === 'walk'
    return Array.from({ length: crowd.count }, (_, i) => {
      const seed = n * 31 + i + 40
      const a = hash(seed, 1) * Math.PI * 2, d = Math.sqrt(hash(seed, 2)) * crowd.radius
      if (across) {
        const at = backgroundWalkAt(crowd, seed, t, shot, this.plan)
        const outfit = officeFolk(seed, roundSkin)
        return {
          index: seed, outfit, outfitKey: `rfolk${setting}${seed}`, ...at, mode: crowd.mode, background: true,
          expr: crowd.expr, lid: lidAt(t, seed, []),
          tool: 0, tilt: 0, hold: 'none' as const, stretch: crowdBreath(t, hash(seed, 4)), lean: 0, back: false
        }
      }
      const outfit = roundSkin ? (['office', 'lobby', 'meeting', 'bossroom', 'pantry', 'parking'].includes(setting ?? '') ? officeFolk(seed, roundSkin) : { ...folk(seed, region), figure: 'round' as const, skin: roundSkin }) : folk(seed, region)
      return {
        index: seed, outfit, outfitKey: roundSkin ? `rfolk${setting}${seed}` : region === 'european' ? `folk${seed % 12}` : `folk${region}${seed}`,
        x: crowd.x + Math.cos(a) * d, z: crowd.z + Math.sin(a) * d,
        ...(roundSkin ? backgroundStandAt(crowd, seed, shot, this.plan) : {}), background: true,
        dx: 0, dz: 1, moving: crowd.mode === 'march' || crowd.mode === 'walk', mode: crowd.mode,
        expr: crowd.expr, lid: lidAt(t, seed, []), phase: ((t * 1.1 / CARTOON_STRIDE_METERS + hash(seed, 3)) % 1 + 1) % 1,
        tool: 0, tilt: 0, hold: 'none', stretch: crowdBreath(t, hash(seed, 4)), lean: 0, back: false
      }
    })
  }

  private blobs(light: CartoonLight, x: number, z: number): { key: string; cw: number; ch: number; draw: (p: Pen) => void; x: number; y: number; z: number; w: number; h: number; rot: number }[] {
    const hl = Math.hypot(this.sun.x, this.sun.z) || 1, ox = -this.sun.x / hl, oz = -this.sun.z / hl, rot = Math.atan2(-ox, -oz)
    const contact = light === 'golden' ? '#c9c4d2' : light === 'night' ? '#8f93ad' : '#c6c8d6'
    const out = [{ key: `blob|contact|${contact}`, cw: 128, ch: 128, draw: (p: Pen) => fxContact(p, contact), x: x + ox * 0.03, y: 0.022, z: z + oz * 0.03, w: 0.52, h: 0.4, rot }]
    if (light !== 'day') return out
    const elevation = Math.asin(Math.min(0.99, Math.max(0.1, this.sun.y)))
    const length = Math.min(2.4, Math.max(0.5, 1.6 / Math.tan(elevation))), h = length + 0.55, c = 0.3 * h
    return [{ key: 'blob|shadow|#e0e2ec', cw: 128, ch: 256, draw: (p: Pen) => fxShadow(p, '#e0e2ec'), x: x + ox * c, y: 0.018, z: z + oz * c, w: 0.72, h, rot }, ...out]
  }

  private fx(shot: CartoonShot, t: number, cam: THREE.Camera): number {
    let used = 0
    for (const f of shot.fx) used = this.oneFx(f, shot, t, cam, used)
    return used
  }

  /** What one effect looks like at t and where it is, or null outside its time; shared by the 3D stage and the flat painter. */
  private fxDrawing(f: CartoonFx, shot: CartoonShot, t: number, used: number): FlatFx | null {
    const span = f.kind === 'creak' || f.kind === 'notes' ? 1.4 : f.kind === 'splash' ? 1.1 : 0.6
    const u = (t - f.at) / span
    if (u < 0 || u >= 1) return null
    const target = shot.actors.find((a) => a.id === f.target)
    const prop = this.plan.sets.find((s) => s.id === shot.set)?.props.find((p) => p.id === f.target)
    const moved = prop ? propChangeAt(shot, prop.id, t) : null
    const at = target ? { ...actorAt(target, t), y: 1.45 } : prop ? { x: prop.x + moved!.x, z: prop.z + moved!.z, y: 1 + moved!.lift } : { x: f.x, z: f.z, y: f.y }
    const v = q(u, 30)
    const kinds: Record<CartoonFx['kind'], [number, (p: Pen) => void]> = {
      burst: [500, (p) => fxBurst(p, v)],
      splash: [800, (p) => fxSplash(p, v)],
      puff: [500, (p) => fxPuff(p, v)],
      stars: [500, (p) => fxStars(p, v)],
      ring: [500, (p) => fxRing(p, v)],
      notes: [256, (p) => fxNote(p, used % 2)],
      creak: [300, (p) => fxCreak(p, q((t * 1.3) % 1, 30))]
    }
    const [size, draw] = kinds[f.kind]
    return {
      key: `${f.kind}${f.kind === 'notes' ? used % 2 : f.kind === 'creak' ? q((t * 1.3) % 1, 30) : v}`, size, draw,
      x: at.x, y: at.y + (f.kind === 'notes' ? u : 0), z: at.z, scale: f.size * 1.4, onTop: !!prop && !target
    }
  }

  /**
   * The flat look paints the same people and effects in 2D: the drawings a front-on camera sees, with no mesh. The
   * camera only decides front or side drawings, which way a walker leans, and nothing else.
   */
  flatItems(shot: CartoonShot, t: number, cam: THREE.PerspectiveCamera): { figures: FlatFigure[]; fx: FlatFx[] } {
    const right = new THREE.Vector3(1, 0, 0)
    const figures = this.figures(shot, t).filter((f) => f.visible !== false).map((f) => ({
      drawing: this.drawing(f, cam.position, right),
      tilt: f.mode === 'fall' ? 0.5 : -f.lean * (Math.sign(f.dx) || 1),
      stretch: f.stretch,
      background: !!f.background
    }))
    const fx = shot.fx.flatMap((f, i) => this.fxDrawing(f, shot, t, i) ?? [])
    return { figures, fx }
  }

  private oneFx(f: CartoonFx, shot: CartoonShot, t: number, cam: THREE.Camera, used: number): number {
    const d = this.fxDrawing(f, shot, t, used)
    if (!d) return used
    const effect = this.effect(used)
    effect.onTop = d.onTop
    effect.request = this.pool.request(d.key, d.size, d.size, 1, d.draw)
    effect.mesh.material = effect.material
    effect.mesh.visible = true
    effect.mesh.position.set(d.x, d.y, d.z)
    effect.mesh.quaternion.copy(cam.quaternion)
    effect.mesh.scale.set(d.scale, d.scale, 1)
    return used + 1
  }

  private trails(shot: CartoonShot, t: number, cam: THREE.Camera, used: number): number {
    const set = this.plan.sets.find((s) => s.id === shot.set)
    if (!set) return used
    const wet = set.setting === 'underwater'
    for (const c of shot.changes ?? []) {
      const dx = (c.toX ?? 0) - (c.fromX ?? 0), dz = (c.toZ ?? 0) - (c.fromZ ?? 0), run = Math.hypot(dx, dz)
      const prop = set.props.find((p) => p.id === c.target)
      if (!prop || run < 0.5 || t < c.start) continue
      const ux = dx / run, uz = dz / run, tail = (TRAIL_TAIL[prop.kind] ?? 0.5) * prop.scale
      const last = Math.floor((Math.min(t, c.end) - c.start) / TRAIL_STEP)
      for (let n = last; n > last - TRAIL_COUNT && n >= 0; n--) {
        const born = c.start + n * TRAIL_STEP, age = t - born
        if (age < 0 || age > TRAIL_LIFE) continue
        const at = propChangeAt(shot, prop.id, born), k = age / TRAIL_LIFE
        const jx = (hash(n, 21) - 0.5) * 0.5, jy = (hash(n, 22) - 0.5) * 0.4, jz = (hash(n, 23) - 0.5) * 0.5
        const size = (wet ? 0.32 + 0.25 * hash(n, 24) : 0.55 + 0.4 * hash(n, 24)) * (1 - 0.65 * k) * Math.max(0.6, Math.min(2, prop.scale))
        const effect = this.effect(used++)
        effect.onTop = false
        effect.request = this.pool.request(wet ? 'trail|bubble' : 'trail|smoke', 128, 128, 1, wet ? drawBubble : drawSmoke)
        effect.mesh.visible = true
        effect.mesh.position.set(prop.x + at.x - ux * tail + jx, (prop.y ?? 0) + at.lift + 0.25 + jy + age * (wet ? 1.1 : 0.35), prop.z + at.z - uz * tail + jz)
        effect.mesh.quaternion.copy(cam.quaternion)
        effect.mesh.scale.set(size, size, 1)
      }
    }
    return used
  }

  private effect(i: number): Effect {
    return this.effects[i] ?? (this.effects[i] = new Effect(this.parent))
  }

  private actor(i: number): Actor {
    return this.actors[i] ?? (this.actors[i] = new Actor(this.parent))
  }

  /** Poses every character and effect of the shot for time t. `sun` points toward the light. */
  pose(shot: CartoonShot, t: number, cam: THREE.PerspectiveCamera, sun: THREE.Vector3, castShadow: boolean): void {
    this.sun.copy(sun)
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
    // Someone the lens is practically touching is behind or beside the camera in any real shoot: drawn, they fill the
    // frame with a blurred face. The over-the-shoulder actor stands 2 m or more away, so it is never caught by this.
    const figures = this.figures(shot, t).filter((f) => Math.hypot(f.x - cam.position.x, f.z - cam.position.z) > 0.75)
    let used = 0
    let fxUsed = this.trails(shot, t, cam, this.fx(shot, t, cam))
    for (const figure of figures) {
      if (figure.visible === false) continue
      if (figure.background && figures.some((lead) => {
        if (lead.background) return false
        const dx = lead.x - cam.position.x, dz = lead.z - cam.position.z, length = Math.hypot(dx, dz) || 1
        const ex = figure.x - cam.position.x, ez = figure.z - cam.position.z, along = (ex * dx + ez * dz) / length
        return along > 0 && along < length && Math.abs(ex * dz - ez * dx) / length < 0.75
      })) continue
      const drawing = this.drawing(figure, cam.position, right)
      const actor = this.actor(used++)
      actor.request = this.pool.request(drawing.key, drawing.w, drawing.h, drawing.k, drawing.draw)
      actor.mesh.visible = true
      actor.mesh.position.set(drawing.x, 0, drawing.z)
      // Leaning forward means toward the side of the screen the figure travels to; a positive z turn tips the top left.
      const toward = Math.sign(figure.dx * right.x + figure.dz * right.z) || 1
      actor.mesh.rotation.set(0, Math.atan2(cam.position.x - drawing.x, cam.position.z - drawing.z), figure.mode === 'fall' ? 0.5 : -figure.lean * toward)
      actor.mesh.scale.set((drawing.mirror ? -1 : 1) / Math.sqrt(figure.stretch), figure.stretch, 1)
      actor.mesh.castShadow = castShadow
      if (!drawing.standing) continue
      for (const blob of this.blobs(shot.light, drawing.x, drawing.z)) {
        const effect = this.effect(fxUsed++)
        effect.request = this.pool.request(blob.key, blob.cw, blob.ch, 1, blob.draw)
        effect.mesh.visible = true
        effect.mesh.position.set(blob.x, blob.y, blob.z)
        effect.mesh.rotation.set(-Math.PI / 2, 0, blob.rot)
        effect.mesh.scale.set(blob.w, blob.h, 1)
      }
    }
    for (let i = used; i < this.actors.length; i++) this.actors[i].mesh.visible = false
    for (let i = fxUsed; i < this.effects.length; i++) this.effects[i].mesh.visible = false
    this.pool.flush()
    for (let i = 0; i < used; i++) this.actors[i].bind()
    for (let i = 0; i < fxUsed; i++) this.effects[i].bind()
  }

  dispose(): void {
    this.pool.dispose()
    for (const a of this.actors) { a.material.dispose(); a.depth.dispose() }
    for (const e of this.effects) { e.material.dispose(); e.blob.dispose(); e.top.dispose() }
  }
}
