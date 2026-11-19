import { isDetailedVessel, VESSEL_SIZE } from './cartoonVessels'
import { readCartoonChat, retimeCartoonChat, type CartoonChat } from './cartoonChat'
import { CARTOON_BACKDROPS, CARTOON_CARD_RULES, CARTOON_CARD_SCHEMA, readCartoonCards, retimeCartoonCards, type CartoonBackdrop, type CartoonCard } from './cartoonCards'
// A cartoon scene is data: the model never writes code for this engine, and every value is clamped here before it
// reaches the renderer, so a bad answer costs a weak shot rather than a broken render.

import { OFFICE_ROOMS } from './cartoonBackground'
import type { CartoonEditTurn } from './cartoonEdit'

export const CARTOON_SETTINGS = ['town', 'village', 'market', 'countryside', 'forest', 'seaside', 'desert', 'snow', 'city', 'room', 'space', 'railway', 'station', 'ocean', 'underwater', 'deck', 'office', 'lobby', 'meeting', 'bossroom', 'pantry', 'bedroom', 'parking'] as const
/**
 * Rooms with walls and a ceiling (no sky, sun or far hills): an open-plan floor of cubicles, the ground-floor lobby, a
 * glass meeting room high over the city, the boss's office, the office pantry and a rented bedroom (kamar kos).
 */
export const CARTOON_INDOOR: readonly CartoonSetting[] = ['room', 'office', 'lobby', 'meeting', 'bossroom', 'pantry', 'bedroom']
/**
 * Where in the world a set is: the architecture, plants and street furniture the engine fills around the action. The
 * same street in every story was the most visible repetition, so the model picks it from the story's place and culture.
 * european is the look every plan had before regions existed.
 */
export const CARTOON_REGIONS = ['european', 'nusantara', 'middleeast', 'eastasia', 'modern'] as const
/** storm is rain with lightning flashes and thunder, for the night a story turns on. */
export const CARTOON_WEATHERS = ['clear', 'cloudy', 'mist', 'rain', 'storm'] as const
/** Extra things scattered along the edges of a set, on top of what its region always has. */
export const CARTOON_DRESSING = ['stalls', 'palms', 'banana', 'poles', 'motorbikes', 'bicycles', 'lanterns', 'flags', 'benches', 'pots', 'carts'] as const
export const CARTOON_LIGHTS = ['day', 'golden', 'night'] as const
/** high looks down at a person (small, under pressure); pov is through a character's eyes. */
export const CARTOON_FRAMINGS = ['wide', 'full', 'medium', 'closeup', 'low', 'high', 'pov', 'aerial', 'insert', 'extreme', 'macro', 'top'] as const
/**
 * How the lens travels during a shot. hold is the slow creep every shot had before moves existed, so old plans keep
 * their look; the others are full moves eased over the whole shot. push is a slow push in for emotion; reveal starts
 * aimed beside the subject and swings onto it.
 */
export const CARTOON_MOVES = ['hold', 'push', 'dollyIn', 'dollyOut', 'orbit', 'track', 'crane', 'reveal'] as const
/** How the subject prop is shown: whole, cut open toward the camera, pulled apart into its parts, or as glass. */
export const CARTOON_VIEWS = ['normal', 'cutaway', 'exploded', 'xray'] as const
/** Diagram arrows: inward is pressure pressing on the target from both sides and below. */
export const CARTOON_ARROW_DIRS = ['up', 'down', 'left', 'right', 'inward'] as const
export const CARTOON_TRANSITIONS = ['cut', 'glide', 'fade', 'flash', 'whip', 'snap'] as const
/** Where a following camera rides with its target: behind them, ahead facing them, alongside, or over their shoulder. */
export const CARTOON_FOLLOW_MODES = ['behind', 'front', 'side', 'shoulder'] as const
export type CartoonFollowMode = (typeof CARTOON_FOLLOW_MODES)[number]
export interface CartoonFollow { target: string; mode: CartoonFollowMode }
/** Seconds of a whip's swing out of the old shot and into the new one; the camera and the whoosh cue both use them. */
export const CARTOON_WHIP_OUT_SEC = 0.2
export const CARTOON_WHIP_IN_SEC = 0.3
/** How a prop change moves between its from and to values (see propChangeAt). */
export const CARTOON_EASES = ['smooth', 'out', 'in', 'pop'] as const
export const CARTOON_MODES = ['stand', 'walk', 'march', 'sit', 'fall', 'wave', 'saw', 'hammer', 'point'] as const
export const CARTOON_ACTIONS = [...CARTOON_MODES, 'talk', 'listen', 'nod', 'shake', 'type'] as const
export const CARTOON_ACTIVITIES = ['auto', 'busy', 'quiet', 'empty'] as const
export const CARTOON_ROLES = ['lead', 'support', 'background'] as const
export const CARTOON_ACTION_LABELS: Record<(typeof CARTOON_ACTIONS)[number], string> = {
  stand: 'berdiri', walk: 'berjalan', march: 'berbaris', sit: 'duduk', fall: 'jatuh', wave: 'melambai',
  saw: 'menggergaji', hammer: 'memalu', point: 'menunjuk', talk: 'berbicara', listen: 'mendengarkan',
  nod: 'mengangguk', shake: 'menggeleng', type: 'mengetik'
}
export const CARTOON_MAX_TILT = 15
/** Something a character carries; the engine draws it in their hand. */
export const CARTOON_HOLDS = ['none', 'cane', 'moneybag', 'suitcase', 'lantern', 'paper', 'cup', 'phone', 'laptop', 'folder', 'envelope', 'documents', 'clipboard', 'briefcase', 'tumbler', 'lunchbox', 'parcel'] as const
/** Frames of glasses and shapes of moustache; round and thick are what every cast had before the styles existed. */
export const CARTOON_GLASSES = ['round', 'square', 'sun', 'thick'] as const
export const CARTOON_MOUSTACHES = ['thick', 'thin', 'curl', 'walrus'] as const
export const CARTOON_EXPRESSIONS = ['neutral', 'stern', 'grin', 'laugh', 'whistle', 'nervous', 'shock', 'relief', 'relief_open', 'dazed', 'pained', 'smile', 'smile_closed', 'lick', 'sad', 'smug', 'cry', 'shy', 'calm', 'oh', 'worried', 'tired'] as const
/** Head wear and hair. hijab covers the hair and neck; peci is the black cap; caping the farmer's conical hat. */
export const CARTOON_HATS = ['none', 'hair', 'spiky', 'longhair', 'bun', 'bald', 'hijab', 'peci', 'caping', 'cap', 'security', 'helmet', 'tophat', 'bonnet', 'shako'] as const
/**
 * What a character wears on the body, picked from their role in the story: the office worker's shirt, the guard's
 * uniform, the boss's suit. plain is the single-colour coat every cast had before outfits existed.
 */
export const CARTOON_OUTFITS = ['plain', 'shirt', 'batik', 'tshirt', 'hoodie', 'suit', 'security', 'school', 'ojol', 'doctor', 'apron', 'vest', 'koko', 'gamis', 'daster'] as const
/** Print on the clothes, in the outfit's second colour. */
export const CARTOON_CLOTHS = ['none', 'batik', 'stripes', 'dots', 'pinstripe', 'plaid', 'floral'] as const
/** The body drawing: bean is the classic figure; round is the big white round head on a small body and stick legs. */
export const CARTOON_FIGURES = ['bean', 'round'] as const
export const CARTOON_BUILDS = ['adult', 'stout', 'slim', 'tall', 'kid'] as const
export const CARTOON_FX = ['burst', 'splash', 'puff', 'stars', 'ring', 'notes', 'creak'] as const
export const CARTOON_PROPS = ['house', 'tree', 'pine', 'palm', 'bush', 'hedge', 'rock', 'lamp', 'fence', 'crate', 'barrel', 'table', 'chair', 'bench', 'sign', 'tower', 'boat', 'car', 'cart', 'foodcart', 'stall', 'motorbike', 'bicycle', 'banner', 'tugboat', 'warship', 'cargoship', 'submarine', 'periscope', 'torpedo', 'buoy', 'anchor', 'desk', 'cubicle', 'officechair', 'plant', 'screen', 'reception', 'dispenser', 'meetingtable', 'bossdesk', 'bookshelf', 'sofa', 'counter', 'fridge', 'bed', 'wardrobe', 'fan', 'guardpost', 'truck', 'pickup', 'ambulance', 'excavator', 'log', 'mudflow', 'kite', 'bird', 'priceboard', 'moneysack', 'piggybank', 'cashpile', 'chartbar', 'custom'] as const
/**
 * Where a prop's `text` is written on the prop itself: a plate `w` by `h` metres at scale 1, its centre `y` up and
 * `out` from the middle, on the front and back (the +z and -z sides) or on both long sides. From an explainer Short
 * where every number is a thing in the world (a price board, the side of a truck, a sack of budget) instead of a
 * popup; before this only signs and banners could carry words. `look` picks how the plate is drawn; `fallback` is what
 * a prop shows without text.
 */
export interface CartoonPlate {
  y: number; w: number; h: number; out: number
  /** front: the +z side only; both: +z and -z, for things filmed from either side; sides: the two long sides of a vehicle. */
  face: 'front' | 'both' | 'sides'
  /** For side plates: how far along the vehicle (z) the plate's middle sits. */
  along?: number
  look: 'price' | 'tag' | 'panel' | 'name'
  fallback?: string
}
export const CARTOON_PLATES: Partial<Record<string, CartoonPlate>> = {
  priceboard: { y: 1.85, w: 2, h: 1.3, out: 0.08, face: 'both', look: 'price' },
  moneysack: { y: 0.62, w: 0.84, h: 0.5, out: 0.54, face: 'both', look: 'tag', fallback: 'Rp' },
  piggybank: { y: 0.56, w: 0.72, h: 0.38, out: 0.47, face: 'both', look: 'tag' },
  cashpile: { y: 1.74, w: 1.4, h: 0.56, out: 0.05, face: 'both', look: 'tag', fallback: 'Rp' },
  chartbar: { y: 4.5, w: 1.3, h: 0.7, out: 0.06, face: 'both', look: 'tag' },
  truck: { y: 2.05, w: 3.4, h: 1.3, out: 1.12, face: 'sides', along: -0.9, look: 'panel' },
  crate: { y: 0.46, w: 0.72, h: 0.42, out: 0.46, face: 'front', look: 'panel' },
  foodcart: { y: 1.98, w: 1.24, h: 0.26, out: 0.47, face: 'front', look: 'panel' },
  stall: { y: 2.12, w: 2, h: 0.42, out: 0.87, face: 'front', look: 'name' },
  // Clear of the cornices and window frames that stand out from the wall, which cut a line through the name.
  house: { y: 3.5, w: 4.4, h: 1.05, out: 3.74, face: 'front', look: 'name' }
}
/** A plate's words: "LABEL|VALUE", and "OLD>NEW" in the value is what the plate shows before and after its prop flips. */
export function cartoonPlateText(text: string, flipped: boolean): { head: string; value: string } {
  const [first, second] = text.split('|').map((part) => part.trim())
  const now = (part: string): string => { const sides = part.split('>'); return (sides.length > 1 ? sides[flipped ? sides.length - 1 : 0] : part).trim() }
  return second === undefined ? { head: '', value: now(first ?? '') } : { head: now(first), value: now(second) }
}
/**
 * Seconds since a prop's plate flipped to its second value, or -1 before: it flips when the first change on that prop
 * starts, in this or an earlier shot of the same set, and stays flipped. A change with equal from and to values is
 * enough, so the planner times a price drop to a word with the device it already has.
 */
export function cartoonFlipAt(plan: Pick<CartoonPlan, 'shots'>, setId: string, propId: string, t: number): number {
  let first = Infinity
  for (const shot of plan.shots) if (shot.set === setId) for (const c of shot.changes ?? []) if (c.target === propId) first = Math.min(first, c.start)
  return t >= first ? t - first : -1
}
/**
 * The built-in kite, in metres at scale 1 from the prop's base: the string comes down to hand height at the base and
 * the kite flies up and toward +x. One table for the 3D kit, the flat painter and the camera that keeps it in frame.
 */
export const CARTOON_KITE = { hand: 0.95, dx: 0.95, dy: 3, size: 0.78 }
/** 1 when a kite prop flies toward +x, -1 when it is turned round. */
export const cartoonKiteSide = (prop: Pick<CartoonProp, 'yaw'>): number => (Math.cos((prop.yaw * Math.PI) / 180) < 0 ? -1 : 1)
/** How high the built-in bird flies above its base, in metres at scale 1. */
export const CARTOON_BIRD_Y = 2.15
/** Paint over a prop's body colour: dazzle is the zig-zag camouflage of First World War ships. */
export const CARTOON_PATTERNS = ['none', 'dazzle', 'stripes', 'dots'] as const
export const CARTOON_SHAPES = ['box', 'cylinder', 'cone', 'sphere'] as const

export type CartoonSetting = (typeof CARTOON_SETTINGS)[number]
export type CartoonRegion = (typeof CARTOON_REGIONS)[number]
export type CartoonWeather = (typeof CARTOON_WEATHERS)[number]
export type CartoonDressing = (typeof CARTOON_DRESSING)[number]
export type CartoonLight = (typeof CARTOON_LIGHTS)[number]
export type CartoonFraming = (typeof CARTOON_FRAMINGS)[number]
export type CartoonMove = (typeof CARTOON_MOVES)[number]
export type CartoonView = (typeof CARTOON_VIEWS)[number]
export type CartoonArrowDir = (typeof CARTOON_ARROW_DIRS)[number]
export type CartoonTransition = (typeof CARTOON_TRANSITIONS)[number]
export type CartoonMode = (typeof CARTOON_MODES)[number]
export type CartoonHold = (typeof CARTOON_HOLDS)[number]
export type CartoonExpression = (typeof CARTOON_EXPRESSIONS)[number]
export type CartoonHat = (typeof CARTOON_HATS)[number]
export type CartoonBuild = (typeof CARTOON_BUILDS)[number]
export type CartoonFxKind = (typeof CARTOON_FX)[number]
export type CartoonPropKind = (typeof CARTOON_PROPS)[number]
export type CartoonShape = (typeof CARTOON_SHAPES)[number]
export type CartoonEase = (typeof CARTOON_EASES)[number]
export type CartoonPattern = (typeof CARTOON_PATTERNS)[number]
export type CartoonOutfit = (typeof CARTOON_OUTFITS)[number]
export type CartoonGlasses = (typeof CARTOON_GLASSES)[number]
export type CartoonMoustache = (typeof CARTOON_MOUSTACHES)[number]
export type CartoonCloth = (typeof CARTOON_CLOTHS)[number]
export type CartoonFigure = (typeof CARTOON_FIGURES)[number]
export const CARTOON_LABEL_STYLES = ['callout', 'tag'] as const
export type CartoonLabelStyle = (typeof CARTOON_LABEL_STYLES)[number]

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
  /** Beard colour; empty for none. */
  beard: string
  glasses: boolean
  /**
   * Seed of the head shape and proportions, set by the app per project so two stories never share the same faces. 0 in
   * casts saved before it existed, which keep the old per-actor shapes.
   */
  face: number
  /** Clothes for the role; absent in casts made before outfits existed, which read as plain. */
  outfit?: CartoonOutfit
  cloth?: CartoonCloth
  /** Second colour of the outfit: the print, the guard's shirt under the vest, the tie. */
  clothColor?: string
  /** An ID card on a lanyard, with the character's name on it. */
  lanyard?: boolean
  /** Set by the app from the project's look, never by the model. */
  figure?: CartoonFigure
  /** Frame of the glasses when glasses is true, and shape of the moustache when it has a colour. */
  glassesStyle?: CartoonGlasses
  moustacheStyle?: CartoonMoustache
  /** What the user said this person always has in hand (an envelope, files); fills shots where the plan holds nothing. */
  carry?: CartoonHold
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
  /**
   * Inside the body (an engine in a hull, a gear in a case): hidden by the shell in a normal view, left uncut in a
   * cutaway and drawn solid and glowing in x-ray. Absent in plans made before views existed.
   */
  inner?: boolean
}

export interface CartoonProp {
  /** Stable project-level vessel design; placement and prop IDs can differ between shots. */
  vesselId?: string
  vesselSeed?: number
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
  /** Metres above the ground: a ship's hull seen from underwater, a sign on a wall. 0 for nearly everything. */
  y: number
  /** Painted over the parts in the prop's body colour. */
  pattern: CartoonPattern
}

export interface CartoonSet {
  id: string
  setting: CartoonSetting
  /** Filled in around the action by the engine; false leaves only the props below. */
  scenery: boolean
  props: CartoonProp[]
  region: CartoonRegion
  weather: CartoonWeather
  dressing: CartoonDressing[]
  /**
   * Seed of the scenery (which houses, colours, where the trees stand), set by the app per project and place, so the
   * same place looks the same in every clip of one story and different in the next story. 0 in plans made before it.
   */
  variant: number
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
  /** Height in metres of the seat this person sits on, set by the plan reader (seatActors); absent when they sit on the ground. */
  seat?: number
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
  /** Clothes for this shot only (a T-shirt at home, the uniform at work); 'same' keeps the cast's. */
  outfit?: CartoonOutfit | 'same'
  role?: (typeof CARTOON_ROLES)[number]
  /** Actor or prop to attend to; an empty target leaves the actor looking forward. */
  lookAt?: string
  /** Non-overlapping performances within a shot, timed to narration rather than repeated for the entire shot. */
  actions?: CartoonActionCue[]
}

export interface CartoonActionCue {
  start: number
  end: number
  action: (typeof CARTOON_ACTIONS)[number]
  target: string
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

/**
 * A prop changing over time inside one shot: a bubble swelling, a water column rising, a hull tilting as it breaks.
 * Before `start` the prop holds the from values, after `end` the to values. A change holds only in its own shot, so a
 * later shot that keeps the new state repeats it with equal from and to.
 */
export interface CartoonChange {
  /** Prop id in the shot's set. */
  target: string
  start: number
  end: number
  ease: CartoonEase
  /** Uniform size multiplier on top of the prop's own scale. */
  fromScale: number
  toScale: number
  /** Extra vertical stretch, for something rising out of the ground or water. */
  fromHeight: number
  toHeight: number
  /** Metres up (negative sinks). */
  fromLift: number
  toLift: number
  /** Degrees of lean toward +x, about the prop's base. */
  fromTilt: number
  toTilt: number
  /**
   * Metres from the prop's own x and z: a torpedo running at a ship, a shell flying, a car driving off. Absent in plans
   * made before travel existed, which read as 0.
   */
  fromX: number
  toX: number
  fromZ: number
  toZ: number
}

/** A force or direction drawn as a glowing arrow on a prop or actor, growing in on the word that names it. */
export interface CartoonArrow {
  /** Actor or prop id; empty uses the shot's subject. */
  target: string
  dir: CartoonArrowDir
  /** Short name of the force, at most a few words, in the narration language; empty for none. */
  label: string
  color: string
  at: number
  /** Multiplier on the length the engine picks from the target's size. */
  size: number
}

/** A callout pill with a leader line pointing at a prop or actor, drawn over the picture. */
export interface CartoonLabel {
  target: string
  text: string
  at: number
  /** Where on the target the pointer lands, as a share of its height: 0 bottom, 0.5 middle, 1 top. */
  y: number
  /**
   * callout is a dark pill with a leader line; tag is a gold tag hanging on a string over a person's head (a salary, a
   * price, a role), sized with distance like a thing in the scene. Absent in plans made before tags: callout.
   */
  style?: CartoonLabelStyle
}

export interface CartoonTow {
  from: string
  to: string
  start: number
  end: number
  fromAnchor: 'auto' | 'bow' | 'stern' | 'port' | 'starboard'
  toAnchor: 'auto' | 'bow' | 'stern' | 'port' | 'starboard'
  slack: number
}

export interface CartoonShot {
  /** Speech and thought bubbles, tags, charts and notes drawn over the picture (shared/cartoonCards.ts). */
  cards?: CartoonCard[]
  /** The flat look's plain stages: a spotlight, a chalkboard or paper instead of the place; 'scene' or unset is the place. */
  backdrop?: CartoonBackdrop
  /** A flexible line attached to moving vessel deck fittings. */
  tows?: CartoonTow[]
  /** Timed messaging insert, drawn by the same engine in preview and export. */
  chat?: CartoonChat | null
  /** Automatic workplace life can be reduced or explicitly removed for private/empty scenes. */
  activity?: (typeof CARTOON_ACTIVITIES)[number]
  start: number
  end: number
  set: string
  light: CartoonLight
  framing: CartoonFraming
  /** Actor or prop id the camera frames; empty frames the middle of the action. */
  subject: string
  /**
   * Actor seen from behind in the foreground: the camera stands just behind their shoulder looking at the subject, so
   * they show as a big soft-focused back at the frame's edge. Empty for none. Never the subject.
   */
  over: string
  /** The camera travels with this person for the whole shot (null for none); it replaces the angle and the over-the-shoulder actor. */
  follow?: CartoonFollow | null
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
  /** Props that grow, rise or lean during the shot. */
  changes: CartoonChange[]
  /** Camera move over the shot; hold for plans made before moves existed. */
  move: CartoonMove
  /** How the subject prop is shown; only a prop subject can be cut, pulled apart or turned to glass. */
  view: CartoonView
  /** Seconds at which the view opens (the cut slides in, the parts fly apart). */
  viewAt: number
  arrows: CartoonArrow[]
  labels: CartoonLabel[]
  /** Why this camera, in terms of the narration it illustrates. Shown to the user, never drawn. */
  reason: string
}

export interface CartoonPlan {
  /** 'flat' draws the plan with the 2D painter instead of the 3D world; the plan data is the same. */
  style?: 'flat'
  title: string
  duration: number
  cast: CartoonCharacter[]
  sets: CartoonSet[]
  shots: CartoonShot[]
}

/** A saved plan and the narration it was timed against, so a changed script can be told from a changed voice. */
export interface CartoonDraft {
  /** "Ubah lewat chat" turns since the scene was composed, oldest first. */
  edits?: CartoonEditTurn[]
  /** True when a chat edit can be taken back. Never saved; read from the edit history beside the draft. */
  canUndo?: boolean
  /** Scoped reference selection at planning time; changed evidence makes the draft stale. */
  referenceRevision?: string
  plan: CartoonPlan
  direction: string
  narration: string
  stale?: boolean
  /** How the narration lines were timed: measured from the voice, or estimated until a voice exists. Never saved. */
  timing?: string
  /** The storytelling camera preset the scene was directed with, and why it was chosen. */
  preset?: string
  presetReason?: string
}

/** A hand-picked camera for one shot, from the shot list. */
export interface CartoonShotCamera {
  framing: CartoonFraming
  move: CartoonMove
  view: CartoonView
  /** Leave out to keep the shot's follow as it is; null stops following. */
  follow?: CartoonFollow | null
}

/** A follow only makes sense on someone in the shot; anything else is no follow. */
export function readFollow(value: unknown, actors: readonly { id: string }[]): CartoonFollow | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const v = value as Record<string, unknown>
  const target = typeof v.target === 'string' ? v.target : ''
  if (!actors.some((a) => a.id === target)) return null
  return { target, mode: CARTOON_FOLLOW_MODES.includes(v.mode as CartoonFollowMode) ? (v.mode as CartoonFollowMode) : 'behind' }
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
    beard: optionalColor(raw.beard),
    glasses: raw.glasses === true,
    face: Math.round(num(raw.face, 0, 9999, 0)),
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
    moustache: optionalColor(raw.moustache),
    outfit: pick(raw.outfit, CARTOON_OUTFITS, 'plain'),
    cloth: pick(raw.cloth, CARTOON_CLOTHS, 'none'),
    clothColor: color(raw.clothColor, '#f4f1ea'),
    lanyard: raw.lanyard === true,
    figure: pick(raw.figure, CARTOON_FIGURES, 'bean'),
    glassesStyle: pick(raw.glassesStyle, CARTOON_GLASSES, 'round'),
    moustacheStyle: pick(raw.moustacheStyle, CARTOON_MOUSTACHES, 'thick'),
    carry: pick(raw.carry, CARTOON_HOLDS, 'none')
  }
}

function readProp(raw: Record<string, unknown>, i: number): CartoonProp {
  return {
    id: id(raw.id) || `benda${i + 1}`,
    kind: pick(raw.kind, CARTOON_PROPS, 'crate'),
    vesselId: id(raw.vesselId),
    vesselSeed: typeof raw.vesselSeed === 'number' && Number.isFinite(raw.vesselSeed) ? raw.vesselSeed >>> 0 : undefined,
    y: num(raw.y, -10, 40, 0),
    pattern: pick(raw.pattern, CARTOON_PATTERNS, 'none'),
    x: num(raw.x, -AREA, AREA, 0),
    z: num(raw.z, -AREA, AREA, 0),
    yaw: num(raw.yaw, -360, 360, 0),
    scale: num(raw.scale, 0.2, 6, 1),
    color: optionalColor(raw.color),
    // A banner carries a two-line poster slogan and a plate a label with a value that may flip; a sign only a short label.
    text: text(raw.text, raw.kind === 'banner' || CARTOON_PLATES[String(raw.kind)] ? 60 : 40),
    parts: items(raw.parts, MAX_PARTS).map((p) => ({
      shape: pick(p.shape, CARTOON_SHAPES, 'box'),
      x: num(p.x, -12, 12, 0),
      y: num(p.y, -2, 24, 0.5),
      z: num(p.z, -12, 12, 0),
      w: num(p.w, 0.03, 24, 1),
      h: num(p.h, 0.03, 24, 1),
      d: num(p.d, 0.03, 24, 1),
      color: color(p.color, '#b7b4ad'),
      tilt: num(p.tilt, -180, 180, 0),
      inner: p.inner === true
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
      .sort((a, b) => a.at - b.at),
    outfit: pick(raw.outfit, [...CARTOON_OUTFITS, 'same'] as const, 'same'),
    role: pick(raw.role, CARTOON_ROLES, 'support'),
    lookAt: id(raw.lookAt),
    actions: items(raw.actions, 12).map((v) => ({
      start: num(v.start, start, end, start), end: num(v.end, start, end, end),
      action: pick(v.action, CARTOON_ACTIONS, 'stand'), target: id(v.target)
    })).sort((a, b) => a.start - b.start).reduce<CartoonActionCue[]>((out, cue) => {
      const from = Math.max(cue.start, out.at(-1)?.end ?? start)
      if (cue.end - from >= 1 / 30) out.push({ ...cue, start: from })
      return out
    }, [])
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
    const subject = id(s.subject), over = id(s.over)
    const set = sets.find((x) => x.id === s.set) ?? sets[0]
    const named = new Set([...actors.map((a) => a.id), ...set.props.map((p) => p.id)])
    // Cutting, pulling apart and x-ray act on a prop's parts; a person or the whole action has none to show.
    const viewProp = set.props.some((p) => p.id === subject)
    // An arrow or callout on someone not in the shot would point at empty space, so it falls back to the subject.
    const targetOf = (v: unknown): string => { const t = id(v); return t && named.has(t) ? t : '' }
    for (const a of actors) {
      if (a.id === subject) a.role = 'lead'
      a.lookAt = a.lookAt === a.id ? '' : targetOf(a.lookAt)
      a.actions = a.actions?.map((cue) => ({ ...cue, target: cue.target === a.id ? '' : targetOf(cue.target) }))
    }
    standClear(actors, set.props)
    const lookedPast = over && over !== subject ? actors.find((a) => a.id === over) : undefined
    if (lookedPast) faceSubject(lookedPast, subject, actors, set.props)
    return {
      start,
      end,
      activity: pick(s.activity, CARTOON_ACTIVITIES, 'auto'),
      chat: readCartoonChat(s.chat, start, end),
      cards: readCartoonCards(s.cards, start, end, new Set(actors.map((a) => a.id))),
      backdrop: pick(s.backdrop, CARTOON_BACKDROPS, 'scene'),
      tows: items(s.tows, 4).flatMap((link) => {
        const from = id(link.from), to = id(link.to), a = set.props.find((p) => p.id === from), b = set.props.find((p) => p.id === to)
        if (from === to || a?.kind !== 'tugboat' || !b || !isDetailedVessel(b.kind)) return []
        const begin = num(link.start, start, end, start), finish = num(link.end, begin, end, end)
        if (finish <= begin) return []
        const anchors = ['auto', 'bow', 'stern', 'port', 'starboard'] as const
        return [{ from, to, start: begin, end: finish, fromAnchor: pick(link.fromAnchor, anchors, 'auto'), toAnchor: pick(link.toAnchor, anchors, 'auto'), slack: num(link.slack, 0, 1.5, .15) }]
      }),
      set: setIds.has(s.set as string) ? (s.set as string) : sets[0].id,
      light: pick(s.light, CARTOON_LIGHTS, 'day'),
      framing: pick(s.framing, CARTOON_FRAMINGS, 'medium'),
      subject,
      // Only someone standing in the shot can be looked past, and nobody can be looked past at themselves.
      over: over && over !== subject && actors.some((a) => a.id === over) ? over : '',
      follow: readFollow(s.follow, actors),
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
      kicks: (Array.isArray(s.kicks) ? s.kicks : []).map((k) => num(k, start, end, start)).slice(0, 8),
      changes: readChanges(s.changes, start, end, set),
      move: pick(s.move, CARTOON_MOVES, 'hold'),
      view: viewProp ? pick(s.view, CARTOON_VIEWS, 'normal') : 'normal',
      viewAt: num(s.viewAt, start, end, Math.min(end, start + 0.4)),
      arrows: items(s.arrows, 6).map((a) => {
        const dir = pick(a.dir, CARTOON_ARROW_DIRS, 'up')
        return { target: targetOf(a.target), dir, label: text(a.label, 28), color: color(a.color, ARROW_COLOR[dir]), at: num(a.at, start, end, start), size: num(a.size, 0.3, 3, 1) }
      }),
      labels: items(s.labels, 10).flatMap((l) => {
        const words = text(l.text, 32), target = targetOf(l.target)
        // A tag hangs over a person; on a prop or on nothing it reads better as an ordinary callout.
        const style = pick(l.style, CARTOON_LABEL_STYLES, 'callout') === 'tag' && actors.some((a) => a.id === target) ? 'tag' as const : 'callout' as const
        return words ? [{ target, text: words, at: num(l.at, start, end, start), y: num(l.y, 0, 1, 0.5), style }] : []
      }).filter((l, k, all) => l.style === 'tag' ? all.findIndex((o) => o.style === 'tag' && o.target === l.target) === k : all.filter((o, j) => o.style !== 'tag' && j < k).length < 4),
      reason: text(s.reason, 200)
    }
  })
}

/**
 * Footprint of each built-in prop at scale 1 around its own base: half width (x), half depth (z), bottom and top. The
 * engine frames and clears the lens with it; the plan reader keeps people out of it.
 */
export const CARTOON_PROP_BOX: Record<string, [number, number, number, number]> = {
  house: [4.2, 3.8, 0, 9], tree: [2, 2, 0, 7], pine: [1.6, 1.6, 0, 8], palm: [1.8, 1.8, 0, 7.6], bush: [0.9, 0.9, 0, 1.4], hedge: [1.6, 0.6, 0, 1.4], rock: [1, 0.8, 0, 1.4],
  lamp: [0.32, 0.32, 0, 4.8], fence: [3.1, 0.1, 0, 1.1], crate: [0.5, 0.5, 0, 0.95], barrel: [0.4, 0.4, 0, 1], table: [0.9, 0.5, 0, 0.92], chair: [0.3, 0.3, 0, 1.2],
  bench: [0.95, 0.3, 0, 0.9], sign: [1, 0.1, 0, 2.3], tower: [3.1, 3.1, 0, 18.2], boat: [0.9, 3.2, 0, 4.5], car: [0.9, 2, 0, 1.6], cart: [0.78, 1.15, 0, 1.05],
  foodcart: [1, 0.45, 0, 2.3], stall: [1.4, 0.85, 0, 2.5], motorbike: [0.95, 0.3, 0, 1.15], bicycle: [0.85, 0.15, 0, 1], banner: [2.1, 0.1, 0, 3.3],
  warship: [2.3, 14, -1.2, 9.8], cargoship: [2.8, 16, -1.2, 10.3], submarine: [11.6, 1.2, 0, 6.3], periscope: [0.35, 0.36, 0, 3.6], torpedo: [3.6, 0.3, 0.7, 1.3],
  buoy: [0.6, 0.6, 0, 2.5], anchor: [1.2, 0.2, 0, 3.9],
  desk: [0.75, 0.4, 0, 1.3], cubicle: [0.95, 0.5, 0, 1.4], officechair: [0.32, 0.32, 0, 1.1], plant: [0.35, 0.35, 0, 1.3], screen: [0.85, 0.25, 0, 1.75],
  reception: [1.35, 0.45, 0, 1.15], dispenser: [0.2, 0.2, 0, 1.35], meetingtable: [2.15, 0.75, 0, 0.8],
  bossdesk: [1.1, 0.5, 0, 1.2], bookshelf: [0.9, 0.22, 0, 2.1], sofa: [1.05, 0.45, 0, 0.9], counter: [1.3, 0.35, 0, 1.4], fridge: [0.38, 0.35, 0, 1.8],
  bed: [0.9, 1.05, 0, 0.75], wardrobe: [0.65, 0.3, 0, 2], fan: [0.25, 0.25, 0, 1.3], guardpost: [0.95, 0.95, 0, 2.6],
  truck: [1.15, 3.1, 0, 3.2], pickup: [1, 2.45, 0, 1.76], ambulance: [1.05, 2.8, 0, 2.5], excavator: [3.45, 1.3, 0, 4.2], log: [1.65, 0.3, 0, 0.6],
  mudflow: [2.6, 3.4, 0, 2.1],
  // Both are in the air (their bottoms are above head height), so nobody is pushed out from under them.
  kite: [1.75, 0.1, 1.7, 3.8], bird: [0.42, 0.2, 1.85, 2.5],
  priceboard: [1.15, 0.12, 0, 2.7], moneysack: [0.65, 0.55, 0, 1.6], piggybank: [0.85, 0.5, 0, 1.3], cashpile: [1.1, 0.5, 0, 2.05], chartbar: [0.65, 0.65, 0, 4.85]
}

/** A person the user designs in the Idea step: the look the engine draws, and who they are in the story for the model. */
export interface CartoonRosterPerson extends CartoonCharacter {
  role: string
}

/**
 * What the user decides before any scene is composed: the places the story may use (empty lets the model choose) and
 * the people in it. Kept in the project's editor settings and in the app's roster library, and read with the plan's
 * own clamps, so an imported file can never reach the renderer unchecked.
 */
export interface CartoonRoster {
  places: CartoonSetting[]
  cast: CartoonRosterPerson[]
  /** What stands around in each chosen place (things and atmosphere), so two offices in two stories look different. */
  notes?: Partial<Record<CartoonSetting, string>>
}

export const CARTOON_ROSTER_MAX_PLACES = 8
export const CARTOON_PLACE_NOTE_MAX = 200

export function readCartoonRoster(value: unknown): CartoonRoster {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const places = (Array.isArray(raw.places) ? raw.places : []).filter((p, k, all): p is CartoonSetting => CARTOON_SETTINGS.includes(p as CartoonSetting) && all.indexOf(p) === k).slice(0, CARTOON_ROSTER_MAX_PLACES)
  const cast = items(raw.cast, MAX_CAST)
    .map((c, i) => ({ ...readCharacter(c, i), role: text(c.role, 80) }))
    .filter((c, i, all) => c.name && all.findIndex((o) => o.id === c.id) === i)
  const rawNotes = (raw.notes && typeof raw.notes === 'object' ? raw.notes : {}) as Record<string, unknown>
  const notes = Object.fromEntries(places.map((p) => [p, text(rawNotes[p], CARTOON_PLACE_NOTE_MAX)]).filter(([, n]) => n))
  return { places, cast, ...(Object.keys(notes).length ? { notes } : {}) }
}

/**
 * Turns the model's roster into a roster the panel can show. Facial hair is a yes/no for the model and takes the hair
 * colour here, as it does when the user picks it; ids are fresh so a suggestion never collides with saved people.
 */
export function readSuggestedRoster(value: unknown, salt: string): CartoonRoster {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const spots = items(raw.places, CARTOON_ROSTER_MAX_PLACES).filter((p) => CARTOON_SETTINGS.includes(p.setting as CartoonSetting))
  const hairlike = ['hair', 'spiky', 'longhair', 'bun']
  const cast = items(raw.cast, MAX_CAST).map((c, i) => {
    const person = readCharacter({ ...c, moustache: '', beard: '', id: `ai${salt}${i}` }, i)
    const hair = hairlike.includes(person.hat) ? person.hatColor : '#2b211c'
    return { ...person, role: text(c.role, 80), ...(c.moustache === true ? { moustache: hair } : {}), ...(c.beard === true ? { beard: hair } : {}) }
  })
  return readCartoonRoster({
    places: spots.map((p) => p.setting),
    notes: Object.fromEntries(spots.map((p) => [p.setting, p.around])),
    cast
  })
}



/** A prop's box in its own frame (before yaw and scale), from its kind or its parts. */
export function cartoonPropBox(prop: Pick<CartoonProp, 'kind' | 'parts'>): { cx: number; cz: number; hx: number; hz: number; y0: number; y1: number } {
  if (isDetailedVessel(prop.kind)) {
    const size = VESSEL_SIZE[prop.kind]
    return { cx: 0, cz: 0, hx: size.width / 2 + .05, hz: size.length / 2, y0: size.bottom, y1: size.top }
  }
  if (prop.kind === 'custom' && prop.parts.length) {
    const x0 = Math.min(...prop.parts.map((p) => p.x - p.w / 2)), x1 = Math.max(...prop.parts.map((p) => p.x + p.w / 2))
    const z0 = Math.min(...prop.parts.map((p) => p.z - p.d / 2)), z1 = Math.max(...prop.parts.map((p) => p.z + p.d / 2))
    return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, y0: Math.min(...prop.parts.map((p) => p.y - p.h / 2)), y1: Math.max(...prop.parts.map((p) => p.y + p.h / 2)) }
  }
  const [hx, hz, y0, y1] = CARTOON_PROP_BOX[prop.kind] ?? [0.75, 0.75, 0, 1.5]
  return { cx: 0, cz: 0, hx, hz, y0, y1 }
}

/** Only a trunk or a post is in the way of someone standing under a tree, a lamp or a sign; not the canopy. */
const STAND_BOX: Partial<Record<CartoonPropKind, number>> = { tree: 0.45, pine: 0.4, palm: 0.35, lamp: 0.25, sign: 0.25 }
/** Room kept between a person and the prop they stand by, so the flat figure never cuts into it. */
const STAND_GAP = 0.35

/**
 * Moves anyone standing inside a prop to its nearest side. A model often puts a seller "at" the cart's middle, which
 * drew a head floating over a box: the body was inside it. Walks keep their line; only the two ends move.
 */
function standClear(actors: CartoonActor[], props: CartoonProp[]): void {
  const solid = props.filter((p) => {
    const b = cartoonPropBox(p), bottom = (p.y ?? 0) + b.y0 * p.scale, top = (p.y ?? 0) + b.y1 * p.scale
    // Something floating overhead or lying flat on the ground is no obstacle to stand on or under.
    return bottom < 1.6 && top > 0.25 && !['tugboat', 'warship', 'cargoship', 'submarine'].includes(p.kind)
  })
  const clear = (x: number, z: number): [number, number] => {
    for (const p of solid) {
      const b = cartoonPropBox(p), trunk = STAND_BOX[p.kind]
      const hx = (trunk ?? b.hx) * p.scale + STAND_GAP, hz = (trunk ?? b.hz) * p.scale + STAND_GAP
      const yaw = (p.yaw * Math.PI) / 180, c = Math.cos(yaw), s = Math.sin(yaw)
      const ox = trunk ? 0 : b.cx * p.scale, oz = trunk ? 0 : b.cz * p.scale
      // Into the prop's own frame (yaw turns +z toward +x).
      const dx = x - p.x, dz = z - p.z, lx = dx * c - dz * s - ox, lz = dx * s + dz * c - oz
      if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) continue
      // Out through the nearest side. Someone in the middle of a food cart or a stall is its seller and goes behind the
      // counter (-z); anywhere else they step toward the camera side (+z).
      const outX = hx - Math.abs(lx), outZ = hz - Math.abs(lz)
      const back = lz < 0 || (lz === 0 && (p.kind === 'foodcart' || p.kind === 'stall'))
      const nx = outX < outZ ? (lx < 0 ? -hx : hx) : lx, nz = outX < outZ ? lz : (back ? -hz : hz)
      const wx = nx + ox, wz = nz + oz
      x = p.x + wx * c + wz * s
      z = p.z - wx * s + wz * c
    }
    return [x, z]
  }
  for (const a of actors) {
    const moves = a.toX !== a.x || a.toZ !== a.z
    ;[a.x, a.z] = clear(a.x, a.z)
    if (moves) [a.toX, a.toZ] = clear(a.toX, a.toZ)
    else { a.toX = a.x; a.toZ = a.z }
  }
}

/**
 * Over the shoulder needs the near actor's back to the lens. A model often left them facing the camera, which put a
 * huge face in the corner of the frame instead of a soft shoulder.
 */
function faceSubject(near: CartoonActor, subject: string, actors: CartoonActor[], props: CartoonProp[]): void {
  const target = actors.find((a) => a.id === subject) ?? props.find((p) => p.id === subject)
  const tx = target ? target.x : actors.filter((a) => a !== near).reduce((n, a, _i, all) => n + a.x / all.length, 0)
  const tz = target ? target.z : actors.filter((a) => a !== near).reduce((n, a, _i, all) => n + a.z / all.length, 0)
  if (Math.hypot(tx - near.x, tz - near.z) < 0.5) return
  near.facing = Math.round((Math.atan2(tx - near.x, tz - near.z) * 180) / Math.PI)
}

/** Up reads as lift or buoyancy, down as weight: the colours people already know from physics diagrams. */
const ARROW_COLOR: Record<CartoonArrowDir, string> = { up: '#35c3ff', down: '#ff5a4f', left: '#ffd23f', right: '#ffd23f', inward: '#7fe0ff' }

/** Only props of the shot's own set can change; a size of 0 would hide a prop the camera may be aiming at. */
function readChanges(raw: unknown, start: number, end: number, set: CartoonSet): CartoonChange[] {
  const props = new Set(set.props.map((p) => p.id))
  return items(raw, 8).flatMap((c) => {
    const target = id(c.target)
    if (!props.has(target)) return []
    const from = num(c.start, start, end, start)
    const scale = (v: unknown): number => num(v, 0.05, 6, 1)
    return [{
      target,
      start: from,
      end: num(c.end, from, end, Math.min(end, from + 1)),
      ease: pick(c.ease, CARTOON_EASES, 'smooth'),
      fromScale: scale(c.fromScale), toScale: scale(c.toScale),
      fromHeight: scale(c.fromHeight), toHeight: scale(c.toHeight),
      fromLift: num(c.fromLift, -20, 40, 0), toLift: num(c.toLift, -20, 40, 0),
      fromTilt: num(c.fromTilt, -180, 180, 0), toTilt: num(c.toTilt, -180, 180, 0),
      fromX: num(c.fromX, -2 * AREA, 2 * AREA, 0), toX: num(c.toX, -2 * AREA, 2 * AREA, 0),
      fromZ: num(c.fromZ, -2 * AREA, 2 * AREA, 0), toZ: num(c.toZ, -2 * AREA, 2 * AREA, 0)
    }]
  })
}

const EASE: Record<CartoonEase, (u: number) => number> = {
  smooth: (u) => u * u * u * (u * (6 * u - 15) + 10),
  // Fast then settling, like gas swelling or a plume rising: most of the change lands on the word, then it rests.
  out: (u) => 1 - Math.pow(1 - u, 4),
  in: (u) => u * u * u,
  // Overshoots by about 10 percent and settles back, for something that bursts into place.
  pop: (u) => 1 + 2.70158 * Math.pow(u - 1, 3) + 1.70158 * Math.pow(u - 1, 2)
}

/** A prop's change state at time t in a shot; identity when nothing changes it. Shared so tests and the engine agree. */
export function propChangeAt(shot: Pick<CartoonShot, 'changes'>, target: string, t: number): { scale: number; height: number; lift: number; tilt: number; x: number; z: number } {
  const list = (shot.changes ?? []).filter((c) => c.target === target).sort((a, b) => a.start - b.start)
  if (!list.length) return { scale: 1, height: 1, lift: 0, tilt: 0, x: 0, z: 0 }
  const c = t < list[0].start ? list[0] : [...list].reverse().find((x) => x.start <= t)!
  const span = c.end - c.start
  const k = t < c.start ? 0 : span > 0 ? EASE[c.ease](Math.min(1, (t - c.start) / span)) : 1
  const lerp = (a: number, b: number): number => a + (b - a) * k
  return { scale: Math.max(0.01, lerp(c.fromScale, c.toScale)), height: Math.max(0.01, lerp(c.fromHeight, c.toHeight)), lift: lerp(c.fromLift, c.toLift), tilt: lerp(c.fromTilt, c.toTilt),
    x: lerp(c.fromX ?? 0, c.toX ?? 0), z: lerp(c.fromZ ?? 0, c.toZ ?? 0) }
}

/** Turns untrusted JSON into a plan the engine can always draw. Throws only when nothing usable came back. */
/** Places where things rightly hang in mid-water or mid-air. */
const NO_GROUND: readonly CartoonSetting[] = ['ocean', 'underwater', 'deck', 'space']
/** Walls of the indoor places, as the planner is told them: farthest x on both sides, back z, front z (99 where there is none). */
const WALLS: Partial<Record<CartoonSetting, [number, number, number]>> = {
  room: [8, -8, 8], office: [9, -10, 7], bossroom: [7, -8, 5], pantry: [6, -6, 5], bedroom: [4.5, -5, 4], meeting: [6, -7, 99], lobby: [99, -11, 99]
}

/**
 * Nothing hovers: models lift props with y as if it were "height of the interesting part" (a sign at eye level, a box
 * above a table), which leaves posts and parcels hanging in the air. A lifted prop stays where it is only when
 * something carries it: another prop under or beside it that reaches its underside (a table, a wall, a gate), a shot
 * that animates it, or, for a custom prop, a person standing at it (held up or shown) or a place high in the sky.
 * Otherwise it comes down onto whatever is below it, or onto the ground.
 */
function settleProps(sets: CartoonSet[], shots: CartoonShot[]): void {
  for (const set of sets) {
    if (NO_GROUND.includes(set.setting)) continue
    const walls = WALLS[set.setting]
    const own = shots.filter((s) => s.set === set.id)
    const animated = new Set(own.flatMap((s) => (s.changes ?? []).map((c) => c.target)))
    const people = own.flatMap((s) => s.actors.flatMap((a) => [[a.x, a.z], [a.toX, a.toZ]]))
    for (const prop of set.props) {
      const lift = prop.y ?? 0
      if (lift <= 0.05 || isDetailedVessel(prop.kind) || animated.has(prop.id)) continue
      const box = cartoonPropBox(prop), bottom = lift + box.y0 * prop.scale
      if (bottom <= 0.2) continue
      const held = prop.kind === 'custom' && (bottom > 2.6 || people.some(([x, z]) => Math.hypot(x - prop.x, z - prop.z) < 0.8))
      // A picture, a clock or a shelf against a wall of the room hangs on it.
      if (prop.kind === 'custom' && walls && (Math.abs(prop.x) > walls[0] - 0.7 || prop.z < walls[1] + 0.7 || prop.z > walls[2] - 0.7)) continue
      let below = 0, rest = 0
      const tops: number[] = []
      for (const other of set.props) {
        if (other === prop) continue
        const b = cartoonPropBox(other), yaw = (other.yaw * Math.PI) / 180, c = Math.cos(yaw), s = Math.sin(yaw)
        const dx = prop.x - other.x, dz = prop.z - other.z
        // Into the other prop's own frame (yaw turns +z toward +x), with room for something hung on its side.
        const lx = dx * c - dz * s - b.cx * other.scale, lz = dx * s + dz * c - b.cz * other.scale
        if (Math.abs(lx) > b.hx * other.scale + 0.45 || Math.abs(lz) > b.hz * other.scale + 0.45) continue
        const top = (other.y ?? 0) + b.y1 * other.scale
        // Standing right over a surface with a finger of air between them: it rests there, whatever taller thing (a
        // chair back beside the table) stands near enough to count as a carrier.
        if (Math.abs(lx) <= b.hx * other.scale && Math.abs(lz) <= b.hz * other.scale && top < bottom - 0.02 && top >= bottom - 0.3) rest = Math.max(rest, top)
        if (top < bottom - 0.3) { below = Math.max(below, top); continue }
        // A custom shape may hang on anything taller (a clock on a wall). A sign has its own post, so it is carried only
        // when the post is planted in the thing (a board on top of a gate) and not when a wall rises past its board;
        // furniture and boxes must rest on the top itself.
        const reach = prop.kind === 'custom' ? Infinity : prop.kind === 'sign' || prop.kind === 'banner' ? lift + 1.75 * prop.scale : bottom + 0.6
        if (top <= reach) tops.push(top)
      }
      const post = prop.kind === 'sign' || prop.kind === 'banner'
      // A post-sign goes back to the ground rather than onto a chair or a fence below it.
      // Held up by the person beside it or high in the sky, unless something stands right under it within arm's reach:
      // the top parcel of a stack is on the stack, not in a hand.
      if (rest > 0 && !post) { prop.y = rest - box.y0 * prop.scale; continue }
      if (!tops.length && held && !(below > 0 && bottom - below <= 0.8)) continue
      if (!tops.length) prop.y = post ? 0 : Math.max(0, below - box.y0 * prop.scale)
      // Carried, but with a finger of air under it (a teapot 7 cm over the table, a board 26 cm over a roof): it comes
      // down onto the highest thing below it. Something taller beside it means it hangs there, and stays.
      else if (Math.max(...tops) < bottom - 0.02) prop.y = Math.max(...tops) - box.y0 * prop.scale
    }
  }
}

/** Things people sit on: seat height and how far in front of the prop's middle the sitter's card stands, in metres at scale 1. */
const SEATS: Partial<Record<CartoonPropKind, [number, number]>> = { chair: [0.5, 0.3], officechair: [0.5, 0.3], bench: [0.46, 0.26], sofa: [0.45, 0.3] }

/**
 * Whoever sits near a chair sits on it. Models put a sitting person about 0.7 m in front of the chair they mean (the
 * reader also keeps people out of a prop's footprint), so the chair stood empty behind someone sitting on the ground.
 * The sitter moves to the front edge of the nearest free seat within 1.4 m, on the side the seat faces, and gets its
 * height; the engine then draws them on it with their feet on the ground. The card stands at the front edge so the
 * seat never cuts across the body. Derived on every read, so old plans gain it too.
 */
function seatActors(sets: CartoonSet[], shots: CartoonShot[]): void {
  for (const shot of shots) {
    const seats = sets.find((s) => s.id === shot.set)?.props.filter((p) => SEATS[p.kind] && (p.y ?? 0) < 0.2) ?? []
    const taken = new Set<string>()
    for (const actor of shot.actors) {
      delete actor.seat
      if (actor.mode !== 'sit' || Math.hypot(actor.toX - actor.x, actor.toZ - actor.z) > 0.3) continue
      let best: { x: number; z: number; d: number; key: string; height: number } | null = null
      for (const seat of seats) {
        const [height, front] = SEATS[seat.kind]!, yaw = (seat.yaw * Math.PI) / 180, c = Math.cos(yaw), s = Math.sin(yaw)
        const dx = actor.x - seat.x, dz = actor.z - seat.z
        // Along a bench or sofa the sitter keeps their place; a chair has one place.
        const room = Math.max(0, cartoonPropBox(seat).hx - 0.35)
        const lx = Math.max(-room, Math.min(room, (dx * c - dz * s) / seat.scale))
        const x = seat.x + (lx * c + front * s) * seat.scale, z = seat.z + (-lx * s + front * c) * seat.scale
        const key = `${seat.id}:${Math.round(lx / 0.6)}`, d = Math.hypot(actor.x - x, actor.z - z)
        if (d <= 1.4 && !taken.has(key) && (!best || d < best.d)) best = { x, z, d, key, height: height * seat.scale }
      }
      if (!best) continue
      taken.add(best.key)
      actor.x = actor.toX = best.x
      actor.z = actor.toZ = best.z
      actor.seat = best.height
    }
  }
}

/**
 * A kite flies over the people standing with its flyer, not away from them. Planners put its base on the flyer's outer
 * side and left it flying outward, so a narrow vertical frame had to grow until everyone in it was small, or cut the
 * kite at its edge. Whoever stands within 0.6 m of the base is the flyer; the others decide the side.
 */
function aimKites(sets: CartoonSet[], shots: CartoonShot[]): void {
  for (const set of sets) for (const prop of set.props) {
    if (prop.kind !== 'kite') continue
    const others = shots.filter((s) => s.set === set.id).flatMap((s) => s.actors)
      .filter((a) => a.role !== 'background').map((a) => a.x - prop.x).filter((d) => Math.abs(d) > 0.6 && Math.abs(d) < 3.5)
    if (!others.length) continue
    const mean = others.reduce((n, d) => n + d, 0) / others.length
    if (Math.abs(mean) > 0.2) prop.yaw = mean < 0 ? 180 : 0
  }
}

export function readCartoonPlan(value: unknown, duration: number): CartoonPlan {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const seconds = num(duration, 0.3, CARTOON_MAX_SECONDS, 0.3)
  const cast = items(raw.cast, MAX_CAST).map(readCharacter).filter((c, i, all) => all.findIndex((o) => o.id === c.id) === i)
  const sets: CartoonSet[] = items(raw.sets, MAX_SETS).map((s, i) => ({
    id: id(s.id) || `tempat${i + 1}`,
    setting: pick(s.setting, CARTOON_SETTINGS, 'town'),
    // Always filled: models switched the surroundings off at random, which left people on a bare plain to the horizon.
    scenery: true,
    props: items(s.props, MAX_PROPS).map(readProp),
    region: pick(s.region, CARTOON_REGIONS, 'european'),
    weather: pick(s.weather, CARTOON_WEATHERS, 'clear'),
    dressing: (Array.isArray(s.dressing) ? s.dressing : []).filter((d, k, all): d is CartoonDressing => CARTOON_DRESSING.includes(d as CartoonDressing) && all.indexOf(d) === k).slice(0, 5),
    variant: Math.round(num(s.variant, 0, 9999, 0))
  }))
  if (!sets.length) throw new Error('AI belum menyusun tempat untuk adegan ini. Coba lagi.')
  const shots = readShots(raw.shots, seconds, sets, cast)
  if (!shots.length) throw new Error('AI belum menyusun shot untuk adegan ini. Coba lagi.')
  settleProps(sets, shots)
  seatActors(sets, shots)
  aimKites(sets, shots)
  return { ...(raw.style === 'flat' ? { style: 'flat' as const } : {}), title: text(raw.title, 160) || 'Motion kartun 3D', duration: seconds, cast, sets, shots }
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
      chat: retimeCartoonChat(s.chat, k),
      cards: retimeCartoonCards(s.cards, k),
      tows: (s.tows ?? []).map((link) => ({ ...link, start: at(link.start), end: at(link.end) })),
      start: at(s.start),
      end: i === plan.shots.length - 1 ? duration : at(s.end),
      actors: s.actors.map((a) => ({ ...a, moveStart: at(a.moveStart), moveEnd: at(a.moveEnd), faces: a.faces.map((f) => ({ ...f, at: at(f.at) })),
        actions: (a.actions ?? []).map((cue) => ({ ...cue, start: at(cue.start), end: at(cue.end) })) })),
      fx: s.fx.map((f) => ({ ...f, at: at(f.at) })),
      kicks: s.kicks.map(at),
      changes: (s.changes ?? []).map((c) => ({ ...c, start: at(c.start), end: at(c.end) })),
      viewAt: at(s.viewAt ?? s.start),
      arrows: (s.arrows ?? []).map((a) => ({ ...a, at: at(a.at) })),
      labels: (s.labels ?? []).map((l) => ({ ...l, at: at(l.at) }))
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
  hat: enumOf(CARTOON_HATS), hatColor: STRING, dress: STRING, moustache: STRING, beard: STRING, glasses: { type: 'boolean' },
  outfit: enumOf(CARTOON_OUTFITS), cloth: enumOf(CARTOON_CLOTHS), clothColor: STRING, lanyard: { type: 'boolean' },
  glassesStyle: enumOf(CARTOON_GLASSES), moustacheStyle: enumOf(CARTOON_MOUSTACHES)
})

const PROP_SCHEMA = object({
  id: STRING, vesselId: STRING, kind: enumOf(CARTOON_PROPS), x: NUMBER, y: NUMBER, z: NUMBER, yaw: NUMBER, scale: NUMBER, color: STRING, text: STRING, pattern: enumOf(CARTOON_PATTERNS),
  parts: arrayOf(object({ shape: enumOf(CARTOON_SHAPES), x: NUMBER, y: NUMBER, z: NUMBER, w: NUMBER, h: NUMBER, d: NUMBER, color: STRING, tilt: NUMBER, inner: { type: 'boolean' } }))
})

const SHOT_PROPS = {
  activity: enumOf(CARTOON_ACTIVITIES),
  start: NUMBER, end: NUMBER, set: STRING, light: enumOf(CARTOON_LIGHTS), framing: enumOf(CARTOON_FRAMINGS), subject: STRING, over: STRING,
  angle: NUMBER, roll: NUMBER, punch: { type: 'boolean' }, transition: enumOf(CARTOON_TRANSITIONS),
  actors: arrayOf(object({
    id: STRING, x: NUMBER, z: NUMBER, toX: NUMBER, toZ: NUMBER, moveStart: NUMBER, moveEnd: NUMBER, facing: NUMBER, mode: enumOf(CARTOON_MODES),
    tilt: NUMBER, hold: enumOf(CARTOON_HOLDS),
    faces: arrayOf(object({ at: NUMBER, expr: enumOf(CARTOON_EXPRESSIONS) })),
    outfit: enumOf([...CARTOON_OUTFITS, 'same']),
    role: enumOf(CARTOON_ROLES), lookAt: STRING,
    actions: arrayOf(object({ start: NUMBER, end: NUMBER, action: enumOf(CARTOON_ACTIONS), target: STRING }))
  })),
  crowds: arrayOf(object({ count: NUMBER, x: NUMBER, z: NUMBER, radius: NUMBER, mode: enumOf(CARTOON_MODES), expr: enumOf(CARTOON_EXPRESSIONS) })),
  fx: arrayOf(object({ kind: enumOf(CARTOON_FX), at: NUMBER, target: STRING, x: NUMBER, y: NUMBER, z: NUMBER, size: NUMBER })),
  kicks: arrayOf(NUMBER),
  changes: arrayOf(object({
    target: STRING, start: NUMBER, end: NUMBER, ease: enumOf(CARTOON_EASES),
    fromScale: NUMBER, toScale: NUMBER, fromHeight: NUMBER, toHeight: NUMBER, fromLift: NUMBER, toLift: NUMBER, fromTilt: NUMBER, toTilt: NUMBER,
    fromX: NUMBER, toX: NUMBER, fromZ: NUMBER, toZ: NUMBER
  })),
  move: enumOf(CARTOON_MOVES), view: enumOf(CARTOON_VIEWS), viewAt: NUMBER,
  follow: { anyOf: [{ type: 'null' }, object({ target: STRING, mode: enumOf(CARTOON_FOLLOW_MODES) })] },
  arrows: arrayOf(object({ target: STRING, dir: enumOf(CARTOON_ARROW_DIRS), label: STRING, color: STRING, at: NUMBER, size: NUMBER })),
  labels: arrayOf(object({ target: STRING, text: STRING, at: NUMBER, y: NUMBER, style: enumOf(CARTOON_LABEL_STYLES) })),
  tows: arrayOf(object({ from: STRING, to: STRING, start: NUMBER, end: NUMBER, fromAnchor: enumOf(['auto', 'bow', 'stern', 'port', 'starboard']), toAnchor: enumOf(['auto', 'bow', 'stern', 'port', 'starboard']), slack: NUMBER })),
  chat: { anyOf: [{ type: 'null' }, object({
    title: STRING, start: NUMBER, end: NUMBER, position: enumOf(['left', 'right', 'center']), mode: enumOf(['phone', 'panel']),
    messages: arrayOf(object({ sender: STRING, text: STRING, side: enumOf(['incoming', 'outgoing']), typingAt: NUMBER, at: NUMBER }))
  })] },
  reason: STRING
}
const SHOT_SCHEMA = object(SHOT_PROPS)
const SETS_SCHEMA = arrayOf(object({
  id: STRING, setting: enumOf(CARTOON_SETTINGS), region: enumOf(CARTOON_REGIONS), weather: enumOf(CARTOON_WEATHERS), dressing: arrayOf(enumOf(CARTOON_DRESSING)),
  scenery: { type: 'boolean' }, props: arrayOf(PROP_SCHEMA)
}))

export const CARTOON_PLAN_SCHEMA = object({
  title: STRING,
  cast: arrayOf(CHARACTER_SCHEMA),
  sets: SETS_SCHEMA,
  shots: arrayOf(SHOT_SCHEMA)
})

/** The flat look asks for its cards and backdrops too; the 3D looks keep the smaller schema they were tuned with. */
export const CARTOON_FLAT_PLAN_SCHEMA = object({
  title: STRING,
  cast: arrayOf(CHARACTER_SCHEMA),
  sets: SETS_SCHEMA,
  shots: arrayOf(object({ ...SHOT_PROPS, cards: CARTOON_CARD_SCHEMA, backdrop: enumOf(CARTOON_BACKDROPS) }))
})

/** A 3D look whose story preset tells part of the story in word cards (the parable preset): the 3D schema plus cards. */
export const CARTOON_CARD_PLAN_SCHEMA = object({
  title: STRING,
  cast: arrayOf(CHARACTER_SCHEMA),
  sets: SETS_SCHEMA,
  shots: arrayOf(object({ ...SHOT_PROPS, cards: CARTOON_CARD_SCHEMA }))
})

/**
 * The flat look's camera rules, applied after the model: a flat stage is always seen straight on, so a turned, rolled
 * or over-the-shoulder camera from a 3D habit would only push people off the painted ground. Marks the plan flat.
 */
export function flatDirection(plan: CartoonPlan): CartoonPlan {
  const framing = (f: CartoonFraming): CartoonFraming => (f === 'pov' || f === 'high' || f === 'low' ? 'full' : f === 'aerial' || f === 'top' ? 'wide' : f)
  return {
    ...plan, style: 'flat',
    shots: plan.shots.map((s) => ({ ...s, angle: 0, roll: 0, over: '', view: 'normal' as const, framing: framing(s.framing), move: s.move === 'orbit' || s.move === 'crane' ? 'push' as const : s.move }))
  }
}

/**
 * Props the flat painter has a hand-painted drawing for. Every other kind, and every custom prop, is painted flat from
 * its parts: leaving those out of the picture dropped exactly the objects a narration was about (a kite, its spool).
 */
export const CARTOON_FLAT_PROPS = ['motorbike', 'bicycle', 'car', 'table', 'desk', 'chair', 'officechair', 'bench', 'tree', 'palm', 'bush', 'plant', 'sign', 'banner', 'stall', 'foodcart', 'crate', 'lamp', 'house', 'fence', 'rock', 'bed', 'sofa', 'bookshelf', 'screen', 'dispenser', 'kite', 'bird'] as const

/**
 * Direction for the flat 2D look, modelled on flat explainer-story shorts: a side-on stage with painted places, big
 * round heads, one idea per short shot and the numbers and wishes of the story written on cards.
 */
export const CARTOON_FLAT_RULES = [
  'Flat 2D look: the scene is painted like a flat vector explainer cartoon and seen from the front, like a theatre stage. The camera always faces the stage straight on: angle 0, roll 0, over empty, never pov, aerial, top, orbit or crane; framing is wide, full, medium, closeup or extreme (the face), and move is hold, push, dollyIn, dollyOut or track (a sideways pan following a walker).',
  'Staging: everyone stands on one ground line. x is left (-) to right (+), from -4 to 4; z is depth from -1.5 (back) to 1 (front, slightly bigger). Two people talking stand 1.6 to 2.6 m apart and face each other (facing 90 is toward +x, -90 toward -x); a walker goes left or right with toX. The lead is the subject of most shots.',
  'Every place is alive: sets can carry dressing (flags, lanterns, palms, banana, poles, motorbikes, bicycles, benches, pots, stalls, carts) that the painter draws swaying and lit, and weather (cloudy, mist, rain, storm with lightning) that greys the sky; use them when the narration sets a mood (a festival gets flags and lanterns, a sad turn gets cloud or rain).',
  'Places are painted backdrops: countryside is rice fields under mountains (a farmer, a village story), village and town a lane of houses with palm trees and a road, market stalls, city towers, room or bedroom a dark room with a hanging lamp, office a light office wall, seaside, forest. Keep the same set for a run of shots and change place only when the story moves.',
  `Props: the place itself is painted, so add only the things the narration talks about, and always add those. Hand-painted kinds: ${CARTOON_FLAT_PROPS.join(', ')}. Every other built-in kind and every custom prop is painted flat from its parts, seen from the front: build a custom prop as a front silhouette of 2 to 8 parts, each at least 0.2 m big, laid out with x (across) and y (up), since depth hardly shows. Put a prop on the ground line next to the person who uses it, within 1.2 m of them and never at the same x, so both are in one picture (a motorbike the story is about, a table, a sign with a short word, the kite a child flies).`,
  'When frame is vertical the picture is narrow: two people in one shot stand 1 to 1.4 m apart, and a shot about something two people do together is framed full with subject empty so both of them and the thing are in it. The camera keeps in frame what a shot\'s people point at, look at or handle and what changes in it, so name those targets.',
  'backdrop switches a shot to a plain stage: spotlight (black stage with one cone of light on the subject: a decision, a wish, a big number, a time jump), board (a green chalkboard for counting, money, plans and charts: the lead stands small at one side and cards fill the board), paper (a plain warm page for sticky notes and comparisons). Use scene for everything else. About one shot in four uses one of these.',
  'Rhythm: one idea per shot, shots of 2 to 4 seconds following the narration line by line; transitions cut (most shots), glide into a new place (a short sideways slide), whip (a fast blurred swipe, for "besok paginya" or a sudden change) or fade (time passes). A new line of narration does not need a new place: stay in the same place and change the action (someone turns, points, the light changes) while the place still helps the story; change place only when the story moves. Camera pattern per shot: hold a moment, one move on the word that matters, hold. Closeups fill most of the frame with the face; never two wide shots in a row. Faces are simple and readable: smile, grin, smug, worried, sad, shock once on the twist, dazed when confused, relief at the end.',
  CARTOON_CARD_RULES
].join(' ')

/** The model's answer for "Saran AI" in the roster panel: places with what is around them, and the people. */
export const CARTOON_ROSTER_SCHEMA = object({
  places: arrayOf(object({ setting: enumOf(CARTOON_SETTINGS), around: STRING })),
  cast: arrayOf(object({
    name: STRING, role: STRING, build: enumOf(CARTOON_BUILDS), outfit: enumOf(CARTOON_OUTFITS), cloth: enumOf(CARTOON_CLOTHS), clothColor: STRING,
    jacket: STRING, pants: STRING, dress: STRING, skin: STRING, hat: enumOf(CARTOON_HATS), hatColor: STRING, glasses: { type: 'boolean' }, glassesStyle: enumOf(CARTOON_GLASSES),
    moustache: { type: 'boolean' }, moustacheStyle: enumOf(CARTOON_MOUSTACHES), beard: { type: 'boolean' }, lanyard: { type: 'boolean' }, carry: enumOf(CARTOON_HOLDS)
  }))
})

/** Direction for "Saran AI": a cast and places designed for this one story, not the same office every time. */
export const CARTOON_ROSTER_RULES = [
  'You are the production designer of a short narrated 3D cartoon. From the story, design its places and its people before any scene is directed.',
  'places: 2 to 5 settings the story really needs, in story order. around is one sentence in the target language naming 3 to 5 concrete things and the atmosphere of that place for THIS story (for example a boss\'s desk with a trophy, a "GAJIAN" calendar, blinds half closed), so this place looks different from the same place in another story.',
  'cast: 2 to 5 people. The first is the lead the story follows. Give each a short Indonesian-style name, role (one phrase: who they are in this story and their trait), and a look that tells them apart at a glance: different outfit, hair or hat, build and colours (hex like #2f6fb5).',
  'Pick accessories with a reason: glasses for the careful one, sunglasses for the show-off, a moustache or beard for an older boss, lanyard true for office staff.',
  'carry is the one object each person keeps in hand because of their role or the story (an envelope for the one who holds the secret, documents for the busy one, a tumbler, a lunchbox, a laptop); none when nothing fits.',
  'dress is a colour for a skirt or empty for trousers. moustache and beard are true or false.',
  'Never two people with the same outfit and colours. No real, famous or living people.'
].join(' ')

/** White round faces, the defining look of the classic history-cartoon style; applied to every character so a cast stays consistent. */
export const CLASSIC_SKIN = '#fbf8f2'

/** Extra direction for the classic look: punchier camera, attitude and period props. */
export const CARTOON_CLASSIC_RULES = 'Classic look: the app paints every face white, so ignore skin. Direct like a punchy history cartoon: mostly closeup, medium and low framings, a dutch roll of 4 to 8 degrees on drama, punch true on jokes, a hat or distinct hair on almost every character, one character leaning with attitude on the beat that is about them (tilt 8 to 15; everyone else 0) and carrying period props (cane, moneybag, suitcase, paper), golden light for warm or greedy moments, and a banner or sign whenever the story has a slogan, a price or a rule.'

/** The big faces: the everyday look keeps each person to one of them per scene, on its peak. */
const STRONG_FACES: Partial<Record<CartoonExpression, CartoonExpression>> = { shock: 'oh', laugh: 'grin', cry: 'sad', nervous: 'worried', pained: 'worried', dazed: 'worried' }
/** Places where coworkers belong in the background; a boss's office and a bedroom are private. */

/**
 * The everyday look's direction after the model: faces stay as quiet as the shorts it is modelled on, and every shot in
 * a workplace has people behind the lead. Models over-act when asked for expressions, and a bare office reads as a set,
 * so both are enforced here instead of hoped for. Only the shot data changes; the cast and the camera stay as planned.
 */
export function everydayDirection(plan: CartoonPlan): CartoonPlan {
  const used = new Set<string>()
  const shots = plan.shots.map((shot, index) => {
    const actors = shot.actors.map((a) => ({
      ...a,
      // A listener attends to the named person without copying their speech or gestures.
      lookAt: a.lookAt || a.actions?.find((cue) => cue.action === 'listen')?.target || '',
      faces: a.faces.map((f) => {
        // The source's neutral has heavy lids, which reads as grumpy on a round face; the calm face is the resting one.
        if (f.expr === 'neutral') return { ...f, expr: 'calm' as const }
        const milder = STRONG_FACES[f.expr]
        if (!milder) return f
        if (used.has(a.id)) return { ...f, expr: milder }
        used.add(a.id)
        return f
      })
    }))
    const setting = plan.sets.find((s) => s.id === shot.set)?.setting
    const quiet = shot.activity === 'quiet' || (shot.activity !== 'busy' && setting === 'meeting')
    const crowds = shot.activity === 'empty' ? [] : shot.crowds.map((c) => ({ ...c,
      expr: c.expr === 'neutral' || STRONG_FACES[c.expr] ? 'calm' as const : c.expr,
      mode: quiet && (c.mode === 'walk' || c.mode === 'march') ? setting === 'meeting' ? 'sit' as const : 'stand' as const : c.mode
    }))
    const room = setting ? OFFICE_ROOMS[setting] : undefined
    const close = shot.framing === 'pov' || shot.framing === 'insert' || shot.framing === 'macro'
    if (!room || close || shot.activity === 'empty' || crowds.some((c) => c.count > 0)) return { ...shot, actors, crowds }
    // Behind the subject as the camera sees it: the camera stands on the `angle` side of the subject.
    const lead = actors.find((a) => a.id === shot.subject) ?? actors[0]
    const sx = lead?.x ?? 0, sz = lead?.z ?? 0, rad = (shot.angle * Math.PI) / 180
    const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
    const [x0, x1, z0, z1] = room
    const at = (back: number, side: number) => ({
      x: Math.round(clamp(sx - Math.sin(rad) * back + Math.cos(rad) * side, x0, x1) * 10) / 10,
      z: Math.round(clamp(sz - Math.cos(rad) * back - Math.sin(rad) * side, z0, z1) * 10) / 10
    })
    const turn = index % 2 ? 1 : -1
    return {
      ...shot, actors,
      crowds: [
        { count: quiet ? 2 : 3, ...at(4.5, turn * 1.5), radius: 2.2, mode: quiet && setting === 'meeting' ? 'sit' as const : 'stand' as const, expr: 'calm' as const },
        ...(!quiet ? [{ count: setting === 'pantry' ? 1 : 2, ...at(6.5, 0), radius: 3, mode: 'walk' as const, expr: 'calm' as const }] : [])
      ]
    }
  })
  return { ...plan, shots }
}

/**
 * Extra direction for the everyday look (round white heads, real clothes, Indonesian workplaces): the camera, acting and
 * tags of the office-life shorts it is modelled on.
 */
export const CARTOON_DAILY_RULES = [
  'Everyday look: the app draws every character with a big white round head on a small body with stick legs, so ignore skin. Give each person an outfit for their role (outfit, cloth, clothColor, lanyard) and a distinct hair or hat: spiky or hair for young men, bald with side hair for older men, hijab, bun or longhair for women, security cap for a guard, helmet on a site.',
  'Places: office for the work floor (cubicles, monitors), lobby for arriving and leaving, meeting for meetings, bossroom when someone is called to the boss or the boss is alone, pantry for coffee breaks and gossip, bedroom for life at home or in a kos (payday, the end of the month, getting ready), parking only for the car park of an office tower (arriving by motorbike, the guard, going home). A story that is not about office life uses the place it happens in: village for a kampung, a lane or a house front, town for a street of houses and shops, market for stalls; never parking for a lane or a yard. Put a desk or table prop near anyone who works, and give them a hold: phone, laptop, folder, paper or cup.',
  'Camera: like office-life shorts. Mostly closeup and medium at eye level, facing the person (angle -25 to 25), each with move push or hold; a wide or high establishing shot whenever the story enters a new place; over the shoulder for two people talking; a 3 to 4 shot cut rhythm of 1.2 to 2.5 seconds.',
  'Acting is quiet, like real people at work, and follows the narration line by line. The resting face is calm (round eyes, small mouth). Mild feelings carry the story: oh for a small surprise or noticing something, smile_closed or smile when pleased, worried when unsure, tired when bored or worn out, sad when let down, smug when showing off, shy when caught. Change a face only on the word that gives the reason, 1 to 2 changes per person per shot, and hold it. shock, laugh, cry, nervous and pained are for the one peak of the scene: each person uses at most one of them per scene, on the climax word, and goes back to a mild face after it. Listeners react mildly (calm, oh, smile_closed).',
  'Real office life around the lead: the first person in userPeople (or the narrator\'s hero) is the lead in most shots. The place and narration decide the extras: a busy office/lobby/pantry/parking may have 2 to 5 coworkers and 1 or 2 quiet passers-by behind them; a meeting has seated listeners; private or explicitly empty rooms stay empty. Coworkers never stand between the camera and the lead. A named coworker the narration mentions has their own identity, reaction and tag, not an anonymous replacement.',
  'Tags: whenever the narration names an amount, a salary, a price or a role for a person, add a label with style tag on that person, at the word, with the short text exactly as people write it ("8,5 JT", "Rp 3 M", "UANG MAKAN", "BOS"). Keep the same tag on the same person in every later shot they appear in, from the shot start.'
].join(' ')

/** The storytelling formula of this format, measured on short animated stories. Facts still come from the research step. */
export const CARTOON_SCRIPT_RULES = [
  'This is a short animated story with cartoon characters, told by one narrator at a fast steady pace with almost no pauses.',
  'Open with a paradox stated as fact in the very first sentence, with no setup: someone did something that sounds impossible or dumb, with real stakes. The first sentence already shows who it is about and what they want.',
  'Then give the setting in one or two concrete lines (year, place, what people were proud of). The hook may be in the past tense; from the setting on, tell it in the present tense, as if it is happening now.',
  'Escalate over three to five beats, each a little bigger than the last, with one or two exaggeration jokes that rest on real facts. Every failed try costs something the viewer can see: a dent, a mess, a fall.',
  'Pivot to the real reason with a short spoken turn like "You see," in the narration language (in Indonesian "Soalnya," or "Ternyata,"), either right after the hook or at about 70 to 75 percent of the video, then one simple everyday analogy the viewer has felt themselves, then the consequence.',
  'The payoff comes from the real fact, never from luck. End on an ironic callback to the opening in one short line that leads straight back into the first sentence, so a replay feels like one loop. No subscribe request, no outro: the video ends on the last word.',
  'Every sentence must be easy to show literally with characters and props. Pick stories with a physical cause and effect.',
  'Never describe what the viewer can already see. Use plain spoken language and short sentences.'
].join(' ')

/** About this many seconds per scene: long enough for several shots, short enough to render and fix one at a time. */
export const CARTOON_SCENE_SEC = 10

/** Places with no sky to light up. */
const NO_LIGHTNING: readonly CartoonSetting[] = ['underwater', 'space']

/**
 * When lightning strikes in a storm: a fixed rhythm per shot (first strike soon after the cut, then every 2.6 to 3.6 s)
 * so the 3D and flat pictures and the thunder cue all read the same moments. Rooms get it too, through their windows.
 */
export function lightningStrikes(plan: CartoonPlan): number[] {
  const strikes: number[] = []
  plan.shots.forEach((shot, i) => {
    const set = plan.sets.find((s) => s.id === shot.set)
    if (set?.weather !== 'storm' || NO_LIGHTNING.includes(set.setting)) return
    const jitter = (n: number): number => { const v = Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v) }
    for (let t = shot.start + 0.3 + jitter(0) * 0.6, n = 1; t < shot.end - 0.3; t += 2.6 + jitter(n) * 1, n++) strikes.push(t)
  })
  return strikes
}

/** Brightness of the lightning at time t, 0 to 1: a bright flash, a dip, a second flash, then a fade. */
export function lightningAt(plan: CartoonPlan, t: number): number {
  let best = 0
  for (const at of lightningStrikes(plan)) {
    const dt = t - at
    if (dt < 0 || dt >= 0.55) continue
    best = Math.max(best, dt < 0.06 ? 1 : dt < 0.12 ? 0.25 : dt < 0.2 ? 0.85 : 0.85 * Math.pow(1 - (dt - 0.2) / 0.35, 2))
  }
  return best
}
