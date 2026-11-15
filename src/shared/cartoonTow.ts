import { propChangeAt, type CartoonPlan, type CartoonProp, type CartoonShot, type CartoonTow } from './cartoon'
import { isDetailedVessel } from './cartoonVessels'

type Point = [number, number, number]

export function vesselPointAt(prop: CartoonProp, shot: CartoonShot, t: number, point: Point): Point {
  const [x, y, z] = point, a = prop.yaw * Math.PI / 180, c = propChangeAt(shot, prop.id, t), tilt = -c.tilt * Math.PI / 180
  const lx = (Math.cos(a) * x + Math.sin(a) * z) * prop.scale * c.scale
  const ly = y * prop.scale * c.scale * c.height, lz = (-Math.sin(a) * x + Math.cos(a) * z) * prop.scale * c.scale
  return [prop.x + c.x + Math.cos(tilt) * lx - Math.sin(tilt) * ly,
    prop.y + c.lift + Math.sin(tilt) * lx + Math.cos(tilt) * ly, prop.z + c.z + lz]
}

export function vesselAttachment(prop: CartoonProp, shot: CartoonShot, t: number, anchor: Exclude<CartoonTow['fromAnchor'], 'auto'>): Point {
  const cargo = prop.kind === 'cargoship'
  const fittings: Record<typeof anchor, Point> = cargo
    ? { bow: [0, 2.85, 15.2], stern: [0, 2.65, -15.7], port: [-2.8, 2.85, 11.3], starboard: [2.8, 2.85, 11.3] }
    : { bow: [0, 1.65, 4.3], stern: [0, 1.65, -4], port: [-1.65, 1.65, -3.7], starboard: [1.65, 1.65, -3.7] }
  return vesselPointAt(prop, shot, t, fittings[anchor])
}

/** Endpoints share the vessel's full transform, so a line follows its fitting during travel, lift, scale and lean. */
export function cartoonTowAt(plan: CartoonPlan, shot: CartoonShot, link: CartoonTow, t: number): Point[] | null {
  if (t < link.start || t >= link.end) return null
  const set = plan.sets.find((s) => s.id === shot.set), from = set?.props.find((p) => p.id === link.from), to = set?.props.find((p) => p.id === link.to)
  if (!from || !to || from.id === to.id || !isDetailedVessel(from.kind) || !isDetailedVessel(to.kind)) return null
  const anchors = ['bow', 'stern', 'port', 'starboard'] as const
  const starts = link.fromAnchor === 'auto' ? anchors : [link.fromAnchor]
  const ends = link.toAnchor === 'auto' ? anchors : [link.toAnchor]
  let pair = [starts[0], ends[0]], closest = Infinity
  for (const a of starts) for (const b of ends) {
    const p = vesselAttachment(from, shot, link.start, a), q = vesselAttachment(to, shot, link.start, b)
    const gap = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
    if (gap < closest) { closest = gap; pair = [a, b] }
  }
  const a = vesselAttachment(from, shot, t, pair[0]), b = vesselAttachment(to, shot, t, pair[1])
  const distance = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  if (distance < .25) return null
  const sag = Math.min(link.slack, distance * .08)
  const floor = set?.setting === 'ocean' && Math.min(a[1], b[1]) >= .12 ? .12 : -Infinity
  return Array.from({ length: 25 }, (_, i): Point => {
    const u = i / 24
    return [a[0] + (b[0] - a[0]) * u, Math.max(floor, a[1] + (b[1] - a[1]) * u - 4 * sag * u * (1 - u)), a[2] + (b[2] - a[2]) * u]
  })
}
