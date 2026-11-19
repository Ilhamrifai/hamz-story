import { isDetailedVessel, VESSEL_SIZE, vesselParts, vesselHullData, type VesselPart } from '@shared/cartoonVessels'
import * as THREE from 'three'
import { CARTOON_BIRD_Y, CARTOON_INDOOR, cartoonPlateText, type CartoonPart, type CartoonPattern, type CartoonProp, type CartoonSet, type CartoonSetting } from '@shared/cartoon'
import { officeInterior } from './office'
import type { CameraPose } from './camera'
import { paintPlate, plateOf } from './plates'
import { Batch, V, addVeg, boxGeo, house, inTheWay, lam, setSight, vegRad, type Ray, type VegKind } from './vendor/build'
import { twoTone } from './vendor/shade'
import { NOINK } from './vendor/ink'
import { cobbleHD, ctex, grassHD, planksHD, rep, rng, water } from './vendor/paint'
import { REGION_GROUND, palm, regionHills, regionScenery, type KitAdder } from './world'

export interface BuiltSet {
  root: THREE.Group
  /** Only visible at night: lamp glows and lit windows. */
  nightOnly: THREE.Object3D[]
  water: THREE.Texture | null
  /** A room has its own walls, so no sky, clouds or sun disc. */
  indoor: boolean
  /** Props a shot changes over time, each in its own group with the pivot at its base; the rest stay merged. */
  movers: Map<string, THREE.Group>
  /** Under the sea: no sky, clouds or sun disc, and a close blue fog instead of the day haze. */
  underwater: boolean
  /**
   * Props a shot cuts open, pulls apart or turns to glass, one mesh per part with its own materials, so a part can move
   * and a clipping plane can cut it without touching every other prop that shares the colour.
   */
  parts: Map<string, FeaturedPart[]>
  /** The open sea plane, made see-through while a hull below the waterline is shown. */
  sea: THREE.Mesh | null
  /** Deep water under the sea plane, shown only while the sea is see-through so the sky never shows below it. */
  deep: THREE.Mesh | null
  /** Plates whose words flip to a second value during the scene: the engine swaps their picture and squashes them over. */
  plates: FlippingPlate[]
}

export interface FlippingPlate {
  prop: CartoonProp
  text: string
  faces: THREE.Mesh[]
  before: THREE.Texture
  after: THREE.Texture
}

export interface FeaturedPart {
  /** Dense detail is removed cleanly in a cut; only the enclosing vessel hull needs a glass outline. */
  ghost?: boolean
  mesh: THREE.Mesh
  inner: boolean
  /** The part's matrix inside its prop group when nothing is moving it. */
  home: THREE.Matrix4
  /** Centre of the part inside the group, and of the whole prop: an exploded part flies along the line between them. */
  centre: THREE.Vector3
  propCentre: THREE.Vector3
  /** Rank by distance from the prop centre, outermost first, so outer shells leave before what they cover. */
  order: number
  /** Largest dimension of the whole prop in metres, for how far parts travel. */
  propSize: number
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
  village: () => grassHD(),
  market: () => mottled('market', '#b9b1a3', '#9d9588', '#cfc8bb'),
  countryside: () => grassHD(),
  forest: () => grassHD(),
  seaside: () => mottled('sand', '#e8d29c', '#c9ae74', '#f5e6bd'),
  desert: () => mottled('desert', '#e3b673', '#c4935a', '#f0cf96'),
  snow: () => mottled('snow', '#f2f5fa', '#cdd9ec', '#ffffff'),
  city: () => mottled('asphalt', '#6d7078', '#585b63', '#83868e'),
  room: () => planksHD(),
  space: () => mottled('dust', '#a8a6ad', '#85838b', '#c6c4cb'),
  railway: () => grassHD(),
  station: () => mottled('stationFloor', '#b3a796', '#978b7a', '#c9beac'),
  // Ocean and deck stand on open water; this ground is never drawn for them (see buildSet).
  ocean: () => water(),
  underwater: () => mottled('seabed', '#d9c48f', '#b9a26c', '#ecdcae'),
  deck: () => water(),
  // The workplaces lay their own floor inside their walls; outside them is only ever seen through a dropped wall.
  office: () => mottled('officeOut', '#8c8f96', '#7a7d84', '#9da0a7'),
  lobby: () => mottled('lobbyOut', '#8c8f96', '#7a7d84', '#9da0a7'),
  meeting: () => mottled('meetingOut', '#8c8f96', '#7a7d84', '#9da0a7'),
  bossroom: () => mottled('bossOut', '#8c8f96', '#7a7d84', '#9da0a7'),
  pantry: () => mottled('pantryOut', '#8c8f96', '#7a7d84', '#9da0a7'),
  bedroom: () => mottled('bedroomOut', '#8c8f96', '#7a7d84', '#9da0a7'),
  // The car park in front of the office is open to the sky: asphalt all the way, the bay lines are painted on top.
  parking: () => mottled('parkingAsphalt', '#5d6068', '#4f525a', '#6f727a')
}

const HILLS: Partial<Record<CartoonSetting, string>> = {
  town: '#6fa856', village: '#6fa856', market: '#6fa856', countryside: '#6fa856', forest: '#4f8f45', seaside: '#7fa860', desert: '#d6a264', snow: '#e6ecf5', space: '#8d8b93', railway: '#6fa856', station: '#6fa856'
}

function color(hex: string): THREE.Material {
  return lam(`flat${hex}`, () => ({ color: hex }))
}

const unitBox = new THREE.BoxGeometry(1, 1, 1)
const unitCylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 16)
const unitCone = new THREE.ConeGeometry(0.5, 1, 16)
const unitSphere = new THREE.SphereGeometry(0.5, 20, 14)
const GEOMETRY = { box: unitBox, cylinder: unitCylinder, cone: unitCone, sphere: unitSphere }

const vesselGeometry = new Map<string, THREE.BufferGeometry>()
const tyreGeometry = new THREE.TorusGeometry(.34, .16, 8, 18).scale(1, 1, 1 / .32)
function geometryOf(p: VesselPart): THREE.BufferGeometry {
  if (p.shape === 'ring') return tyreGeometry
  if (p.shape !== 'vesselHull') return GEOMETRY[p.shape]
  const kind = p.hull ?? 'cargoship', band = p.band ?? 'upper', key = `${kind}:${band}`
  let geometry = vesselGeometry.get(key)
  if (!geometry) {
    const data = vesselHullData(kind, band)
    geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2))
    geometry.setIndex(data.indices)
    geometry.computeVertexNormals()
    vesselGeometry.set(key, geometry)
  }
  return geometry
}

function placed(base: THREE.Matrix4, x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0, rotation?: [number, number, number, number]): THREE.Matrix4 {
  const q = rotation ? new THREE.Quaternion(...rotation) : new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), (tilt * Math.PI) / 180)
  return base.clone().multiply(new THREE.Matrix4().compose(V(x, y, z), q, V(w, h, d)))
}

function parts(b: Batch, base: THREE.Matrix4, list: VesselPart[], pattern: CartoonPattern = 'none', body = ''): void {
  // Only the body colour takes the pattern, so windows, rails and the waterline stay readable on a dazzle ship.
  for (const p of list) b.add(geometryOf(p), pattern !== 'none' && body && p.color.toLowerCase() === body.toLowerCase() ? patterned(pattern, body) : color(p.color), placed(base, p.x, p.y, p.z, p.w, p.h, p.d, p.tilt, p.rotation))
}

/**
 * Paint as a texture over the toon material, so the ink and the two-tone shading stay. Each box face maps the whole
 * texture, which stretches dazzle into the long slanting bands real First World War ships carried.
 */
function patterned(pattern: CartoonPattern, body: string): THREE.Material {
  // Repeated along the long side: one copy stretched over a 22 m hull showed a single band at a time.
  return lam(`pattern_${pattern}_${body}`, () => ({ map: rep(ctex(`pattern_${pattern}_${body}`, 512, 512, (g, r) => {
    g.fillStyle = body
    g.fillRect(0, 0, 512, 512)
    if (pattern === 'stripes') {
      g.fillStyle = '#f4f1ea'
      for (let y = 0; y < 512; y += 64) g.fillRect(0, y, 512, 32)
      return
    }
    if (pattern === 'dots') {
      g.fillStyle = '#f4f1ea'
      for (let y = 32; y < 512; y += 64) for (let x = (y / 64) % 2 ? 64 : 32; x < 512; x += 64) { g.beginPath(); g.arc(x, y, 14, 0, 7); g.fill() }
      return
    }
    // Dazzle: hard-edged wedges in black, white and a blue grey, crossing at sharp angles.
    const inks = ['#1d2129', '#f4f1ea', '#5d7894', '#1d2129', '#f4f1ea']
    for (let i = 0; i < 14; i++) {
      g.fillStyle = inks[i % inks.length]
      const x0 = r() * 512, slope = 0.5 + r() * 1.2, w = 26 + r() * 60, dir = i % 2 ? 1 : -1
      g.beginPath()
      g.moveTo(x0, -20)
      g.lineTo(x0 + w, -20)
      g.lineTo(x0 + w + dir * slope * 552, 532)
      g.lineTo(x0 + dir * slope * 552, 532)
      g.closePath()
      g.fill()
    }
  }), 4, 1) }))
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
  // Road vehicles along z with the nose toward +z, like the car. Models used to assemble a truck, an ambulance or an
  // excavator from loose boxes, which read as nothing on a phone; these are the ones kampung stories keep needing.
  truck: (c) => [
    part('box', 0, 0.55, 0, 2, 0.3, 6, '#2b2b30'),
    part('box', 0, 1.45, 2.2, 2.1, 1.5, 1.6, c || '#2f6fb5'), part('box', 0, 1.78, 3.01, 1.8, 0.7, 0.04, '#bcd4e6'),
    ...[-1.06, 1.06].map((x) => part('box', x, 1.82, 2.35, 0.03, 0.6, 0.9, '#bcd4e6')),
    part('box', 0, 1.95, -0.9, 2.2, 2.5, 4.2, '#efe8d8'), part('box', 0, 1.2, -0.9, 2.23, 0.25, 4.23, c || '#2f6fb5'),
    part('box', 0, 0.52, 3.04, 2.1, 0.26, 0.12, '#8d949c'), ...[-0.75, 0.75].map((x) => part('sphere', x, 0.92, 3.02, 0.28, 0.22, 0.1, '#f2e6b0')),
    ...[[-1, 2.1], [1, 2.1], [-1, -1.2], [1, -1.2], [-1, -2.3], [1, -2.3]].map(([x, z]) => part('sphere', x, 0.45, z, 0.32, 0.9, 0.9, '#26262c'))
  ],
  pickup: (c) => [
    part('box', 0, 0.72, 0, 1.9, 0.6, 4.8, c || '#3f8f5f'),
    part('box', 0, 1.38, 0.5, 1.76, 0.75, 1.6, c || '#3f8f5f'), part('box', 0, 1.42, 1.31, 1.56, 0.5, 0.04, '#bcd4e6'), part('box', 0, 1.42, -0.31, 1.56, 0.5, 0.04, '#bcd4e6'),
    ...[-0.89, 0.89].map((x) => part('box', x, 1.42, 0.5, 0.03, 0.5, 1.2, '#bcd4e6')),
    ...[-0.9, 0.9].map((x) => part('box', x, 1.16, -1.4, 0.1, 0.3, 1.9, c || '#3f8f5f')), part('box', 0, 1.16, -2.36, 1.9, 0.3, 0.1, c || '#3f8f5f'),
    part('box', 0, 0.5, 2.44, 1.9, 0.22, 0.1, '#8d949c'), ...[-0.65, 0.65].map((x) => part('sphere', x, 0.86, 2.41, 0.26, 0.2, 0.1, '#f2e6b0')),
    ...[[-0.95, 1.5], [0.95, 1.5], [-0.95, -1.5], [0.95, -1.5]].map(([x, z]) => part('sphere', x, 0.36, z, 0.28, 0.72, 0.72, '#26262c'))
  ],
  // White with a red stripe and cross on every side and a light bar, so it reads as an ambulance from any angle and from above.
  ambulance: (c) => [
    part('box', 0, 1.35, -0.3, 2, 1.9, 4.2, c || '#f4f1ea'), part('box', 0, 0.95, 2.25, 2, 1.1, 1, c || '#f4f1ea'),
    part('box', 0, 1.8, 1.82, 1.8, 0.7, 0.04, '#bcd4e6'), ...[-1.01, 1.01].map((x) => part('box', x, 1.8, 1.2, 0.03, 0.6, 0.9, '#bcd4e6')),
    part('box', 0, 0.98, -0.3, 2.03, 0.2, 4.23, '#d9362b'),
    ...[-1.02, 1.02].flatMap((x) => [part('box', x, 1.75, -0.9, 0.03, 0.78, 0.24, '#d9362b'), part('box', x, 1.75, -0.9, 0.03, 0.24, 0.78, '#d9362b')]),
    part('box', 0, 1.6, -2.42, 0.74, 0.24, 0.03, '#d9362b'), part('box', 0, 1.6, -2.42, 0.24, 0.74, 0.03, '#d9362b'),
    part('box', 0, 2.32, -0.6, 1.3, 0.03, 0.42, '#d9362b'), part('box', 0, 2.32, -0.6, 0.42, 0.03, 1.3, '#d9362b'),
    part('box', -0.35, 2.4, 1.1, 0.6, 0.18, 0.3, '#d9362b'), part('box', 0.35, 2.4, 1.1, 0.6, 0.18, 0.3, '#2f6fd0'),
    part('box', 0, 0.5, 2.78, 2, 0.22, 0.1, '#8d949c'), ...[-0.7, 0.7].map((x) => part('sphere', x, 0.9, 2.76, 0.26, 0.2, 0.1, '#f2e6b0')),
    ...[[-1, 1.7], [1, 1.7], [-1, -1.6], [1, -1.6]].map(([x, z]) => part('sphere', x, 0.4, z, 0.3, 0.8, 0.8, '#26262c'))
  ],
  // Along x with the boom toward +x (parts lean about z): tracks, engine house, cab, a raised boom, an arm and a bucket.
  excavator: (c) => [
    ...[-1, 1].map((z) => part('box', -1.5, 0.4, z, 3.6, 0.8, 0.6, '#2b2b30')), part('box', -1.5, 0.95, 0, 3, 0.3, 2.2, '#3a3f48'),
    part('box', -2.2, 1.6, 0, 1.8, 1, 2.2, c || '#f2b01e'), part('cylinder', -2.7, 2.4, 0.6, 0.16, 0.6, 0.16, '#2b2b30'),
    part('box', -0.8, 2, -0.45, 1.3, 1.8, 1.1, c || '#f2b01e'), part('box', -0.14, 2.2, -0.45, 0.03, 1, 0.9, '#bcd4e6'), part('box', -0.8, 2.2, -1.01, 1, 1, 0.03, '#bcd4e6'),
    { ...part('box', 0.36, 2.89, 0.45, 3.2, 0.42, 0.42, c || '#f2b01e'), tilt: 38 },
    { ...part('box', 2.27, 2.74, 0.45, 2.6, 0.34, 0.34, c || '#f2b01e'), tilt: -60 },
    part('box', 3, 1.25, 0.45, 0.9, 0.8, 0.9, '#3a3f48'), ...[-0.3, 0, 0.3].map((z) => part('cone', 3.3, 0.78, 0.45 + z, 0.16, 0.3, 0.16, '#8d949c'))
  ],
  // A felled trunk lying along x.
  log: (c) => [
    { ...part('cylinder', 0, 0.26, 0, 0.5, 3.2, 0.5, c || '#7a5a3a'), tilt: 90 },
    ...[-1.61, 1.61].map((x) => ({ ...part('cylinder', x, 0.26, 0, 0.44, 0.03, 0.44, '#d9b98a'), tilt: 90 })),
    { ...part('cylinder', 0.5, 0.52, 0.1, 0.14, 0.5, 0.14, c || '#7a5a3a'), tilt: 25 }
  ],
  // A wave of mud and flood water rolling toward +z with logs and stones in it. The front stands 2 m high: a first
  // version that was a low sheet read well from straight above and as a thin brown line from eye level.
  mudflow: (c) => [
    part('sphere', 0, 0.45, -0.6, 5, 1.7, 5.6, c || '#7a5230'), part('sphere', 0, 0.75, 2, 4.4, 2.3, 2.6, '#6b4526'),
    part('sphere', -1.2, 1.5, 2.2, 1.4, 0.8, 1.2, '#9a7146'), part('sphere', 1.1, 1.45, 2, 1.6, 0.8, 1.2, '#8a6038'),
    part('sphere', -2, 0.4, 0.4, 1.8, 1.2, 3.2, '#8a6038'), part('sphere', 2, 0.4, -0.2, 1.8, 1.1, 3.4, '#6b4526'),
    ...[[-1.5, 3.1, 0.9], [0.3, 3.3, 1.1], [1.7, 3, 0.8]].map(([x, z, w]) => part('sphere', x, 0.28, z, w, 0.6, 0.7, '#c9a57a')),
    { ...part('cylinder', -0.6, 1.75, 1.4, 0.4, 3, 0.4, '#5a3f28'), tilt: 80 }, { ...part('cylinder', 1, 1.3, -0.8, 0.34, 2.6, 0.34, '#5a3f28'), tilt: 105 },
    { ...part('cylinder', 1.7, 1.7, 1.5, 0.3, 1.6, 0.3, '#5a3f28'), tilt: 35 },
    part('sphere', 1.6, 1.5, 2.5, 0.7, 0.6, 0.7, '#8d8a84'), part('sphere', -1.9, 1, -1.2, 0.6, 0.5, 0.6, '#8d8a84'), part('sphere', 0.2, 1.65, 2.9, 0.5, 0.45, 0.5, '#a5a099')
  ],
  // A small bird in the air beside the people, its beak toward +x; bigger than life so it reads on a phone.
  bird: (c) => {
    const y = CARTOON_BIRD_Y
    return [
      { ...part('box', -0.34, y + 0.02, 0, 0.28, 0.09, 0.06, c || '#5b4a3f'), tilt: -20 },
      part('sphere', 0, y, 0, 0.52, 0.34, 0.26, c || '#5b4a3f'), part('sphere', 0.27, y + 0.13, 0, 0.25, 0.25, 0.22, c || '#5b4a3f'),
      { ...part('cone', 0.45, y + 0.12, 0, 0.11, 0.16, 0.11, '#e8a33d'), tilt: -90 },
      { ...part('box', -0.06, y + 0.2, 0.06, 0.4, 0.11, 0.05, '#3f332b'), tilt: 32 },
      part('sphere', 0.31, y + 0.17, 0.1, 0.055, 0.055, 0.04, '#17130f')
    ]
  },
  // Things that carry a number. Each has a plate for its text (CARTOON_PLATES), so the figure is part of the world.
  // A price board on two legs: the label in the coloured header, the value big under it.
  priceboard: (c) => [
    ...[-0.8, 0.8].map((x) => part('box', x, 0.55, 0, 0.14, 1.1, 0.14, '#3a3f48')),
    part('box', 0, 1.85, 0, 2.2, 1.5, 0.14, c || '#c8362b'), part('box', 0, 2.65, 0, 2.34, 0.1, 0.24, '#f2c230')
  ],
  // A tied burlap sack of money: scale it up for a budget too big to carry.
  moneysack: (c) => [
    part('sphere', 0, 0.62, 0, 1.25, 1.3, 1.05, c || '#c9a26a'), part('cylinder', 0, 1.3, 0, 0.42, 0.3, 0.42, c || '#c9a26a'),
    part('cylinder', 0, 1.2, 0, 0.5, 0.09, 0.5, '#7a5234'), part('sphere', 0, 1.5, 0, 0.62, 0.24, 0.52, c || '#c9a26a')
  ],
  // A piggy bank with its snout toward +x and a coin slot on top.
  piggybank: (c) => [
    ...[[-0.36, -0.24], [-0.36, 0.24], [0.36, -0.24], [0.36, 0.24]].map(([x, z]) => part('cylinder', x, 0.13, z, 0.2, 0.26, 0.2, c || '#f08aa8')),
    part('sphere', 0, 0.6, 0, 1.3, 0.95, 0.9, c || '#f08aa8'),
    { ...part('cylinder', 0.7, 0.62, 0, 0.34, 0.24, 0.34, '#f7b3c6'), tilt: 90 },
    ...[-0.2, 0.2].map((z) => part('cone', 0.36, 1.12, z, 0.2, 0.26, 0.2, c || '#f08aa8')),
    part('box', -0.08, 1.08, 0, 0.3, 0.04, 0.09, '#4a2a35'),
    ...[-0.37, 0.37].map((z) => part('sphere', 0.5, 0.8, z, 0.08, 0.08, 0.05, '#2a1a22'))
  ],
  // Bundles of banknotes stacked in a pyramid with coins beside them and a tag on a stick; scaled 3 to 6 it is a
  // mountain of money or of debt.
  cashpile: (c) => [
    ...[[4, 0.12], [3, 0.36], [2, 0.6], [1, 0.84]].flatMap(([count, y]) => Array.from({ length: count }, (_, i) => {
      const x = (i - (count - 1) / 2) * 0.5
      return [part('box', x, y, 0, 0.46, 0.22, 0.9, c || (i % 2 ? '#5fae6a' : '#4f9a5a')), part('box', x, y, 0, 0.12, 0.23, 0.92, '#f4efe2')]
    }).flat()),
    ...[[-1.02, 0.2], [1.0, -0.15], [0.9, 0.3]].map(([x, z]) => part('cylinder', x, 0.07, z, 0.32, 0.14, 0.32, '#f2c230')),
    part('box', 0, 1.25, 0, 0.07, 0.6, 0.07, '#7a5234')
  ],
  // One bar of a bar chart standing in the world, 4 m tall: a change with fromHeight 0.05 makes it grow on a word, and
  // a small one beside a tall one is a comparison nobody has to read.
  chartbar: (c) => [
    part('box', 0, 0.06, 0, 1.3, 0.12, 1.3, '#3a3f48'), part('box', 0, 2.12, 0, 1, 4, 1, c || '#f08a2c'), part('box', 0, 4.14, 0, 0.1, 0.06, 0.1, '#3a3f48')
  ],
  // A low hand cart along z, the handle toward +z: waist high, so whoever pushes or sells from it stays in view.
  cart: (c) => [
    part('box', 0, 0.76, 0, 1.4, 0.44, 2.1, c || '#a8724a'),
    part('box', 0, 0.99, 0, 1.5, 0.06, 2.2, '#7a4f33'),
    ...[-0.4, 0.4].map((x) => part('box', x, 0.66, 1.75, 0.07, 0.07, 1.5, '#7a4f33')),
    ...[-0.76, 0.76].map((x) => part('sphere', x, 0.45, -0.2, 0.12, 0.9, 0.9, '#4a3426'))
  ],
  // A street food cart (gerobak) along x: a counter at 0.95 m with a pot and a small glass case on it, a roof on four
  // thin poles and a blank sign board. The seller stands behind it (-z) and shows from the chest up.
  foodcart: (c) => [
    part('box', 0, 0.68, 0, 1.9, 0.55, 0.8, c || '#2f7fb5'),
    part('box', 0, 0.97, 0, 2, 0.05, 0.9, '#efe8d8'),
    part('box', 0.45, 1.17, 0.05, 0.85, 0.36, 0.6, '#cfe9f2'), part('box', 0.45, 1.37, 0.05, 0.9, 0.04, 0.64, '#efe8d8'),
    part('cylinder', -0.5, 1.15, 0, 0.46, 0.34, 0.46, '#b8bec6'), part('cylinder', -0.5, 1.34, 0, 0.36, 0.05, 0.36, '#8d949c'),
    ...[[-0.93, 0.4], [0.93, 0.4], [-0.93, -0.4], [0.93, -0.4]].map(([x, z]) => part('cylinder', x, 1.6, z, 0.05, 1.3, 0.05, '#e8e2d4')),
    part('box', 0, 2.27, 0, 2.25, 0.08, 1.1, '#e8b13a'),
    part('box', 0, 1.98, 0.44, 1.3, 0.3, 0.03, '#fff4d6'),
    ...[-0.3, 0.3].map((z) => part('box', -1.25, 0.86, z, 0.6, 0.05, 0.05, '#7a4f33')),
    ...[-0.42, 0.42].map((z) => part('sphere', -0.35, 0.36, z, 0.72, 0.72, 0.06, '#2b2b30'))
  ],
  // A market stall along x, open toward +z: a goods counter, fruit and baskets on it, four poles and a striped awning.
  stall: (c) => [
    part('box', 0, 0.43, 0.15, 2.4, 0.86, 0.75, '#a8724a'), part('box', 0, 0.45, 0.53, 2.4, 0.7, 0.03, c || '#2f8f6f'),
    ...[-0.85, -0.4, 0.05, 0.5, 0.9].map((x, i) => part('sphere', x, 0.98, 0.15, 0.3, 0.26, 0.3, ['#f28c28', '#7fbf3f', '#d9362b', '#f2c230', '#7fbf3f'][i])),
    ...[-0.62, 0.7].map((x) => part('cylinder', x, 0.95, -0.12, 0.42, 0.18, 0.42, '#c9a877')),
    ...[[-1.25, 0.5], [1.25, 0.5], [-1.25, -0.6], [1.25, -0.6]].map(([x, z]) => part('cylinder', x, 1.2, z, 0.07, 2.4, 0.07, '#6e4b33')),
    ...[0, 1, 2, 3, 4, 5].map((k) => part('box', -1.17 + k * 0.47, 2.44, 0, 0.47, 0.06, 1.7, k % 2 ? '#f4f1ea' : c || '#2f8f6f'))
  ],
  // Along x, front toward +x; the wheels are flat discs facing the sides, which is how they read in profile.
  motorbike: (c) => [
    ...[-0.62, 0.62].map((x) => part('sphere', x, 0.31, 0, 0.62, 0.62, 0.12, '#2b2b30')),
    part('box', 0, 0.6, 0, 0.9, 0.3, 0.3, c || '#c0353a'), part('box', -0.15, 0.82, 0, 0.62, 0.1, 0.3, '#2b2b30'),
    { ...part('box', 0.52, 0.68, 0, 0.08, 0.75, 0.08, '#8d949c'), tilt: -18 }, part('box', 0.62, 1.04, 0, 0.06, 0.06, 0.7, '#2b2b30'),
    part('sphere', 0.72, 0.9, 0, 0.16, 0.16, 0.16, '#f2e6b0')
  ],
  bicycle: (c) => [
    ...[-0.52, 0.52].map((x) => part('sphere', x, 0.33, 0, 0.66, 0.66, 0.04, '#2b2b30')),
    part('box', 0, 0.62, 0, 0.9, 0.05, 0.05, c || '#2f8f6f'), { ...part('box', -0.18, 0.5, 0, 0.05, 0.6, 0.05, c || '#2f8f6f'), tilt: 18 },
    part('box', -0.25, 0.84, 0, 0.26, 0.06, 0.12, '#2b2b30'), part('box', 0.45, 0.88, 0, 0.05, 0.05, 0.5, '#2b2b30')
  ],
  bench: (c) => [
    part('box', 0, 0.45, 0, 1.8, 0.08, 0.45, c || '#a8724a'), part('box', 0, 0.78, -0.22, 1.8, 0.3, 0.06, c || '#a8724a'),
    ...[-0.8, 0.8].map((x) => part('box', x, 0.22, 0, 0.08, 0.44, 0.42, '#3a3f48'))
  ],
  // Office furniture for the everyday look: desks face +z (the worker sits at -z behind them), cubicles carry a blue
  // partition with sticky notes, a meeting table runs along x.
  desk: (c) => [
    part('box', 0, 0.74, 0, 1.4, 0.05, 0.72, c || '#d9c39a'), ...[[-0.66, -0.3], [0.66, -0.3], [-0.66, 0.3], [0.66, 0.3]].map(([x, z]) => part('box', x, 0.37, z, 0.05, 0.74, 0.05, '#3a3f48')),
    part('box', 0, 1.06, -0.2, 0.62, 0.38, 0.04, '#1d1f26'), part('box', 0, 1.06, -0.18, 0.56, 0.32, 0.01, '#9fc4e8'), part('box', 0, 0.84, -0.22, 0.06, 0.16, 0.06, '#3a3f48'),
    part('box', 0, 0.78, 0.08, 0.44, 0.02, 0.14, '#2a2c33'), part('cylinder', 0.48, 0.81, 0.12, 0.08, 0.1, 0.08, '#d9483b')
  ],
  cubicle: (c) => [
    part('box', 0, 0.74, 0, 1.6, 0.05, 0.8, '#e6dcc4'), ...[[-0.74, 0.34], [0.74, 0.34]].map(([x, z]) => part('box', x, 0.37, z, 0.05, 0.74, 0.05, '#3a3f48')),
    part('box', 0, 0.68, -0.42, 1.8, 1.36, 0.06, c || '#2f4f8f'), part('box', -0.9, 0.62, 0, 0.06, 1.24, 0.84, c || '#2f4f8f'),
    ...[[-0.5, 1.12, '#f2d35a'], [-0.32, 1.05, '#f28fa8'], [0.42, 1.14, '#8fd36a'], [0.6, 1.02, '#7fc4f2'], [-0.6, 0.95, '#f2b26a']].map(([x, y, col]) => part('box', x as number, y as number, -0.385, 0.14, 0.14, 0.01, col as string)),
    part('box', 0.1, 1.04, -0.2, 0.58, 0.36, 0.04, '#1d1f26'), part('box', 0.1, 1.04, -0.18, 0.52, 0.3, 0.01, '#bcd8f0'), part('box', 0.1, 0.83, -0.22, 0.06, 0.16, 0.06, '#3a3f48'),
    part('box', 0.1, 0.78, 0.1, 0.42, 0.02, 0.14, '#2a2c33')
  ],
  officechair: (c) => [
    part('cylinder', 0, 0.05, 0, 0.6, 0.05, 0.6, '#2a2c33'), part('cylinder', 0, 0.28, 0, 0.06, 0.45, 0.06, '#5a5f6a'),
    part('box', 0, 0.52, 0, 0.55, 0.09, 0.52, c || '#1d1f26'), part('box', 0, 0.86, -0.24, 0.52, 0.6, 0.08, c || '#1d1f26')
  ],
  plant: (c) => [
    part('cylinder', 0, 0.22, 0, 0.42, 0.44, 0.42, c || '#f2ede2'),
    part('sphere', 0, 0.78, 0, 0.7, 0.75, 0.7, '#4f9a45'), part('sphere', 0.18, 1.05, 0.08, 0.45, 0.5, 0.45, '#5fae4f'), part('sphere', -0.16, 0.98, -0.1, 0.42, 0.45, 0.42, '#468a3d')
  ],
  screen: (c) => [
    part('box', 0, 1.25, 0, 1.6, 0.95, 0.06, c || '#16171c'), part('box', 0, 1.25, 0.032, 1.48, 0.83, 0.01, '#3a5f9a'),
    part('box', 0, 0.4, 0, 0.08, 0.8, 0.08, '#3a3f48'), part('box', 0, 0.02, 0, 0.7, 0.04, 0.4, '#3a3f48')
  ],
  reception: (c) => [
    part('box', 0, 0.55, 0, 2.6, 1.1, 0.8, c || '#e9e2d2'), part('box', 0, 1.13, 0, 2.7, 0.06, 0.9, '#3a3f48'), part('box', 0, 0.55, 0.41, 2.2, 0.6, 0.02, '#a8724a')
  ],
  dispenser: (c) => [
    part('box', 0, 0.5, 0, 0.36, 1, 0.36, c || '#f2f2ee'), part('cylinder', 0, 1.18, 0, 0.3, 0.36, 0.3, '#7fc4f2'), part('box', 0, 0.72, 0.19, 0.12, 0.06, 0.02, '#d9483b')
  ],
  meetingtable: (c) => [
    part('box', 0, 0.75, 0, 4.3, 0.08, 1.5, c || '#5a3b26'), ...[-1.5, 1.5].map((x) => part('box', x, 0.37, 0, 0.3, 0.74, 0.8, '#2a2c33')),
    ...[[-1.2, 0.2], [0.4, -0.3], [1.5, 0.3]].map(([x, z]) => part('box', x, 0.8, z, 0.3, 0.01, 0.4, '#fbfaf6'))
  ],
  // The boss's desk faces +z like the others, wide and dark, with a gold name plate toward the visitor; the boss sits on
  // its -z side.
  bossdesk: (c) => [
    part('box', 0, 0.74, 0, 2.2, 0.07, 1, c || '#6b3f22'),
    ...[-0.95, 0.95].map((x) => part('box', x, 0.36, 0, 0.3, 0.72, 0.9, '#5a341c')), part('box', 0, 0.42, 0.42, 1.6, 0.6, 0.05, '#5a341c'),
    part('box', 0, 0.82, 0.32, 0.5, 0.09, 0.06, '#e8c45a'),
    part('box', -0.5, 0.79, -0.08, 0.5, 0.03, 0.36, '#2a2c33'), part('box', -0.5, 0.94, -0.26, 0.5, 0.3, 0.03, '#2a2c33'), part('box', -0.5, 0.94, -0.245, 0.44, 0.25, 0.01, '#9fc4e8'),
    part('box', 0.5, 0.785, 0.02, 0.32, 0.02, 0.42, '#fbfaf6'), part('cylinder', 0.86, 0.83, -0.22, 0.1, 0.13, 0.1, '#fbfaf6')
  ],
  // Shelves along x against a wall behind them (-z), full of books in a few colours.
  bookshelf: (c) => [
    part('box', 0, 1, -0.18, 1.8, 2, 0.04, c || '#6b3f22'), ...[-0.88, 0.88].map((x) => part('box', x, 1, 0, 0.05, 2, 0.4, c || '#6b3f22')),
    ...[0.04, 0.53, 1.02, 1.51, 1.98].map((y) => part('box', 0, y, 0, 1.8, 0.04, 0.4, c || '#6b3f22')),
    ...[0.06, 0.55, 1.04, 1.53].flatMap((y, row) => Array.from({ length: 9 }, (_, k) => part('box', -0.74 + k * 0.165 + (row % 2) * 0.04, y + 0.2, 0.02, 0.12, 0.3 + ((k * 7 + row * 3) % 5) * 0.025, 0.3,
      ['#c0353a', '#2f5fc9', '#e8b13a', '#2f8f6f', '#f4f1ea', '#5a3b8a'][(k + row * 2) % 6])))
  ],
  // A sofa along x, its back at -z.
  sofa: (c) => [
    part('box', 0, 0.22, 0.03, 2, 0.44, 0.84, c || '#3f5f8f'), part('box', 0, 0.62, -0.33, 2, 0.56, 0.2, c || '#3f5f8f'),
    ...[-0.95, 0.95].map((x) => part('box', x, 0.34, 0.03, 0.2, 0.6, 0.86, c || '#3f5f8f')),
    ...[-0.45, 0.45].map((x) => part('box', x, 0.47, 0.05, 0.86, 0.1, 0.7, '#f4f1ea'))
  ],
  // A pantry counter along x against the wall (-z): cupboards, a dark top, a coffee machine, a microwave and a kettle.
  counter: (c) => [
    part('box', 0, 0.45, 0, 2.6, 0.9, 0.6, c || '#f2ede2'), part('box', 0, 0.92, 0, 2.7, 0.05, 0.66, '#3a3f48'),
    ...[-0.65, 0, 0.65].map((x) => part('box', x, 0.45, 0.305, 0.02, 0.8, 0.01, '#b9b2a2')), ...[-0.95, -0.35, 0.3, 0.95].map((x) => part('box', x, 0.72, 0.31, 0.12, 0.03, 0.02, '#5a5f6a')),
    part('box', -0.8, 1.15, -0.05, 0.32, 0.42, 0.32, '#2a2c33'), part('box', -0.8, 1.02, 0.11, 0.14, 0.04, 0.02, '#d9483b'), part('cylinder', -0.8, 1.0, 0.06, 0.09, 0.1, 0.09, '#fbfaf6'),
    part('box', 0.65, 1.11, -0.03, 0.52, 0.32, 0.38, '#e8e8e4'), part('box', 0.6, 1.11, 0.165, 0.34, 0.22, 0.01, '#2a2c33'),
    part('cylinder', 1.15, 1.04, 0, 0.18, 0.2, 0.18, '#c0353a')
  ],
  fridge: (c) => [
    part('box', 0, 0.9, 0, 0.72, 1.8, 0.66, c || '#e9ecef'), part('box', 0, 1.22, 0.335, 0.72, 0.02, 0.01, '#9aa0a8'),
    ...[1.45, 0.85].map((y) => part('box', 0.28, y, 0.35, 0.04, 0.3, 0.03, '#9aa0a8')),
    part('box', -0.12, 1.5, 0.335, 0.12, 0.12, 0.01, '#f2d35a'), part('box', 0.05, 1.42, 0.335, 0.1, 0.1, 0.01, '#f28fa8')
  ],
  // A single bed along z, the headboard at -z against the wall: a blanket over the foot, a pillow at the head.
  bed: (c) => [
    part('box', 0, 0.15, 0, 1.6, 0.3, 2.1, '#8a5a3a'), part('box', 0, 0.41, 0, 1.5, 0.22, 2, '#f4f1ea'),
    part('box', 0, 0.44, 0.35, 1.54, 0.24, 1.3, c || '#5f8fd0'), part('box', 0, 0.58, -0.72, 0.9, 0.14, 0.4, '#ffffff'),
    part('box', 0, 0.45, -1.06, 1.7, 0.9, 0.08, '#7a4a2e')
  ],
  wardrobe: (c) => [
    part('box', 0, 1, 0, 1.3, 2, 0.6, c || '#c99a6a'), part('box', 0, 1, 0.305, 0.02, 1.9, 0.01, '#7a5a3a'),
    ...[-0.08, 0.08].map((x) => part('box', x, 1.05, 0.31, 0.03, 0.22, 0.02, '#5a3b26'))
  ],
  // A standing fan facing +z: the round cage reads as a flat disc.
  fan: (c) => [
    part('cylinder', 0, 0.03, 0, 0.5, 0.05, 0.5, '#2a2c33'), part('cylinder', 0, 0.55, 0, 0.05, 1, 0.05, '#dfe6ee'),
    part('sphere', 0, 1.12, -0.12, 0.2, 0.2, 0.26, '#dfe6ee'), part('sphere', 0, 1.12, 0.04, 0.52, 0.52, 0.08, c || '#9fc4e8'), part('sphere', 0, 1.12, 0.09, 0.12, 0.12, 0.04, '#3a5f9a')
  ],
  // The guard post at a car park gate, the door toward +z and a striped barrier arm off its +x side.
  guardpost: (c) => [
    part('box', 0, 1.1, 0, 1.6, 2.2, 1.6, c || '#e9e2d2'), part('box', 0, 1.45, 0, 1.63, 0.6, 1.63, '#bcd8f0'), part('box', 0, 2.3, 0, 1.9, 0.15, 1.9, '#2b3561'),
    part('box', -0.35, 0.8, 0.81, 0.6, 1.6, 0.02, '#8a5a3a'), part('box', 0.25, 2.02, 0.82, 0.9, 0.22, 0.02, '#2b3561'),
    part('box', 1.1, 0.5, 0.6, 0.15, 1, 0.15, '#d9483b'),
    ...[0, 1, 2, 3, 4].map((k) => part('box', 1.33 + k * 0.3, 0.95, 0.6, 0.3, 0.08, 0.08, k % 2 ? '#f4f1ea' : '#d9483b'))
  ],
  // Ships float with the waterline at y = 0 (ocean, deck and the seaside water), bow toward +z, about 26 m long. The
  // hull runs below 0 so the water hides its bottom. Built here once, so the model never stacks boxes into a grey wall.
  warship: (c) => {
    const body = c || KIT_BODY.warship
    return [
      part('box', 0, 0.2, 0, 4.6, 2.8, 22, body), part('sphere', 0, 0.2, 11, 4.6, 2.8, 6, body), part('sphere', 0, 0.2, -11, 4.6, 2.8, 3, body),
      part('box', 0, -0.95, 0, 4.66, 0.5, 22.1, '#a8342c'),
      part('box', 0, 1.65, 0, 4.4, 0.14, 22, '#b7ab96'),
      part('box', 0, 2.85, 1.5, 3.2, 2.3, 5, '#cdd2d9'), part('box', 0, 4.55, 2.2, 2.6, 1.2, 3, '#cdd2d9'),
      part('box', 0, 4.65, 3.72, 2.3, 0.42, 0.06, '#26303c'),
      ...[-2.6, -5.4].flatMap((z) => [part('cylinder', 0, 4.3, z, 1.2, 3.4, 1.2, '#5b636e'), part('cylinder', 0, 6.05, z, 1.24, 0.5, 1.24, '#22262d')]),
      part('cylinder', 0, 7, 3.6, 0.2, 8.4, 0.2, '#4b525c'), part('box', 0, 9.6, 3.6, 2.6, 0.12, 0.12, '#4b525c'),
      part('cylinder', 0, 2.2, 7.6, 2, 0.9, 2, '#8b939e'), ...[-0.35, 0.35].map((x) => part('box', x, 2.35, 9.3, 0.24, 0.24, 3.2, '#4b525c')),
      part('cylinder', 0, 2.2, -8.6, 2, 0.9, 2, '#8b939e'), ...[-0.35, 0.35].map((x) => part('box', x, 2.35, -10.3, 0.24, 0.24, 3.2, '#4b525c')),
      ...[-2.2, 2.2].flatMap((x) => [part('box', x, 2.25, 0, 0.06, 0.06, 20, '#e8e4dc'), ...[-9, -6, -3, 0, 3, 6, 9].map((z) => part('box', x, 1.95, z, 0.06, 0.6, 0.06, '#e8e4dc'))]),
      ...[-2.33, 2.33].flatMap((x) => [-8, -5, -2, 1, 4, 7].map((z) => part('sphere', x, 0.95, z, 0.08, 0.36, 0.36, '#1f252d'))),
      ...[-1.85, 1.85].map((x) => part('box', x, 2.2, -6.5, 0.8, 0.6, 2.6, '#f2ede2')),
      ...shipInsides(4.6, 22, '#9aa1aa')
    ]
  },
  // Lies along x: the only turn a part can take is about z, which lays a cylinder on its side.
  submarine: (c) => {
    const body = c || KIT_BODY.submarine
    return [
      part('cylinder', 0, 1.4, 0, 2.4, 15, 2.4, body), part('sphere', 7.5, 1.4, 0, 3.6, 2.4, 2.4, body),
      { ...part('cone', -9.2, 1.4, 0, 2.4, 3.4, 2.4, body), tilt: 90 },
      part('box', 1.6, 3.3, 0, 2.8, 1.9, 1.1, body), part('box', 1.6, 4.3, 0, 2.9, 0.12, 1.2, '#22262d'),
      part('cylinder', 2.3, 5.2, 0, 0.16, 1.9, 0.16, '#4b525c'), part('box', 2.3, 6.15, 0.08, 0.2, 0.25, 0.42, '#4b525c'),
      part('box', -9.6, 1.4, 0, 0.6, 0.12, 3.6, body), part('box', -9.6, 1.4, 0, 0.6, 3.6, 0.12, body),
      { ...part('cylinder', -11, 1.4, 0, 1.2, 0.18, 1.2, '#b8913e'), tilt: 90 }
    ]
  },
  periscope: (c) => [
    part('cylinder', 0, 1.6, 0, 0.32, 3.2, 0.32, c || KIT_BODY.periscope), part('box', 0, 3.3, 0.1, 0.46, 0.5, 0.72, c || KIT_BODY.periscope),
    part('sphere', 0, 3.3, 0.48, 0.3, 0.3, 0.12, '#9fd2ee'), part('box', 0, 1.3, 0, 1.3, 0.1, 0.1, '#22262d')
  ],
  // Lies along x, nose toward +x, about 6 m long and 1 m off the ground: lift moves it, changes slide it.
  torpedo: (c) => {
    const body = c || KIT_BODY.torpedo
    return [
      { ...part('cylinder', 0, 1, 0, 0.56, 5.2, 0.56, body), tilt: 90 }, part('sphere', 2.6, 1, 0, 1.2, 0.56, 0.56, '#c9a24a'),
      { ...part('cylinder', 1.7, 1, 0, 0.6, 0.18, 0.6, '#c9a24a'), tilt: 90 }, { ...part('cone', -3, 1, 0, 0.56, 0.9, 0.56, body), tilt: 90 },
      part('box', -3.2, 1, 0, 0.5, 0.95, 0.05, '#3a3f48'), part('box', -3.2, 1, 0, 0.5, 0.05, 0.95, '#3a3f48'),
      { ...part('cylinder', -3.55, 1, 0, 0.7, 0.06, 0.7, '#b8913e'), tilt: 90 }
    ]
  },
  buoy: (c) => [
    part('cylinder', 0, 0.35, 0, 1.15, 1.1, 1.15, c || KIT_BODY.buoy), part('cylinder', 0, 0.55, 0, 1.18, 0.26, 1.18, '#f4f1ea'),
    part('cone', 0, 1.15, 0, 0.9, 0.6, 0.9, c || KIT_BODY.buoy), part('cylinder', 0, 1.9, 0, 0.08, 1.2, 0.08, '#3a3f48'), part('box', 0.27, 2.3, 0, 0.5, 0.34, 0.03, '#f2c230')
  ],
  anchor: (c) => {
    const body = c || KIT_BODY.anchor
    return [
      part('box', 0, 1.7, 0, 0.36, 3.1, 0.36, body), part('box', 0, 3.05, 0, 2.1, 0.26, 0.26, body), part('sphere', 0, 3.5, 0, 0.7, 0.7, 0.18, body),
      part('sphere', 0, 0.3, 0, 0.7, 0.6, 0.5, body),
      { ...part('box', -0.6, 0.62, 0, 0.32, 1.7, 0.32, body), tilt: 50 }, { ...part('box', 0.6, 0.62, 0, 0.32, 1.7, 0.32, body), tilt: -50 },
      { ...part('cone', -1.15, 1.2, 0, 0.6, 0.6, 0.34, body), tilt: 50 }, { ...part('cone', 1.15, 1.2, 0, 0.6, 0.6, 0.34, body), tilt: -50 }
    ]
  }
}

/**
 * What a cutaway of a hull shows: an inner bottom over the ballast tanks, watertight bulkheads, and the engine aft. Hidden
 * inside the closed hull otherwise. Most of the volume stays empty on purpose, because that trapped air is why a steel
 * ship floats, and the cutaway is mostly used to show exactly that.
 */
function shipInsides(width: number, length: number, steel: string): CartoonPart[] {
  const inner = (p: CartoonPart): CartoonPart => ({ ...p, inner: true })
  return [
    inner(part('box', 0, -0.7, 0, width * 0.92, 0.12, length * 0.9, steel)),
    ...[-0.3, 0, 0.3].map((k) => inner(part('box', 0, 0.25, length * k, width * 0.92, 1.8, 0.14, steel))),
    inner(part('box', 0, -0.15, -length * 0.38, width * 0.42, 1.0, length * 0.12, '#4b525c')),
    inner(part('cylinder', 0, 0.55, -length * 0.38, width * 0.16, 0.6, width * 0.16, '#c9a24a'))
  ]
}

/** The body colour of each built-in kit, the colour a pattern paints over. */
const KIT_BODY = {
  warship: '#7d8794', cargoship: '#c94b3c', submarine: '#3b4250', periscope: '#5b636e', torpedo: '#5d6b4f', buoy: '#d23b2f', anchor: '#3a3f48'
}
const kitBody = (kind: CartoonProp['kind']): string => isDetailedVessel(kind) ? VESSEL_SIZE[kind].color : (KIT_BODY as Record<string, string | undefined>)[kind] ?? ''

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

/**
 * Inside faces show only where a cutaway has sliced a closed shape open, so they are painted a flat warm cream, the way
 * a section drawing marks the cut: lit like the outside, the inner wall of a hull read as more hull and the cut was
 * hard to see. Its own program key, since the shared two-tone materials compile without this line.
 */
function sectioned(material: THREE.MeshLambertMaterial): THREE.MeshLambertMaterial {
  const tone = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    tone.call(material, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  if (!gl_FrontFacing) gl_FragColor.rgb = mix(vec3(0.86, 0.79, 0.66), gl_FragColor.rgb, 0.18);')
  }
  material.customProgramCacheKey = () => 'twoToneSection6'
  return material
}

/** The parts a prop is built from, when it is built from parts at all (houses, plants, signs and banners are not). */
export function partsOf(prop: CartoonProp): VesselPart[] | null {
  const vessel = vesselParts(prop)
  if (vessel) return vessel
  if (prop.kind === 'custom') return prop.parts.length ? prop.parts : null
  return KITS[prop.kind]?.(prop.color) ?? null
}

/**
 * One mesh per part, each with a material of its own: the shared cached materials would carry a clipping plane or an
 * emissive glow onto every other prop of the same colour. Built at the group origin with the prop's yaw and scale.
 */
function addFeatured(group: THREE.Group, prop: CartoonProp, list: VesselPart[]): FeaturedPart[] {
  const base = new THREE.Matrix4().compose(V(0, 0, 0), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), (prop.yaw * Math.PI) / 180), V(prop.scale, prop.scale, prop.scale))
  const pattern = prop.pattern ?? 'none', body = prop.color || kitBody(prop.kind)
  const own = new Map<THREE.Material, THREE.Material>()
  const materialOf = (p: VesselPart): THREE.Material => {
    const shared = pattern !== 'none' && body && p.color.toLowerCase() === body.toLowerCase() ? patterned(pattern, body) : color(p.color)
    let made = own.get(shared)
    if (!made) {
      made = sectioned(twoTone((shared as THREE.MeshLambertMaterial).clone()))
      own.set(shared, made)
    }
    return made
  }
  const placedParts = list.map((p) => {
    const matrix = placed(base, p.x, p.y, p.z, p.w, p.h, p.d, p.tilt, p.rotation)
    return { p, matrix, centre: new THREE.Vector3().setFromMatrixPosition(matrix) }
  })
  const box = new THREE.Box3()
  for (const { centre } of placedParts) box.expandByPoint(centre)
  const propCentre = box.getCenter(new THREE.Vector3())
  const propSize = Math.max(1, ...['x', 'y', 'z'].map((k) => box.getSize(new THREE.Vector3())[k as 'x' | 'y' | 'z'])) + 1
  const ranked = [...placedParts].sort((a, b) => b.centre.distanceTo(propCentre) - a.centre.distanceTo(propCentre))
  return placedParts.map(({ p, matrix, centre }) => {
    const mesh = new THREE.Mesh(geometryOf(p), materialOf(p))
    mesh.matrixAutoUpdate = false
    mesh.matrix.copy(matrix)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
    return { mesh, inner: p.inner === true, ghost: !isDetailedVessel(prop.kind) || p.shape === 'vesselHull', home: matrix.clone(), centre, propCentre, order: ranked.findIndex((r) => r.p === p), propSize }
  })
}

/**
 * The words written on a prop itself (CARTOON_PLATES): unlit planes like a sign's face, on the front and back or on
 * both long sides. A plate whose text holds "OLD>NEW" gets both pictures; the engine shows the first until the prop's
 * first change starts.
 */
function addPlates(out: BuiltSet, prop: CartoonProp, base: THREE.Matrix4): void {
  const found = plateOf(prop)
  if (!found) return
  const { plate, text, flips } = found
  const px = Math.min(1536, Math.max(256, Math.round((384 * plate.w) / plate.h)))
  const picture = (flipped: boolean): THREE.Texture => {
    const words = cartoonPlateText(text, flipped)
    return ctex(`plate_${plate.look}_${prop.color}_${px}_${words.head}|${words.value}`, px, 384, (g) => paintPlate(g, 0, 0, px, 384, words, plate.look, prop.color))
  }
  const before = picture(false), after = flips ? picture(true) : before
  // x, z and the turn around the vertical axis of each face.
  const spots: [number, number, number][] = plate.face === 'sides'
    ? [[plate.out, plate.along ?? 0, Math.PI / 2], [-plate.out, plate.along ?? 0, -Math.PI / 2]]
    : plate.face === 'both' ? [[0, plate.out, 0], [0, -plate.out, Math.PI]] : [[0, plate.out, 0]]
  const faces = spots.map(([x, z, turn]) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(plate.w, plate.h), new THREE.MeshBasicMaterial({ map: before }))
    mesh.applyMatrix4(base.clone().multiply(new THREE.Matrix4().compose(V(x, plate.y, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), turn), V(1, 1, 1))))
    mesh.userData.open = mesh.scale.y
    mesh.layers.set(NOINK)
    out.root.add(mesh)
    return mesh
  })
  if (flips) out.plates.push({ prop, text, faces, before, after })
}

function addProp(b: Batch, out: BuiltSet, prop: CartoonProp, siIndex: number): void {
  const yaw = (prop.yaw * Math.PI) / 180
  const base = new THREE.Matrix4().compose(V(prop.x, prop.y ?? 0, prop.z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw), V(prop.scale, prop.scale, prop.scale))
  const pattern = prop.pattern ?? 'none'
  addPlates(out, prop, base)
  if (prop.kind === 'house') {
    house(b, prop.x, prop.z, yaw, 8 * prop.scale, 7 * prop.scale, 7 + (siIndex % 3) * 1.4, siIndex)
    return
  }
  if (prop.kind === 'palm') {
    palm(b, prop.x, prop.z, 7.2 * prop.scale, prop.x * 92.7 + prop.z * 31.3 + prop.yaw * 1000)
    return
  }
  const veg = VEG_KIND[prop.kind]
  if (veg) {
    addVeg(b, veg[0], prop.x, 0, prop.z, veg[1] * prop.scale, prop.x * 92.7 + prop.z * 31.3 + prop.yaw * 1000)
    return
  }
  if (prop.kind === 'custom') {
    parts(b, base, prop.parts, pattern, prop.color)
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
  const vessel = vesselParts(prop)
  if (vessel) { parts(b, base, vessel, pattern, prop.color || kitBody(prop.kind)); return }
  const kit = KITS[prop.kind]
  if (kit) parts(b, base, kit(prop.color), pattern, prop.color || kitBody(prop.kind))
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

function street(b: Batch, r: () => number, depth: number, gap: number, variant = 0): void {
  // The variant shifts which house styles come first, so two stories' streets do not repeat the same row of facades.
  let si = variant % 8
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

const SCENERY: Partial<Record<CartoonSetting, (b: Batch, r: () => number, variant: number) => void>> = {
  town: (b, r, variant) => {
    street(b, r, 60, CLEAR, variant)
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
  city: towers,
  ocean: (b, r) => islands(b, r),
  deck: (b, r) => islands(b, r),
  underwater: seabed
}

/** A few low green islands on the horizon, so open water has a scale and a horizon line. */
function islands(b: Batch, r: () => number): void {
  const land = color('#6fa856'), sand = color('#e8d29c')
  for (let i = 0; i < 5; i++) {
    const a = r() * Math.PI * 2, d = 150 + r() * 120, w = 18 + r() * 30, h = 5 + r() * 8
    const x = Math.cos(a) * d, z = Math.sin(a) * d
    if (inTheWay(x - w, x + w, 0, h, z - w, z + w, true)) continue
    b.add(unitSphere, sand, new THREE.Matrix4().compose(V(x, 0, z), new THREE.Quaternion(), V(w * 2.3, 1.6, w * 2.3)))
    b.add(unitSphere, land, new THREE.Matrix4().compose(V(x, 0, z), new THREE.Quaternion(), V(w * 2, h * 2, w * 2)))
  }
}

/** Rocks, coral, weed and still fish on the sand, all outside the action and every sight line. */
function seabed(b: Batch, r: () => number): void {
  const corals = ['#f08a7a', '#f2b632', '#b07fd9', '#ff9f68', '#e86a9a']
  const place = (count: number, minR: number, maxR: number, add: (x: number, z: number, s: number) => void, size: number): void => {
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2, d = minR + r() * (maxR - minR), x = Math.cos(a) * d, z = Math.sin(a) * d, s = (0.6 + r() * 0.9) * size
      if (!inTheWay(x - s, x + s, 0, s * 2, z - s, z + s, true)) add(x, z, s)
    }
  }
  place(26, CLEAR, 70, (x, z, s) => b.add(unitSphere, color(r() < 0.5 ? '#8f8a84' : '#a5a099'), new THREE.Matrix4().compose(V(x, s * 0.3, z), new THREE.Quaternion(), V(s * 2.2, s * 1.2, s * 1.8))), 1.4)
  place(34, CLEAR - 2, 55, (x, z, s) => {
    const tint = color(corals[Math.floor(r() * corals.length)])
    for (let k = 0; k < 3; k++) b.add(unitSphere, tint, new THREE.Matrix4().compose(V(x + (r() - 0.5) * s, s * (0.4 + k * 0.45), z + (r() - 0.5) * s), new THREE.Quaternion(), V(s * 0.9, s * 0.9, s * 0.9)))
  }, 0.9)
  place(60, CLEAR - 3, 60, (x, z, s) => {
    const weed = color(r() < 0.5 ? '#3f9a5a' : '#57b56a')
    for (let k = 0; k < 3; k++) b.add(unitCone, weed, new THREE.Matrix4().compose(V(x + (k - 1) * 0.25, s * 1.6, z + (r() - 0.5) * 0.3), new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), (r() - 0.5) * 0.4), V(0.22, s * 3.2, 0.22)))
  }, 1.2)
  place(30, CLEAR, 45, (x, z, s) => {
    const y = 2 + r() * 9, fish = color(r() < 0.5 ? '#f2b632' : '#ff8a4c'), turn = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), r() * Math.PI * 2)
    b.add(unitSphere, fish, new THREE.Matrix4().compose(V(x, y, z), turn, V(0.25 * s, 0.32 * s, 0.6 * s)))
    b.add(unitCone, fish, new THREE.Matrix4().compose(V(x, y, z).add(V(0, 0, -0.38 * s).applyQuaternion(turn)), turn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2)), V(0.3 * s, 0.25 * s, 0.1 * s)))
  }, 0.8)
}

/** The water surface seen from below and soft shafts of light, for the classic look of the reference shorts. */
function underwaterSky(root: THREE.Group, r: () => number): void {
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE), new THREE.MeshBasicMaterial({ map: rep(water(), 40, 40), color: '#bfe6ff', side: THREE.DoubleSide, fog: false }))
  surface.rotation.x = Math.PI / 2
  surface.position.y = UNDERWATER_SURFACE
  surface.layers.set(NOINK)
  root.add(surface)
  const shaft = new THREE.MeshBasicMaterial({ color: '#e8f8ff', transparent: true, opacity: 0.14, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2, d = 4 + r() * 40, x = Math.cos(a) * d, z = Math.sin(a) * d, w = 1.5 + r() * 3
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(w, UNDERWATER_SURFACE * 1.3), shaft)
    ray.position.set(x, UNDERWATER_SURFACE * 0.55, z)
    ray.rotation.set(0, r() * Math.PI, 0.25)
    ray.layers.set(NOINK)
    root.add(ray)
  }
}

/** Height of the sea surface above the seabed: room for a diver, fish and a hull floating overhead. */
const UNDERWATER_SURFACE = 22

/**
 * The deck of a big ship, 14 m wide and 80 m long, its top at y = 0 so people stand on it as on any ground. The sea
 * lies 3 m below the rails; the bridge stands at the stern, out of the way of the action.
 */
function deck(b: Batch): void {
  const planks = lam('deckPlanks', () => ({ map: rep(planksHD(), 4, 22) }))
  b.add(boxGeo(V(-7, -3, -40), V(7, -0.1, 40)), color('#6f7884'))
  b.add(boxGeo(V(-7, -0.1, -40), V(7, 0, 40)), planks)
  const rail = color('#eeeae2')
  for (const x of [-6.8, 6.8]) {
    if (!inTheWay(x - 0.05, x + 0.05, 0.95, 1.05, -40, 40)) b.add(boxGeo(V(x - 0.04, 1, -40), V(x + 0.04, 1.08, 40)), rail)
    if (!inTheWay(x - 0.05, x + 0.05, 0.5, 0.58, -40, 40)) b.add(boxGeo(V(x - 0.03, 0.52, -40), V(x + 0.03, 0.58, 40)), rail)
    for (let z = -38; z <= 38; z += 2) if (!inTheWay(x - 0.05, x + 0.05, 0, 1.05, z - 0.05, z + 0.05, true)) b.add(unitCylinder, rail, new THREE.Matrix4().compose(V(x, 0.53, z), new THREE.Quaternion(), V(0.07, 1.06, 0.07)))
  }
  for (const [x, z] of [[-5.6, 10], [5.6, 10], [-5.6, -14], [5.6, -14]]) if (!inTheWay(x - 0.3, x + 0.3, 0, 0.6, z - 0.3, z + 0.3, true)) b.add(unitCylinder, color('#3a3f48'), new THREE.Matrix4().compose(V(x, 0.3, z), new THREE.Quaternion(), V(0.45, 0.6, 0.45)))
  // A working deck is never bare (the reference decks have coiled ropes and lockers): a few coils and crates by the rails.
  const rope = new THREE.TorusGeometry(0.36, 0.09, 8, 20).rotateX(Math.PI / 2)
  for (const [x, z] of [[-5.2, 4], [5.1, -6], [-5, -20]])
    if (!inTheWay(x - 0.5, x + 0.5, 0, 0.4, z - 0.5, z + 0.5, true))
      for (let k = 0; k < 3; k++) b.add(rope, color('#d8c08a'), new THREE.Matrix4().compose(V(x, 0.09 + k * 0.15, z), new THREE.Quaternion(), V(1 - k * 0.12, 1, 1 - k * 0.12)))
  for (const [x, z, w] of [[5.4, 6, 1.1], [-5.5, -9, 0.9], [5.5, 18, 1]])
    if (!inTheWay(x - w / 2, x + w / 2, 0, w * 0.8, z - w / 2, z + w / 2, true))
      b.add(unitBox, color('#4a4f5a'), new THREE.Matrix4().compose(V(x, w * 0.35, z), new THREE.Quaternion(), V(w * 0.7, w * 0.7, w)))
  if (!inTheWay(-5, 5, 0, 8, -36, -28)) {
    b.add(boxGeo(V(-5, 0, -36), V(5, 7, -28)), color('#f2ede2'))
    b.add(boxGeo(V(-4.6, 5, -28.02), V(4.6, 6.1, -27.96)), color('#26303c'))
    b.add(unitCylinder, color('#c94b3c'), new THREE.Matrix4().compose(V(0, 9, -33), new THREE.Quaternion(), V(1.8, 4, 1.8)))
  }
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

export function buildSet(set: CartoonSet, paths: CameraPose[], aspect: number, seed: number, moving: ReadonlySet<string> = new Set(), featured: ReadonlySet<string> = new Set()): BuiltSet {
  setSight(raysOf(paths, aspect))
  const built: BuiltSet = { root: new THREE.Group(), nightOnly: [], water: null, indoor: CARTOON_INDOOR.includes(set.setting), movers: new Map(), underwater: set.setting === 'underwater', parts: new Map(), sea: null, deep: null, plates: [] }
  const b = new Batch()
  const r = rng(seed + 11)
  const region = set.region ?? 'european'
  const tint = REGION_GROUND[region]
  // A town, village or market outside Europe stands on its own earth, not on the source's lawn.
  const ground = tint.land && ['town', 'village', 'market'].includes(set.setting) ? mottled(`land_${region}`, tint.land, tint.landDark, tint.landLight) : GROUNDS[set.setting]()
  const tile = set.setting === 'room' ? 8 : GROUND_SIZE / 6
  const groundMat = lam(`ground${set.setting}${tint.land && ['town', 'village', 'market'].includes(set.setting) ? region : ''}`, () => ({ map: rep(ground, tile, tile) }))
  const shore = set.setting === 'seaside'
  // Seaside land stops at x = 6; the plan's rules tell the model so actors stay on the sand.
  const landWidth = shore ? GROUND_SIZE / 2 + 6 : GROUND_SIZE
  // Open water has no land at all: the sea plane below is the whole ground, at y = 0 (3 m under a deck).
  const afloat = set.setting === 'ocean' || set.setting === 'deck'
  if (afloat) {
    const texture = rep(water(), 60, 60)
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE), new THREE.MeshBasicMaterial({ map: texture }))
    sea.rotation.x = -Math.PI / 2
    sea.position.y = set.setting === 'deck' ? -3 : 0
    sea.layers.set(NOINK)
    built.root.add(sea)
    built.water = texture
    built.sea = sea
    const deep = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE), new THREE.MeshBasicMaterial({ color: '#0b3a63' }))
    deep.rotation.x = -Math.PI / 2
    deep.position.y = sea.position.y - 14
    deep.layers.set(NOINK)
    deep.visible = false
    built.root.add(deep)
    built.deep = deep
  } else {
    const land = new THREE.Mesh(new THREE.PlaneGeometry(landWidth, GROUND_SIZE), groundMat)
    land.rotation.x = -Math.PI / 2
    land.position.x = shore ? 6 - landWidth / 2 : 0
    land.receiveShadow = true
    built.root.add(land)
  }
  if (set.setting === 'deck') deck(b)
  if (set.setting === 'underwater') underwaterSky(built.root, r)
  if (shore) {
    const texture = rep(water(), 60, 60)
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE), new THREE.MeshBasicMaterial({ map: texture }))
    sea.rotation.x = -Math.PI / 2
    sea.position.set(6 + GROUND_SIZE / 2, -0.25, 0)
    sea.layers.set(NOINK)
    built.root.add(sea)
    built.water = texture
  }
  if ((set.setting === 'town' || set.setting === 'market') && !tint.lane) {
    // Cobbles only on the street: paved all the way to the horizon it looks like a desert.
    const paving = lam('townPaving', () => ({ map: rep(cobbleHD(), 8, 60) }))
    b.add(boxGeo(V(-12, 0, -80), V(12, 0.02, 80)), paving)
  } else if (tint.lane && ['town', 'village', 'market'].includes(set.setting)) {
    // The lane through the middle: asphalt, packed earth or stone by region, narrower in a village.
    const half = set.setting === 'village' ? 3.2 : 5.5
    const lane = set.setting === 'village' ? mottled(`lane_${region}`, tint.landDark, shadeOf(tint.landDark, 0.85), tint.land) : mottled(`road_${region}`, tint.lane, shadeOf(tint.lane, 0.88), shadeOf(tint.lane, 1.1))
    b.add(boxGeo(V(-half, 0, -90), V(half, 0.02, 90)), lam(`lane_${set.setting}_${region}`, () => ({ map: rep(lane, 2, 30) })))
  }
  if (set.setting === 'railway' || set.setting === 'station') track(b)
  if (set.setting === 'station') station(b)
  // Scenery kits (stalls, motorbikes) are added like props, so they share the props' shapes and colours.
  const kit: KitAdder = (kind, x, z, yaw, scale = 1, tintColor = '') =>
    addProp(b, built, { id: 'scenery', kind, x, z, yaw: (yaw * 180) / Math.PI, scale, color: tintColor, text: '', parts: [], y: 0, pattern: 'none' }, 0)
  const workplace = set.scenery && officeInterior(b, built.root, set.setting, set.variant ?? 0, (kind, x, z, yaw, scale, tint) => kit(kind, x, z, (yaw * Math.PI) / 180, scale, tint))
  if (set.setting === 'room') room(b)
  else if (built.indoor) { /* a workplace has its own walls */ }
  else {
    const hill = REGION_HILL[region] && ['town', 'village', 'market', 'countryside'].includes(set.setting) ? REGION_HILL[region] : HILLS[set.setting]
    if (hill) {
      // No cast shadow: under a low sun a far hill would put the whole action in shade.
      const far = new Batch()
      hills(far, r, hill)
      if (['town', 'village', 'market', 'countryside'].includes(set.setting)) regionHills(far, r, region)
      far.build(built.root, false)
    }
  }
  if (set.scenery && !workplace && !built.indoor && !regionScenery(b, r, set.setting, region, set.dressing ?? [], set.variant ?? 0, CLEAR, kit)) SCENERY[set.setting]?.(b, r, set.variant ?? 0)
  set.props.forEach((prop, i) => {
    const list = featured.has(prop.id) && !built.parts.has(prop.id) ? partsOf(prop) : null
    if (list) {
      const group = new THREE.Group()
      group.position.set(prop.x, prop.y ?? 0, prop.z)
      Object.assign(group.userData, { baseX: prop.x, baseY: prop.y ?? 0, baseZ: prop.z })
      built.parts.set(prop.id, addFeatured(group, prop, list))
      built.root.add(group)
      // A featured prop that also changes moves as one group, the same way a mover does.
      if (moving.has(prop.id)) built.movers.set(prop.id, group)
      return
    }
    if (!moving.has(prop.id) || built.movers.has(prop.id)) return addProp(b, built, prop, i)
    // Built at the origin and moved into place, so scale, lift and lean all act about the prop's own base.
    const group = new THREE.Group()
    group.position.set(prop.x, prop.y ?? 0, prop.z)
    group.userData.baseY = prop.y ?? 0
    group.userData.baseX = prop.x
    group.userData.baseZ = prop.z
    const own = new Batch()
    addProp(own, { ...built, root: group }, { ...prop, x: 0, y: 0, z: 0 }, i)
    own.build(group)
    built.root.add(group)
    built.movers.set(prop.id, group)
  })
  b.build(built.root)
  setSight([])
  return built
}

/** Distant hills per region, where it differs from the setting's own: sand-coloured in the desert lands. */
const REGION_HILL: Partial<Record<string, string>> = { nusantara: '#5f9a52', middleeast: '#d9b47a', eastasia: '#5f8f5a', modern: '#7fae5f' }

function shadeOf(hex: string, k: number): string {
  return `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`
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

