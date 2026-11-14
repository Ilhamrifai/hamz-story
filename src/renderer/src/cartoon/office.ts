import * as THREE from 'three'
import type { CartoonPropKind, CartoonSetting } from '@shared/cartoon'
import { Batch, V, boxGeo, inTheWay, lam } from './vendor/build'
import { NOINK } from './vendor/ink'
import { ctex, rep, rng } from './vendor/paint'

// Everyday places for the everyday look, our own drawing: an open-plan office floor, the ground-floor lobby, a glass
// meeting room high over the city, the boss's office, the pantry, a rented bedroom and the car park in front of the
// tower. Each room is a box of walls around the origin, where the plan puts the action; a wall the camera's centre line
// has to pass through is left out, the way a film set drops its fourth wall.

const flat = (hex: string): THREE.Material => lam(`office_${hex}`, () => ({ color: hex }))

/** A wall piece, kept only when no camera has to look through it. */
function wall(b: Batch, min: THREE.Vector3, max: THREE.Vector3, mat: THREE.Material): void {
  if (!inTheWay(min.x, max.x, min.y, max.y, min.z, max.z, true)) b.add(boxGeo(min, max), mat)
}

/** A flat painted panel (sign, window view, screen) that ignores the light, so lettering and skies stay bright. */
function panel(root: THREE.Group, key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, at: THREE.Vector3, yaw: number, px = 512): void {
  if (inTheWay(at.x - w / 2, at.x + w / 2, at.y - h / 2, at.y + h / 2, at.z - 0.05, at.z + 0.05, true)) return
  const texture = ctex(key, px, Math.round((px * h) / w), draw)
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture }))
  mesh.position.copy(at)
  mesh.rotation.y = yaw
  mesh.layers.set(NOINK)
  root.add(mesh)
}

const SIGN = (text: string, bg: string, fg: string) => (g: CanvasRenderingContext2D): void => {
  const w = g.canvas.width, h = g.canvas.height
  g.fillStyle = bg
  g.fillRect(0, 0, w, h)
  g.fillStyle = fg
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = `800 ${Math.round(h * 0.42)}px sans-serif`
  g.fillText(text, w / 2, h / 2, w * 0.9)
}

/** City through a window: sky, towers with lit grids, a few trees at the bottom. Golden variant for evening rooms. */
const SKYLINE = (golden: boolean) => (g: CanvasRenderingContext2D, r: () => number): void => {
  const w = g.canvas.width, h = g.canvas.height
  const sky = g.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, golden ? '#6f6aa8' : '#7fb6e6'); sky.addColorStop(0.7, golden ? '#f2b27a' : '#cfe6f5'); sky.addColorStop(1, golden ? '#f6d09a' : '#e8f2f8')
  g.fillStyle = sky
  g.fillRect(0, 0, w, h)
  for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(255,255,255,0.85)'; const x = r() * w, y = h * (0.1 + r() * 0.25); g.beginPath(); g.ellipse(x, y, 60 + r() * 60, 18 + r() * 10, 0, 0, 7); g.fill() }
  for (let i = 0; i < 16; i++) {
    const bw = w * (0.06 + r() * 0.1), bh = h * (0.3 + r() * 0.55), x = r() * w, y = h - bh
    g.fillStyle = golden ? ['#4a4e70', '#5b5a7a', '#6d6680'][i % 3] : ['#9aa4b4', '#b5bcc8', '#8792a6'][i % 3]
    g.fillRect(x, y, bw, bh)
    g.fillStyle = golden ? 'rgba(255,214,140,0.85)' : 'rgba(230,240,250,0.8)'
    for (let yy = y + 8; yy < h - 8; yy += 14) for (let xx = x + 6; xx < x + bw - 6; xx += 12) if (r() < (golden ? 0.55 : 0.8)) g.fillRect(xx, yy, 6, 8)
  }
  g.fillStyle = '#5f9a52'
  for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(r() * w, h - 10, 28 + r() * 30, 0, 7); g.fill() }
}

/** The view out of a ground-floor glass front: the street, a car and trees. */
const STREET = (g: CanvasRenderingContext2D, r: () => number): void => {
  const w = g.canvas.width, h = g.canvas.height
  g.fillStyle = '#bfe0f2'; g.fillRect(0, 0, w, h)
  g.fillStyle = '#5fae4f'
  for (let i = 0; i < 7; i++) { const x = (i + 0.3 + r() * 0.4) * (w / 7); g.fillStyle = '#6b5a4a'; g.fillRect(x - 6, h * 0.42, 12, h * 0.3); g.fillStyle = '#5fae4f'; g.beginPath(); g.arc(x, h * 0.36, 60 + r() * 20, 0, 7); g.fill() }
  g.fillStyle = '#8d9097'; g.fillRect(0, h * 0.72, w, h * 0.28)
  g.fillStyle = '#e8e4dc'; for (let x = 0; x < w; x += 90) g.fillRect(x, h * 0.85, 46, 6)
  g.fillStyle = '#d9483b'; g.beginPath(); g.roundRect(w * 0.2, h * 0.66, w * 0.18, h * 0.1, 18); g.fill()
  g.fillStyle = '#bcd4e6'; g.fillRect(w * 0.24, h * 0.62, w * 0.1, h * 0.05)
  g.fillStyle = '#26262c'; for (const x of [0.24, 0.34]) { g.beginPath(); g.arc(w * x, h * 0.77, 16, 0, 7); g.fill() }
}

const CLOCK = (g: CanvasRenderingContext2D): void => {
  const s = g.canvas.width
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.46, 0, 7); g.fill()
  g.strokeStyle = '#241726'; g.lineWidth = s * 0.05; g.stroke()
  g.lineCap = 'round'
  for (const [a, l] of [[-1.2, 0.26], [0.5, 0.36]]) { g.beginPath(); g.moveTo(s / 2, s / 2); g.lineTo(s / 2 + Math.cos(a) * s * l, s / 2 + Math.sin(a) * s * l); g.stroke() }
}

/** A wall chart: a report title and a row of rising bars. */
const CHART = (title: string) => (g: CanvasRenderingContext2D): void => {
  const w = g.canvas.width, h = g.canvas.height
  g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h)
  g.fillStyle = '#2b3561'; g.font = `800 ${Math.round(h * 0.11)}px sans-serif`; g.textBaseline = 'top'; g.fillText(title, w * 0.05, h * 0.06, w * 0.9)
  const bars = [0.35, 0.5, 0.42, 0.62, 0.55, 0.78, 0.7, 0.9]
  bars.forEach((v, i) => { g.fillStyle = i % 2 ? '#e8b13a' : '#2f5fc9'; const bw = w * 0.08, x = w * 0.08 + i * w * 0.105; g.fillRect(x, h * 0.92 - v * h * 0.62, bw, v * h * 0.62) })
}

/** A framed certificate on the boss's wall. */
const AWARD = (g: CanvasRenderingContext2D): void => {
  const w = g.canvas.width, h = g.canvas.height
  g.fillStyle = '#8a5a2a'; g.fillRect(0, 0, w, h)
  g.fillStyle = '#fbf6e6'; g.fillRect(w * 0.08, h * 0.1, w * 0.84, h * 0.8)
  g.fillStyle = '#2b3561'; g.fillRect(w * 0.2, h * 0.28, w * 0.6, h * 0.07)
  g.fillStyle = '#b9b2a2'; for (const y of [0.45, 0.55, 0.63]) g.fillRect(w * 0.18, h * y, w * 0.64, h * 0.03)
  g.fillStyle = '#e8b13a'; g.beginPath(); g.arc(w * 0.72, h * 0.74, h * 0.09, 0, 7); g.fill()
}

/** A wall calendar with payday ringed in red. */
const CALENDAR = (g: CanvasRenderingContext2D): void => {
  const w = g.canvas.width, h = g.canvas.height
  g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h)
  g.fillStyle = '#d9483b'; g.fillRect(0, 0, w, h * 0.2)
  g.fillStyle = '#ffffff'; g.font = `800 ${Math.round(h * 0.12)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('GAJIAN', w / 2, h * 0.1)
  g.fillStyle = '#9aa0a8'
  for (let r = 0; r < 5; r++) for (let c = 0; c < 7; c++) g.fillRect(w * (0.06 + c * 0.13), h * (0.27 + r * 0.14), w * 0.09, h * 0.08)
  g.strokeStyle = '#d9483b'; g.lineWidth = w * 0.025; g.beginPath(); g.arc(w * (0.105 + 3 * 0.13), h * (0.31 + 3 * 0.14), w * 0.09, 0, 7); g.stroke()
}

/** A taped-up note on the pantry wall. */
const NOTICE = (g: CanvasRenderingContext2D): void => {
  const w = g.canvas.width, h = g.canvas.height
  g.fillStyle = '#fff6b8'; g.fillRect(0, 0, w, h)
  g.fillStyle = '#c0353a'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.font = `800 ${Math.round(h * 0.2)}px sans-serif`; g.fillText('CUCI GELASMU', w / 2, h * 0.38, w * 0.9)
  g.font = `700 ${Math.round(h * 0.14)}px sans-serif`; g.fillStyle = '#3a3f48'; g.fillText('SENDIRI YA!', w / 2, h * 0.66, w * 0.9)
}

/** Out of a rented room's window: the neighbours' tiled roofs, a water tower and a sky with a cable across it. */
const KAMPUNG = (g: CanvasRenderingContext2D, r: () => number): void => {
  const w = g.canvas.width, h = g.canvas.height
  const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#8cc4ea'); sky.addColorStop(1, '#dff0f8')
  g.fillStyle = sky; g.fillRect(0, 0, w, h)
  g.strokeStyle = '#2a2c33'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, h * 0.18); g.quadraticCurveTo(w / 2, h * 0.3, w, h * 0.14); g.stroke()
  g.fillStyle = '#b5bcc8'; g.fillRect(w * 0.72, h * 0.22, w * 0.08, h * 0.2); g.fillStyle = '#8792a6'; g.fillRect(w * 0.74, h * 0.42, w * 0.01, h * 0.2); g.fillRect(w * 0.77, h * 0.42, w * 0.01, h * 0.2)
  for (let i = 0; i < 7; i++) {
    const x = (i - 0.5 + r() * 0.3) * (w / 5), y = h * (0.5 + r() * 0.15), rw = w * 0.3
    g.fillStyle = '#efe6d2'; g.fillRect(x + rw * 0.1, y + h * 0.08, rw * 0.8, h)
    g.fillStyle = ['#b8644f', '#a8543f', '#c4745a'][i % 3]; g.beginPath(); g.moveTo(x, y + h * 0.1); g.lineTo(x + rw / 2, y - h * 0.08); g.lineTo(x + rw, y + h * 0.1); g.closePath(); g.fill()
  }
}

/** The office tower seen from its car park: glass floors, an entrance canopy and the building's name. */
const FACADE = (g: CanvasRenderingContext2D, r: () => number): void => {
  const w = g.canvas.width, h = g.canvas.height
  g.fillStyle = '#d8dde4'; g.fillRect(0, 0, w, h)
  for (let y = h * 0.04; y < h * 0.74; y += h * 0.07) for (let x = w * 0.03; x < w * 0.97; x += w * 0.05) {
    g.fillStyle = r() < 0.15 ? '#f6e7a8' : ['#7fa6c9', '#8fb4d4', '#6f97bc'][Math.floor(r() * 3)]
    g.fillRect(x, y, w * 0.042, h * 0.055)
  }
  g.fillStyle = '#2b3561'; g.fillRect(w * 0.3, h * 0.76, w * 0.4, h * 0.06)
  g.fillStyle = '#ffffff'; g.font = `800 ${Math.round(h * 0.045)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('MENARA KANTOR', w / 2, h * 0.79)
  g.fillStyle = '#9fc4e8'; g.fillRect(w * 0.36, h * 0.84, w * 0.28, h * 0.16)
  g.fillStyle = '#3a3f4a'; for (let x = w * 0.36; x <= w * 0.64; x += w * 0.07) g.fillRect(x - 2, h * 0.84, 4, h * 0.16)
}

/** The other rooms' floors: the drawing, and how many metres one drawing covers. */
const FLOORS: Partial<Record<CartoonSetting, [(g: CanvasRenderingContext2D, r: () => number) => void, number]>> = {
  // A deep red carpet with a faint gold diamond, so the boss's room reads as the expensive one at a glance.
  bossroom: [(g, r) => {
    g.fillStyle = '#7a2a2a'; g.fillRect(0, 0, 512, 512)
    g.strokeStyle = 'rgba(232,196,90,0.35)'; g.lineWidth = 6
    g.beginPath(); g.moveTo(256, 30); g.lineTo(482, 256); g.lineTo(256, 482); g.lineTo(30, 256); g.closePath(); g.stroke()
    for (let i = 0; i < 700; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.04)'; g.fillRect(r() * 512, r() * 512, 3, 3) }
  }, 3],
  // Black and white checker tiles of 50 cm.
  pantry: [(g) => {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? '#3a3f48' : '#f2f0ea'; g.fillRect(x * 128, y * 128, 128, 128) }
  }, 2],
  // Plain beige ceramic of 40 cm with grey grout, the floor of every rented room.
  bedroom: [(g, r) => {
    g.fillStyle = '#cfc6b4'; g.fillRect(0, 0, 512, 512)
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = ['#efe6d2', '#ebe1cc', '#f2eada'][Math.floor(r() * 3)]; g.fillRect(x * 128 + 3, y * 128 + 3, 122, 122) }
  }, 1.6]
}

/** Floor coverings, tiled per metre so carpet tiles and planks keep their real size. */
function floor(b: Batch, setting: CartoonSetting, x0: number, x1: number, z0: number, z1: number): void {
  const key = `officeFloor_${setting}`
  const own = FLOORS[setting]
  if (own) {
    b.add(boxGeo(V(x0, 0, z0), V(x1, 0.012, z1)), lam(key, () => ({ map: rep(ctex(key, 512, 512, own[0]), (x1 - x0) / own[1], (z1 - z0) / own[1]) })))
    return
  }
  const tex = setting === 'office'
    ? ctex(key, 512, 512, (g, r) => {
        g.fillStyle = '#2f6b6e'; g.fillRect(0, 0, 512, 512)
        for (let y = 0; y < 512; y += 128) for (let x = 0; x < 512; x += 128) { g.fillStyle = (x + y) % 256 ? '#2a6266' : '#337378'; g.fillRect(x + 2, y + 2, 124, 124) }
        for (let i = 0; i < 500; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)'; g.fillRect(r() * 512, r() * 512, 3, 3) }
      })
    : setting === 'lobby'
      ? ctex(key, 512, 512, (g) => { g.fillStyle = '#efe4cc'; g.fillRect(0, 0, 512, 512); g.strokeStyle = '#d9cbaa'; g.lineWidth = 4; for (let k = 0; k <= 512; k += 256) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 512); g.moveTo(0, k); g.lineTo(512, k); g.stroke() } })
      : ctex(key, 512, 512, (g, r) => { for (let y = 0; y < 512; y += 64) { g.fillStyle = ['#b07a4a', '#a06c40', '#bb8656'][(y / 64) % 3]; g.fillRect(0, y, 512, 62); g.fillStyle = '#7a4f2e'; g.fillRect(r() * 512, y, 3, 62) } })
  const tile = setting === 'office' ? 2.4 : setting === 'lobby' ? 3 : 2
  b.add(boxGeo(V(x0, 0, z0), V(x1, 0.012, z1)), lam(key, () => ({ map: rep(tex, (x1 - x0) / tile, (z1 - z0) / tile) })))
}

/** The box of a room: floor, four walls (dropping any in a camera's way), ceiling with light panels. */
function shell(b: Batch, root: THREE.Group, setting: CartoonSetting, x0: number, x1: number, z0: number, z1: number, h: number, wallCol: string, ceilCol: string): void {
  // Like the ceiling, the floor runs on past the open fourth wall, where a wide camera stands.
  floor(b, setting, x0 - 8, x1 + 8, z0, z1 + 20)
  const wm = flat(wallCol), t = 0.2
  wall(b, V(x0, 0, z0 - t), V(x1, h, z0), wm)
  wall(b, V(x0 - t, 0, z0), V(x0, h, z1), wm)
  wall(b, V(x1, 0, z0), V(x1 + t, h, z1), wm)
  wall(b, V(x0, 0, z1), V(x1, h, z1 + t), wm)
  // A skirting board along the back wall grounds it.
  wall(b, V(x0, 0, z0), V(x1, 0.12, z0 + 0.03), flat(shadeHex(wallCol, 0.7)))
  if (!inTheWay(x0, x1, h, h + 0.15, z0, z1, true)) {
    // The sun lights from above, so a lit ceiling faces away from it and went black; it is painted flat instead. It runs
    // on past the open fourth wall and the sides, so a wide camera standing outside the room sees ceiling, not a black band.
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 + 16, z1 - z0 + 20), new THREE.MeshBasicMaterial({ color: shadeHex(ceilCol, 0.86) }))
    ceiling.rotation.x = Math.PI / 2
    ceiling.position.set((x0 + x1) / 2, h + 0.005, (z0 + z1) / 2 + 9)
    ceiling.layers.set(NOINK)
    root.add(ceiling)
    const light = new THREE.MeshBasicMaterial({ color: '#fdf8ec' })
    for (let x = x0 + 2; x < x1 - 1; x += 3.2) for (let z = z0 + 2; z < z1 - 1; z += 3.2) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.5), light)
      m.rotation.x = Math.PI / 2
      m.position.set(x, h - 0.01, z)
      m.layers.set(NOINK)
      root.add(m)
    }
  }
}

function shadeHex(hex: string, k: number): string {
  return `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`
}

/** Furniture of the scenery, kept out of the middle (the action) and out of every sight line. */
type Kit = (kind: CartoonPropKind, x: number, z: number, yaw: number, scale?: number, tint?: string) => void

function clearOf(x: number, z: number, w: number): boolean {
  return Math.hypot(x, z) > 3 && !inTheWay(x - w, x + w, 0, 1.6, z - w, z + w)
}

/**
 * Builds an indoor workplace around the origin. Returns false for any other setting. `kit` adds a built-in prop (desk,
 * cubicle, plant...) the same way a plan's own props are added.
 */
export function officeInterior(b: Batch, root: THREE.Group, setting: CartoonSetting, variant: number, kit: Kit): boolean {
  const r = rng(variant + 71)
  if (setting === 'office') {
    const x0 = -9, x1 = 9, z0 = -10, z1 = 7, h = 3.4
    shell(b, root, setting, x0, x1, z0, z1, h, '#efdfb4', '#2b3561')
    // Back wall: the lift, a clock, the floor number; a door to HR on the left wall; windows on the right.
    wall(b, V(-4.2, 0, z0 + 0.01), V(-1.8, 2.5, z0 + 0.06), flat('#b9bec7'))
    wall(b, V(-3.02, 0, z0 + 0.06), V(-2.98, 2.5, z0 + 0.09), flat('#7d838c'))
    panel(root, 'office_floor_no', 1.3, 0.4, SIGN('LANTAI 12', '#2b3561', '#ffffff'), V(0.3, 2.3, z0 + 0.08), 0)
    panel(root, 'office_clock', 0.6, 0.6, CLOCK, V(2.6, 2.5, z0 + 0.08), 0, 128)
    panel(root, 'office_chart', 2.4, 1.3, CHART('Laporan Penjualan'), V(5.6, 1.7, z0 + 0.08), 0)
    wall(b, V(x0 + 0.01, 0, -6.2), V(x0 + 0.06, 2.3, -4.8), flat('#9a4a2a'))
    panel(root, 'office_hrd', 0.7, 0.25, SIGN('HRD', '#1f2230', '#ffffff'), V(x0 + 0.08, 2.0, -5.5), Math.PI / 2, 256)
    panel(root, 'office_window', 14, 2.2, SKYLINE(false), V(x1 - 0.08, 1.75, -1.5), -Math.PI / 2, 1024)
    for (let z = -8.5; z < 6; z += 2.4) wall(b, V(x1 - 0.12, 0.6, z), V(x1 - 0.04, 2.9, z + 0.12), flat('#3a3f4a'))
    // Rows of cubicles behind the action, a few desks at the sides, plants and a water dispenser.
    for (let x = -7.5; x <= 7.5; x += 2.2) if (Math.abs(x) > 1.6) { if (clearOf(x, -6.4, 1)) kit('cubicle', x, -6.4, 0); }
    for (const [x, z, yaw] of [[-6.6, -2, 90], [-6.6, 0.6, 90], [6.4, -2, -90], [6.4, 0.6, -90]] as const) if (clearOf(x, z, 1)) kit('cubicle', x, z, yaw)
    for (const [x, z] of [[-8.2, -9], [8.2, 4.5], [-8.2, 3.5], [3.8, -9.2]] as const) if (clearOf(x, z, 0.5)) kit('plant', x, z, 0, 0.8 + r() * 0.4)
    if (clearOf(-1, -9.3, 0.4)) kit('dispenser', -0.8, -9.4, 0)
    return true
  }
  if (setting === 'lobby') {
    const x0 = -10, x1 = 10, z0 = -11, z1 = 7, h = 5
    shell(b, root, setting, x0, x1, z0, z1, h, '#e9e2d2', '#d8d2c4')
    // The glass front with the street beyond, the welcome board hanging over it, a round rug with a gold ring.
    panel(root, 'lobby_street', 18, 3.8, STREET, V(0, 1.95, z0 + 0.06), 0, 1024)
    for (let x = -9; x <= 9; x += 3) wall(b, V(x - 0.06, 0, z0 + 0.06), V(x + 0.06, 4, z0 + 0.14), flat('#3a3f4a'))
    wall(b, V(-2.3, 4, z0 + 0.3), V(2.3, 4.9, z0 + 0.42), flat('#1d1f26'))
    panel(root, 'lobby_welcome', 4.4, 0.8, SIGN('SELAMAT DATANG', '#1d1f26', '#ffffff'), V(0, 4.45, z0 + 0.44), 0)
    const rug = new THREE.Mesh(new THREE.CircleGeometry(3.2, 48), lam('lobby_rug', () => ({ map: ctex('lobby_rug', 512, 512, (g) => {
      g.fillStyle = '#8f2f2a'; g.fillRect(0, 0, 512, 512)
      g.strokeStyle = '#e8c45a'; g.lineWidth = 14; g.beginPath(); g.arc(256, 256, 200, 0, 7); g.stroke(); g.lineWidth = 6; g.beginPath(); g.arc(256, 256, 120, 0, 7); g.stroke()
    }) })))
    rug.rotation.x = -Math.PI / 2
    rug.position.set(0, 0.016, -1)
    root.add(rug)
    if (clearOf(-6.5, -5, 1.5)) kit('reception', -6.5, -5, 30)
    for (const [x, z] of [[-9, -10], [9, -10], [-9, 5], [9, 5], [5, -9]] as const) if (clearOf(x, z, 0.6)) kit('plant', x, z, 0, 1.2)
    return true
  }
  if (setting === 'meeting') {
    const x0 = -6, x1 = 6, z0 = -7, z1 = 5, h = 3.2
    shell(b, root, setting, x0, x1, z0, z1, h, '#5a5f73', '#2a2d38')
    // A big screen with this month's report on the back wall, the city behind glass on the right, a long table.
    wall(b, V(-2.6, 0.9, z0 + 0.01), V(2.6, 2.7, z0 + 0.08), flat('#16171c'))
    panel(root, 'meeting_screen', 5, 1.7, CHART('Rapat Bulanan'), V(0, 1.8, z0 + 0.1), 0)
    panel(root, 'meeting_city', 11.5, 2.9, SKYLINE(true), V(x1 - 0.08, 1.6, -1), -Math.PI / 2, 1024)
    for (let z = -6.5; z < 5; z += 2) wall(b, V(x1 - 0.12, 0, z), V(x1 - 0.04, h, z + 0.1), flat('#2a2d38'))
    panel(root, 'meeting_clock', 0.55, 0.55, CLOCK, V(-4.2, 2.4, z0 + 0.1), 0, 128)
    if (clearOf(0, -3.6, 1.2)) kit('meetingtable', 0, -3.6, 0)
    for (const x of [-3, -1.5, 0, 1.5, 3]) if (clearOf(x, -4.6, 0.4)) kit('officechair', x, -4.6, 0)
    // Two pendant lamps over the table.
    for (const x of [-1.8, 1.8]) {
      if (inTheWay(x - 0.5, x + 0.5, 2.2, h, -4.1, -3.1, true)) continue
      b.add(boxGeo(V(x - 0.01, 2.6, -3.61), V(x + 0.01, h, -3.59)), flat('#1d1f26'))
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.35, 20, 1, true), lam('meeting_shade', () => ({ color: '#1d1f26', side: THREE.DoubleSide })))
      shade.position.set(x, 2.45, -3.6)
      root.add(shade)
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.4, 20), new THREE.MeshBasicMaterial({ color: '#fff2c8' }))
      glow.rotation.x = Math.PI / 2
      glow.position.set(x, 2.29, -3.6)
      glow.layers.set(NOINK)
      root.add(glow)
    }
    if (clearOf(-5.3, 4.2, 0.5)) kit('plant', -5.3, 4.2, 0)
    return true
  }
  if (setting === 'bossroom') {
    const x0 = -7, x1 = 7, z0 = -8, z1 = 5, h = 3.3
    shell(b, root, setting, x0, x1, z0, z1, h, '#e6d6b8', '#efe2c8')
    // Wood panelling low on the walls, the city behind the boss's chair, the title on the wall, certificates.
    wall(b, V(x0, 0, z0 + 0.01), V(x1, 1, z0 + 0.05), flat('#6b3f22'))
    wall(b, V(x0 + 0.01, 0, z0), V(x0 + 0.05, 1, z1), flat('#6b3f22'))
    panel(root, 'boss_window', 6.4, 2, SKYLINE(false), V(0, 1.95, z0 + 0.07), 0, 1024)
    for (const x of [-3.2, -1.07, 1.07, 3.2]) wall(b, V(x - 0.05, 0.95, z0 + 0.07), V(x + 0.05, 2.95, z0 + 0.12), flat('#3a2a20'))
    panel(root, 'boss_title', 1.5, 0.36, SIGN('DIREKTUR', '#2a1d14', '#e8c45a'), V(-5, 2.55, z0 + 0.08), 0, 512)
    panel(root, 'boss_award1', 0.9, 0.68, AWARD, V(4.4, 1.95, z0 + 0.08), 0, 256)
    panel(root, 'boss_award2', 0.9, 0.68, AWARD, V(5.6, 1.95, z0 + 0.08), 0, 256)
    // The desk and its leather chair stay unless they cover the centre of a shot: the boss is meant to sit behind them.
    if (!inTheWay(-1.1, 1.1, 0, 1.1, -4.7, -3.7, true)) kit('bossdesk', 0, -4.2, 0)
    if (!inTheWay(-0.4, 0.4, 0, 1.3, -5.5, -4.8, true)) kit('officechair', 0, -5.15, 0, 1.25, '#4a2a1a')
    for (const z of [-6.4, -4.4, -2.4]) if (clearOf(x0 + 0.25, z, 1)) kit('bookshelf', x0 + 0.25, z, 90)
    if (clearOf(6.4, 1, 1.2)) { kit('sofa', 6.4, 1, -90, 1, '#3a2a20'); if (clearOf(5.1, 1, 0.6)) kit('table', 5.1, 1, 90, 0.55, '#5a341c') }
    for (const [x, z] of [[6.4, -7.3], [-6.4, 4.4], [6.4, 4.4]] as const) if (clearOf(x, z, 0.5)) kit('plant', x, z, 0, 1 + r() * 0.3)
    return true
  }
  if (setting === 'pantry') {
    const x0 = -6, x1 = 6, z0 = -6, z1 = 5, h = 3
    shell(b, root, setting, x0, x1, z0, z1, h, '#cfe8d8', '#f2f0ea')
    // The counter along the back wall with cupboards over it, the fridge and the water; a table for a coffee break.
    if (clearOf(-1.6, -5.65, 1.4)) kit('counter', -1.6, -5.65, 0)
    wall(b, V(-2.9, 1.7, z0 + 0.01), V(-0.3, 2.4, z0 + 0.4), flat('#f2ede2'))
    if (clearOf(0.9, -5.6, 0.5)) kit('fridge', 0.9, -5.6, 0)
    if (clearOf(2, -5.75, 0.3)) kit('dispenser', 2, -5.75, 0)
    panel(root, 'pantry_sign', 1.3, 0.36, SIGN('PANTRY', '#2f8f6f', '#ffffff'), V(3.6, 2.4, z0 + 0.08), 0, 512)
    panel(root, 'pantry_notice', 0.8, 0.5, NOTICE, V(3.6, 1.55, z0 + 0.08), 0, 256)
    panel(root, 'pantry_clock', 0.5, 0.5, CLOCK, V(-4.6, 2.2, z0 + 0.08), 0, 128)
    if (clearOf(3.6, 2.4, 1.2)) {
      kit('table', 3.6, 2.4, 0, 0.8, '#f2ede2')
      for (const [x, z, yaw] of [[3.6, 1.6, 0], [3.6, 3.2, 180]] as const) if (clearOf(x, z, 0.3)) kit('chair', x, z, yaw, 1, '#2f8f6f')
    }
    for (const [x, z] of [[-5.4, 4.4], [5.4, -5.4]] as const) if (clearOf(x, z, 0.5)) kit('plant', x, z, 0, 0.9)
    return true
  }
  if (setting === 'bedroom') {
    const x0 = -4.5, x1 = 4.5, z0 = -5, z1 = 4, h = 2.8
    shell(b, root, setting, x0, x1, z0, z1, h, '#f2d9b8', '#fbf6ea')
    // A small rented room: the bed against the back wall, a wardrobe, a fan, the window to the neighbours' roofs.
    if (clearOf(-2.6, -3.9, 1)) kit('bed', -2.6, -3.9, 0, 1, ['#5f8fd0', '#d96a8a', '#6aa86a'][Math.floor(r() * 3)])
    if (clearOf(3.6, -4.6, 0.7)) kit('wardrobe', 3.6, -4.6, 0)
    if (clearOf(1.4, -4.3, 0.3)) kit('fan', 1.4, -4.3, 0)
    if (clearOf(x1 - 0.5, 0.2, 0.8)) kit('desk', x1 - 0.5, 0.2, -90, 0.9)
    panel(root, 'bedroom_window', 1.8, 1.2, KAMPUNG, V(0.3, 1.65, z0 + 0.07), 0, 512)
    wall(b, V(-0.65, 1, z0 + 0.06), V(1.25, 1.06, z0 + 0.14), flat('#ffffff'))
    panel(root, 'bedroom_calendar', 0.5, 0.65, CALENDAR, V(-0.9, 1.75, z0 + 0.08), 0, 256)
    // One bare bulb on a cord.
    if (!inTheWay(-0.2, 0.2, 2.2, h, -1.2, -0.8, true)) {
      b.add(boxGeo(V(-0.01, 2.35, -1.01), V(0.01, h, -0.99)), flat('#2a2c33'))
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), new THREE.MeshBasicMaterial({ color: '#fff2c8' }))
      bulb.position.set(0, 2.28, -1)
      bulb.layers.set(NOINK)
      root.add(bulb)
    }
    return true
  }
  if (setting === 'parking') {
    // In front of the office tower, open to the sky: the facade far back, painted bays, rows of motorbikes, the guard post.
    panel(root, 'parking_facade', 34, 22, FACADE, V(0, 11, -18), 0, 1024)
    for (const [x, w, hh, col] of [[-30, 12, 30, '#b5bcc8'], [29, 10, 26, '#9aa4b4'], [-44, 14, 18, '#c9ced6'], [42, 12, 22, '#aab2c0']] as const)
      wall(b, V(x - w / 2, 0, -24), V(x + w / 2, hh, -16), flat(col))
    const line = flat('#f2f0ea')
    for (let x = -12; x <= 12; x += 2.6) b.add(boxGeo(V(x - 0.05, 0.013, -11), V(x + 0.05, 0.016, -8)), line)
    b.add(boxGeo(V(-12, 0.013, -8.05), V(12, 0.016, -7.95)), line)
    for (let x = -11; x <= 11; x += 1.1) if (Math.abs(x) > 2 && clearOf(x, -9.4, 0.5)) kit('motorbike', x, -9.4, 90, 1, ['#c0353a', '#2a2c33', '#2f5fc9', '#f4f1ea', '#e8b13a'][Math.floor(r() * 5)])
    for (const [x, z] of [[-9, 2], [9, 3]] as const) if (clearOf(x, z, 2.2)) kit('car', x, z, 0, 1, ['#f4f1ea', '#2a2c33', '#9aa4b4'][Math.floor(r() * 3)])
    if (clearOf(-5.5, -4.5, 1.2)) kit('guardpost', -5.5, -4.5, 0)
    for (const x of [-15, -7, 7, 15]) if (clearOf(x, -14.5, 1)) kit('plant', x, -14.5, 0, 1.8)
    return true
  }
  return false
}
