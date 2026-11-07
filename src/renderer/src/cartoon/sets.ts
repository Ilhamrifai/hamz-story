import * as THREE from 'three'
import type { CartoonPart, CartoonProp, CartoonSet, CartoonSetting } from '@shared/cartoon'
import type { CameraPose } from './camera'
import { Batch, V, addVeg, boxGeo, house, inTheWay, lam, setSight, vegRad, type Ray, type VegKind } from './vendor/build'
import { NOINK } from './vendor/ink'
import { cobbleHD, ctex, grassHD, planksHD, rep, rng, water } from './vendor/paint'

export interface BuiltSet {
  root: THREE.Group
  /** Only visible at night: lamp glows and lit windows. */
  nightOnly: THREE.Object3D[]
  water: THREE.Texture | null
  /** A room has its own walls, so no sky, clouds or sun disc. */
  indoor: boolean
}

const GROUND_SIZE = 1000
const CLEAR = 9

/** Plain ground that is not grass or cobbles: a soft mottled fill, so a big flat colour still reads as a surface. */
function mottled(key: string, base: string, dark: string, light: string): THREE.CanvasTexture {
  return ctex(`ground_${key}`, 1024, 1024, (g, r) => {
    g.fillStyle = base
    g.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 900; i++) {
      g.fillStyle = r() < 0.5 ? dark : light
      g.globalAlpha = 0.05 + r() * 0.1
      g.beginPath()
      g.ellipse(r() * 1024, r() * 1024, 6 + r() * 34, 4 + r() * 16, r() * 3, 0, 7)
      g.fill()
    }
    g.globalAlpha = 1
  })
}

const GROUNDS: Record<CartoonSetting, () => THREE.Texture> = {
  town: () => grassHD(),
  countryside: () => grassHD(),
  forest: () => grassHD(),
  seaside: () => mottled('sand', '#e8d29c', '#c9ae74', '#f5e6bd'),
  desert: () => mottled('desert', '#e3b673', '#c4935a', '#f0cf96'),
  snow: () => mottled('snow', '#f2f5fa', '#cdd9ec', '#ffffff'),
  city: () => mottled('asphalt', '#6d7078', '#585b63', '#83868e'),
  room: () => planksHD(),
  space: () => mottled('dust', '#a8a6ad', '#85838b', '#c6c4cb'),
  railway: () => grassHD(),
  station: () => mottled('stationFloor', '#b3a796', '#978b7a', '#c9beac')
}

const HILLS: Partial<Record<CartoonSetting, string>> = {
  town: '#6fa856', countryside: '#6fa856', forest: '#4f8f45', seaside: '#7fa860', desert: '#d6a264', snow: '#e6ecf5', space: '#8d8b93', railway: '#6fa856', station: '#6fa856'
}

function color(hex: string): THREE.Material {
  return lam(`flat${hex}`, () => ({ color: hex }))
}

const unitBox = new THREE.BoxGeometry(1, 1, 1)
const unitCylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 16)
const unitCone = new THREE.ConeGeometry(0.5, 1, 16)
const unitSphere = new THREE.SphereGeometry(0.5, 20, 14)
const GEOMETRY = { box: unitBox, cylinder: unitCylinder, cone: unitCone, sphere: unitSphere }

function placed(base: THREE.Matrix4, x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), (tilt * Math.PI) / 180)
  return base.clone().multiply(new THREE.Matrix4().compose(V(x, y, z), q, V(w, h, d)))
}

function parts(b: Batch, base: THREE.Matrix4, list: CartoonPart[]): void {
  for (const p of list) b.add(GEOMETRY[p.shape], color(p.color), placed(base, p.x, p.y, p.z, p.w, p.h, p.d, p.tilt))
}

/** Each prop is plain shapes in the shared two-tone material, so the world ink outlines it like everything else. */
const KITS: Partial<Record<CartoonProp['kind'], (tint: string) => CartoonPart[]>> = {
  rock: (c) => [part('sphere', 0, 0.55, 0, 1.8, 1.2, 1.5, c || '#a5a099'), part('sphere', 0.65, 0.35, 0.2, 0.9, 0.7, 0.9, c || '#938e87')],
  crate: (c) => [part('box', 0, 0.45, 0, 0.9, 0.9, 0.9, c || '#b98a54'), part('box', 0, 0.9, 0, 0.98, 0.06, 0.98, '#8a6238'), part('box', 0, 0.03, 0, 0.98, 0.06, 0.98, '#8a6238')],
  barrel: (c) => [part('cylinder', 0, 0.5, 0, 0.75, 1, 0.75, c || '#9c6b3f'), part('cylinder', 0, 0.25, 0, 0.8, 0.07, 0.8, '#55453a'), part('cylinder', 0, 0.75, 0, 0.8, 0.07, 0.8, '#55453a')],
  table: (c) => [
    part('box', 0, 0.86, 0, 1.8, 0.1, 1, c || '#a8724a'),
    ...[[-0.8, -0.4], [0.8, -0.4], [-0.8, 0.4], [0.8, 0.4]].map(([x, z]) => part('box', x, 0.42, z, 0.1, 0.84, 0.1, '#7a4f33'))
  ],
  chair: (c) => [
    part('box', 0, 0.5, 0, 0.55, 0.08, 0.55, c || '#a8724a'),
    part('box', 0, 0.85, -0.24, 0.55, 0.65, 0.08, c || '#a8724a'),
    ...[[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]].map(([x, z]) => part('box', x, 0.24, z, 0.07, 0.48, 0.07, '#7a4f33'))
  ],
  lamp: (c) => [part('cylinder', 0, 1.9, 0, 0.14, 3.8, 0.14, c || '#2f3440'), part('cylinder', 0, 0.12, 0, 0.36, 0.24, 0.36, c || '#2f3440'), part('box', 0, 4.1, 0, 0.42, 0.55, 0.42, '#f2d58a'), part('cone', 0, 4.55, 0, 0.62, 0.34, 0.62, c || '#2f3440')],
  fence: (c) => [
    ...[-3, -1.5, 0, 1.5, 3].map((x) => part('box', x, 0.55, 0, 0.14, 1.1, 0.14, c || '#c9a877')),
    part('box', 0, 0.85, 0, 6.2, 0.1, 0.06, c || '#c9a877'),
    part('box', 0, 0.45, 0, 6.2, 0.1, 0.06, c || '#c9a877')
  ],
  tower: (c) => [part('cylinder', 0, 7, 0, 5, 14, 5, c || '#cbbfa6'), part('cone', 0, 16, 0, 6.2, 4.4, 6.2, '#b8644f'), part('box', 0, 1.3, 2.45, 1.4, 2.6, 0.2, '#6e4b33')],
  boat: (c) => [part('box', 0, 0.5, 0, 1.7, 0.8, 4.4, c || '#a8724a'), part('cone', 0, 0.5, 2.8, 1.7, 1.3, 0.8, c || '#a8724a'), part('cylinder', 0, 2.6, 0, 0.12, 3.6, 0.12, '#6e4b33'), part('box', 0.75, 2.9, 0, 0.06, 2.2, 1.9, '#f2ece0')],
  car: (c) => [
    part('box', 0, 0.62, 0, 1.8, 0.6, 4, c || '#c0353a'),
    part('box', 0, 1.16, -0.2, 1.55, 0.55, 2, '#bcd4e6'),
    ...[[-0.9, -1.3], [0.9, -1.3], [-0.9, 1.3], [0.9, 1.3]].map(([x, z]) => part('sphere', x, 0.34, z, 0.28, 0.68, 0.68, '#26262c'))
  ],
  cart: (c) => [
    part('box', 0, 1, 0, 1.6, 0.7, 2.6, c || '#a8724a'),
    part('box', 0, 0.62, 1.9, 0.08, 0.08, 1.8, '#7a4f33'),
    ...[-0.9, 0.9].map((x) => part('sphere', x, 0.55, -0.3, 0.14, 1.1, 1.1, '#6e4b33'))
  ]
}

function part(shape: CartoonPart['shape'], x: number, y: number, z: number, w: number, h: number, d: number, tint: string): CartoonPart {
  return { shape, x, y, z, w, h, d, color: tint, tilt: 0 }
}

const VEG_KIND: Partial<Record<CartoonProp['kind'], [VegKind, number]>> = { tree: ['round', 7], pine: ['cone', 8], bush: ['bush', 1.4], hedge: ['hedge', 1.4] }

/** Painted lettering stays unlit: side-lit sign text goes grey-blue and unreadable otherwise. */
function signFace(text: string): THREE.Mesh {
  const texture = ctex(`sign_${text}`, 768, 384, (g) => {
    g.fillStyle = '#f3e7c9'
    g.fillRect(0, 0, 768, 384)
    g.strokeStyle = '#241726'
    g.lineWidth = 14
    g.strokeRect(7, 7, 754, 370)
    g.fillStyle = '#241726'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const lines = wrap(g, text, 680)
    const size = Math.min(150, 300 / Math.max(1, lines.length))
    g.font = `800 ${size}px sans-serif`
    lines.forEach((line, i) => g.fillText(line, 384, 192 + (i - (lines.length - 1) / 2) * size * 1.1, 700))
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }))
  mesh.layers.set(NOINK)
  return mesh
}

/** A poster banner: two short lines in alternating colours, the way railway-era advertising shouted. */
function bannerFace(text: string): THREE.Mesh {
  const texture = ctex(`banner_${text}`, 1536, 576, (g) => {
    g.fillStyle = '#f3e7c9'
    g.fillRect(0, 0, 1536, 576)
    g.strokeStyle = '#241726'
    g.lineWidth = 18
    g.strokeRect(9, 9, 1518, 558)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const lines = wrap(g, text.toUpperCase(), 760).slice(0, 3)
    const size = Math.min(210, 470 / Math.max(1, lines.length))
    g.font = `900 ${size}px sans-serif`
    lines.forEach((line, i) => {
      g.fillStyle = i % 2 ? '#c8362b' : '#23408e'
      g.fillText(line, 768, 288 + (i - (lines.length - 1) / 2) * size * 1.05, 1440)
    })
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.5), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }))
  mesh.layers.set(NOINK)
  return mesh
}

function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  g.font = '800 90px sans-serif'
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (line && g.measureText(next).width > width) { lines.push(line); line = word } else line = next
  }
  return line ? [...lines, line] : ['']
}

function addProp(b: Batch, out: BuiltSet, prop: CartoonProp, siIndex: number): void {
  const yaw = (prop.yaw * Math.PI) / 180
  const base = new THREE.Matrix4().compose(V(prop.x, 0, prop.z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw), V(prop.scale, prop.scale, prop.scale))
  if (prop.kind === 'house') {
    house(b, prop.x, prop.z, yaw, 8 * prop.scale, 7 * prop.scale, 7 + (siIndex % 3) * 1.4, siIndex)
    return
  }
  const veg = VEG_KIND[prop.kind]
  if (veg) {
    addVeg(b, veg[0], prop.x, 0, prop.z, veg[1] * prop.scale, prop.x * 92.7 + prop.z * 31.3 + prop.yaw * 1000)
    return
  }
  if (prop.kind === 'custom') {
    parts(b, base, prop.parts)
    return
  }
  if (prop.kind === 'banner') {
    parts(b, base, [part('box', -2.05, 1.6, -0.04, 0.12, 3.2, 0.12, '#5a3b26'), part('box', 2.05, 1.6, -0.04, 0.12, 3.2, 0.12, '#5a3b26'), part('box', 0, 2.4, -0.05, 4.2, 1.7, 0.06, prop.color || '#5a3b26')])
    const face = bannerFace(prop.text)
    face.applyMatrix4(placed(base, 0, 2.4, 0, 1, 1, 1))
    out.root.add(face)
    return
  }
  if (prop.kind === 'sign') {
    parts(b, base, [part('box', 0, 1.1, -0.04, 0.14, 2.2, 0.1, '#7a4f33'), part('box', 0, 1.75, -0.02, 1.95, 1.05, 0.06, prop.color || '#7a4f33')])
    const face = signFace(prop.text)
    face.applyMatrix4(placed(base, 0, 1.75, 0.02, 1, 1, 1))
    out.root.add(face)
    return
  }
  const kit = KITS[prop.kind]
  if (kit) parts(b, base, kit(prop.color))
  if (prop.kind === 'lamp') {
    const glow = new THREE.Mesh(unitSphere, new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.8, 2) }))
    glow.applyMatrix4(placed(base, 0, 4.1, 0, 0.5, 0.6, 0.5))
    glow.layers.set(NOINK)
    out.root.add(glow)
    out.nightOnly.push(glow)
  }
}

/** Scenery stays out of the middle, where the action happens, and out of every camera's line of sight. */
function veg(b: Batch, r: () => number, kind: VegKind, count: number, minR: number, maxR: number, minH: number, maxH: number): void {
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2, d = minR + r() * (maxR - minR), h = minH + r() * (maxH - minH)
    const x = Math.cos(a) * d, z = Math.sin(a) * d, rad = vegRad(kind, h)
    if (inTheWay(x - rad, x + rad, 0, h, z - rad, z + rad, true)) continue
    addVeg(b, kind, x, 0, z, h, x * 92.7 + z * 31.3, d > 90 ? 2 : d > 40 ? 1 : 0)
  }
}

function street(b: Batch, r: () => number, depth: number, gap: number): void {
  let si = 0
  for (const side of [-1, 1]) {
    for (let z = -depth; z <= depth; z += 9 + r() * 3) {
      house(b, side * (gap + 4 + r() * 1.5), z, side < 0 ? Math.PI / 2 : -Math.PI / 2, 8.4, 7, 7 + (si % 3) * 1.4, si)
      si++
    }
  }
}

function towers(b: Batch, r: () => number): void {
  const walls = ['#8d95a3', '#a58f7b', '#7f8a98', '#b3a48f', '#6f7a8a']
  const glass = lam('cityGlass', () => ({ color: '#9cc0dc' }))
  for (const side of [-1, 1]) {
    for (let z = -70; z <= 70; z += 13 + r() * 5) {
      const h = 16 + r() * 34, w = 9 + r() * 3, x = side * (15 + r() * 3)
      if (inTheWay(x - w / 2, x + w / 2, 0, h, z - w / 2, z + w / 2)) continue
      const wall = color(walls[Math.floor(r() * walls.length)])
      b.add(boxGeo(V(x - w / 2, 0, z - w / 2), V(x + w / 2, h, z + w / 2)), wall)
      const face = x - side * (w / 2 + 0.04)
      for (let y = 3; y < h - 2; y += 3.2) b.add(boxGeo(V(Math.min(face, face + side * 0.05), y, z - w / 2 + 1), V(Math.max(face, face + side * 0.05), y + 1.6, z + w / 2 - 1)), glass)
    }
  }
  b.add(boxGeo(V(-3.5, 0, -120), V(-3.3, 0.02, 120)), color('#f0ead8'))
  b.add(boxGeo(V(3.3, 0, -120), V(3.5, 0.02, 120)), color('#f0ead8'))
}

function hills(b: Batch, r: () => number, tint: string): void {
  const material = lam(`hill${tint}`, () => ({ color: tint }))
  for (let i = 0; i < 16; i++) {
    // Inside the fog range (300 m by day): further out a hill is only a pale blob of fog colour.
    const a = (i / 16) * Math.PI * 2 + r() * 0.2, d = 120 + r() * 90, w = 45 + r() * 45, h = 16 + r() * 22
    const x = Math.cos(a) * d, z = Math.sin(a) * d
    b.add(unitSphere, material, new THREE.Matrix4().compose(V(x, 0, z), new THREE.Quaternion(), V(w * 2, h * 2, w * 2)))
  }
}

const SCENERY: Partial<Record<CartoonSetting, (b: Batch, r: () => number) => void>> = {
  town: (b, r) => {
    street(b, r, 60, CLEAR)
    veg(b, r, 'round', 22, 45, 130, 6, 9)
  },
  countryside: (b, r) => {
    veg(b, r, 'round', 30, CLEAR + 5, 130, 5, 9)
    veg(b, r, 'bush', 36, CLEAR, 70, 0.9, 1.6)
  },
  forest: (b, r) => {
    veg(b, r, 'cone', 60, CLEAR + 2, 90, 7, 13)
    veg(b, r, 'round', 40, CLEAR + 2, 90, 6, 11)
    veg(b, r, 'bush', 40, CLEAR, 40, 0.9, 1.6)
  },
  seaside: (b, r) => veg(b, r, 'tall', 14, CLEAR + 4, 60, 6, 10),
  desert: (b, r) => {
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2, d = CLEAR + 6 + r() * 90, s = 0.8 + r() * 2.5, x = Math.cos(a) * d, z = Math.sin(a) * d
      if (inTheWay(x - s, x + s, 0, s, z - s, z + s, true)) continue
      b.add(unitSphere, color('#b98f62'), new THREE.Matrix4().compose(V(x, s * 0.25, z), new THREE.Quaternion(), V(s * 2, s, s * 1.6)))
    }
  },
  snow: (b, r) => veg(b, r, 'cone', 40, CLEAR + 3, 110, 6, 12),
  railway: (b, r) => {
    // Telegraph poles walk beside the line, the most recognisable shape of a railway after the rails.
    for (let z = -120; z <= 120; z += 24) if (!inTheWay(9.8, 10.2, 0, 7, z - 0.2, z + 0.2)) {
      b.add(unitCylinder, color('#5a4030'), new THREE.Matrix4().compose(V(10, 3.5, z), new THREE.Quaternion(), V(0.28, 7, 0.28)))
      b.add(unitBox, color('#5a4030'), new THREE.Matrix4().compose(V(10, 6.6, z), new THREE.Quaternion(), V(1.8, 0.14, 0.14)))
    }
    veg(b, r, 'round', 26, CLEAR + 5, 130, 5, 9)
    veg(b, r, 'bush', 24, CLEAR, 60, 0.9, 1.6)
  },
  station: (b, r) => veg(b, r, 'round', 14, 20, 120, 6, 9),
  city: towers
}

function room(b: Batch): void {
  const wall = lam('roomWall', () => ({ map: ctex('roomWall', 512, 512, (g) => {
    g.fillStyle = '#e8d6b4'
    g.fillRect(0, 0, 512, 512)
    g.fillStyle = '#b98a5e'
    g.fillRect(0, 372, 512, 140)
    g.fillStyle = '#8a6238'
    g.fillRect(0, 362, 512, 12)
  }) }))
  const size = 8, height = 5
  b.add(boxGeo(V(-size, 0, -size - 0.3), V(size, height, -size)), wall)
  b.add(boxGeo(V(-size - 0.3, 0, -size), V(-size, height, size)), wall)
  b.add(boxGeo(V(size, 0, -size), V(size + 0.3, height, size)), wall)
  b.add(boxGeo(V(-size, 0, size), V(size, height, size + 0.3)), wall)
  b.add(boxGeo(V(-size, height, -size), V(size, height + 0.2, size)), color('#f0e6d0'))
  const window = lam('roomWindow', () => ({ color: '#bfe0f5' }))
  b.add(boxGeo(V(-2, 1.7, -size + 0.01), V(2, 3.9, -size + 0.06)), window)
  b.add(boxGeo(V(-2.1, 2.76, -size + 0.06), V(2.1, 2.86, -size + 0.1)), color('#7a4f33'))
  b.add(boxGeo(V(-0.05, 1.7, -size + 0.06), V(0.05, 3.9, -size + 0.1)), color('#7a4f33'))
}

/** A straight line along z through the middle: gravel bed, sleepers and two rails low enough to stand beside. */
function track(b: Batch): void {
  const gravel = lam('ballast', () => ({ map: rep(mottled('ballast', '#8f8a84', '#6e6a66', '#b3aea7'), 1, 60) }))
  b.add(boxGeo(V(-1.7, 0, -150), V(1.7, 0.03, 150)), gravel)
  const sleeper = color('#6b4a32'), steel = color('#8d949c')
  for (let z = -150; z <= 150; z += 0.65) b.add(boxGeo(V(-1.3, 0.03, z - 0.12), V(1.3, 0.1, z + 0.12)), sleeper)
  for (const x of [-0.72, 0.72]) b.add(boxGeo(V(x - 0.04, 0.1, -150), V(x + 0.04, 0.22, 150)), steel)
}

/** A platform on the +x side under an arched iron roof, kept out of every camera's sight line. */
function station(b: Batch): void {
  const paving = lam('platform', () => ({ map: rep(mottled('platformStone', '#c9bca6', '#a99c86', '#ddd2bd'), 6, 40) }))
  b.add(boxGeo(V(1.9, 0, -60), V(14, 0.025, 60)), paving)
  b.add(boxGeo(V(1.9, 0.025, -60), V(2.2, 0.03, 60)), color('#e8c33a'))
  const iron = color('#2f4a3a')
  for (let z = -48; z <= 48; z += 8) {
    for (const x of [-6.5, 10.5]) if (!inTheWay(x - 0.2, x + 0.2, 0, 7.5, z - 0.2, z + 0.2)) b.add(unitCylinder, iron, new THREE.Matrix4().compose(V(x, 3.75, z), new THREE.Quaternion(), V(0.35, 7.5, 0.35)))
    // The arch as short straight ribs: from one pillar top over the track to the other.
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * Math.PI, a1 = ((i + 1) / 12) * Math.PI
      const x0 = 2 - Math.cos(a0) * 8.5, y0 = 7.5 + Math.sin(a0) * 4, x1 = 2 - Math.cos(a1) * 8.5, y1 = 7.5 + Math.sin(a1) * 4
      if (inTheWay(Math.min(x0, x1), Math.max(x0, x1), Math.min(y0, y1) - 0.1, Math.max(y0, y1) + 0.1, z - 0.15, z + 0.15)) continue
      const len = Math.hypot(x1 - x0, y1 - y0)
      b.add(unitBox, iron, new THREE.Matrix4().compose(V((x0 + x1) / 2, (y0 + y1) / 2, z), new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.atan2(y1 - y0, x1 - x0)), V(len + 0.05, 0.22, 0.22)))
    }
  }
  const brick = color('#9a5b45')
  if (!inTheWay(14, 14.5, 0, 3.4, -60, 60)) b.add(boxGeo(V(14, 0, -60), V(14.5, 3.4, 60)), brick)
}

/** Sight lines to test scenery against, the same five rays per lens position as the source's culler. */
function raysOf(paths: CameraPose[], aspect: number): Ray[] {
  const out: Ray[] = []
  for (const c of paths) {
    const o = V(...c.pos), look = V(...c.look), fw = look.clone().sub(o), len = fw.length()
    fw.normalize()
    const right = fw.clone().cross(V(0, 1, 0)).normalize(), up = right.clone().cross(fw)
    const ty = Math.tan((c.fov * Math.PI) / 360), tx = ty * aspect
    for (const [sx, sy] of [[0, 0], [-0.6, 0], [0.6, 0], [0, 0.6], [0, -0.4]])
      out.push({ o, d: fw.clone().addScaledVector(right, sx * tx).addScaledVector(up, sy * ty), len, core: sx === 0 && sy === 0 })
  }
  return out
}

export function buildSet(set: CartoonSet, paths: CameraPose[], aspect: number, seed: number): BuiltSet {
  setSight(raysOf(paths, aspect))
  const built: BuiltSet = { root: new THREE.Group(), nightOnly: [], water: null, indoor: set.setting === 'room' }
  const b = new Batch()
  const r = rng(seed + 11)
  const ground = GROUNDS[set.setting]()
  const tile = set.setting === 'room' ? 8 : GROUND_SIZE / 6
  const groundMat = lam(`ground${set.setting}`, () => ({ map: rep(ground, tile, tile) }))
  const shore = set.setting === 'seaside'
  // Seaside land stops at x = 6; the plan's rules tell the model so actors stay on the sand.
  const landWidth = shore ? GROUND_SIZE / 2 + 6 : GROUND_SIZE
  const land = new THREE.Mesh(new THREE.PlaneGeometry(landWidth, GROUND_SIZE), groundMat)
  land.rotation.x = -Math.PI / 2
  land.position.x = shore ? 6 - landWidth / 2 : 0
  land.receiveShadow = true
  built.root.add(land)
  if (shore) {
    const texture = rep(water(), 60, 60)
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE), new THREE.MeshBasicMaterial({ map: texture }))
    sea.rotation.x = -Math.PI / 2
    sea.position.set(6 + GROUND_SIZE / 2, -0.25, 0)
    sea.layers.set(NOINK)
    built.root.add(sea)
    built.water = texture
  }
  if (set.setting === 'town') {
    // Cobbles only on the street: paved all the way to the horizon it looks like a desert.
    const paving = lam('townPaving', () => ({ map: rep(cobbleHD(), 8, 60) }))
    b.add(boxGeo(V(-12, 0, -80), V(12, 0.02, 80)), paving)
  }
  if (set.setting === 'railway' || set.setting === 'station') track(b)
  if (set.setting === 'station') station(b)
  if (set.setting === 'room') room(b)
  else {
    const hill = HILLS[set.setting]
    if (hill) {
      // No cast shadow: under a low sun a far hill would put the whole action in shade.
      const far = new Batch()
      hills(far, r, hill)
      far.build(built.root, false)
    }
  }
  if (set.scenery) SCENERY[set.setting]?.(b, r)
  set.props.forEach((prop, i) => addProp(b, built, prop, i))
  b.build(built.root)
  setSight([])
  return built
}

/** Far-off stars for night and space, on a sphere that follows the camera. */
export function makeStars(seed: number): THREE.Points {
  const r = rng(seed + 5), positions: number[] = []
  for (let i = 0; i < 900; i++) {
    const a = r() * Math.PI * 2, y = 0.05 + r() * 0.95, s = Math.sqrt(1 - y * y)
    positions.push(Math.cos(a) * s * 1000, y * 1000, Math.sin(a) * s * 1000)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  const stars = new THREE.Points(geometry, new THREE.PointsMaterial({ color: '#f4f6ff', size: 2.2, sizeAttenuation: false, fog: false, depthWrite: false }))
  stars.frustumCulled = false
  stars.layers.set(NOINK)
  return stars
}

