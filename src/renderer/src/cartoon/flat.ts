import * as THREE from 'three'
import { CARTOON_KITE, CARTOON_PLATES, cartoonKiteSide, cartoonPropBox, lightningAt, propChangeAt, type CartoonPlan, type CartoonProp, type CartoonSet, type CartoonShot } from '@shared/cartoon'
import { CARTOON_DRAW_UNIT } from '@shared/cartoonPerformance'
import { Stage, type FlatFigure, type FlatFx } from './actors'
import { actorAt, drawLightning, flashAt, layersAt } from './camera'
import { drawCartoonCards } from './cards'
import { drawCartoonChat } from './chat'
import { drawCallouts, headTop } from './cinematic'
import { drawKites } from './kite'
import { FLAT_BACK, flatWeatherBack, flatWeatherFront, isFlatPainted, nightVeil, paintFlatBackdrop, paintFlatDressing, paintFlatLife, paintFlatParts, paintFlatProp, type FlatView } from './flatScenery'
import { paintPlate, plateAt, plateOf } from './plates'
import { partsOf } from './sets'
import { Pen } from './vendor/toon'

/** Metres from the lens to the stage: a long lens, so depth barely changes size and the picture reads as flat. */
const DISTANCE = 14
/** Tallest a hand-painted or kit prop counts when the camera makes room for it: a house or a palm must not turn a shot of two people into a landscape. */
const KEEP_TOP = 4.2
/** How far a frame may grow past its framing word to keep in what the shot is about. */
const GROW_CLOSE = 1.6
const GROW_FAR = 1.35
/** Half width and top (metres at scale 1) of the hand-painted drawings that are much smaller than the 3D prop they stand for. */
const PAINTED_SIZE: Record<string, [number, number]> = { house: [2.1, 3], tree: [1.4, 3.8], pine: [1.4, 3.8], palm: [1.7, 4.2], lamp: [0.2, 3.2], banner: [1.2, 2.1], sign: [0.9, 1.6] }
/** Where the words go on the hand-painted drawings, which are not the size of the 3D props the plate table measures. */
const PAINTED_PLATE: Record<string, { y: number; w: number; h: number } | undefined> = { house: { y: 2.3, w: 2.6, h: 0.5 }, stall: { y: 0.62, w: 1.6, h: 0.4 }, foodcart: { y: 0.62, w: 1.6, h: 0.4 }, crate: { y: 0.35, w: 0.62, h: 0.36 } }
/** Room a person takes on the stage either side of their feet, arms included. */
const BODY = 0.38
const kiteSide = cartoonKiteSide

/** Stage room something takes: left, right and top, in metres. */
interface Extent { x0: number; x1: number; y1: number }
/** Drawing scales (px per design unit) a person is cached at; the nearest one up is used and drawn down. */
const TIERS = [0.12, 0.18, 0.25, 0.35, 0.5, 0.7, 1, 1.4, 2, 2.8, 4]
const WHIP_IN = 0.16
const WHIP_OUT = 0.12

interface Pose { x: number; y: number; height: number }
interface Cached { canvas: HTMLCanvasElement; frame: number }

const ease = (u: number): number => u * u * (3 - 2 * u)

/**
 * Paints a plan as a flat 2D cartoon: the same plan, people, cards, chat and callouts as the 3D engine, but a painted
 * side-on stage seen through a long lens instead of a lit 3D world. Like the 3D engine it is a pure function of time, so
 * the Storyboard preview and the export are the same pictures.
 */
export class FlatEngine {
  readonly output: HTMLCanvasElement
  private g: CanvasRenderingContext2D
  private layer: HTMLCanvasElement
  private lg: CanvasRenderingContext2D
  private accum: HTMLCanvasElement | undefined
  private camera = new THREE.PerspectiveCamera(20, 1, 0.1, 400)
  private stage: Stage
  private cache = new Map<string, Cached>()
  private frame = 0
  private aspect: number

  constructor(private plan: CartoonPlan, private width: number, private height: number) {
    this.aspect = width / height
    this.output = Object.assign(document.createElement('canvas'), { width, height })
    this.g = this.output.getContext('2d')!
    this.layer = Object.assign(document.createElement('canvas'), { width, height })
    this.lg = this.layer.getContext('2d')!
    this.camera.aspect = this.aspect
    this.stage = new Stage(new THREE.Group(), plan, height)
  }

  /** Where the shot's camera looks and how much of the stage it shows, at time t. */
  private pose(index: number, t: number): Pose {
    const shot = this.plan.shots[index]
    const portrait = this.aspect < 1
    const named = shot.actors.filter((a) => a.role !== 'background')
    const at = (id: string, when: number): { x: number; z: number; prop?: CartoonProp } | null => {
      const actor = shot.actors.find((a) => a.id === id)
      if (actor) return actorAt(actor, when)
      const prop = this.plan.sets.find((s) => s.id === shot.set)?.props.find((p) => p.id === id)
      if (!prop) return null
      const c = propChangeAt(shot, prop.id, when)
      return { x: prop.x + c.x, z: prop.z + c.z, prop }
    }
    // A follow on the flat stage pans with its person: the stage is only ever seen from the front.
    const track = shot.move === 'track' || !!shot.follow
    const subject: { x: number; z: number; prop?: CartoonProp } = at(shot.follow?.target ?? shot.subject, track ? t : shot.start) ?? (named[0] ? actorAt(named[0], track ? t : shot.start) : { x: 0, z: 0 })
    const xs = named.map((a) => actorAt(a, shot.start).x)
    const span = xs.length ? Math.max(...xs) - Math.min(...xs) : 0
    const middle = xs.length ? (Math.max(...xs) + Math.min(...xs)) / 2 : subject.x
    // The one person the shot names. Without one, a shot is about everyone in it: a medium of "both of them" used to
    // centre on whoever was listed first and leave the other outside a narrow vertical frame.
    const lead = shot.actors.find((a) => a.id === (shot.follow?.target ?? shot.subject))
    const group = !lead && !subject.prop && named.length > 1
    const head = lead ? headTop(this.plan, lead.id) : named.length ? Math.max(...named.map((a) => headTop(this.plan, a.id))) : 1.6
    const framing = shot.framing
    let height: number, y: number, x = group && !track ? middle : subject.x
    if (framing === 'wide' || framing === 'aerial' || framing === 'top') {
      // A wide shot still shows people at about a third of the frame height; a smaller figure reads as a miniature.
      height = Math.max(portrait ? 6.2 : 5, (span + 3) / this.aspect)
      x = track ? subject.x : middle
      y = height * 0.3
    } else if (framing === 'medium' || framing === 'pov') {
      height = portrait ? 2.9 : 2.4
      y = head - height * 0.36
    } else if (framing === 'closeup' || framing === 'insert' || framing === 'macro') {
      height = portrait ? 1.55 : 1.3
      y = head - height * 0.42
    } else if (framing === 'extreme') {
      height = 0.85
      y = head - 0.36
    } else {
      // A vertical frame is narrow: with the same margin as a horizontal one, two people 1.8 m apart came out a
      // quarter of the frame high.
      height = Math.max(portrait ? 4.6 : 3.8, (span + (portrait ? 1.6 : 2.2)) / this.aspect)
      x = track || span < 0.1 ? subject.x : middle
      y = height * 0.3
    }
    if (subject.prop) { y = Math.max(y, 0.7); x = subject.x }
    // On a board or paper the cards are the subject: the stage stays centred and the lead stands small at their own side.
    const plainStage = shot.backdrop === 'board' || shot.backdrop === 'paper'
    const cards = shot.cards ?? []
    if (plainStage && cards.some((c) => c.kind !== 'speech' && c.kind !== 'thought')) {
      height = portrait ? 6.4 : 4.6
      x = 0
      y = height * 0.3
    } else {
      // A face shot stays a face shot; every other framing makes room for what the shot is about.
      const face = !!lead && (framing === 'closeup' || framing === 'extreme' || framing === 'insert' || framing === 'macro')
      const set = this.plan.sets.find((s) => s.id === shot.set)
      // A shot of a thing takes in only the people standing at it.
      const who = lead ? [lead] : subject.prop ? named.filter((a) => Math.abs(actorAt(a, shot.start).x - subject.x) < 2.2) : named
      const people: Extent[] = who.map((a) => { const p = actorAt(a, track ? t : shot.start); return { x0: p.x - BODY, x1: p.x + BODY, y1: headTop(this.plan, a.id) } })
      const things = set && !face ? this.kept(shot, set, who, !!lead, track ? t : null) : { about: [], held: [], beside: [] }
      // What may never be cut: the thing a shot names, otherwise its people.
      const must = subject.prop && set ? [this.extent(shot, subject.prop, shot.start)] : people
      if (!face && (things.about.length || things.held.length || things.beside.length || group)) {
        const close = framing === 'medium' || framing === 'pov' || framing === 'closeup' || framing === 'insert' || framing === 'macro'
        const cap = height * (close ? GROW_CLOSE : GROW_FAR)
        const half = (height * this.aspect) / 2, bottom = y - height / 2
        let x0 = x - half, x1 = x + half, top = y + height / 2
        // The frame a set of things needs: wide enough for all of them, and tall enough for the highest. For a tall
        // thing the ground under the feet first thins to an eighth of the frame, so the people do not shrink for it.
        const needed = (a0: number, a1: number, peak: number): number => {
          const wide = Math.max(height, (a1 - a0) / this.aspect)
          return peak - bottom > wide ? Math.max(wide, Math.min(peak - bottom, peak / 0.88)) : wide
        }
        for (const e of [...people, ...things.about]) { x0 = Math.min(x0, e.x0 - 0.3); x1 = Math.max(x1, e.x1 + 0.3); top = Math.max(top, e.y1 + 0.35) }
        // What merely stands with the people never pushes out what the shot names. The kite they fly comes in while
        // the frame can still hold it; any other small thing beside them only when it costs almost nothing, or two
        // people shrink to make room for a bird at the far edge.
        const admit = (list: Extent[], limit: () => number): void => {
          for (const e of list) {
            const a0 = Math.min(x0, e.x0 - 0.3), a1 = Math.max(x1, e.x1 + 0.3), peak = Math.max(top, e.y1 + 0.35)
            if (needed(a0, a1, peak) <= limit()) { x0 = a0; x1 = a1; top = peak }
          }
        }
        admit(things.held, () => cap)
        admit(things.beside, () => Math.min(cap, needed(x0, x1, top) * 1.25))
        // The people of a shot stay whole even past the cap: two people far apart in a narrow frame are a wider shot,
        // not a shot of one and a half people. A thing keeps to the cap, so an insert of a sign stays an insert.
        const whole = group ? (Math.max(...must.map((e) => e.x1), x) - Math.min(...must.map((e) => e.x0), x) + 0.4) / this.aspect : 0
        const grown = Math.max(Math.min(cap, needed(x0, x1, top)), whole)
        // When not everything fits, what the shot names stays whole and the rest is cut, never the other way round.
        const reach = (grown * this.aspect) / 2 - 0.1
        const p0 = Math.min(...must.map((e) => e.x0), x), p1 = Math.max(...must.map((e) => e.x1), x)
        const lo = p1 - reach, hi = p0 + reach
        x = lo <= hi ? Math.max(lo, Math.min(hi, (x0 + x1) / 2)) : (p0 + p1) / 2
        // Growing adds sky, not ground: the bottom edge rises only as far as the highest thing needs. A crane climbs
        // it instead: from the people at its foot up to its top, the way a tall bar or a mountain of debt is shown.
        const raised = Math.max(bottom, top - grown)
        y = (shot.move === 'crane' ? bottom + (raised - bottom) * ease(Math.max(0, Math.min(1, (t - shot.start) / Math.max(0.1, shot.end - shot.start)))) : raised) + grown / 2
        height = grown
      }
      // Lines and tags are written across the top of the frame; the head moves below them instead of under them.
      if (cards.some((c) => c.kind === 'line' || c.kind === 'calendar' || (c.kind === 'tag' && !c.target && c.position !== 'center'))) {
        const need = Math.max(head, ...people.map((e) => e.y1)) + height * 0.27
        if (y + height / 2 < need) y = need - height / 2
      }
    }
    const u = Math.max(0, Math.min(1, (t - shot.start) / Math.max(0.1, shot.end - shot.start)))
    const move = shot.move
    if (move === 'push' || move === 'orbit' || move === 'crane') height *= 1 - 0.07 * ease(u)
    else if (move === 'dollyIn') height *= 1 - 0.16 * ease(u)
    else if (move === 'dollyOut' || move === 'reveal') height *= 0.86 + 0.16 * ease(u)
    if (shot.punch) { const p = Math.max(0, 1 - (t - shot.start) / 0.5); height *= 1 + 0.14 * p * p }
    // Kicks shake the frame sideways for a few frames, never a floating hand-held drift.
    for (const k of shot.kicks) { const f = Math.floor((t - k) * 30); if (f >= 0 && f < 7) x += (f % 2 ? -1 : 1) * (1 - f / 7) * height * 0.015 }
    const pose = { x, y, height }
    // A glide flows from where the previous shot ended, when it stays in the same place.
    const before = this.plan.shots[index - 1]
    if (before && shot.transition === 'glide' && before.set === shot.set && t < shot.start + 0.6) {
      const from = this.pose(index - 1, before.end - 1e-3), k = ease((t - shot.start) / 0.6)
      return { x: from.x + (pose.x - from.x) * k, y: from.y + (pose.y - from.y) * k, height: from.height + (pose.height - from.height) * k }
    }
    return pose
  }

  /** How a prop painted from parts is turned for the flat stage: a vehicle lying along z shows its long side, not its nose. */
  private yawOf(prop: CartoonProp): number {
    if (prop.kind === 'custom') return prop.yaw
    const b = cartoonPropBox(prop), a = (prop.yaw * Math.PI) / 180
    const shown = b.hx * Math.abs(Math.cos(a)) + b.hz * Math.abs(Math.sin(a)), turned = b.hx * Math.abs(Math.sin(a)) + b.hz * Math.abs(Math.cos(a))
    return shown < turned * 0.8 ? prop.yaw + 90 : prop.yaw
  }

  /** The stage room a prop takes at time t, with the shot's changes applied. */
  private extent(shot: CartoonShot, prop: CartoonProp, t: number): Extent {
    const c = propChangeAt(shot, prop.id, t), k = prop.scale * c.scale, x = prop.x + c.x
    if (prop.kind === 'kite') {
      const reach = kiteSide(prop) * (CARTOON_KITE.dx + 0.1 + CARTOON_KITE.size * 0.5) * k
      return { x0: Math.min(x, x + reach), x1: Math.max(x, x + reach), y1: Math.max(1, (CARTOON_KITE.dy + 0.3 + CARTOON_KITE.size * 0.65) * k + c.lift) }
    }
    const painted = PAINTED_SIZE[prop.kind]
    if (painted) return { x0: x - painted[0] * k, x1: x + painted[0] * k, y1: Math.min(KEEP_TOP, (prop.y ?? 0) + c.lift + painted[1] * k * c.height) }
    const b = cartoonPropBox(prop), a = (this.yawOf(prop) * Math.PI) / 180
    const half = (b.hx * Math.abs(Math.cos(a)) + b.hz * Math.abs(Math.sin(a))) * k
    const cx = x + (b.cx * Math.cos(a) + b.cz * Math.sin(a)) * k
    // A thing that carries its number on top (a tall chart bar, a mountain of money) is as tall as it is: the number
    // is the point of the shot.
    return { x0: cx - half, x1: cx + half, y1: Math.min(CARTOON_PLATES[prop.kind] ? Infinity : KEEP_TOP, (prop.y ?? 0) + c.lift + b.y1 * k * c.height) }
  }

  /** The props a shot is about: its subject, what its people point at, look at or handle, and what changes in it. */
  private about(shot: CartoonShot, set: CartoonSet): Set<string> {
    const named = new Set<string>([shot.subject, ...(shot.changes ?? []).map((c) => c.target)])
    for (const a of shot.actors) { if (a.lookAt) named.add(a.lookAt); for (const cue of a.actions ?? []) named.add(cue.target) }
    return new Set(set.props.filter((p) => named.has(p.id)).map((p) => p.id))
  }

  /**
   * The props the camera makes room for, over the whole shot so the frame does not breathe while a kite climbs: what
   * the shot is about, and small or flying things standing with its people. A shot of one named person only adds the
   * kite they fly: the table beside them does not turn a medium into a full.
   */
  private kept(shot: CartoonShot, set: CartoonSet, who: CartoonShot['actors'], single: boolean, following: number | null): { about: Extent[]; held: Extent[]; beside: Extent[] } {
    const named = this.about(shot, set)
    const at = who.map((a) => actorAt(a, following ?? shot.start).x)
    const out = { about: [] as Extent[], held: [] as Extent[], beside: [] as Extent[] }
    for (const prop of set.props) {
      if (prop.z < FLAT_BACK) continue
      const moments = [shot.start, (shot.start + shot.end) / 2, shot.end - 1e-3].map((t) => this.extent(shot, prop, t))
      // A camera that travels with its people takes a travelling thing where it is now; a still one holds its whole path.
      const now = following === null ? null : this.extent(shot, prop, following)
      const e = { x0: now ? now.x0 : Math.min(...moments.map((m) => m.x0)), x1: now ? now.x1 : Math.max(...moments.map((m) => m.x1)), y1: Math.max(...moments.map((m) => m.y1)) }
      if (named.has(prop.id)) { out.about.push(e); continue }
      // The kite one of these people holds.
      if (prop.kind === 'kite') { if (at.some((x) => Math.abs(x - (e.x0 + e.x1) / 2) < 1.6)) out.held.push(e); continue }
      const small = prop.kind === 'bird' || prop.kind === 'custom' || e.y1 <= 2.4
      if (!single && small && at.some((x) => x > e.x0 - 0.9 && x < e.x1 + 0.9)) out.beside.push(e)
    }
    return out
  }

  private aim(p: Pose): void {
    const cam = this.camera
    cam.fov = (2 * Math.atan(p.height / 2 / DISTANCE) * 180) / Math.PI
    cam.position.set(p.x, p.y, DISTANCE)
    cam.up.set(0, 1, 0)
    cam.lookAt(p.x, p.y, 0)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
  }

  private project = (x: number, y: number, z: number): [number, number] => {
    const v = new THREE.Vector3(x, y, z).project(this.camera)
    return [(v.x * 0.5 + 0.5) * this.width, (-v.y * 0.5 + 0.5) * this.height]
  }

  private ppm = (z: number): number => this.height / (2 * (this.camera.position.z - z) * Math.tan((this.camera.fov * Math.PI) / 360))

  private drawn(key: string, tier: number, draw: (p: Pen) => void, w: number, h: number): HTMLCanvasElement {
    const id = `${tier}|${key}`
    const known = this.cache.get(id)
    if (known) { known.frame = this.frame; return known.canvas }
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil(w * tier), height: Math.ceil(h * tier) })
    const g = canvas.getContext('2d')!
    g.setTransform(tier, 0, 0, tier, 0, 0)
    draw(new Pen(g))
    this.cache.set(id, { canvas, frame: this.frame })
    return canvas
  }

  private figure(g: CanvasRenderingContext2D, f: FlatFigure): void {
    const d = f.drawing
    const [sx, sy] = this.project(d.x, 0, d.z)
    const pu = this.ppm(d.z) * CARTOON_DRAW_UNIT
    if (sx < -600 * pu || sx > this.width + 600 * pu) return
    const tier = TIERS.find((k) => k >= pu * 0.9) ?? TIERS[TIERS.length - 1]
    const canvas = this.drawn(d.key, tier, d.draw, 600, 1000)
    if (d.standing) {
      g.fillStyle = 'rgba(20,16,30,0.2)'
      g.beginPath(); g.ellipse(sx, sy, 0.34 * this.ppm(d.z), 0.075 * this.ppm(d.z), 0, 0, Math.PI * 2); g.fill()
    }
    g.save()
    g.translate(sx, sy)
    g.rotate(-f.tilt)
    g.scale((d.mirror ? -1 : 1) / Math.sqrt(f.stretch), f.stretch)
    g.drawImage(canvas, -300 * pu, -975 * pu, 600 * pu, 1000 * pu)
    g.restore()
  }

  private effect(g: CanvasRenderingContext2D, f: FlatFx): void {
    const [sx, sy] = this.project(f.x, f.y, f.z)
    const size = f.scale * this.ppm(f.z)
    const tier = TIERS.find((k) => k >= size / f.size) ?? TIERS[TIERS.length - 1]
    g.drawImage(this.drawn(`fx|${f.key}`, tier, f.draw, f.size, f.size), sx - size / 2, sy - size / 2, size, size)
  }

  private drawShot(index: number, t: number): void {
    const shot = this.plan.shots[index]
    const g = this.lg
    const set = this.plan.sets.find((s) => s.id === shot.set) ?? this.plan.sets[0]
    this.aim(this.pose(index, t))
    const subject = shot.actors.find((a) => a.id === shot.subject) ?? shot.actors[0]
    const view: FlatView = {
      w: this.width, h: this.height, t, light: set.setting === 'space' ? 'night' : shot.light, seed: set.variant || 7,
      camX: this.camera.position.x, focusX: subject ? actorAt(subject, shot.start).x : 0, project: this.project, ppm: this.ppm
    }
    const backdrop = shot.backdrop ?? 'scene'
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.globalAlpha = 1
    g.clearRect(0, 0, this.width, this.height)
    paintFlatBackdrop(g, view, set.setting, backdrop)
    flatWeatherBack(g, view, set.setting, backdrop, set.weather)
    paintFlatDressing(g, view, set.setting, set.dressing, backdrop)
    paintFlatLife(g, view, set.setting, backdrop, set.weather)
    nightVeil(g, view, set.setting, backdrop)
    const { figures, fx } = this.stage.flatItems(shot, t, this.camera)
    const leads = figures.filter((f) => !f.background)
    type Item = { z: number; paint: () => void }
    const items: Item[] = []
    // A spotlight stage is bare: only what the shot is about stands in the light with the person.
    const about = backdrop === 'spotlight' ? this.about(shot, set) : null
    if (backdrop === 'scene' || backdrop === 'spotlight') for (const prop of set.props) {
      // Kites are drawn by drawKites, over the people, with their string in a hand.
      if (prop.kind === 'kite' || prop.z < FLAT_BACK || (about && !about.has(prop.id))) continue
      const c = propChangeAt(shot, prop.id, t)
      const z = prop.z + c.z
      items.push({ z, paint: () => {
        const k = prop.scale * c.scale, s = this.ppm(z) * k
        const [sx, sy] = this.project(prop.x + c.x, c.lift + (prop.y ?? 0), z)
        g.save(); g.translate(sx, sy); g.rotate((c.tilt * Math.PI) / 180); g.scale(1, c.height); g.translate(-sx, -sy)
        if (isFlatPainted(prop.kind)) paintFlatProp(g, prop, sx, sy, s, t)
        else {
          // Everything else is painted from the parts the 3D engine would build it from, custom props included.
          const parts = partsOf(prop)
          if (parts) paintFlatParts(g, parts, this.yawOf(prop), sx, sy, s)
        }
        // The words a prop carries on itself (a price, a budget, a name), with the flip to their second value.
        const written = plateOf(prop)
        if (written) {
          const turn = (this.yawOf(prop) * Math.PI) / 180, sides = written.plate.face === 'sides'
          // The flat stage is seen from the front, so a board or a sack always shows its words; a truck shows the
          // plate on its side only when that side is what is painted.
          if (!sides || Math.abs(Math.sin(turn)) > 0.3) {
            const own = PAINTED_PLATE[prop.kind]
            const at = plateAt(this.plan, shot.set, prop, written.text, t)
            const w = (own?.w ?? written.plate.w) * s, h = (own?.h ?? written.plate.h) * s * at.open
            const cx = sx + (sides ? (written.plate.along ?? 0) * Math.sin(turn) : 0) * s, cy = sy - (own?.y ?? written.plate.y) * s
            paintPlate(g, cx - w / 2, cy - h / 2, w, h, at.words, written.plate.look, prop.color)
          }
        }
        g.restore()
      } })
    }
    for (const f of figures) {
      // An extra standing in front of a named person in this flat staging would hide them; the reference never does.
      if (f.background && leads.some((l) => Math.abs(l.drawing.x - f.drawing.x) < 0.7 && f.drawing.z > l.drawing.z - 0.3)) continue
      items.push({ z: f.drawing.z, paint: () => this.figure(g, f) })
    }
    items.sort((a, b) => a.z - b.z).forEach((item) => item.paint())
    if (backdrop === 'scene' || backdrop === 'spotlight') drawKites(g, this.plan, index, t, this.project, { x: 1, z: 0 }, (id) => !about || about.has(id))
    for (const f of fx) this.effect(g, f)
    flatWeatherFront(g, view, set.setting, backdrop, set.weather)
  }

  /** Sideways smear of a whip: the outgoing shot swipes out, the incoming one swipes in, both blurred along the swipe. */
  private whipAt(t: number): number {
    const i = this.plan.shots.findIndex((s) => t >= s.start && t < s.end)
    const shot = this.plan.shots[i]
    if (!shot) return 0
    if (i > 0 && shot.transition === 'whip' && t < shot.start + WHIP_IN) return (1 - (t - shot.start) / WHIP_IN) * 0.45
    const next = this.plan.shots[i + 1]
    if (next?.transition === 'whip' && t > shot.end - WHIP_OUT) return -((t - (shot.end - WHIP_OUT)) / WHIP_OUT) * 0.45
    return 0
  }

  /**
   * A glide into a different place is the flat explainer's slide-cut (bang-motion, MIT): the outgoing stage eases out
   * 0.28 s by -d * q^2, cut, the incoming one settles in 0.42 s from +d * (1 - q)^3, d about 5% of the width, with a
   * light blur and no scale bump. Returns the offset as a fraction of the width.
   */
  private slideAt(t: number): number {
    const i = this.plan.shots.findIndex((s) => t >= s.start && t < s.end)
    const shot = this.plan.shots[i]
    if (!shot) return 0
    const d = 0.05
    const before = this.plan.shots[i - 1]
    if (before && shot.transition === 'glide' && before.set !== shot.set && t < shot.start + 0.42) return d * Math.pow(1 - (t - shot.start) / 0.42, 3)
    const next = this.plan.shots[i + 1]
    if (next && next.transition === 'glide' && next.set !== shot.set && t > shot.end - 0.28) return -d * Math.pow((t - (shot.end - 0.28)) / 0.28, 2)
    return 0
  }

  renderAt(t: number): void {
    const time = Math.max(0, Math.min(this.plan.duration - 1e-3, t))
    this.frame++
    const c = this.g
    c.setTransform(1, 0, 0, 1, 0, 0)
    const layers = layersAt(this.plan, time)
    for (const layer of layers) {
      this.drawShot(layer.index, time)
      c.globalAlpha = layer.alpha
      c.drawImage(this.layer, 0, 0)
    }
    c.globalAlpha = 1
    const slide = this.slideAt(time) * this.width
    const whip = this.whipAt(time) * this.width || slide
    if (Math.abs(whip) > 1) {
      this.accum ??= Object.assign(document.createElement('canvas'), { width: this.width, height: this.height })
      const a = this.accum.getContext('2d')!
      a.setTransform(1, 0, 0, 1, 0, 0)
      a.globalAlpha = 1
      // The unshifted frame underneath fills the strip a shifted copy uncovers at the edge, so no black bar shows.
      a.drawImage(this.output, 0, 0)
      // A slide moves the picture and blurs it lightly; a whip is mostly blur.
      const copies = slide && whip === slide ? 6 : 14, base = slide && whip === slide ? slide : 0, spread = slide && whip === slide ? Math.sign(slide) * Math.min(Math.abs(slide) * 0.25, this.width * 0.005) : whip
      for (let k = 0; k < copies; k++) {
        a.globalAlpha = 1 / (k + 1)
        a.drawImage(this.output, base + spread * (k / (copies - 1)), 0)
      }
      a.globalAlpha = 1
      c.drawImage(this.accum, 0, 0)
    }
    drawLightning(c, lightningAt(this.plan, time), this.width, this.height)
    const flash = flashAt(this.plan, time)
    if (flash > 0) { c.globalAlpha = flash; c.fillStyle = '#ffffff'; c.fillRect(0, 0, this.width, this.height); c.globalAlpha = 1 }
    // Overlays belong to the shot drawn last, whose camera is still set: callouts and tags, cards, then chat on top.
    const top = layers[layers.length - 1].index
    const shot: CartoonShot = this.plan.shots[top]
    drawCallouts(c, this.plan, top, time, this.camera, this.width, this.height, this.aspect)
    drawCartoonCards(c, this.plan, top, time, this.project, this.width, this.height, shot.backdrop === 'board')
    drawCartoonChat(c, shot.chat, time, this.width, this.height)
    // People change face and pose all the time; drawings not used for a few frames are dropped.
    if (this.cache.size > 48) for (const [key, entry] of this.cache) if (this.frame - entry.frame > 3) this.cache.delete(key)
  }

  dispose(): void {
    this.cache.clear()
    this.stage.dispose()
  }
}
