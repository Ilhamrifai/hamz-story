// A cartoon scene is data: the model never writes code for this engine, and every value is clamped here before it
// reaches the renderer, so a bad answer costs a weak shot rather than a broken render.

export const CARTOON_SETTINGS = ['town', 'countryside', 'forest', 'seaside', 'desert', 'snow', 'city', 'room', 'space', 'railway', 'station'] as const
export const CARTOON_LIGHTS = ['day', 'golden', 'night'] as const
export const CARTOON_FRAMINGS = ['wide', 'full', 'medium', 'closeup', 'low', 'aerial', 'insert'] as const
export const CARTOON_TRANSITIONS = ['cut', 'glide', 'fade', 'flash'] as const
export const CARTOON_MODES = ['stand', 'walk', 'march', 'sit', 'fall', 'wave', 'saw', 'hammer', 'point'] as const
export const CARTOON_MAX_TILT = 15
/** Something a character carries; the engine draws it in their hand. */
export const CARTOON_HOLDS = ['none', 'cane', 'moneybag', 'suitcase', 'lantern', 'paper', 'cup'] as const
export const CARTOON_EXPRESSIONS = ['neutral', 'stern', 'grin', 'laugh', 'whistle', 'nervous', 'shock', 'relief', 'relief_open', 'dazed', 'pained', 'smile', 'smile_closed', 'lick'] as const
export const CARTOON_HATS = ['none', 'hair', 'cap', 'tophat', 'bonnet', 'shako'] as const
export const CARTOON_BUILDS = ['adult', 'stout', 'kid'] as const
export const CARTOON_FX = ['burst', 'splash', 'puff', 'stars', 'ring', 'notes', 'creak'] as const
export const CARTOON_PROPS = ['house', 'tree', 'pine', 'bush', 'hedge', 'rock', 'lamp', 'fence', 'crate', 'barrel', 'table', 'chair', 'sign', 'tower', 'boat', 'car', 'cart', 'banner', 'custom'] as const
export const CARTOON_SHAPES = ['box', 'cylinder', 'cone', 'sphere'] as const

export type CartoonSetting = (typeof CARTOON_SETTINGS)[number]
export type CartoonLight = (typeof CARTOON_LIGHTS)[number]
export type CartoonFraming = (typeof CARTOON_FRAMINGS)[number]
export type CartoonTransition = (typeof CARTOON_TRANSITIONS)[number]
export type CartoonMode = (typeof CARTOON_MODES)[number]
export type CartoonHold = (typeof CARTOON_HOLDS)[number]
export type CartoonExpression = (typeof CARTOON_EXPRESSIONS)[number]
export type CartoonHat = (typeof CARTOON_HATS)[number]
export type CartoonBuild = (typeof CARTOON_BUILDS)[number]
export type CartoonFxKind = (typeof CARTOON_FX)[number]
export type CartoonPropKind = (typeof CARTOON_PROPS)[number]
export type CartoonShape = (typeof CARTOON_SHAPES)[number]

export interface CartoonCharacter {
  id: string
  name: string
  build: CartoonBuild
  jacket: string
  pants: string
  boots: string
  skin: string
  hat: CartoonHat
  /** Colour of the hair or cap; ignored by the other hats. */
  hatColor: string
  /** Skirt colour; empty for trousers. */
  dress: string
  /** Moustache colour; empty for none. */
  moustache: string
}

export interface CartoonPart {
  shape: CartoonShape
  x: number
  y: number
  z: number
  w: number
  h: number
  d: number
  color: string
  /** Degrees around the z axis, so a part can lean. */
  tilt: number
}

export interface CartoonProp {
  id: string
  kind: CartoonPropKind
  x: number
  z: number
  /** Degrees around the vertical axis. */
  yaw: number
  scale: number
  color: string
  /** Words on a sign. */
  text: string
  /** Pieces of a custom prop, relative to its base. */
  parts: CartoonPart[]
}

export interface CartoonSet {
  id: string
  setting: CartoonSetting
  /** Filled in around the action by the engine; false leaves only the props below. */
  scenery: boolean
  props: CartoonProp[]
}

export interface CartoonFaceCue {
  /** Seconds from the start of the section. */
  at: number
  expr: CartoonExpression
}

export interface CartoonActor {
  id: string
  x: number
  z: number
  /** Where a walking actor ends up; equal to x and z when it stays put. */
  toX: number
  toZ: number
  moveStart: number
  moveEnd: number
  /** Degrees: 0 faces +z, 90 faces +x. Ignored while moving. */
  facing: number
  mode: CartoonMode
  /** Upper-body lean in degrees; positive leans to the right of the picture. Attitude, not a fall. */
  tilt: number
  hold: CartoonHold
  faces: CartoonFaceCue[]
}

export interface CartoonCrowd {
  count: number
  x: number
  z: number
  radius: number
  mode: CartoonMode
  expr: CartoonExpression
}

export interface CartoonFx {
  kind: CartoonFxKind
  at: number
  /** Actor or prop id it appears on; empty uses x, y and z. */
  target: string
  x: number
  y: number
  z: number
  size: number
}

export interface CartoonShot {
  start: number
  end: number
  set: string
  light: CartoonLight
  framing: CartoonFraming
  /** Actor or prop id the camera frames; empty frames the middle of the action. */
  subject: string
  /** Degrees around the subject the camera stands at: 0 is on the +z side, 90 on the +x side. */
  angle: number
  /** Degrees of dutch tilt, for emphasis. */
  roll: number
  /** A faster push-in for the first second, on a punch line. */
  punch: boolean
  /** How this shot begins relative to the previous one. */
  transition: CartoonTransition
  actors: CartoonActor[]
  crowds: CartoonCrowd[]
  fx: CartoonFx[]
  /** Seconds at which the camera takes an impact shake. */
  kicks: number[]
}

export interface CartoonPlan {
  title: string
  duration: number
  cast: CartoonCharacter[]
  sets: CartoonSet[]
  shots: CartoonShot[]
}

/** A saved plan and the narration it was timed against, so a changed script can be told from a changed voice. */
export interface CartoonDraft {
  plan: CartoonPlan
  direction: string
  narration: string
  stale?: boolean
}

export const CARTOON_MAX_SECONDS = 60
const MAX_CAST = 8
const MAX_SETS = 3
const MAX_SHOTS = 24
const MAX_PROPS = 60
const MAX_PARTS = 24
const MIN_SHOT = 0.4
const AREA = 60

const num = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const id = (v: unknown): string => text(v, 40).replace(/[^\p{L}\p{N}_-]+/gu, '_')
const color = (v: unknown, fallback: string): string => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : fallback)
const optionalColor = (v: unknown): string => color(v, '')
const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback)
const items = (v: unknown, max: number): Record<string, unknown>[] =>
  (Array.isArray(v) ? v : []).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)).slice(0, max)

function readCharacter(raw: Record<string, unknown>, i: number): CartoonCharacter {
  return {
    id: id(raw.id) || `tokoh${i + 1}`,
    name: text(raw.name, 60),
    build: pick(raw.build, CARTOON_BUILDS, 'adult'),
    jacket: color(raw.jacket, '#3f6fb5'),
    pants: color(raw.pants, '#3b3f52'),
    boots: color(raw.boots, '#4a3426'),
    skin: color(raw.skin, '#f5c9a0'),
    hat: pick(raw.hat, CARTOON_HATS, 'hair'),
    hatColor: color(raw.hatColor, '#3a2a20'),
    dress: optionalColor(raw.dress),
    moustache: optionalColor(raw.moustache)
  }
}

function readProp(raw: Record<string, unknown>, i: number): CartoonProp {
  return {
    id: id(raw.id) || `benda${i + 1}`,
    kind: pick(raw.kind, CARTOON_PROPS, 'crate'),
    x: num(raw.x, -AREA, AREA, 0),
    z: num(raw.z, -AREA, AREA, 0),
    yaw: num(raw.yaw, -360, 360, 0),
    scale: num(raw.scale, 0.2, 6, 1),
    color: optionalColor(raw.color),
    // A banner carries a two-line poster slogan; a sign only a short label.
    text: text(raw.text, raw.kind === 'banner' ? 60 : 40),
    parts: items(raw.parts, MAX_PARTS).map((p) => ({
      shape: pick(p.shape, CARTOON_SHAPES, 'box'),
      x: num(p.x, -12, 12, 0),
      y: num(p.y, -2, 24, 0.5),
      z: num(p.z, -12, 12, 0),
      w: num(p.w, 0.03, 24, 1),
      h: num(p.h, 0.03, 24, 1),
      d: num(p.d, 0.03, 24, 1),
      color: color(p.color, '#b7b4ad'),
      tilt: num(p.tilt, -180, 180, 0)
    }))
  }
}

function readActor(raw: Record<string, unknown>, start: number, end: number): CartoonActor {
  const x = num(raw.x, -AREA, AREA, 0)
  const z = num(raw.z, -AREA, AREA, 0)
  const moveStart = num(raw.moveStart, start, end, start)
  return {
    id: id(raw.id),
    x,
    z,
    toX: num(raw.toX, -AREA, AREA, x),
    toZ: num(raw.toZ, -AREA, AREA, z),
    moveStart,
    moveEnd: num(raw.moveEnd, moveStart, end, end),
    facing: num(raw.facing, -360, 360, 0),
    mode: pick(raw.mode, CARTOON_MODES, 'stand'),
    // Past about 15 degrees the head leaves a close frame and the figure reads as falling over.
    tilt: num(raw.tilt, -CARTOON_MAX_TILT, CARTOON_MAX_TILT, 0),
    hold: pick(raw.hold, CARTOON_HOLDS, 'none'),
    faces: items(raw.faces, 12)
      .map((f) => ({ at: num(f.at, start, end, start), expr: pick(f.expr, CARTOON_EXPRESSIONS, 'neutral') }))
      .sort((a, b) => a.at - b.at)
  }
}

/** Shots always cover the section edge to edge: a gap from the model would otherwise be a black hole in the video. */
function readShots(raw: unknown, duration: number, sets: CartoonSet[], cast: CartoonCharacter[]): CartoonShot[] {
  const castIds = new Set(cast.map((c) => c.id))
  const setIds = new Set(sets.map((s) => s.id))
  const ordered = items(raw, MAX_SHOTS)
    .map((s) => ({ s, start: num(s.start, 0, duration, 0) }))
    .sort((a, b) => a.start - b.start)
    .filter((entry, i, all) => i === 0 || (entry.start - all[i - 1].start >= MIN_SHOT && duration - entry.start >= MIN_SHOT))
  return ordered.map(({ s }, i) => {
    const start = i === 0 ? 0 : ordered[i].start
    const end = i === ordered.length - 1 ? duration : ordered[i + 1].start
    const seen = new Set<string>()
    const actors = items(s.actors, 12).map((a) => readActor(a, start, end))
      .filter((a) => castIds.has(a.id) && !seen.has(a.id) && !!seen.add(a.id))
    return {
      start,
      end,
      set: setIds.has(s.set as string) ? (s.set as string) : sets[0].id,
      light: pick(s.light, CARTOON_LIGHTS, 'day'),
      framing: pick(s.framing, CARTOON_FRAMINGS, 'medium'),
      subject: id(s.subject),
      angle: num(s.angle, -360, 360, 0),
      roll: num(s.roll, -8, 8, 0),
      punch: s.punch === true,
      transition: i === 0 ? 'cut' : pick(s.transition, CARTOON_TRANSITIONS, 'cut'),
      actors,
      crowds: items(s.crowds, 4).map((c) => ({
        count: Math.round(num(c.count, 0, 30, 0)),
        x: num(c.x, -AREA, AREA, 0),
        z: num(c.z, -AREA, AREA, 0),
        radius: num(c.radius, 1, 20, 4),
        mode: pick(c.mode, CARTOON_MODES, 'stand'),
        expr: pick(c.expr, CARTOON_EXPRESSIONS, 'neutral')
      })),
      fx: items(s.fx, 12).map((f) => ({
        kind: pick(f.kind, CARTOON_FX, 'burst'),
        at: num(f.at, start, end, start),
        target: id(f.target),
        x: num(f.x, -AREA, AREA, 0),
        y: num(f.y, 0, 30, 1),
        z: num(f.z, -AREA, AREA, 0),
        size: num(f.size, 0.2, 8, 1)
      })),
      kicks: (Array.isArray(s.kicks) ? s.kicks : []).map((k) => num(k, start, end, start)).slice(0, 8)
    }
  })
}

/** Turns untrusted JSON into a plan the engine can always draw. Throws only when nothing usable came back. */
export function readCartoonPlan(value: unknown, duration: number): CartoonPlan {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const seconds = num(duration, 0.3, CARTOON_MAX_SECONDS, 0.3)
  const cast = items(raw.cast, MAX_CAST).map(readCharacter).filter((c, i, all) => all.findIndex((o) => o.id === c.id) === i)
  const sets: CartoonSet[] = items(raw.sets, MAX_SETS).map((s, i) => ({
    id: id(s.id) || `tempat${i + 1}`,
    setting: pick(s.setting, CARTOON_SETTINGS, 'town'),
    scenery: s.scenery !== false,
    props: items(s.props, MAX_PROPS).map(readProp)
  }))
  if (!sets.length) throw new Error('AI belum menyusun tempat untuk adegan ini. Coba lagi.')
  const shots = readShots(raw.shots, seconds, sets, cast)
  if (!shots.length) throw new Error('AI belum menyusun shot untuk adegan ini. Coba lagi.')
  return { title: text(raw.title, 160) || 'Motion kartun 3D', duration: seconds, cast, sets, shots }
}

/** A new voice take keeps the same beats, so the shots stretch with it instead of being thrown away. */
export function retimeCartoonPlan(plan: CartoonPlan, duration: number): CartoonPlan {
  const k = duration / plan.duration
  const at = (t: number): number => Math.min(duration, t * k)
  return {
    ...plan,
    duration,
    shots: plan.shots.map((s, i) => ({
      ...s,
      start: at(s.start),
      end: i === plan.shots.length - 1 ? duration : at(s.end),
      actors: s.actors.map((a) => ({ ...a, moveStart: at(a.moveStart), moveEnd: at(a.moveEnd), faces: a.faces.map((f) => ({ ...f, at: at(f.at) })) })),
      fx: s.fx.map((f) => ({ ...f, at: at(f.at) })),
      kicks: s.kicks.map(at)
    }))
  }
}

const NUMBER = { type: 'number' }
const STRING = { type: 'string' }
const enumOf = (list: readonly string[]): object => ({ type: 'string', enum: list })
const object = (properties: Record<string, object>): object => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) })
const arrayOf = (of: object): object => ({ type: 'array', items: of })

const CHARACTER_SCHEMA = object({
  id: STRING, name: STRING, build: enumOf(CARTOON_BUILDS), jacket: STRING, pants: STRING, boots: STRING, skin: STRING,
  hat: enumOf(CARTOON_HATS), hatColor: STRING, dress: STRING, moustache: STRING
})

const PROP_SCHEMA = object({
  id: STRING, kind: enumOf(CARTOON_PROPS), x: NUMBER, z: NUMBER, yaw: NUMBER, scale: NUMBER, color: STRING, text: STRING,
  parts: arrayOf(object({ shape: enumOf(CARTOON_SHAPES), x: NUMBER, y: NUMBER, z: NUMBER, w: NUMBER, h: NUMBER, d: NUMBER, color: STRING, tilt: NUMBER }))
})

const SHOT_SCHEMA = object({
  start: NUMBER, end: NUMBER, set: STRING, light: enumOf(CARTOON_LIGHTS), framing: enumOf(CARTOON_FRAMINGS), subject: STRING,
  angle: NUMBER, roll: NUMBER, punch: { type: 'boolean' }, transition: enumOf(CARTOON_TRANSITIONS),
  actors: arrayOf(object({
    id: STRING, x: NUMBER, z: NUMBER, toX: NUMBER, toZ: NUMBER, moveStart: NUMBER, moveEnd: NUMBER, facing: NUMBER, mode: enumOf(CARTOON_MODES),
    tilt: NUMBER, hold: enumOf(CARTOON_HOLDS),
    faces: arrayOf(object({ at: NUMBER, expr: enumOf(CARTOON_EXPRESSIONS) }))
  })),
  crowds: arrayOf(object({ count: NUMBER, x: NUMBER, z: NUMBER, radius: NUMBER, mode: enumOf(CARTOON_MODES), expr: enumOf(CARTOON_EXPRESSIONS) })),
  fx: arrayOf(object({ kind: enumOf(CARTOON_FX), at: NUMBER, target: STRING, x: NUMBER, y: NUMBER, z: NUMBER, size: NUMBER })),
  kicks: arrayOf(NUMBER)
})

export const CARTOON_PLAN_SCHEMA = object({
  title: STRING,
  cast: arrayOf(CHARACTER_SCHEMA),
  sets: arrayOf(object({ id: STRING, setting: enumOf(CARTOON_SETTINGS), scenery: { type: 'boolean' }, props: arrayOf(PROP_SCHEMA) })),
  shots: arrayOf(SHOT_SCHEMA)
})

/** White round faces, the defining look of the classic history-cartoon style; applied to every character so a cast stays consistent. */
export const CLASSIC_SKIN = '#fbf8f2'

/** Extra direction for the classic look: punchier camera, attitude and period props. */
export const CARTOON_CLASSIC_RULES = 'Classic look: the app paints every face white, so ignore skin. Direct like a punchy history cartoon: mostly closeup, medium and low framings, a dutch roll of 4 to 8 degrees on drama, punch true on jokes, one character leaning with attitude on the beat that is about them (tilt 8 to 15; everyone else 0) and carrying period props (cane, moneybag, suitcase, paper), golden light for warm or greedy moments, and a banner or sign whenever the story has a slogan, a price or a rule.'

/** The storytelling formula of this format, measured on short animated stories. Facts still come from the research step. */
export const CARTOON_SCRIPT_RULES = [
  'This is a short animated story with cartoon characters, told by one narrator at a fast steady pace with almost no pauses.',
  'Open with a paradox stated as fact in the very first sentence, with no setup: someone did something that sounds impossible or dumb, with real stakes. The first sentence already shows who it is about and what they want.',
  'Then give the setting in one or two concrete lines (year, place, what people were proud of), in the present tense.',
  'Escalate over three to five beats, each a little bigger than the last, with one or two exaggeration jokes that rest on real facts. Every failed try costs something the viewer can see: a dent, a mess, a fall.',
  'Pivot to the real mechanism with one simple everyday analogy the viewer has felt themselves, then the consequence.',
  'The payoff comes from the real fact, never from luck. End on an ironic callback to the opening in one short line that leads straight back into the first sentence, so a replay feels like one loop. No subscribe request, no outro: the video ends on the last word.',
  'Every sentence must be easy to show literally with characters and props. Pick stories with a physical cause and effect.',
  'Never describe what the viewer can already see. Use plain spoken language and short sentences.'
].join(' ')

/** About this many seconds per scene: long enough for several shots, short enough to render and fix one at a time. */
export const CARTOON_SCENE_SEC = 10
