import * as THREE from 'three'
import type { CartoonPropKind, CartoonSetting } from '@shared/cartoon'
import { Batch, V, boxGeo, inTheWay, lam } from './vendor/build'
import { NOINK } from './vendor/ink'
import { ctex, rep, rng } from './vendor/paint'

// Indoor workplaces for the everyday look, our own drawing: an open-plan office floor, the ground-floor lobby and a glass
// meeting room high over the city. Each is a box of walls around the origin, where the plan puts the action; a wall the
// camera's centre line has to pass through is left out, the way a film set drops its fourth wall.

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

/** Floor coverings, tiled per metre so carpet tiles and planks keep their real size. */
function floor(b: Batch, setting: CartoonSetting, x0: number, x1: number, z0: number, z1: number): void {
  const key = `officeFloor_${setting}`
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
  floor(b, setting, x0, x1, z0, z1)
  const wm = flat(wallCol), t = 0.2
  wall(b, V(x0, 0, z0 - t), V(x1, h, z0), wm)
  wall(b, V(x0 - t, 0, z0), V(x0, h, z1), wm)
  wall(b, V(x1, 0, z0), V(x1 + t, h, z1), wm)
  wall(b, V(x0, 0, z1), V(x1, h, z1 + t), wm)
  // A skirting board along the back wall grounds it.
  wall(b, V(x0, 0, z0), V(x1, 0.12, z0 + 0.03), flat(shadeHex(wallCol, 0.7)))
  if (!inTheWay(x0, x1, h, h + 0.15, z0, z1, true)) {
    b.add(boxGeo(V(x0, h, z0), V(x1, h + 0.15, z1)), flat(ceilCol))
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
  return false
}
