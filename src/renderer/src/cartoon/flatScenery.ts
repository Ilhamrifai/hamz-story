import { CARTOON_BIRD_Y, CARTOON_FLAT_PROPS, type CartoonLight, type CartoonProp, type CartoonSetting } from '@shared/cartoon'
import type { CartoonBackdrop } from '@shared/cartoonCards'

type G = CanvasRenderingContext2D

/** What a painter needs to know about the frame: the flat camera's projection and the shot's mood. */
export interface FlatView {
  w: number
  h: number
  t: number
  light: CartoonLight
  seed: number
  camX: number
  /** Where the lamp or spotlight hangs: the subject's x at the start of the shot. */
  focusX: number
  project(x: number, y: number, z: number): [number, number]
  /** Pixels per metre at depth z. */
  ppm(z: number): number
}

/** Props further back than this are behind the painted picture and are left out. */
export const FLAT_BACK = -3.2

/**
 * The painted place is one flat picture at the actors' depth, so it zooms with them like a 2D cartoon: in a close-up
 * the rice rows and the wall still stand behind the shoulders, where a receding 3D ground would have dropped out of
 * frame. Heights below are metres on that picture, with the actors' feet at 0.
 */
const HORIZON = 1.05
const WALL_FOOT = 0.85

const INK = '#2a2230'
const rnd = (seed: number, i: number): number => {
  const v = Math.sin(seed * 91.7 + i * 47.3) * 43758.5453
  return v - Math.floor(v)
}

/** Screen y of a height on the picture, and pixels per metre on it. */
const Y = (v: FlatView, y: number): number => v.project(v.camX, y, 0)[1]
const S = (v: FlatView): number => v.ppm(0)
/** Screen x of a picture x on a layer that slides at `k` of the camera's speed (far layers slide less). */
const layerX = (v: FlatView, x: number, k: number): number => v.w / 2 + (x - v.camX * k) * S(v)
const X = (v: FlatView, x: number): number => layerX(v, x, 1)

function sky(g: G, v: FlatView, top: string, bottom: string, horizon: number): void {
  const gradient = g.createLinearGradient(0, Math.min(0, horizon - v.h), 0, horizon)
  gradient.addColorStop(0, top)
  gradient.addColorStop(1, bottom)
  g.fillStyle = gradient
  g.fillRect(0, 0, v.w, Math.max(0, horizon) + 2)
}

function cloud(g: G, x: number, y: number, s: number, color = '#ffffff'): void {
  g.fillStyle = color
  g.beginPath()
  for (const [dx, dy, r] of [[-0.55, 0.12, 0.34], [-0.15, -0.12, 0.46], [0.35, 0.02, 0.38], [0.7, 0.16, 0.26], [0.05, 0.2, 0.36]] as const) {
    g.moveTo(x + (dx + r) * s, y + dy * s)
    g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2)
  }
  g.fill()
}

function clouds(g: G, v: FlatView, color = '#ffffff'): void {
  const s = S(v)
  for (let i = 0; i < 7; i++) {
    const span = 16
    const raw = (rnd(v.seed, i) - 0.5) * span + v.t * 0.08
    const x = ((raw % span) + span * 1.5) % span - span / 2
    cloud(g, layerX(v, x, 0.3), Y(v, 3.2 + rnd(v.seed, i + 10) * 3.4), s * (0.5 + rnd(v.seed, i + 20) * 0.4), color)
  }
}

function mountains(g: G, v: FlatView, color: string, k: number, height: number, salt: number): void {
  const s = S(v), base = Y(v, HORIZON)
  g.fillStyle = color
  g.beginPath()
  g.moveTo(-10, base + 2)
  for (let i = -9; i <= 9; i++) {
    const x = layerX(v, i * 3.4 + rnd(salt, i) * 1.4, k)
    const peak = base - s * height * (0.6 + rnd(salt, i + 40) * 0.55)
    g.lineTo(x - s * 1.8, base)
    g.lineTo(x - s * 0.25, peak + s * 0.14)
    g.quadraticCurveTo(x, peak - s * 0.08, x + s * 0.25, peak + s * 0.14)
    g.lineTo(x + s * 1.8, base)
  }
  g.lineTo(v.w + 10, base + 2)
  g.closePath()
  g.fill()
}

/** Tufts of rice or grass: little V marks along a row. */
function tufts(g: G, y: number, gap: number, size: number, color: string, offset: number, w: number): void {
  g.strokeStyle = color
  g.lineWidth = Math.max(1, size * 0.18)
  g.lineCap = 'round'
  g.beginPath()
  const start = ((offset % gap) + gap) % gap - gap
  for (let x = start; x < w + gap; x += gap) {
    g.moveTo(x - size * 0.45, y - size); g.lineTo(x, y)
    g.moveTo(x, y - size * 1.15); g.lineTo(x, y)
    g.moveTo(x + size * 0.45, y - size); g.lineTo(x, y)
  }
  g.stroke()
}

function palm(g: G, x: number, ground: number, s: number, t = 0): void {
  g.strokeStyle = '#8a6a44'
  g.lineWidth = s * 0.16
  g.lineCap = 'round'
  g.beginPath(); g.moveTo(x, ground); g.quadraticCurveTo(x - s * 0.5, ground - s * 2.2, x + s * 0.15, ground - s * 4.2); g.stroke()
  const tx = x + s * 0.15, ty = ground - s * 4.2
  g.fillStyle = '#4f9a4a'
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI + (i / 6) * Math.PI + (i % 2 ? 0.15 : -0.1) + Math.sin(t * 1.4 + x * 0.01 + i) * 0.05, len = s * (1.6 + (i % 3) * 0.25)
    g.beginPath()
    g.moveTo(tx, ty)
    g.quadraticCurveTo(tx + Math.cos(a) * len * 0.6, ty + Math.sin(a) * len * 0.6 - s * 0.5, tx + Math.cos(a) * len, ty + Math.sin(a) * len * 0.5 + s * 0.6)
    g.quadraticCurveTo(tx + Math.cos(a) * len * 0.55, ty + Math.sin(a) * len * 0.35 - s * 0.05, tx, ty)
    g.fill()
  }
}

function tree(g: G, x: number, ground: number, s: number, leaf = '#5fa04e'): void {
  g.fillStyle = '#8a6a44'
  g.fillRect(x - s * 0.12, ground - s * 1.6, s * 0.24, s * 1.6)
  g.fillStyle = leaf
  g.beginPath()
  for (const [dx, dy, r] of [[0, -2.4, 0.95], [-0.7, -1.9, 0.7], [0.7, -1.9, 0.7], [0, -3.1, 0.65]] as const) { g.moveTo(x + (dx + r) * s, ground + dy * s); g.arc(x + dx * s, ground + dy * s, r * s, 0, Math.PI * 2) }
  g.fill()
}

/** A village or town house front: plaster wall, a band of trim, light-blue windows. */
function house(g: G, x: number, ground: number, s: number, wide: number, tall: number, seed: number): void {
  const walls = ['#f1dfc0', '#efe6d2', '#f4d6bf', '#e8dcc4', '#f2e8d6']
  const wall = walls[Math.floor(rnd(seed, 1) * walls.length)]
  const w = wide * s, h = tall * s, left = x - w / 2, top = ground - h
  g.fillStyle = wall; g.fillRect(left, top, w, h)
  g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(left, top, w, s * 0.18)
  g.fillStyle = '#d9c9aa'; g.fillRect(left - s * 0.08, top - s * 0.12, w + s * 0.16, s * 0.16)
  const panes = Math.max(1, Math.round(wide / 1.6))
  for (let i = 0; i < panes; i++) {
    const wx = left + (i + 0.5) * (w / panes) - s * 0.55, wy = top + h * 0.28
    g.fillStyle = '#d6cbb6'; g.fillRect(wx - s * 0.08, wy - s * 0.08, s * 1.26, s * 0.86)
    g.fillStyle = '#9fd1e6'; g.fillRect(wx, wy, s * 1.1, s * 0.7)
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(wx + s * 0.1, wy + s * 0.08, s * 0.25, s * 0.54)
  }
}

/** Fills the band of the picture between two heights (top first), edge to edge. */
function band(g: G, v: FlatView, from: number, to: number, color: string): void {
  const top = from >= 50 ? 0 : Y(v, from), bottom = to <= -50 ? v.h : Y(v, to)
  if (bottom <= 0 || top >= v.h) return
  g.fillStyle = color
  g.fillRect(0, Math.max(0, top), v.w, Math.min(v.h, bottom) - Math.max(0, top) + 1)
}

/** Repeating things along the picture (houses, stalls, panels): calls `each` for every index whose slot is in frame. */
function along(v: FlatView, span: number, each: (i: number, x: number) => void): void {
  const half = v.w / 2 / S(v) + span
  for (let i = Math.floor((v.camX - half) / span); i <= Math.ceil((v.camX + half) / span); i++) each(i, X(v, i * span))
}

function daySky(g: G, v: FlatView, horizon: number): void {
  if (v.light === 'night') sky(g, v, '#16213f', '#33456e', horizon)
  else if (v.light === 'golden') sky(g, v, '#f3b86e', '#fbe0a8', horizon)
  else sky(g, v, '#a9d8ee', '#e3f2ef', horizon)
  if (v.light === 'golden') {
    g.fillStyle = 'rgba(255,248,214,0.95)'
    g.beginPath(); g.arc(layerX(v, 2.6, 0.15), Y(v, 2.6), S(v) * 0.55, 0, Math.PI * 2); g.fill()
  }
  if (v.light === 'night') {
    g.fillStyle = 'rgba(255,255,255,0.8)'
    for (let i = 0; i < 40; i++) g.fillRect(rnd(v.seed, i + 60) * v.w, rnd(v.seed, i + 90) * horizon * 0.8, 2, 2)
    g.fillStyle = '#f4efd6'; g.beginPath(); g.arc(layerX(v, 2.4, 0.1), Y(v, 5.2), S(v) * 0.32, 0, Math.PI * 2); g.fill()
  }
}

function sawah(g: G, v: FlatView): void {
  const golden = v.light === 'golden', night = v.light === 'night'
  const horizon = Y(v, HORIZON), s = S(v)
  daySky(g, v, horizon)
  if (!night) clouds(g, v)
  mountains(g, v, night ? '#2c3c58' : golden ? '#d9a77a' : '#a7bfbb', 0.35, 2.6, v.seed + 1)
  mountains(g, v, night ? '#24334d' : golden ? '#c89567' : '#86a69c', 0.55, 1.6, v.seed + 7)
  const field = golden ? '#c8b44a' : night ? '#2f5434' : '#78b54a', line = golden ? '#a4932f' : night ? '#244029' : '#5f9a3a'
  const tuft = golden ? '#e3cf62' : night ? '#3d6b40' : '#9ad15f'
  // Rows get wider toward the viewer, so a flat picture still reads as a field going back.
  const edge = 0.18
  band(g, v, HORIZON, edge, field)
  let y = HORIZON
  for (let row = 0; y > edge + 0.04; row++) {
    const step = 0.07 + row * 0.022
    y -= step
    const sy = Y(v, y)
    g.fillStyle = line; g.fillRect(0, sy, v.w, Math.max(1, s * 0.03))
    tufts(g, sy, s * (0.22 + row * 0.04), s * (0.06 + row * 0.018), tuft, -v.camX * s + row * s * 0.13, v.w)
  }
  band(g, v, edge, -60, golden ? '#d8b072' : night ? '#4a3d33' : '#d9b77c')
  tufts(g, Y(v, edge), s * 0.26, s * 0.16, field, -v.camX * s, v.w)
}

function lane(g: G, v: FlatView, city: boolean): void {
  const night = v.light === 'night', s = S(v)
  const foot = WALL_FOOT, horizon = Y(v, foot)
  daySky(g, v, horizon)
  if (!night) clouds(g, v)
  if (city) {
    for (const [k, color, hgt] of [[0.35, '#9fb4c8', 8], [0.6, '#7f97ae', 5.5]] as const) {
      for (let i = -9; i <= 9; i++) {
        const x = layerX(v, i * 2.4, k), bw = s * (1.4 + rnd(v.seed + k * 10, i) * 1), bh = s * hgt * (0.6 + rnd(v.seed + k * 20, i) * 0.6)
        g.fillStyle = color; g.fillRect(x - bw / 2, horizon - bh, bw, bh)
        g.fillStyle = 'rgba(255,255,255,0.35)'
        for (let r = 0; r < bh / (s * 0.6) - 1; r++) for (let c = 0; c < 3; c++) g.fillRect(x - bw / 2 + bw * (0.15 + c * 0.28), horizon - bh + s * 0.35 + r * s * 0.6, bw * 0.14, s * 0.26)
      }
    }
  } else mountains(g, v, night ? '#2c3c58' : '#b8c8c3', 0.35, 1.8, v.seed + 3)
  // A row of house fronts along the back of the road, a palm between some of them.
  along(v, 4, (i, x) => {
    house(g, x, horizon, s, 3.3 + rnd(v.seed, i + 300) * 0.5, city ? 3.4 : 2.5 + rnd(v.seed, i + 400) * 0.5, v.seed * 13 + i)
    if (!city && rnd(v.seed, i + 500) > 0.45) palm(g, x + s * 2, horizon + s * 0.05, s * 0.85, v.t)
  })
  band(g, v, foot, foot - 0.22, city ? '#cfcac0' : '#ddd4c2')
  band(g, v, foot - 0.22, foot - 0.27, '#b9b1a1')
  band(g, v, foot - 0.27, -60, night ? '#2f2f3a' : '#4d4d58')
  // Dashes along the road in front of the people, the reference's lane marking.
  const y = Y(v, -0.42), gap = s * 1.3, start = ((-v.camX * s) % gap + gap) % gap - gap
  g.fillStyle = '#f2c230'
  for (let x = start; x < v.w + gap; x += gap) g.fillRect(x, y, s * 0.75, Math.max(2, s * 0.05))
}

function market(g: G, v: FlatView): void {
  const s = S(v), horizon = Y(v, WALL_FOOT)
  daySky(g, v, horizon)
  if (v.light !== 'night') clouds(g, v)
  const colors = ['#e2453c', '#3f7fd0', '#3fae5a', '#f2a53a']
  along(v, 3.2, (i, x) => {
    const w = s * 2.7, c = colors[((i % 4) + 4) % 4]
    g.fillStyle = '#c9a77a'; g.fillRect(x - w / 2, horizon - s * 0.95, w, s * 0.95)
    g.fillStyle = '#8a6a44'; g.fillRect(x - w / 2, horizon - s * 2.2, s * 0.1, s * 2.2); g.fillRect(x + w / 2 - s * 0.1, horizon - s * 2.2, s * 0.1, s * 2.2)
    for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? '#ffffff' : c; g.fillRect(x - w / 2 - s * 0.1 + k * (w + s * 0.2) / 6, horizon - s * 2.6, (w + s * 0.2) / 6 + 1, s * 0.5) }
    for (let k = 0; k < 5; k++) { g.fillStyle = ['#f2c230', '#e2453c', '#7fc37a', '#f29bb0', '#f2a53a'][k]; g.beginPath(); g.arc(x - w / 2 + s * 0.4 + k * s * 0.48, horizon - s * 1.05, s * 0.17, 0, Math.PI * 2); g.fill() }
  })
  band(g, v, WALL_FOOT, -60, '#cdb48a')
}

function seaside(g: G, v: FlatView, deep: boolean): void {
  const horizon = Y(v, HORIZON + 0.5)
  daySky(g, v, horizon)
  if (v.light !== 'night') clouds(g, v)
  const shore = deep ? -60 : 0.45
  band(g, v, HORIZON + 0.5, shore, v.light === 'night' ? '#1d3558' : '#3f9fd0')
  g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = Math.max(1.5, S(v) * 0.03)
  for (let i = 0; i < 6; i++) {
    const y = Y(v, HORIZON + 0.4 - i * 0.12), off = Math.sin(v.t * 1.2 + i) * S(v) * 0.2
    g.beginPath(); g.moveTo(off + (i % 2) * S(v) * 0.4, y); g.lineTo(v.w * 0.3 + off, y); g.moveTo(v.w * 0.55 + off, y); g.lineTo(v.w * 0.8 + off, y); g.stroke()
  }
  if (!deep) band(g, v, shore, -60, '#ecd7a4')
}

function nature(g: G, v: FlatView, kind: 'forest' | 'desert' | 'snow' | 'space' | 'underwater'): void {
  const horizon = Y(v, HORIZON), s = S(v)
  if (kind === 'space') {
    g.fillStyle = '#0d1024'; g.fillRect(0, 0, v.w, v.h)
    g.fillStyle = '#ffffff'
    for (let i = 0; i < 90; i++) g.fillRect(rnd(v.seed, i) * v.w, rnd(v.seed, i + 200) * v.h, 2, 2)
    g.fillStyle = '#5f8fd8'; g.beginPath(); g.arc(layerX(v, 2, 0.2), Y(v, 4), s * 1.1, 0, Math.PI * 2); g.fill()
    band(g, v, 0.5, -60, '#9a98a8')
    return
  }
  if (kind === 'underwater') {
    const gradient = g.createLinearGradient(0, 0, 0, v.h); gradient.addColorStop(0, '#5fc0e8'); gradient.addColorStop(1, '#1f5f9a')
    g.fillStyle = gradient; g.fillRect(0, 0, v.w, v.h)
    band(g, v, 0.3, -60, '#e3cf9a')
    return
  }
  daySky(g, v, horizon)
  if (v.light !== 'night') clouds(g, v)
  if (kind === 'desert') {
    mountains(g, v, '#e3b77a', 0.45, 1.2, v.seed + 5)
    band(g, v, HORIZON, -60, '#f0cf8f')
  } else if (kind === 'snow') {
    mountains(g, v, '#dfe8f2', 0.4, 2.4, v.seed + 5)
    band(g, v, HORIZON, -60, '#f6f9fc')
  } else {
    mountains(g, v, '#86a69c', 0.4, 1.6, v.seed + 5)
    for (let i = -12; i <= 12; i++) tree(g, layerX(v, i * 1.7 + rnd(v.seed, i) * 0.8, 0.8), horizon, s * (0.55 + rnd(v.seed, i + 30) * 0.3), i % 2 ? '#5fa04e' : '#4f8f45')
    band(g, v, HORIZON, -60, '#8cc063')
  }
}

function room(g: G, v: FlatView, office: boolean): void {
  const s = S(v), floorTop = Y(v, WALL_FOOT)
  const wall = office ? ['#efe9dc', '#e3dccb'] : v.light === 'night' ? ['#1f2c45', '#18233a'] : ['#2f405f', '#243450']
  const gradient = g.createLinearGradient(0, Y(v, 4), 0, floorTop)
  gradient.addColorStop(0, wall[0]); gradient.addColorStop(1, wall[1])
  g.fillStyle = gradient; g.fillRect(0, 0, v.w, Math.max(0, floorTop))
  // Wainscot: a band of panels along the bottom metre of the wall.
  const top = Y(v, WALL_FOOT + 1)
  g.fillStyle = office ? '#d8d0bd' : 'rgba(0,0,0,0.18)'; g.fillRect(0, top, v.w, floorTop - top)
  g.strokeStyle = office ? '#c7bea9' : 'rgba(255,255,255,0.08)'; g.lineWidth = Math.max(1, s * 0.03)
  g.beginPath(); g.moveTo(0, top); g.lineTo(v.w, top); g.stroke()
  along(v, 1.5, (_, x) => g.strokeRect(x + s * 0.12, top + s * 0.14, s * 1.26, floorTop - top - s * 0.28))
  if (office) {
    for (const wx of [-2.6, 2.6]) {
      const x = X(v, wx), wy = Y(v, WALL_FOOT + 2.6)
      g.fillStyle = '#c9c2b0'; g.fillRect(x - s * 0.9, wy, s * 1.8, s * 1.3)
      g.fillStyle = v.light === 'night' ? '#2a3a60' : '#b9e0f0'; g.fillRect(x - s * 0.82, wy + s * 0.08, s * 1.64, s * 1.14)
      g.fillStyle = '#c9c2b0'; g.fillRect(x - s * 0.04, wy + s * 0.08, s * 0.08, s * 1.14)
    }
    const cx = X(v, 0), cy = Y(v, WALL_FOOT + 2.3)
    g.fillStyle = '#ffffff'; g.strokeStyle = INK; g.lineWidth = s * 0.04
    g.beginPath(); g.arc(cx, cy, s * 0.25, 0, Math.PI * 2); g.fill(); g.stroke()
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy - s * 0.17); g.moveTo(cx, cy); g.lineTo(cx + s * 0.12, cy + s * 0.04); g.stroke()
  } else {
    // A framed picture on the wall, and a window that shows the moon at night.
    const px = X(v, -1.3), py = Y(v, WALL_FOOT + 2.5)
    g.fillStyle = '#7a5232'; g.fillRect(px - s * 0.45, py, s * 0.9, s * 1)
    g.fillStyle = '#e9dcc0'; g.fillRect(px - s * 0.35, py + s * 0.1, s * 0.7, s * 0.8)
    g.fillStyle = '#9fbf9a'; g.beginPath(); g.moveTo(px - s * 0.35, py + s * 0.9); g.lineTo(px - s * 0.08, py + s * 0.45); g.lineTo(px + s * 0.15, py + s * 0.7); g.lineTo(px + s * 0.35, py + s * 0.5); g.lineTo(px + s * 0.35, py + s * 0.9); g.fill()
    const wx = X(v, 1.9), wy = Y(v, WALL_FOOT + 2.7)
    g.fillStyle = '#6f8fb0'; g.fillRect(wx - s * 0.55, wy, s * 1.1, s * 1.1)
    g.fillStyle = v.light === 'day' ? '#a9d8ee' : '#16213f'; g.fillRect(wx - s * 0.47, wy + s * 0.08, s * 0.94, s * 0.94)
    g.fillStyle = '#6f8fb0'; g.fillRect(wx - s * 0.03, wy + s * 0.08, s * 0.06, s * 0.94); g.fillRect(wx - s * 0.47, wy + s * 0.52, s * 0.94, s * 0.06)
    if (v.light !== 'day') { g.fillStyle = '#f4efd6'; g.beginPath(); g.arc(wx + s * 0.24, wy + s * 0.3, s * 0.1, 0, Math.PI * 2); g.fill() }
  }
  band(g, v, WALL_FOOT, -60, office ? '#b9b3a6' : '#7a5234')
  g.strokeStyle = office ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.18)'; g.lineWidth = Math.max(1, s * 0.025)
  for (let y = WALL_FOOT - 0.3; y > -1.5; y -= 0.38) { const sy = Y(v, y); g.beginPath(); g.moveTo(0, sy); g.lineTo(v.w, sy); g.stroke() }
  if (!office) lamp(g, v)
}

/** The hanging lamp and its cone of light on the subject, the reference's indoor signature. */
function lamp(g: G, v: FlatView): void {
  const s = S(v), lx = X(v, v.focusX), ly = Y(v, 3.1), fy = Y(v, 0)
  g.strokeStyle = '#11182a'; g.lineWidth = Math.max(1.5, s * 0.02)
  g.beginPath(); g.moveTo(lx, Math.min(0, ly)); g.lineTo(lx, ly); g.stroke()
  g.fillStyle = '#e8d9a8'; g.beginPath(); g.arc(lx, ly + s * 0.06, s * 0.08, 0, Math.PI * 2); g.fill()
  const cone = g.createLinearGradient(0, ly, 0, fy)
  cone.addColorStop(0, 'rgba(255,240,200,0.28)'); cone.addColorStop(1, 'rgba(255,240,200,0.08)')
  g.fillStyle = cone
  g.beginPath(); g.moveTo(lx - s * 0.07, ly + s * 0.1); g.lineTo(lx + s * 0.07, ly + s * 0.1); g.lineTo(lx + s * 1.1, fy); g.lineTo(lx - s * 1.1, fy); g.closePath(); g.fill()
  g.fillStyle = 'rgba(255,240,200,0.12)'; g.beginPath(); g.ellipse(lx, fy, s * 1.1, s * 0.22, 0, 0, Math.PI * 2); g.fill()
}

/** The plain stages: a dark stage with one spotlight, a chalkboard, warm paper. */
function plain(g: G, v: FlatView, backdrop: CartoonBackdrop): void {
  const ground = Y(v, 0), s = S(v)
  if (backdrop === 'spotlight') {
    g.fillStyle = '#26262c'; g.fillRect(0, 0, v.w, v.h)
    const lx = X(v, v.focusX)
    const cone = g.createLinearGradient(0, 0, 0, ground)
    cone.addColorStop(0, 'rgba(255,255,255,0.05)'); cone.addColorStop(1, 'rgba(255,255,255,0.16)')
    g.fillStyle = cone
    g.beginPath(); g.moveTo(lx - s * 0.25, -2); g.lineTo(lx + s * 0.25, -2); g.lineTo(lx + s * 1.4, ground); g.lineTo(lx - s * 1.4, ground); g.closePath(); g.fill()
    const pool = g.createRadialGradient(lx, ground, 0, lx, ground, s * 1.6)
    pool.addColorStop(0, 'rgba(255,255,255,0.26)'); pool.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = pool; g.beginPath(); g.ellipse(lx, ground, s * 1.6, s * 0.32, 0, 0, Math.PI * 2); g.fill()
    return
  }
  if (backdrop === 'board') {
    g.fillStyle = '#1f4d3a'; g.fillRect(0, 0, v.w, v.h)
    const step = Math.min(v.w, v.h) * 0.045
    g.strokeStyle = 'rgba(255,255,255,0.06)'; g.lineWidth = 1
    g.beginPath()
    for (let x = step / 2; x < v.w; x += step) { g.moveTo(x, 0); g.lineTo(x, v.h) }
    for (let y = step / 2; y < v.h; y += step) { g.moveTo(0, y); g.lineTo(v.w, y) }
    g.stroke()
    const ledge = Math.min(v.h - 4, ground + 2), thick = Math.max(6, s * 0.08)
    g.fillStyle = '#7a5234'; g.fillRect(0, ledge, v.w, thick)
    g.fillStyle = '#1a4232'; g.fillRect(0, ledge + thick, v.w, v.h)
    return
  }
  const paper = g.createRadialGradient(v.w * 0.5, v.h * 0.35, 0, v.w * 0.5, v.h * 0.45, Math.max(v.w, v.h) * 0.8)
  paper.addColorStop(0, '#efd3a6'); paper.addColorStop(1, '#d4a46e')
  g.fillStyle = paper; g.fillRect(0, 0, v.w, v.h)
}

/** Paints the place (or the plain stage) behind everything in the shot. */
export function paintFlatBackdrop(g: G, v: FlatView, setting: CartoonSetting, backdrop: CartoonBackdrop): void {
  if (backdrop !== 'scene') return plain(g, v, backdrop)
  switch (setting) {
    case 'countryside': return sawah(g, v)
    case 'village': case 'town': case 'parking': case 'railway': case 'station': return lane(g, v, false)
    case 'city': return lane(g, v, true)
    case 'market': return market(g, v)
    case 'seaside': case 'deck': return seaside(g, v, false)
    case 'ocean': return seaside(g, v, true)
    case 'forest': case 'desert': case 'snow': case 'space': case 'underwater': return nature(g, v, setting)
    case 'office': case 'lobby': case 'meeting': case 'bossroom': case 'pantry': return room(g, v, true)
    case 'room': case 'bedroom': return room(g, v, false)
  }
}

const INDOOR = new Set<CartoonSetting>(['room', 'bedroom', 'office', 'lobby', 'meeting', 'bossroom', 'pantry'])
const isOutdoor = (setting: CartoonSetting): boolean => !INDOOR.has(setting) && setting !== 'space' && setting !== 'underwater'

/** A string of bunting across the top of the frame, swaying a little. */
function bunting(g: G, v: FlatView, y: number, salt: number): void {
  const s = S(v), sway = Math.sin(v.t * 1.3 + salt) * s * 0.04
  const left = X(v, v.camX - v.w / s), right = X(v, v.camX + v.w / s)
  g.strokeStyle = '#5a4a3a'; g.lineWidth = Math.max(1, s * 0.015)
  g.beginPath(); g.moveTo(left, y); g.quadraticCurveTo((left + right) / 2, y + s * 0.35 + sway, right, y); g.stroke()
  const colors = ['#e2453c', '#ffffff', '#f2c230', '#3f7fd0', '#3fae5a']
  along(v, 0.42, (i, x) => {
    const k = (x - left) / Math.max(1, right - left), dip = 4 * k * (1 - k) * (s * 0.35 + sway)
    g.fillStyle = colors[((i % colors.length) + colors.length) % colors.length]
    g.beginPath(); g.moveTo(x - s * 0.13, y + dip); g.lineTo(x + s * 0.13, y + dip); g.lineTo(x, y + dip + s * 0.28); g.closePath(); g.fill()
  })
}

function lanterns(g: G, v: FlatView, y: number): void {
  const s = S(v), night = v.light !== 'day'
  along(v, 1.4, (i, x) => {
    const swing = Math.sin(v.t * 1.6 + i) * s * 0.04, cx = x + swing, top = y + s * 0.3
    g.strokeStyle = '#5a4a3a'; g.lineWidth = Math.max(1, s * 0.012)
    g.beginPath(); g.moveTo(x, y); g.lineTo(cx, top); g.stroke()
    if (night) { const glow = g.createRadialGradient(cx, top + s * 0.2, 0, cx, top + s * 0.2, s * 0.6); glow.addColorStop(0, 'rgba(255,190,90,0.45)'); glow.addColorStop(1, 'rgba(255,190,90,0)'); g.fillStyle = glow; g.fillRect(cx - s * 0.6, top - s * 0.4, s * 1.2, s * 1.2) }
    g.fillStyle = i % 2 ? '#e2453c' : '#f2a53a'
    g.beginPath(); g.ellipse(cx, top + s * 0.2, s * 0.16, s * 0.21, 0, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#7a3b2b'; g.fillRect(cx - s * 0.08, top - s * 0.02, s * 0.16, s * 0.05); g.fillRect(cx - s * 0.08, top + s * 0.38, s * 0.16, s * 0.05)
  })
}

function banana(g: G, x: number, ground: number, s: number, sway: number): void {
  g.fillStyle = '#9a7a4a'; g.fillRect(x - s * 0.08, ground - s * 1.6, s * 0.16, s * 1.6)
  g.fillStyle = '#6fae4a'
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i - 2) * 0.55 + sway, len = s * 1.1
    g.save(); g.translate(x, ground - s * 1.6); g.rotate(a + Math.PI / 2)
    g.beginPath(); g.ellipse(0, -len / 2, s * 0.2, len / 2, 0, 0, Math.PI * 2); g.fill(); g.restore()
  }
}

function pole(g: G, v: FlatView, x: number, ground: number, s: number): void {
  g.fillStyle = '#7a6a5a'; g.fillRect(x - s * 0.06, ground - s * 4, s * 0.12, s * 4)
  g.fillRect(x - s * 0.4, ground - s * 3.8, s * 0.8, s * 0.07)
  void v
}

/**
 * Decoration a set asks for (`dressing`), painted on the flat picture: bunting and lanterns hang from the top, palms,
 * banana trees and poles stand along the back, parked bikes, benches, pots, stalls and carts line the back of the
 * ground. Chat edits like "tambah bendera dan lampion" land here as well as in the 3D world.
 */
export function paintFlatDressing(g: G, v: FlatView, setting: CartoonSetting, dressing: readonly string[], backdrop: CartoonBackdrop): void {
  if (backdrop !== 'scene' || !dressing.length) return
  const s = S(v), outdoor = isOutdoor(setting)
  const back = Y(v, outdoor && setting === 'countryside' ? HORIZON : WALL_FOOT)
  const has = (d: string): boolean => dressing.includes(d)
  if (outdoor && has('poles')) {
    along(v, 6, (_, x) => pole(g, v, x + s * 1.5, back, s))
    g.strokeStyle = 'rgba(40,40,50,0.6)'; g.lineWidth = Math.max(1, s * 0.012)
    for (const k of [3.75, 3.6]) { const y = back - s * k; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(v.w / 2, y + s * 0.3, v.w, y); g.stroke() }
  }
  if (outdoor && has('palms')) along(v, 3.6, (i, x) => palm(g, x + s * 0.9, back + s * 0.02, s * (0.75 + rnd(v.seed, i + 700) * 0.2), v.t))
  if (outdoor && has('banana')) along(v, 2.8, (i, x) => banana(g, x + s * 1.3, back + s * 0.02, s * 0.9, Math.sin(v.t * 1.1 + i) * 0.06))
  const lineY = Y(v, outdoor ? WALL_FOOT - 0.12 : WALL_FOOT - 0.05)
  const row = (kind: string, span: number, offset: number, scale: number): void => along(v, span, (i, x) => paintFlatProp(g, { id: `d${kind}${i}`, kind, x: 0, y: 0, z: 0, yaw: 0, scale, color: '', text: '', parts: [], pattern: 'none' } as CartoonProp, x + s * offset, lineY, s * scale))
  if (has('stalls')) row('stall', 4.2, 1.2, 0.75)
  if (has('carts')) row('foodcart', 5.5, 2.4, 0.7)
  if (has('motorbikes')) row('motorbike', 1.6, 0.4, 0.62)
  if (has('bicycles')) row('bicycle', 1.9, 0.9, 0.62)
  if (has('benches')) row('bench', 4.4, 2, 0.7)
  if (has('pots')) row('plant', 1.8, 0.6, 0.8)
  if (has('flags')) bunting(g, v, Y(v, outdoor ? 3.4 : WALL_FOOT + 2.95), 1)
  if (has('lanterns')) lanterns(g, v, Y(v, outdoor ? 3.2 : WALL_FOOT + 2.95))
}

/**
 * Small life in every painted place (the "a stage is alive" rule of flat explainer cartoons): birds crossing the sky,
 * dust drifting in a lamp or spotlight beam, chalk dust on a board.
 */
export function paintFlatLife(g: G, v: FlatView, setting: CartoonSetting, backdrop: CartoonBackdrop, weather: string): void {
  const s = S(v)
  if (backdrop === 'scene' && isOutdoor(setting) && v.light !== 'night' && weather !== 'rain' && weather !== 'storm') {
    g.strokeStyle = 'rgba(40,40,50,0.7)'; g.lineWidth = Math.max(1, s * 0.02); g.lineCap = 'round'
    for (let i = 0; i < 3; i++) {
      const span = 14, x = ((v.t * (0.9 + i * 0.25) + rnd(v.seed, i + 800) * span) % span) - span / 2
      const bx = layerX(v, x + v.camX * 0.6, 0.6), by = Y(v, 4.2 + i * 0.5 + Math.sin(v.t * 2 + i) * 0.08), flap = Math.sin(v.t * 9 + i * 2) * s * 0.06
      g.beginPath(); g.moveTo(bx - s * 0.16, by - flap); g.quadraticCurveTo(bx - s * 0.06, by - s * 0.05, bx, by); g.quadraticCurveTo(bx + s * 0.06, by - s * 0.05, bx + s * 0.16, by - flap); g.stroke()
    }
  }
  const beam = backdrop === 'spotlight' || (backdrop === 'scene' && (setting === 'room' || setting === 'bedroom'))
  if (beam || backdrop === 'board') {
    const cx = X(v, v.focusX)
    g.fillStyle = backdrop === 'board' ? 'rgba(255,255,255,0.18)' : 'rgba(255,245,220,0.5)'
    for (let i = 0; i < 14; i++) {
      const u = (v.t * 0.06 + rnd(v.seed, i + 900)) % 1
      const x = backdrop === 'board' ? rnd(v.seed, i + 950) * v.w : cx + (rnd(v.seed, i + 950) - 0.5) * s * 1.6 * u + Math.sin(v.t + i) * s * 0.05
      const y = backdrop === 'board' ? v.h * (0.1 + 0.7 * ((u + i * 0.07) % 1)) : Y(v, 3 - u * 3)
      g.beginPath(); g.arc(x, y, Math.max(1, s * 0.012), 0, Math.PI * 2); g.fill()
    }
  }
}

/** Weather on the painted sky before the people: grey for cloud and rain, a pale veil for mist. */
export function flatWeatherBack(g: G, v: FlatView, setting: CartoonSetting, backdrop: CartoonBackdrop, weather: string): void {
  if (backdrop !== 'scene' || !isOutdoor(setting) || weather === 'clear') return
  const horizon = Y(v, HORIZON)
  if (weather === 'mist') { g.fillStyle = 'rgba(236,240,244,0.45)'; g.fillRect(0, 0, v.w, v.h); return }
  g.fillStyle = weather === 'storm' ? 'rgba(55,62,80,0.58)' : weather === 'rain' ? 'rgba(90,100,120,0.42)' : 'rgba(150,158,172,0.35)'
  g.fillRect(0, 0, v.w, Math.max(0, horizon))
  g.fillStyle = weather === 'storm' ? 'rgba(30,36,55,0.28)' : weather === 'rain' ? 'rgba(40,50,70,0.18)' : 'rgba(80,90,110,0.08)'
  g.fillRect(0, Math.max(0, horizon), v.w, v.h)
}

/** Rain streaks over everything, people included, as rain falls in front of them too. */
export function flatWeatherFront(g: G, v: FlatView, setting: CartoonSetting, backdrop: CartoonBackdrop, weather: string): void {
  if (backdrop !== 'scene' || !isOutdoor(setting) || (weather !== 'rain' && weather !== 'storm')) return
  const s = S(v)
  g.strokeStyle = 'rgba(220,230,240,0.55)'; g.lineWidth = Math.max(1, s * 0.012)
  g.beginPath()
  for (let i = 0; i < 90; i++) {
    const x = rnd(v.seed, i + 1000) * v.w, fall = ((v.t * 1.6 + rnd(v.seed, i + 1100)) % 1) * (v.h + s) - s * 0.5
    g.moveTo(x, fall); g.lineTo(x - s * 0.03, fall + s * 0.25)
  }
  g.stroke()
}

/** Night outdoors: a blue veil over the painted place, under the people, who keep their colours. */
export function nightVeil(g: G, v: FlatView, setting: CartoonSetting, backdrop: CartoonBackdrop): void {
  if (backdrop !== 'scene' || v.light === 'day' || setting === 'space' || setting === 'underwater') return
  // Golden hour warms the whole place, not only the sky, so a close shot with no sky in frame still reads as late
  // afternoon; indoors it comes through more softly, as light through a window.
  if (v.light === 'golden') {
    g.fillStyle = isOutdoor(setting) ? 'rgba(255,160,70,0.16)' : 'rgba(255,170,90,0.09)'
    g.fillRect(0, 0, v.w, v.h)
    return
  }
  if (!isOutdoor(setting)) return
  g.fillStyle = 'rgba(16,24,58,0.28)'
  g.fillRect(0, 0, v.w, v.h)
}

/** Kinds paintFlatProp has a drawing for; every other prop is painted from its parts by paintFlatParts. */
const PAINTED = new Set<string>([...CARTOON_FLAT_PROPS, 'bossdesk', 'hedge', 'barrel', 'pine'])
export const isFlatPainted = (kind: string): boolean => PAINTED.has(kind)

/** A part of a prop as the 3D engine builds it: centre, size and a lean around the axis that points at the viewer. */
export interface FlatPart { shape: string; x: number; y: number; z: number; w: number; h: number; d: number; color: string; tilt: number }

/**
 * A prop built from parts (a custom prop from the planner, a built-in kit with no flat drawing), painted as its front
 * view: a box becomes a rectangle, a cylinder a rounded bar, a cone a triangle, a sphere an oval, far parts first.
 * `yaw` (degrees) turns the prop around the vertical axis before it is flattened. Without this the flat look silently
 * left out every custom prop, which were exactly the objects a narration was about.
 */
export function paintFlatParts(g: G, parts: readonly FlatPart[], yaw: number, x: number, y: number, s: number): void {
  const a = (yaw * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a)
  const ink = Math.max(1.5, s * 0.03)
  g.strokeStyle = INK
  g.lineJoin = g.lineCap = 'round'
  const placed = parts.filter((p) => p.shape !== 'vesselHull')
    .map((p, i) => ({ p, i, across: p.x * c + p.z * sn, depth: -p.x * sn + p.z * c, wide: Math.abs(p.w * c) + Math.abs(p.d * sn) }))
    .sort((m, n) => m.depth - n.depth || m.i - n.i)
  for (const { p, across, wide } of placed) {
    const w = wide * s, h = p.h * s
    if (w < 1 && h < 1) continue
    g.save()
    g.translate(x + across * s, y - p.y * s)
    // The lean is in the picture plane seen from the front, mirrored from behind, and hardly shows side-on.
    g.rotate(((-p.tilt * Math.PI) / 180) * c)
    g.fillStyle = p.color || '#b9a58c'
    // A string or a thin rod keeps a hairline of ink, or the outline would swallow its colour.
    g.lineWidth = Math.min(ink, Math.max(1, Math.min(w, h) * 0.3))
    g.beginPath()
    if (p.shape === 'sphere' || p.shape === 'ring') g.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2)
    else if (p.shape === 'cone') { g.moveTo(-w / 2, h / 2); g.lineTo(0, -h / 2); g.lineTo(w / 2, h / 2); g.closePath() }
    else g.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * (p.shape === 'cylinder' ? 0.3 : 0.06))
    g.fill()
    g.stroke()
    g.restore()
  }
}

/**
 * A flat prop standing on the ground at screen (x, y), `s` pixels per metre, at scene time `t` (for the few that move).
 * Shapes follow the reference's vector style: flat fills, thin dark outline, a lighter face. Call it only for kinds
 * isFlatPainted knows; the rest go through paintFlatParts.
 */
export function paintFlatProp(g: G, prop: CartoonProp, x: number, y: number, s: number, t = 0): void {
  const fill = prop.color || ''
  g.lineWidth = Math.max(1.5, s * 0.035)
  g.strokeStyle = INK
  g.lineJoin = g.lineCap = 'round'
  const box = (bx: number, by: number, bw: number, bh: number, c: string, r = 0): void => { g.fillStyle = c; g.beginPath(); g.roundRect(x + bx * s, y - (by + bh) * s, bw * s, bh * s, r * s); g.fill(); g.stroke() }
  const circle = (cx: number, cy: number, r: number, c: string): void => { g.fillStyle = c; g.beginPath(); g.arc(x + cx * s, y - cy * s, r * s, 0, Math.PI * 2); g.fill(); g.stroke() }
  switch (prop.kind) {
    case 'motorbike': {
      circle(-0.62, 0.3, 0.3, '#3a3440'); circle(-0.62, 0.3, 0.13, '#c9ccd4'); circle(0.62, 0.3, 0.3, '#3a3440'); circle(0.62, 0.3, 0.13, '#c9ccd4')
      g.fillStyle = fill || '#e2453c'; g.beginPath()
      g.moveTo(x - 0.8 * s, y - 0.55 * s); g.lineTo(x - 0.2 * s, y - 0.95 * s); g.lineTo(x + 0.45 * s, y - 1 * s); g.lineTo(x + 0.75 * s, y - 0.6 * s); g.lineTo(x + 0.2 * s, y - 0.4 * s); g.closePath(); g.fill(); g.stroke()
      box(-0.85, 0.9, 0.6, 0.14, '#2a2230', 0.07)
      g.beginPath(); g.moveTo(x + 0.45 * s, y - s); g.lineTo(x + 0.62 * s, y - 0.3 * s); g.stroke()
      return
    }
    case 'bicycle': {
      g.fillStyle = 'transparent'
      g.beginPath(); g.arc(x - 0.5 * s, y - 0.32 * s, 0.32 * s, 0, Math.PI * 2); g.moveTo(x + 0.82 * s, y - 0.32 * s); g.arc(x + 0.5 * s, y - 0.32 * s, 0.32 * s, 0, Math.PI * 2); g.stroke()
      g.strokeStyle = fill || '#3f7fd0'; g.lineWidth = s * 0.05
      g.beginPath(); g.moveTo(x - 0.5 * s, y - 0.32 * s); g.lineTo(x - 0.1 * s, y - 0.75 * s); g.lineTo(x + 0.4 * s, y - 0.75 * s); g.lineTo(x + 0.5 * s, y - 0.32 * s); g.moveTo(x - 0.1 * s, y - 0.75 * s); g.lineTo(x, y - 0.32 * s); g.lineTo(x + 0.4 * s, y - 0.75 * s); g.stroke()
      return
    }
    case 'car': {
      g.fillStyle = fill || '#4a78c9'; g.beginPath()
      g.moveTo(x - 2 * s, y - 0.35 * s); g.lineTo(x - 1.9 * s, y - 0.8 * s); g.lineTo(x - 1 * s, y - 0.9 * s); g.lineTo(x - 0.5 * s, y - 1.4 * s); g.lineTo(x + 0.9 * s, y - 1.4 * s); g.lineTo(x + 1.4 * s, y - 0.9 * s); g.lineTo(x + 2 * s, y - 0.8 * s); g.lineTo(x + 2 * s, y - 0.35 * s); g.closePath(); g.fill(); g.stroke()
      box(-0.35, 0.95, 0.55, 0.38, '#bfe3f2', 0.05); box(0.3, 0.95, 0.55, 0.38, '#bfe3f2', 0.05)
      circle(-1.2, 0.35, 0.35, '#3a3440'); circle(1.2, 0.35, 0.35, '#3a3440')
      return
    }
    case 'table': case 'desk': case 'bossdesk': {
      box(-0.9, 0.72, 1.8, 0.1, fill || '#a8774f', 0.02)
      box(-0.82, 0, 0.1, 0.72, '#7a5234'); box(0.72, 0, 0.1, 0.72, '#7a5234')
      if (prop.kind !== 'table') box(-0.7, 0.82, 0.55, 0.36, '#2a2230', 0.03)
      return
    }
    case 'chair': case 'officechair':
      box(-0.25, 0.45, 0.5, 0.08, fill || '#6b4a2f'); box(0.17, 0.45, 0.08, 0.5, fill || '#6b4a2f'); box(-0.22, 0, 0.06, 0.45, '#4a3426'); box(0.16, 0, 0.06, 0.45, '#4a3426')
      return
    case 'bench':
      box(-1, 0.42, 2, 0.1, fill || '#a8774f'); box(-0.9, 0, 0.08, 0.42, '#7a5234'); box(0.82, 0, 0.08, 0.42, '#7a5234')
      return
    case 'bird': {
      // Flying beside the people with its beak toward +x (yaw 180 turns it round), wings beating.
      const flap = Math.sin(t * 11), by = y - (CARTOON_BIRD_Y + Math.sin(t * 2.1) * 0.05) * s
      g.save()
      g.translate(x, by)
      g.scale(Math.cos((prop.yaw * Math.PI) / 180) < 0 ? -1 : 1, 1)
      const body = fill || '#5b4a3f'
      g.fillStyle = body
      g.beginPath(); g.moveTo(-0.2 * s, -0.02 * s); g.lineTo(-0.48 * s, -0.1 * s); g.lineTo(-0.46 * s, 0.06 * s); g.closePath(); g.fill(); g.stroke()
      g.beginPath(); g.ellipse(0, 0, 0.26 * s, 0.17 * s, 0, 0, Math.PI * 2); g.fill(); g.stroke()
      g.beginPath(); g.arc(0.27 * s, -0.13 * s, 0.125 * s, 0, Math.PI * 2); g.fill(); g.stroke()
      g.fillStyle = '#e8a33d'
      g.beginPath(); g.moveTo(0.38 * s, -0.17 * s); g.lineTo(0.53 * s, -0.12 * s); g.lineTo(0.38 * s, -0.07 * s); g.closePath(); g.fill(); g.stroke()
      g.fillStyle = '#17130f'
      g.beginPath(); g.arc(0.3 * s, -0.16 * s, 0.022 * s, 0, Math.PI * 2); g.fill()
      g.fillStyle = '#3f332b'
      g.beginPath(); g.moveTo(-0.14 * s, -0.04 * s); g.lineTo(-0.2 * s, (-0.1 - 0.3 * flap) * s); g.lineTo(0.12 * s, -0.05 * s); g.closePath(); g.fill(); g.stroke()
      g.restore()
      return
    }
    case 'tree': case 'pine': tree(g, x, y, s * prop.scale, prop.kind === 'pine' ? '#3f7d4a' : undefined); return
    case 'palm': palm(g, x, y, s * 0.9); return
    case 'bush': case 'hedge': {
      g.fillStyle = fill || '#5fa04e'; g.beginPath()
      for (const [dx, dy, r] of [[-0.35, 0.3, 0.35], [0.1, 0.45, 0.45], [0.45, 0.3, 0.32]] as const) { g.moveTo(x + (dx + r) * s, y - dy * s); g.arc(x + dx * s, y - dy * s, r * s, 0, Math.PI * 2) }
      g.fill(); return
    }
    case 'plant':
      box(-0.18, 0, 0.36, 0.35, '#c8553d', 0.04)
      g.fillStyle = '#4f9a4a'; for (let i = -2; i <= 2; i++) { g.beginPath(); g.ellipse(x + i * 0.1 * s, y - 0.65 * s, 0.08 * s, 0.3 * s, i * 0.35, 0, Math.PI * 2); g.fill() }
      return
    case 'sign': case 'banner': {
      const words = prop.text || ''
      g.font = `800 ${Math.round(s * 0.22)}px "Poppins", sans-serif`
      const w = Math.max(1.2 * s, g.measureText(words).width + s * 0.4) / s
      if (prop.kind === 'sign') { box(-0.05, 0, 0.1, 1.1, '#8a6a44') }
      box(-w / 2, prop.kind === 'sign' ? 1.05 : 1.6, w, 0.5, fill || '#fffdf6', 0.05)
      g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'
      g.fillText(words.toUpperCase(), x, y - (prop.kind === 'sign' ? 1.3 : 1.85) * s)
      return
    }
    case 'stall': case 'foodcart': {
      box(-1, 0.25, 2, 0.75, fill || '#c9a77a', 0.03)
      if (prop.kind === 'foodcart') { circle(-0.6, 0.18, 0.18, '#3a3440'); circle(0.6, 0.18, 0.18, '#3a3440') }
      for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? '#ffffff' : '#e2453c'; g.fillRect(x + (-1.1 + k * 0.37) * s, y - 1.9 * s, 0.37 * s + 1, 0.35 * s) }
      box(-1, 1, 0.06, 0.9, '#8a6a44'); box(0.94, 1, 0.06, 0.9, '#8a6a44')
      return
    }
    case 'crate': box(-0.4, 0, 0.8, 0.7, fill || '#c9a26a', 0.02); return
    case 'barrel': box(-0.3, 0, 0.6, 0.85, fill || '#9a6a3a', 0.12); return
    case 'lamp': box(-0.04, 0, 0.08, 3, '#4a4a55'); circle(0, 3.05, 0.16, '#ffe9a8'); return
    case 'house': house(g, x, y, s, 4 * prop.scale, 2.8 * prop.scale, prop.x * 7 + prop.z); return
    case 'fence': for (let i = -3; i <= 3; i++) box(i * 0.4 - 0.06, 0, 0.12, 0.8, fill || '#d9c3a0'); box(-1.3, 0.5, 2.6, 0.08, fill || '#d9c3a0'); return
    case 'rock': g.fillStyle = fill || '#9a98a8'; g.beginPath(); g.ellipse(x, y - 0.25 * s, 0.6 * s, 0.32 * s, 0, Math.PI, 0); g.fill(); g.stroke(); return
    case 'bed': box(-1, 0.3, 2, 0.25, fill || '#f4f1ea', 0.04); box(-1.05, 0, 0.12, 0.85, '#7a5234'); box(-0.85, 0.55, 0.5, 0.14, '#ffffff', 0.06); return
    case 'sofa': box(-1, 0.3, 2, 0.3, fill || '#b5653f', 0.08); box(-1, 0.6, 2, 0.35, fill || '#a85a36', 0.08); return
    case 'bookshelf': {
      box(-0.6, 0, 1.2, 2, fill || '#7a5234', 0.02)
      for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) { g.fillStyle = ['#e2453c', '#3f7fd0', '#f2c230', '#3fae5a'][(r + k) % 4]; g.fillRect(x + (-0.5 + k * 0.17) * s, y - (0.45 + r * 0.45) * s, 0.12 * s, 0.35 * s) }
      return
    }
    case 'screen': box(-0.8, 1, 1.6, 0.95, '#2a2230', 0.04); box(-0.72, 1.08, 1.44, 0.79, fill || '#8fd3f0', 0.02); box(-0.05, 0, 0.1, 1, '#4a4a55'); return
    case 'dispenser': box(-0.2, 0, 0.4, 1, '#e8e8ee', 0.04); box(-0.17, 1, 0.34, 0.45, '#8fd3f0', 0.12); return
    default:
      return
  }
}
