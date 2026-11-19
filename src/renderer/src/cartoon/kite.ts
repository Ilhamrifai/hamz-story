import { CARTOON_KITE, cartoonKiteSide, propChangeAt, type CartoonPlan } from '@shared/cartoon'
import { performanceAt } from '@shared/cartoonPerformance'
import { actorAt } from './camera'
import { headTop } from './cinematic'

type G = CanvasRenderingContext2D
type Point = [number, number]
/** Places a point of the world on the frame; null when it is behind the lens. */
type Project = (x: number, y: number, z: number) => Point | null

const INK = '#2a2230'
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

/**
 * A kite and its string in screen space: a spool at `hand`, a thin string up to a paper diamond at `body` with a ribbon
 * tail that waves. `s` is pixels per metre at the kite, `up` how much of its height it has (on the ground nothing
 * sways), `side` 1 when it leans toward the right of the picture.
 */
function paintKite(g: G, color: string, hand: Point, body: Point, s: number, t: number, side: number, tilt: number, up: number, sway: number): void {
  const [hx, hy] = hand, [kx, ky] = body
  g.lineJoin = g.lineCap = 'round'
  g.strokeStyle = INK
  g.lineWidth = Math.max(1.2, s * 0.013)
  g.beginPath()
  g.moveTo(hx, hy)
  // A slack string sags; a kite high up pulls it nearly straight.
  g.quadraticCurveTo((hx + kx) / 2, (hy + ky) / 2 + (0.5 - 0.3 * up) * s, kx, ky)
  g.stroke()
  // The spool in the hand, so "letting out the string" has something to show without a prop of its own.
  g.save()
  g.translate(hx, hy)
  g.rotate(Math.atan2(ky - hy, kx - hx) + Math.PI / 2)
  g.lineWidth = Math.max(1.2, s * 0.02)
  g.fillStyle = '#9a6a3a'
  g.beginPath(); g.roundRect(-0.12 * s, -0.04 * s, 0.24 * s, 0.08 * s, 0.02 * s); g.fill(); g.stroke()
  g.fillStyle = '#f4efe2'
  g.beginPath(); g.roundRect(-0.075 * s, -0.06 * s, 0.15 * s, 0.12 * s, 0.025 * s); g.fill(); g.stroke()
  g.restore()
  g.save()
  g.translate(kx, ky)
  g.rotate(((tilt + side * (10 + sway * 90)) * Math.PI) / 180)
  const u = CARTOON_KITE.size * s
  // The ribbon tail, waving from the bottom corner.
  g.strokeStyle = '#3f7fd0'
  g.lineWidth = Math.max(2, s * 0.045)
  g.beginPath()
  g.moveTo(0, u * 0.62)
  for (let i = 1; i <= 6; i++) g.lineTo(Math.sin(t * 5 + i * 1.1) * u * 0.13 * (0.3 + up), u * (0.62 + i * 0.16))
  g.stroke()
  g.fillStyle = color || '#f08a2c'
  g.strokeStyle = INK
  g.lineWidth = Math.max(1.5, s * 0.03)
  g.beginPath()
  g.moveTo(0, -u * 0.6); g.lineTo(u * 0.44, -u * 0.08); g.lineTo(0, u * 0.62); g.lineTo(-u * 0.44, -u * 0.08); g.closePath()
  g.fill(); g.stroke()
  g.lineWidth = Math.max(1, s * 0.014)
  g.beginPath(); g.moveTo(0, -u * 0.6); g.lineTo(0, u * 0.62); g.moveTo(-u * 0.44, -u * 0.08); g.lineTo(u * 0.44, -u * 0.08); g.stroke()
  g.restore()
}

/**
 * The kites of a shot, drawn over the picture by the flat and the 3D engine alike. A kite is a drawing, not a model:
 * built from 3D parts its string started at a fixed point beside the flyer and crossed their face, and nothing swayed.
 * Here the string ends in the hand of whoever holds it (performanceAt names them and the engine stretches that arm),
 * and the prop's lift and tilt move the kite alone, so it climbs or dives while the spool stays in the hand.
 *
 * `right` is the camera's right on the ground (1, 0 on the flat stage): figures are drawings facing the lens, so a
 * stretched arm reaches along it. `shown` leaves out kites a bare stage does not show. `frame` is given by the 3D
 * engine, whose camera frames the people and knows nothing of what flies above them: a kite that would be over the top
 * edge is brought down to it, as long as the flyer is in the picture and the shot is wide enough for a whole kite.
 */
export function drawKites(g: G, plan: CartoonPlan, index: number, t: number, project: Project, right: { x: number; z: number }, shown: (id: string) => boolean = () => true, frame?: { width: number; height: number }): void {
  const shot = plan.shots[index]
  const set = plan.sets.find((s) => s.id === shot?.set)
  if (!shot || !set) return
  const { dx, dy, hand: handY } = CARTOON_KITE
  for (const prop of set.props) {
    if (prop.kind !== 'kite' || !shown(prop.id)) continue
    const c = propChangeAt(shot, prop.id, t), k = prop.scale * c.scale, side = cartoonKiteSide(prop)
    const x = prop.x + c.x, z = prop.z + c.z, y = prop.y ?? 0
    const foot = project(x, y, z), one = project(x, y + 1, z)
    if (!foot || !one) continue
    // Pixels per metre at the kite's depth; a kite a few pixels big far away is not worth a string.
    const s = Math.hypot(one[0] - foot[0], one[1] - foot[1]) * k
    if (s < 4) continue
    const lift = c.lift / Math.max(0.01, k)
    const up = clamp01((dy + lift) / dy)
    const sway = Math.sin(t * 1.7) * 0.11 * up, bob = Math.sin(t * 2.3 + 1) * 0.08 * up
    const body = project(x + side * (dx + 0.1 + sway) * k, y + Math.max(0.34, dy + 0.3 + lift + bob) * k, z)
    if (!body) continue
    let hand: Point | null = null
    for (const a of shot.actors) {
      const act = performanceAt(a, shot, plan, t)
      // performanceAt names the one person holding each kite; this kite is theirs when it flies where they hold.
      if (!act.string || Math.abs(act.string.x - (x + side * dx * prop.scale)) > 0.01) continue
      const p = actorAt(a, t), top = headTop(plan, a.id)
      const across = (to: { x: number; z: number }): number => ((to.x - p.x) * right.x + (to.z - p.z) * right.z < -0.1 ? -1 : 1)
      // Measured on the drawings, which share one head and arm size across builds: a stretched arm ends 0.6 m out and
      // 0.52 m under the top of the head, a hanging hand 0.2 m out and 1.05 m under it.
      const reach = act.mode === 'stand' ? 1 : act.mode === 'point' ? act.gesture : 0
      const out = across(act.mode === 'point' ? act.target ?? act.string : act.string) * 0.6 * reach + across(act.string) * 0.2 * (1 - reach)
      hand = project(p.x + right.x * out, Math.max(0.2, top - 0.52 - 0.53 * (1 - reach)), p.z + right.z * out)
      break
    }
    hand ??= project(x, y + handY * k, z)
    if (!hand) continue
    const u = CARTOON_KITE.size * s
    if (frame && up > 0.5 && u < frame.width * 0.45 && hand[0] > 0 && hand[0] < frame.width && hand[1] > 0 && hand[1] < frame.height) {
      body[0] = Math.max(u * 0.5, Math.min(frame.width - u * 0.5, body[0]))
      body[1] = Math.max(u * 0.62 + frame.height * 0.03, body[1])
    }
    paintKite(g, prop.color, hand, body, s, t, body[0] < hand[0] ? -1 : 1, c.tilt, up, sway)
  }
}
