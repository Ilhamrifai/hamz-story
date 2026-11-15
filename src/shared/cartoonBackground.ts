import { cartoonPropBox, type CartoonCrowd, type CartoonPlan, type CartoonSetting, type CartoonShot } from './cartoon'
import { CARTOON_STRIDE_METERS } from './cartoonPerformance'

export const OFFICE_ROOMS: Partial<Record<CartoonSetting, [number, number, number, number]>> = {
  office: [-7, 7, -8, 5], lobby: [-8, 8, -9, 5], meeting: [-4.5, 4.5, -5.5, 4],
  pantry: [-4.5, 4.5, -4.5, 4], parking: [-10, 10, -12, 6]
}
const hash = (seed: number): number => { const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) }
export const OFFICE_CUBICLES: readonly [number, number, number][] = [
  ...Array.from({ length: 7 }, (_, i): [number, number, number] => [-7.5 + i * 2.2, -6.4, 0]).filter(([x]) => Math.abs(x) > 1.6),
  [-6.6, -2, 90], [-6.6, 0.6, 90], [6.4, -2, -90], [6.4, 0.6, -90]
]
export const MEETING_SEATS: readonly number[] = [-3, -1.5, 0, 1.5, 3]

function freeAt(x: number, z: number, shot: CartoonShot, plan: CartoonPlan): boolean {
  const set = plan.sets.find((s) => s.id === shot.set), bounds = set ? OFFICE_ROOMS[set.setting] : undefined
  if (bounds && (x < bounds[0] || x > bounds[1] || z < bounds[2] || z > bounds[3])) return false
  if (shot.actors.some((a) => Math.hypot(a.x - x, a.z - z) < 0.8 || Math.hypot(a.toX - x, a.toZ - z) < 0.8)) return false
  const blocked = (px: number, pz: number, yaw: number, hx: number, hz: number): boolean => {
    const rad = yaw * Math.PI / 180, dx = x - px, dz = z - pz
    return Math.abs(Math.cos(rad) * dx - Math.sin(rad) * dz) < hx + 0.4 && Math.abs(Math.sin(rad) * dx + Math.cos(rad) * dz) < hz + 0.4
  }
  if (set?.setting === 'office' && OFFICE_CUBICLES.some(([px, pz, yaw]) => blocked(px, pz, yaw, 1, 0.75))) return false
  if (set?.setting === 'meeting' && blocked(0, -3.6, 0, 3.3, 0.65)) return false
  return !set?.props.some((p) => {
    const box = cartoonPropBox(p), rad = p.yaw * Math.PI / 180
    if ((p.y ?? 0) + box.y0 * p.scale >= 1.6 || (p.y ?? 0) + box.y1 * p.scale < 0.25) return false
    return blocked(p.x + (box.cx * Math.cos(rad) + box.cz * Math.sin(rad)) * p.scale,
      p.z + (-box.cx * Math.sin(rad) + box.cz * Math.cos(rad)) * p.scale, p.yaw, box.hx * p.scale, box.hz * p.scale)
  })
}

export function backgroundStandAt(crowd: CartoonCrowd, seed: number, shot: CartoonShot, plan: CartoonPlan): { x: number; z: number; visible: boolean } {
  const set = plan.sets.find((s) => s.id === shot.set)
  if (set?.setting === 'meeting' && crowd.mode === 'sit') {
    const x = MEETING_SEATS[seed % MEETING_SEATS.length], z = -4.6
    return { x, z, visible: !shot.actors.some((a) => Math.hypot(a.x - x, a.z - z) < 0.8) }
  }
  for (let attempt = 0; attempt < 24; attempt++) {
    const a = hash(seed * 37 + attempt * 2) * Math.PI * 2, d = Math.sqrt(hash(seed * 19 + attempt * 2 + 1)) * crowd.radius
    const x = crowd.x + Math.cos(a) * d, z = crowd.z + Math.sin(a) * d
    if (freeAt(x, z, shot, plan)) return { x, z, visible: true }
  }
  return { x: crowd.x, z: crowd.z, visible: false }
}

/** Deterministic room-bounded lanes: extras pause and turn instead of wrapping through walls or furniture. */
export function backgroundWalkAt(crowd: CartoonCrowd, seed: number, t: number, shot: CartoonShot, plan: CartoonPlan): {
  x: number; z: number; dx: number; dz: number; phase: number; moving: boolean; visible: boolean
} {
  const rad = shot.angle * Math.PI / 180, ax = Math.cos(rad), az = -Math.sin(rad)
  const lane = (hash(seed + 6) - 0.5) * 1.4, cx = crowd.x - az * lane, cz = crowd.z + ax * lane
  const radius = Math.min(6, crowd.radius + 2), spacing = 0.25
  const clear = (s: number): boolean => {
    const x = cx + ax * s, z = cz + az * s
    return freeAt(x, z, shot, plan)
  }
  let from = 0, to = 0, open: number | null = null
  for (let s = -radius; s <= radius + spacing; s += spacing) {
    if (s <= radius && clear(s)) { open ??= s; continue }
    if (open !== null && s - spacing - open > to - from) { from = open; to = s - spacing }
    open = null
  }
  const length = to - from
  if (length < 0.75) return { x: cx, z: cz, dx: ax, dz: az, phase: 0, moving: false, visible: false }
  const speed = 0.8 + hash(seed + 2) * 0.3, travel = length / speed, pause = 0.45, leg = travel + pause
  const clock = ((t + hash(seed + 4) * leg * 2) % (leg * 2) + leg * 2) % (leg * 2)
  const way = clock < leg ? 1 : -1, local = clock % leg, u = Math.min(1, local / travel)
  const s = way > 0 ? from + u * length : to - u * length
  return { x: cx + ax * s, z: cz + az * s, dx: ax * way, dz: az * way,
    phase: ((clock < leg ? u * length : length + u * length) / CARTOON_STRIDE_METERS) % 1, moving: local < travel, visible: true }
}
