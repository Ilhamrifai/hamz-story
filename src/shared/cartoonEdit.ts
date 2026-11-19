import {
  CARTOON_DRESSING, CARTOON_FLAT_PROPS, CARTOON_FRAMINGS, CARTOON_FX, CARTOON_LIGHTS, CARTOON_MODES, CARTOON_MOVES, CARTOON_PROPS, CARTOON_REGIONS,
  CARTOON_FOLLOW_MODES, CARTOON_TRANSITIONS, CARTOON_WEATHERS, readCartoonPlan, type CartoonPlan
} from './cartoon'
import { CARTOON_BACKDROPS, CARTOON_CARD_ICONS, CARTOON_CARD_KINDS, CARTOON_CARD_POSITIONS, CARTOON_CARD_TONES, CARTOON_CARD_TRENDS } from './cartoonCards'

/**
 * "Ubah lewat chat": a short instruction ("bikin senja keemasan", "tambah perahu sama burung", "shot 2 lebih dekat")
 * becomes a small list of edits applied to the saved plan, not a new plan. Everything the instruction does not name
 * stays exactly as it was: people, marks, timing, faces and the shots nobody mentioned. A model asked to rewrite a
 * whole plan drifts on all of those, so it is only ever asked for the difference.
 */

/** One chat turn, kept with the draft so the panel shows the conversation and what each message changed. */
export interface CartoonEditTurn {
  text: string
  reply: string
  at: number
  /** False when the message asked for something an edit cannot do and the scene stayed as it was. */
  changed?: boolean
}

export interface CartoonEdit {
  reply: string
  light: { shots: number[]; value: (typeof CARTOON_LIGHTS)[number] }[]
  weather: { set: string; value: (typeof CARTOON_WEATHERS)[number] }[]
  places: { set: string; region: (typeof CARTOON_REGIONS)[number] | 'same'; add: (typeof CARTOON_DRESSING)[number][]; remove: (typeof CARTOON_DRESSING)[number][] }[]
  addProps: { set: string; kind: (typeof CARTOON_PROPS)[number]; x: number; z: number; scale: number; yaw: number; color: string; text: string }[]
  removeProps: { set: string; id: string }[]
  camera: { shot: number; framing: (typeof CARTOON_FRAMINGS)[number] | 'same'; move: (typeof CARTOON_MOVES)[number] | 'same'; turn: number; roll: number; transition: (typeof CARTOON_TRANSITIONS)[number] | 'same'; follow: string; followMode: (typeof CARTOON_FOLLOW_MODES)[number] }[]
  backdrop: { shot: number; value: (typeof CARTOON_BACKDROPS)[number] }[]
  addCards: { shot: number; kind: (typeof CARTOON_CARD_KINDS)[number]; at: number; end: number; text: string; icon: (typeof CARTOON_CARD_ICONS)[number]; icon2: (typeof CARTOON_CARD_ICONS)[number]; target: string; position: (typeof CARTOON_CARD_POSITIONS)[number]; tone: (typeof CARTOON_CARD_TONES)[number]; trend: (typeof CARTOON_CARD_TRENDS)[number] }[]
  clearCards: number[]
  addFx: { shot: number; kind: (typeof CARTOON_FX)[number]; at: number; target: string }[]
  crowds: { shot: number; count: number; mode: (typeof CARTOON_MODES)[number] }[]
}

const STRING = { type: 'string' }
const NUMBER = { type: 'number' }
const enumOf = (list: readonly string[]): object => ({ type: 'string', enum: list })
const object = (properties: Record<string, object>): object => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) })
const arrayOf = (of: object): object => ({ type: 'array', items: of })

export const CARTOON_EDIT_SCHEMA = object({
  reply: STRING,
  light: arrayOf(object({ shots: arrayOf(NUMBER), value: enumOf(CARTOON_LIGHTS) })),
  weather: arrayOf(object({ set: STRING, value: enumOf(CARTOON_WEATHERS) })),
  places: arrayOf(object({ set: STRING, region: enumOf([...CARTOON_REGIONS, 'same']), add: arrayOf(enumOf(CARTOON_DRESSING)), remove: arrayOf(enumOf(CARTOON_DRESSING)) })),
  addProps: arrayOf(object({ set: STRING, kind: enumOf(CARTOON_PROPS.filter((k) => k !== 'custom')), x: NUMBER, z: NUMBER, scale: NUMBER, yaw: NUMBER, color: STRING, text: STRING })),
  removeProps: arrayOf(object({ set: STRING, id: STRING })),
  camera: arrayOf(object({ shot: NUMBER, framing: enumOf([...CARTOON_FRAMINGS, 'same']), move: enumOf([...CARTOON_MOVES, 'same']), turn: NUMBER, roll: NUMBER, transition: enumOf([...CARTOON_TRANSITIONS, 'same']), follow: STRING, followMode: enumOf(CARTOON_FOLLOW_MODES) })),
  backdrop: arrayOf(object({ shot: NUMBER, value: enumOf(CARTOON_BACKDROPS) })),
  addCards: arrayOf(object({ shot: NUMBER, kind: enumOf(CARTOON_CARD_KINDS), at: NUMBER, end: NUMBER, text: STRING, icon: enumOf(CARTOON_CARD_ICONS), icon2: enumOf(CARTOON_CARD_ICONS), target: STRING, position: enumOf(CARTOON_CARD_POSITIONS), tone: enumOf(CARTOON_CARD_TONES), trend: enumOf(CARTOON_CARD_TRENDS) })),
  clearCards: arrayOf(NUMBER),
  addFx: arrayOf(object({ shot: NUMBER, kind: enumOf(CARTOON_FX), at: NUMBER, target: STRING })),
  crowds: arrayOf(object({ shot: NUMBER, count: NUMBER, mode: enumOf(CARTOON_MODES) }))
})

export function cartoonEditRules(flat: boolean): string {
  return [
    'You edit an existing motion-cartoon scene from one short instruction in Indonesian. Change ONLY what the instruction asks for and leave every other field empty: the scene, people, timing and unnamed shots stay exactly as they are.',
    'scene lists the current sets (id, setting, region, weather, dressing, props with id, kind, x, z) and shots (index from 1, start, end, set, light, framing, move, transition, subject, people with x and z, backdrop, cards); narration has the spoken lines with their times.',
    'Mood and time of day: light per shot (shots empty = every shot): day, golden (sunset, keemasan, sore), night (malam). weather per set: clear, cloudy (mendung), mist (berkabut), rain (hujan), storm (badai, petir, hujan deras).',
    `Decoration: places add or remove dressing (${CARTOON_DRESSING.join(', ')}) and can change region (same keeps it). addProps puts new things in a set: choose a kind${flat ? ` (the flat look has a hand-painted drawing for ${CARTOON_FLAT_PROPS.join(', ')}; prefer those, other kinds are painted from their parts)` : ''}, place it beside or behind the people (never on top of a person: keep at least 1 m from every person's x and z), keep it inside the set (x and z between -8 and 8${flat ? ', z between -3 and 0.8 in the flat look' : ''}), scale 1 normally, yaw in degrees, color as #rrggbb or empty, text for a sign or banner. removeProps takes the id of a prop from scene.`,
    `Camera per shot (shot is the index from 1): framing (wide, full, medium, closeup, extreme for the face${flat ? '' : ', low, high, aerial, top, pov, insert, macro'}) or same; move (hold, push, dollyIn, dollyOut, track${flat ? '' : ', orbit, crane, reveal'}) or same; turn is degrees to swing the camera round the subject (0 keeps it${flat ? '; always 0 in the flat look' : ''}); roll is a dutch tilt in degrees (0 = level${flat ? '; always 0 in the flat look' : ''}); transition into the shot (cut, glide, fade, flash, whip, snap) or same. "lebih dekat" means one framing tighter, "lebih jauh" or "lebih luas" one wider, "semua shot" means every shot. follow is the id of a person in that shot for the camera to ride with ("ikuti", "kamera mengikuti"), "none" to stop following, or "same"; followMode behind (dari belakang), front (dari depan), side (dari samping) or shoulder (lewat bahu)${flat ? '; the flat look pans with them whatever the mode' : ''}.`,
    `backdrop per shot: scene (the place), spotlight, board, paper${flat ? '' : ' (only meaningful in the flat look)'}. addCards adds speech or thought bubbles, tags, charts, notes, calendars, board lines, a book or a compare card to a shot (at and end in scene seconds inside that shot; target is a person id for bubbles); clearCards removes all cards of the listed shots.`,
    'addFx adds a short effect on a person or prop in a shot (burst, splash, puff, stars, ring, notes, creak) at a scene second. crowds sets the background people of a shot (count 0 removes them; mode stand or walk).',
    'reply is one short friendly Indonesian sentence saying exactly what you changed, in the user\'s words (for example "Langit jadi senja keemasan dan ada perahu di tepi laut."). If the instruction asks for something these edits cannot do (a new person, different words, a new story), leave the edits empty and say so kindly in reply, suggesting "Susun ulang" with that instruction.'
  ].join('\n')
}

/** The plan as the editor model sees it: enough to find what an instruction refers to, small enough to stay cheap. */
export function cartoonEditScene(plan: CartoonPlan): object {
  return {
    look: plan.style === 'flat' ? 'flat 2D' : '3D',
    people: plan.cast.map((c) => ({ id: c.id, name: c.name })),
    sets: plan.sets.map((s) => ({ id: s.id, setting: s.setting, region: s.region, weather: s.weather, dressing: s.dressing, props: s.props.map((p) => ({ id: p.id, kind: p.kind, x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 })) })),
    shots: plan.shots.map((s, i) => ({
      shot: i + 1, start: Math.round(s.start * 100) / 100, end: Math.round(s.end * 100) / 100, set: s.set, light: s.light, framing: s.framing, move: s.move, transition: s.transition,
      subject: s.subject, backdrop: s.backdrop ?? 'scene', people: s.actors.map((a) => ({ id: a.id, x: Math.round(a.x * 10) / 10, z: Math.round(a.z * 10) / 10 })),
      crowd: s.crowds.reduce((n, c) => n + c.count, 0), cards: (s.cards ?? []).map((c) => `${c.kind}${c.text ? `: ${c.text}` : ''}`)
    }))
  }
}

const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
const finite = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)

/**
 * Applies an edit to a plan and reads the result back through the plan reader, so an edit can never put anything into
 * the plan that a composed plan could not hold (unknown kinds, times outside a shot, cards for absent people).
 * Returns the plan and how many things changed, so an empty answer is told apart from a done one.
 */
export function applyCartoonEdit(plan: CartoonPlan, value: unknown): { plan: CartoonPlan; changes: number } {
  const edit = (value && typeof value === 'object' ? value : {}) as Partial<CartoonEdit>
  let changes = 0
  const shotAt = (n: unknown): number => Math.round(finite(n, 0)) - 1
  const sets = plan.sets.map((s) => ({ ...s, props: [...s.props], dressing: [...s.dressing] }))
  const shots = plan.shots.map((s) => ({ ...s, cards: [...(s.cards ?? [])], fx: [...s.fx], crowds: [...s.crowds] }))
  const setOf = (id: unknown): (typeof sets)[number] | undefined => sets.find((s) => s.id === id) ?? (sets.length === 1 ? sets[0] : undefined)

  for (const l of list<CartoonEdit['light'][number]>(edit.light)) {
    if (!CARTOON_LIGHTS.includes(l?.value)) continue
    const targets = list<number>(l.shots).map(shotAt).filter((i) => shots[i])
    for (const i of targets.length ? targets : shots.map((_, k) => k)) { shots[i].light = l.value; changes++ }
  }
  for (const w of list<CartoonEdit['weather'][number]>(edit.weather)) {
    const set = setOf(w?.set)
    if (set && CARTOON_WEATHERS.includes(w.value)) { set.weather = w.value; changes++ }
  }
  for (const p of list<CartoonEdit['places'][number]>(edit.places)) {
    const set = setOf(p?.set)
    if (!set) continue
    if (p.region !== 'same' && CARTOON_REGIONS.includes(p.region)) { set.region = p.region; changes++ }
    const remove = new Set(list<string>(p.remove))
    const before = set.dressing.length
    set.dressing = [...set.dressing.filter((d) => !remove.has(d)), ...list<(typeof CARTOON_DRESSING)[number]>(p.add).filter((d) => CARTOON_DRESSING.includes(d))]
      .filter((d, k, all) => all.indexOf(d) === k).slice(0, 5)
    changes += Math.abs(set.dressing.length - before) + list(p.add).length
  }
  for (const r of list<CartoonEdit['removeProps'][number]>(edit.removeProps)) {
    const set = setOf(r?.set)
    if (!set) continue
    const before = set.props.length
    set.props = set.props.filter((p) => p.id !== r.id)
    changes += before - set.props.length
  }
  for (const a of list<CartoonEdit['addProps'][number]>(edit.addProps)) {
    const set = setOf(a?.set)
    if (!set || !CARTOON_PROPS.includes(a.kind) || a.kind === 'custom') continue
    let n = set.props.length + 1
    while (set.props.some((p) => p.id === `hias${n}`)) n++
    set.props.push({ id: `hias${n}`, kind: a.kind, x: finite(a.x), y: 0, z: finite(a.z), yaw: finite(a.yaw), scale: finite(a.scale, 1) || 1, color: typeof a.color === 'string' ? a.color : '', text: typeof a.text === 'string' ? a.text : '', parts: [], pattern: 'none' })
    changes++
  }
  for (const c of list<CartoonEdit['camera'][number]>(edit.camera)) {
    const shot = shots[shotAt(c?.shot)]
    if (!shot) continue
    if (c.framing !== 'same' && CARTOON_FRAMINGS.includes(c.framing)) { shot.framing = c.framing; changes++ }
    if (c.move !== 'same' && CARTOON_MOVES.includes(c.move)) { shot.move = c.move; changes++ }
    if (c.transition !== 'same' && CARTOON_TRANSITIONS.includes(c.transition)) { shot.transition = c.transition; changes++ }
    if (finite(c.turn)) { shot.angle = shot.angle + finite(c.turn); changes++ }
    if (finite(c.roll)) { shot.roll = finite(c.roll); changes++ }
    if (c.follow === 'none' && shot.follow) { shot.follow = null; changes++ }
    else if (typeof c.follow === 'string' && c.follow !== 'same' && c.follow !== 'none' && shot.actors.some((a) => a.id === c.follow)) {
      shot.follow = { target: c.follow, mode: CARTOON_FOLLOW_MODES.includes(c.followMode) ? c.followMode : 'behind' }
      changes++
    }
    shot.reason = 'Diubah lewat chat.'
  }
  for (const b of list<CartoonEdit['backdrop'][number]>(edit.backdrop)) {
    const shot = shots[shotAt(b?.shot)]
    if (shot && CARTOON_BACKDROPS.includes(b.value)) { shot.backdrop = b.value; changes++ }
  }
  for (const i of list<number>(edit.clearCards).map(shotAt)) if (shots[i]?.cards.length) { changes += shots[i].cards.length; shots[i].cards = [] }
  for (const c of list<CartoonEdit['addCards'][number]>(edit.addCards)) {
    const shot = shots[shotAt(c?.shot)]
    if (!shot) continue
    // Read back below with the shot's own clamps; a card is only counted if it survives them.
    shot.cards.push(c as never)
    changes++
  }
  for (const f of list<CartoonEdit['addFx'][number]>(edit.addFx)) {
    const shot = shots[shotAt(f?.shot)]
    if (!shot || !CARTOON_FX.includes(f.kind)) continue
    shot.fx.push({ kind: f.kind, at: finite(f.at, shot.start), target: typeof f.target === 'string' ? f.target : '', x: 0, y: 1, z: 0, size: 1 })
    changes++
  }
  for (const c of list<CartoonEdit['crowds'][number]>(edit.crowds)) {
    const shot = shots[shotAt(c?.shot)]
    if (!shot) continue
    const count = Math.max(0, Math.min(12, Math.round(finite(c.count))))
    const lead = shot.actors.find((a) => a.id === shot.subject) ?? shot.actors[0]
    shot.crowds = count ? [{ count, x: lead?.x ?? 0, z: (lead?.z ?? 0) - 3, radius: 2.5, mode: CARTOON_MODES.includes(c.mode) ? c.mode : 'stand', expr: 'calm' }] : []
    shot.activity = count ? 'busy' : 'empty'
    changes++
  }
  const read = readCartoonPlan({ ...plan, sets, shots }, plan.duration)
  return { plan: plan.style ? { ...read, style: plan.style } : read, changes }
}
