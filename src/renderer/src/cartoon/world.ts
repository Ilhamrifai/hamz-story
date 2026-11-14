import * as THREE from 'three'
import type { CartoonDressing, CartoonPropKind, CartoonRegion, CartoonSetting } from '@shared/cartoon'
import { Batch, V, addVeg, house, inTheWay, lam } from './vendor/build'

/**
 * The surroundings of a set, built for the place the story happens in: a kampung lane in Java, a souk street, an
 * East Asian alley, a modern suburb. Written for Bang Story from plain shapes in the shared two-tone material, so the
 * world ink outlines it like everything else. Everything here stays out of the action (|x| and |z| below 8) and out of
 * every camera's sight line, like the rest of the scenery.
 */

/** Adds one built-in prop kit at a spot; given by sets.ts so the kits stay in one place. */
export type KitAdder = (kind: CartoonPropKind, x: number, z: number, yaw: number, scale?: number, color?: string) => void

const flat = (hex: string): THREE.Material => lam(`flat${hex}`, () => ({ color: hex }))
const BOX = new THREE.BoxGeometry(1, 1, 1)
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 12)
/** A square pyramid with a 1 x 1 base: a hip roof once scaled to the house. */
const PYRAMID = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4)
const BALL = new THREE.SphereGeometry(0.5, 14, 10)
const DOME = new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)
const DISC = new THREE.CylinderGeometry(0.5, 0.5, 1, 18, 1, false, 0, Math.PI).rotateX(Math.PI / 2)

type Chooser = <T>(list: readonly T[]) => T

function frame(x: number, z: number, yaw: number): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z)
}

/** One scaled shape in a building's own frame (front facade toward local +z). */
function piece(b: Batch, f: THREE.Matrix4, geo: THREE.BufferGeometry, hex: string, x: number, y: number, z: number, w: number, h: number, d: number, tiltZ = 0, tiltX = 0): void {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, 0, tiltZ))
  b.add(geo, flat(hex), f.clone().multiply(new THREE.Matrix4().compose(V(x, y, z), q, V(w, h, d))))
}

/** Is a building's footprint (w across its front, d deep) in a sight line? Then it is left out, as the source does. */
function blocked(x: number, z: number, yaw: number, w: number, d: number, h: number): boolean {
  const across = Math.abs(Math.sin(yaw)) > 0.5, hx = (across ? d : w) / 2 + 0.6, hz = (across ? w : d) / 2 + 0.6
  return inTheWay(x - hx, x + hx, 0, h, z - hz, z + hz)
}

/** A window: a dark pane in a light frame, with sills, so a wall reads as lived in from far away. */
function windowPane(b: Batch, f: THREE.Matrix4, x: number, y: number, face: number, w: number, h: number, trim: string, pane = '#2f3b45'): void {
  piece(b, f, BOX, trim, x, y, face + 0.03, w + 0.2, h + 0.2, 0.06)
  piece(b, f, BOX, pane, x, y, face + 0.07, w, h, 0.04)
  piece(b, f, BOX, trim, x, y - h / 2 - 0.12, face + 0.12, w + 0.3, 0.08, 0.2)
}

// ---------------- Nusantara ----------------
const NUSA_WALLS = ['#f1e3c6', '#cfe3cf', '#c4dbe6', '#f2d0a9', '#ece6d8', '#e8c9a8', '#d9e2b8', '#f4f1ea']
const NUSA_ROOFS = ['#b5532f', '#9c4a2c', '#6e4a3a', '#c2683f', '#8a3b2b']
const NUSA_TRIM = ['#2f6a5a', '#3f6fb5', '#7a4f33', '#f4f1ea', '#2f5f6a']
const AWNINGS = ['#2f8f6f', '#3f6fb5', '#d9483b', '#e8b13a', '#7a4f9a', '#e07a5f']
const SIGNS = ['#f2c230', '#d9483b', '#3f6fb5', '#2f8f6f', '#f4f1ea']

/** A kampung house: one storey on a low plinth, a hip roof of clay tiles, and often a veranda on two posts. */
function kampungHouse(b: Batch, pick: Chooser, r: () => number, x: number, z: number, yaw: number): number {
  const w = 6 + r() * 2.5, d = 6.5, h = 2.9
  if (blocked(x, z, yaw, w, d, 5.6)) return w
  const f = frame(x, z, yaw), wall = pick(NUSA_WALLS), trim = pick(NUSA_TRIM), roof = pick(NUSA_ROOFS), front = d / 2
  piece(b, f, BOX, '#9a948a', 0, 0.15, 0, w + 0.2, 0.3, d + 0.2)
  piece(b, f, BOX, wall, 0, 0.3 + h / 2, 0, w, h, d)
  piece(b, f, BOX, shadeHex(roof, 0.75), 0, 0.3 + h + 0.06, 0, w + 1.4, 0.14, d + 1.4)
  piece(b, f, PYRAMID, roof, 0, 0.3 + h + 0.95, 0, w + 1.4, 1.9, d + 1.4)
  const door = (r() - 0.5) * w * 0.3
  piece(b, f, BOX, trim === '#f4f1ea' ? '#6b4a32' : trim, door, 1.3, front + 0.03, 0.95, 2, 0.06)
  for (const s of [-1, 1]) if (Math.abs(s * w * 0.3 - door) > 1.2) windowPane(b, f, s * w * 0.3, 1.75, front, 0.9, 0.95, trim === '#f4f1ea' ? '#7a4f33' : '#f4f1ea')
  if (r() < 0.65) {
    piece(b, f, BOX, shadeHex(roof, 0.9), 0, 2.75, front + 0.85, w * 0.72, 0.1, 1.7, 0, -0.12)
    for (const s of [-1, 1]) piece(b, f, CYL, trim === '#f4f1ea' ? '#7a4f33' : trim, s * w * 0.34, 1.4, front + 1.55, 0.14, 2.6, 0.14)
  }
  return w
}

/** A two-storey shophouse (ruko): a rolling shutter or an open shop below an awning, a blank signboard, two windows up. */
function shophouse(b: Batch, pick: Chooser, r: () => number, x: number, z: number, yaw: number): number {
  const w = 4.6 + r() * 1.6, d = 8, h = 6.6
  if (blocked(x, z, yaw, w, d, h + 0.8)) return w
  const f = frame(x, z, yaw), wall = pick(NUSA_WALLS), front = d / 2
  piece(b, f, BOX, wall, 0, h / 2, 0, w, h, d)
  piece(b, f, BOX, shadeHex(wall, 0.85), 0, h + 0.3, front - 0.1, w, 0.6, 0.2)
  if (r() < 0.5) piece(b, f, BOX, '#9aa3ad', 0, 1.35, front + 0.03, w - 0.5, 2.5, 0.06)
  else {
    piece(b, f, BOX, '#3a3530', 0, 1.35, front + 0.02, w - 0.5, 2.5, 0.05)
    for (let k = 0; k < 4; k++) piece(b, f, BOX, pick(AWNINGS), -w / 2 + 0.7 + k * (w - 1.4) / 3, 0.55, front + 0.4, 0.7, 0.5, 0.5)
  }
  piece(b, f, BOX, pick(AWNINGS), 0, 2.95, front + 0.7, w, 0.08, 1.4, 0, -0.18)
  piece(b, f, BOX, pick(SIGNS), 0, 3.65, front + 0.05, w - 0.7, 0.7, 0.08)
  for (const s of [-1, 1]) windowPane(b, f, s * w * 0.24, 5, front, 1, 1.2, '#f4f1ea')
  return w
}

// ---------------- Middle East ----------------
const SAND_WALLS = ['#efe4cf', '#e6d2ae', '#d9c09a', '#f2ece0', '#dcc7a3', '#e9d8b9']
const SAND_DOORS = ['#6b4a32', '#2f6a8f', '#3f7a6a', '#8a3b2b']

/** A flat-roofed cube house with a parapet, an arched door and small deep windows; now and then a second storey. */
function cubeHouse(b: Batch, pick: Chooser, r: () => number, x: number, z: number, yaw: number): number {
  const w = 5.5 + r() * 3, d = 7, h = 3.4 + (r() < 0.45 ? 3 : 0)
  if (blocked(x, z, yaw, w, d, h + 1.5)) return w
  const f = frame(x, z, yaw), wall = pick(SAND_WALLS), door = pick(SAND_DOORS), front = d / 2
  piece(b, f, BOX, wall, 0, h / 2, 0, w, h, d)
  for (const [px, pz, pw, pd] of [[0, front - 0.12, w, 0.24], [0, -front + 0.12, w, 0.24], [w / 2 - 0.12, 0, 0.24, d], [-w / 2 + 0.12, 0, 0.24, d]])
    piece(b, f, BOX, shadeHex(wall, 0.93), px, h + 0.25, pz, pw, 0.5, pd)
  const dx = (r() - 0.5) * w * 0.3
  piece(b, f, BOX, door, dx, 0.9, front + 0.03, 1.1, 1.8, 0.06)
  piece(b, f, DISC, door, dx, 1.8, front + 0.03, 1.1, 0.06, 1.1)
  for (const s of [-1, 1]) if (Math.abs(s * w * 0.3 - dx) > 1.2) windowPane(b, f, s * w * 0.3, 1.9, front, 0.6, 0.7, shadeHex(wall, 0.8), '#3a3026')
  if (h > 5) windowPane(b, f, 0, 4.9, front, 0.8, 0.8, shadeHex(wall, 0.8), '#3a3026')
  if (r() < 0.25) piece(b, f, DOME, '#f2ece0', w * 0.2, h, -d * 0.1, 2.2, 1.7, 2.2)
  return w
}

// ---------------- East Asia ----------------
/** White walls in a dark timber frame under a wide dark-tiled hip roof, with red lanterns at the eaves. */
function eavesHouse(b: Batch, pick: Chooser, r: () => number, x: number, z: number, yaw: number): number {
  const w = 6 + r() * 2, d = 6.5, h = 3
  if (blocked(x, z, yaw, w, d, 5.4)) return w
  const f = frame(x, z, yaw), front = d / 2, wood = pick(['#5a3b2a', '#4a3026', '#6b3a2a']), roof = pick(['#3e4652', '#4a4f5a', '#5a5048'])
  piece(b, f, BOX, '#9a948a', 0, 0.2, 0, w + 0.3, 0.4, d + 0.3)
  piece(b, f, BOX, '#f2ede2', 0, 0.4 + h / 2, 0, w, h, d)
  for (const s of [-1, 0, 1]) piece(b, f, BOX, wood, s * (w / 2 - 0.12), 0.4 + h / 2, front + 0.05, 0.24, h, 0.12)
  piece(b, f, BOX, wood, 0, 0.4 + h - 0.1, front + 0.05, w, 0.2, 0.12)
  piece(b, f, BOX, '#a83a2b', w * 0.18, 1.45, front + 0.05, 1.1, 2.1, 0.06)
  windowPane(b, f, -w * 0.25, 2, front, 1.2, 0.8, wood, '#e8dcc0')
  piece(b, f, PYRAMID, roof, 0, 0.4 + h + 0.8, 0, w + 2.2, 1.6, d + 2.2)
  piece(b, f, BOX, shadeHex(roof, 0.7), 0, 0.4 + h + 0.05, 0, w + 2.2, 0.12, d + 2.2)
  for (const s of [-1, 1]) piece(b, f, BALL, '#d9362b', s * w * 0.4, 0.4 + h - 0.55, front + 1, 0.42, 0.55, 0.42)
  return w
}

// ---------------- Modern ----------------
const MODERN_WALLS = ['#f2f2ee', '#d9dde2', '#e8d9c4', '#c9d6cf', '#5b6475', '#efe0d0']

/** A present-day house: flat roof with an overhang, big glazing, a garage door, a low wall in front. */
function modernHouse(b: Batch, pick: Chooser, r: () => number, x: number, z: number, yaw: number): number {
  const w = 7 + r() * 2.5, d = 8, h = r() < 0.5 ? 3.3 : 6.4
  if (blocked(x, z, yaw, w, d, h + 0.6)) return w
  const f = frame(x, z, yaw), wall = pick(MODERN_WALLS), front = d / 2
  piece(b, f, BOX, wall, 0, h / 2, 0, w, h, d)
  piece(b, f, BOX, '#3d405b', 0, h + 0.12, 0.3, w + 0.8, 0.24, d + 0.8)
  piece(b, f, BOX, '#b8bcc2', w * 0.22, 1.15, front + 0.03, w * 0.4, 2.3, 0.06)
  piece(b, f, BOX, '#9cc0dc', -w * 0.24, 1.5, front + 0.04, w * 0.36, 2.2, 0.05)
  if (h > 5) piece(b, f, BOX, '#9cc0dc', 0, 4.8, front + 0.04, w * 0.7, 1.4, 0.05)
  piece(b, f, BOX, shadeHex(wall, 0.85), 0, 0.45, front + 2.2, w, 0.9, 0.2)
  return w
}

const BUILDERS: Record<Exclude<CartoonRegion, 'european'>, { home: typeof kampungHouse; shop: typeof kampungHouse }> = {
  nusantara: { home: kampungHouse, shop: shophouse },
  middleeast: { home: cubeHouse, shop: cubeHouse },
  eastasia: { home: eavesHouse, shop: eavesHouse },
  modern: { home: modernHouse, shop: modernHouse }
}

// ---------------- plants ----------------
/** A coconut palm: a bending ringed trunk and a crown of drooping fronds, with a few coconuts. */
export function palm(b: Batch, x: number, z: number, h: number, seed: number): void {
  let s = Math.abs(Math.floor(seed)) % 9973 + 3
  const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  const lean = r() * Math.PI * 2, bend = 0.12 + r() * 0.16
  const up = V(0, 1, 0), segments = 7
  let px = x, py = 0, pz = z
  for (let i = 0; i < segments; i++) {
    const k = (i + 0.5) / segments, dir = V(Math.cos(lean) * bend * k * 2, 1, Math.sin(lean) * bend * k * 2).normalize()
    const len = h / segments, mid = V(px, py, pz).addScaledVector(dir, len / 2)
    b.add(CYL, flat(i % 2 ? '#9a7550' : '#8a6644'), new THREE.Matrix4().compose(mid, new THREE.Quaternion().setFromUnitVectors(up, dir), V(0.34 - k * 0.1, len * 1.02, 0.34 - k * 0.1)))
    px += dir.x * len; py += dir.y * len; pz += dir.z * len
  }
  const top = V(px, py, pz)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r() * 0.4, out = V(Math.cos(a), 0, Math.sin(a))
    const leaf = i % 2 ? '#3f8f3c' : '#57a843'
    // Two flattened blades per frond: rising out, then drooping, so the crown reads as a palm and not a ball.
    for (const [from, rise, len] of [[0, 0.35, 1.7], [1.55, -0.55, 1.6]] as const) {
      const start = top.clone().addScaledVector(out, from).add(V(0, from ? 0.45 : 0, 0))
      const dir = out.clone().multiplyScalar(Math.cos(rise)).add(V(0, Math.sin(rise), 0)).normalize()
      const q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), dir)
      b.add(BOX, flat(leaf), new THREE.Matrix4().compose(start.clone().addScaledVector(dir, len / 2), q, V(len, 0.06, 0.55)))
    }
  }
  for (let i = 0; i < 3; i++) b.add(BALL, flat('#6e5230'), new THREE.Matrix4().compose(top.clone().add(V(Math.cos(i * 2.1) * 0.3, -0.35, Math.sin(i * 2.1) * 0.3)), new THREE.Quaternion(), V(0.36, 0.4, 0.36)))
}

/** A banana plant: a short soft stem and a few big leaves fanning up and out. */
function banana(b: Batch, x: number, z: number, h: number, seed: number): void {
  const turn = (seed % 628) / 100
  b.add(CYL, flat('#7a9a4a'), new THREE.Matrix4().compose(V(x, h * 0.25, z), new THREE.Quaternion(), V(0.3, h * 0.5, 0.3)))
  for (let i = 0; i < 6; i++) {
    const a = turn + (i / 6) * Math.PI * 2, dir = V(Math.cos(a) * 0.75, 0.66, Math.sin(a) * 0.75).normalize()
    const q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), dir)
    b.add(BOX, flat(i % 2 ? '#6fbf4a' : '#5aa83c'), new THREE.Matrix4().compose(V(x, h * 0.5, z).addScaledVector(dir, h * 0.32), q, V(h * 0.65, 0.04, h * 0.2)))
  }
}

// ---------------- street furniture ----------------
/** Concrete poles every 16 m along both sides with three sagging wires between them: the sound of a kampung lane, drawn. */
function poles(b: Batch, edge: number): void {
  for (const side of [-1, 1]) {
    const x = side * edge
    let last: number | null = null
    for (let z = -64; z <= 64; z += 16) {
      if (inTheWay(x - 0.2, x + 0.2, 0, 8, z - 0.2, z + 0.2)) { last = null; continue }
      b.add(CYL, flat('#9aa0a6'), new THREE.Matrix4().compose(V(x, 4, z), new THREE.Quaternion(), V(0.24, 8, 0.24)))
      b.add(BOX, flat('#6e7378'), new THREE.Matrix4().compose(V(x, 7.4, z), new THREE.Quaternion(), V(1.4, 0.12, 0.12)))
      if (last !== null && !inTheWay(x - 0.8, x + 0.8, 6.4, 7.5, last, z)) {
        for (const off of [-0.6, 0, 0.6]) for (let k = 0; k < 4; k++) {
          const z0 = last + (z - last) * (k / 4), z1 = last + (z - last) * ((k + 1) / 4)
          const sag = (u: number): number => 7.35 - 0.7 * 4 * u * (1 - u)
          const y0 = sag(k / 4), y1 = sag((k + 1) / 4), len = Math.hypot(z1 - z0, y1 - y0)
          b.add(BOX, flat('#2b2b30'), new THREE.Matrix4().compose(V(x + off, (y0 + y1) / 2, (z0 + z1) / 2), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.atan2(y1 - y0, z1 - z0), 0, 0)), V(0.035, 0.035, len)))
        }
      }
      last = z
    }
  }
}

/** A string across the lane with things hanging from it: red lanterns, or bunting (red and white in a kampung). */
function strings(b: Batch, r: () => number, kind: 'lanterns' | 'flags', region: CartoonRegion, span: number): void {
  const colours = kind === 'lanterns' ? ['#d9362b'] : region === 'nusantara' ? ['#d9362b', '#f4f1ea'] : ['#d9362b', '#f2c230', '#3f6fb5', '#2f8f6f']
  for (let z = -42 + r() * 6; z <= 42; z += 14 + r() * 6) {
    const y = kind === 'lanterns' ? 5.2 : 5.8
    if (inTheWay(-span, span, y - 0.8, y + 0.2, z - 0.3, z + 0.3)) continue
    b.add(BOX, flat('#2b2b30'), new THREE.Matrix4().compose(V(0, y, z), new THREE.Quaternion(), V(span * 2, 0.03, 0.03)))
    const count = kind === 'lanterns' ? 6 : 16
    for (let i = 0; i < count; i++) {
      const x = -span + ((i + 0.5) / count) * span * 2, tint = colours[i % colours.length]
      if (kind === 'lanterns') b.add(BALL, flat(tint), new THREE.Matrix4().compose(V(x, y - 0.45, z), new THREE.Quaternion(), V(0.45, 0.6, 0.45)))
      else b.add(BOX, flat(tint), new THREE.Matrix4().compose(V(x, y - 0.2, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 4)), V(0.36, 0.36, 0.02)))
    }
  }
}

/** Small things along the edges of the lane, out of the action and every sight line. */
function scatter(r: () => number, count: number, edge: number, put: (x: number, z: number, yaw: number) => void, size = 1): void {
  for (let i = 0; i < count; i++) {
    const side = r() < 0.5 ? -1 : 1, x = side * (edge + r() * 2.2), z = (r() - 0.5) * 110
    if (Math.abs(z) < 9 && Math.abs(x) < 10) continue
    if (inTheWay(x - size, x + size, 0, size * 1.6, z - size, z + size, true)) continue
    put(x, z, side < 0 ? Math.PI / 2 : -Math.PI / 2)
  }
}

function plant(b: Batch, r: () => number, kind: 'palm' | 'banana' | 'round', count: number, minR: number, maxR: number): void {
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2, d = minR + r() * (maxR - minR), x = Math.cos(a) * d, z = Math.sin(a) * d
    const h = kind === 'palm' ? 6.5 + r() * 3.5 : kind === 'banana' ? 2.6 + r() * 1.2 : 5 + r() * 4
    const rad = kind === 'palm' ? 2.2 : kind === 'banana' ? 1.4 : h * 0.4
    if (inTheWay(x - rad, x + rad, 0, h, z - rad, z + rad, true)) continue
    if (kind === 'palm') palm(b, x, z, h, x * 92.7 + z * 31.3)
    else if (kind === 'banana') banana(b, x, z, h, Math.abs(Math.floor(x * 31 + z * 17)))
    else addVeg(b, 'round', x, 0, z, h, x * 92.7 + z * 31.3, d > 40 ? 1 : 0)
  }
}

/** What each region always has before the plan's own dressing. */
const REGION_DRESSING: Record<CartoonRegion, CartoonDressing[]> = {
  european: [], nusantara: ['palms', 'banana', 'poles', 'motorbikes'], middleeast: ['palms', 'pots'], eastasia: ['lanterns', 'bicycles', 'pots'], modern: ['poles', 'benches']
}

/**
 * Builds the surroundings of a town, village or market set for its region. Returns false when the old european
 * scenery should be used instead (so plans made before regions look exactly as they did).
 */
export function regionScenery(b: Batch, r: () => number, setting: CartoonSetting, region: CartoonRegion, dressing: CartoonDressing[], variant: number, gap: number, kit: KitAdder): boolean {
  if (!['town', 'village', 'market'].includes(setting)) return false
  if (region === 'european' && setting === 'town' && !dressing.length) return false
  const pick: Chooser = (list) => list[Math.floor(r() * list.length) % list.length]
  const build = region === 'european'
    ? { home: (bb: Batch, _p: Chooser, rr: () => number, x: number, z: number, yaw: number): number => { const w = 8.4; if (!blocked(x, z, yaw, w, 7, 11)) house(bb, x, z, yaw, w, 7, 7 + Math.floor(rr() * 3) * 1.4, Math.floor(rr() * 8) + variant); return w } }
    : { home: BUILDERS[region].home }
  const shop = region === 'european' ? build.home : BUILDERS[region as Exclude<CartoonRegion, 'european'>].shop
  if (setting === 'village') {
    // Houses spread among yards, each turned toward the lane, with gardens between them.
    for (let i = 0; i < 16; i++) {
      const side = i % 2 ? 1 : -1, x = side * (gap + 6 + r() * 30), z = (r() - 0.5) * 130
      build.home(b, pick, r, x, z, side < 0 ? Math.PI / 2 + (r() - 0.5) * 0.5 : -Math.PI / 2 + (r() - 0.5) * 0.5)
    }
    plant(b, r, region === 'nusantara' ? 'banana' : 'round', 18, gap + 1, 50)
  } else {
    for (const side of [-1, 1]) {
      for (let z = -62 + r() * 4; z <= 62;) {
        const x = side * (gap + 4.2 + r() * 1.2), yaw = side < 0 ? Math.PI / 2 : -Math.PI / 2
        const w = (setting === 'market' || r() < 0.3 ? shop : build.home)(b, pick, r, x, z, yaw)
        z += w + 0.5 + r() * (setting === 'market' ? 0.8 : 3)
      }
    }
  }
  if (setting === 'market') {
    // Two rows of stalls in front of the shops, turned toward the lane, with gaps where people pass.
    for (const side of [-1, 1]) for (let z = -48 + r() * 3; z <= 48; z += 3.1 + r() * 1.4) {
      if (r() < 0.18) continue
      const x = side * (gap + 0.6)
      if (Math.abs(z) < 9 && Math.abs(x) < 9) continue
      if (inTheWay(x - 1.4, x + 1.4, 0, 2.7, z - 1.4, z + 1.4)) continue
      kit('stall', x, z, side < 0 ? Math.PI / 2 : -Math.PI / 2, 1, pick(AWNINGS))
    }
  }
  const all = new Set([...REGION_DRESSING[region], ...dressing])
  const edge = gap + 0.4
  if (all.has('palms')) plant(b, r, 'palm', setting === 'village' ? 14 : 8, gap + 2, 60)
  if (all.has('banana')) plant(b, r, 'banana', 10, gap + 1, 40)
  if (all.has('poles')) poles(b, edge + 0.8)
  if (all.has('lanterns')) strings(b, r, 'lanterns', region, gap)
  if (all.has('flags')) strings(b, r, 'flags', region, gap)
  if (all.has('motorbikes')) scatter(r, 9, edge, (x, z, yaw) => kit('motorbike', x, z, yaw + (r() - 0.5) * 0.4, 1, pick(['#c0353a', '#2b2b30', '#3f6fb5', '#f4f1ea'])), 1)
  if (all.has('bicycles')) scatter(r, 7, edge, (x, z, yaw) => kit('bicycle', x, z, yaw + (r() - 0.5) * 0.4, 1, pick(['#2f8f6f', '#c0353a', '#2b2b30'])), 0.9)
  if (all.has('benches')) scatter(r, 6, edge, (x, z, yaw) => kit('bench', x, z, yaw), 1)
  if (all.has('carts')) scatter(r, 4, edge, (x, z, yaw) => kit('cart', x, z, yaw + Math.PI / 2), 1.4)
  if (all.has('stalls') && setting !== 'market') scatter(r, 6, edge, (x, z, yaw) => kit('stall', x, z, yaw, 1, pick(AWNINGS)), 1.4)
  if (all.has('pots')) scatter(r, 12, edge, (x, z) => {
    b.add(CYL, flat(pick(['#b5532f', '#c9a877', '#5b636e'])), new THREE.Matrix4().compose(V(x, 0.3, z), new THREE.Quaternion(), V(0.6, 0.6, 0.6)))
    addVeg(b, 'bush', x, 0.5, z, 0.8, x * 13 + z * 7)
  }, 0.5)
  return true
}

/** Ground colours per region for the lane and the land around it. */
export const REGION_GROUND: Record<CartoonRegion, { lane: string; land: string; landDark: string; landLight: string }> = {
  european: { lane: '', land: '', landDark: '', landLight: '' },
  nusantara: { lane: '#6d7078', land: '#7fae5a', landDark: '#9a8460', landLight: '#93c06a' },
  middleeast: { lane: '#d8c49c', land: '#e3c48e', landDark: '#c9a66c', landLight: '#f0d9a8' },
  eastasia: { lane: '#a8a39a', land: '#86a866', landDark: '#8a8070', landLight: '#9cbc78' },
  modern: { lane: '#5d6068', land: '#8fbf6a', landDark: '#8a8478', landLight: '#a7d27e' }
}

/** Distant land per region: green hills, a volcano or two in the archipelago, dunes in the desert. */
export function regionHills(b: Batch, r: () => number, region: CartoonRegion): void {
  if (region === 'nusantara') {
    for (let i = 0; i < 2; i++) {
      const a = r() * Math.PI * 2, d = 230 + r() * 40, x = Math.cos(a) * d, z = Math.sin(a) * d
      b.add(new THREE.ConeGeometry(0.5, 1, 28), flat('#5f8f6a'), new THREE.Matrix4().compose(V(x, 45, z), new THREE.Quaternion(), V(240, 90, 240)))
    }
  }
}

function shadeHex(hex: string, k: number): string {
  const c = new THREE.Color(hex).multiplyScalar(k)
  return `#${c.getHexString()}`
}
