/**
 * Explainer cards for the motion cartoon: speech and thought bubbles, a price or time tag, a chart that draws itself,
 * sticky notes, a season calendar, a line written on the board, an open book and a "this, not that" swap. They are the
 * flat-cartoon devices that carry numbers and wishes the narration names, drawn over the picture by the same engine in
 * preview and export, so they live in shared data rather than in either renderer.
 */

export const CARTOON_CARD_KINDS = ['speech', 'thought', 'tag', 'chart', 'note', 'calendar', 'line', 'book', 'compare'] as const
export type CartoonCardKind = (typeof CARTOON_CARD_KINDS)[number]

export const CARTOON_CARD_ICONS = [
  'none', 'money', 'coin', 'motorbike', 'scooter', 'car', 'house', 'rice', 'sack', 'phone', 'laptop', 'check', 'cross', 'question',
  'idea', 'clock', 'heart', 'book', 'gift', 'star', 'food', 'drop'
] as const
export type CartoonCardIcon = (typeof CARTOON_CARD_ICONS)[number]

export const CARTOON_CARD_POSITIONS = ['top', 'center', 'left', 'right'] as const
export const CARTOON_CARD_TONES = ['yellow', 'red', 'green', 'dark'] as const
export const CARTOON_CARD_TRENDS = ['up', 'down', 'flat'] as const

/** The plain backdrop a shot can switch to: the place itself, a dark stage with one spotlight, a chalkboard, plain paper. */
export const CARTOON_BACKDROPS = ['scene', 'spotlight', 'board', 'paper'] as const
export type CartoonBackdrop = (typeof CARTOON_BACKDROPS)[number]

export interface CartoonCard {
  kind: CartoonCardKind
  /** Scene seconds; the card pops in at `at` and leaves at `end`. */
  at: number
  end: number
  /** Short words on the card: what is said, the price, the chart's label, the note. */
  text: string
  icon: CartoonCardIcon
  /** The second picture of a compare card (the one chosen). */
  icon2: CartoonCardIcon
  /** The actor a speech or thought bubble belongs to. */
  target: string
  position: (typeof CARTOON_CARD_POSITIONS)[number]
  tone: (typeof CARTOON_CARD_TONES)[number]
  trend: (typeof CARTOON_CARD_TRENDS)[number]
}

export const CARTOON_MAX_CARDS = 4
/** Long enough to read a short bubble; the model is told the same. */
const MIN_CARD_SEC = 0.6

const pickOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback)
const clampTime = (v: unknown, lo: number, hi: number, fallback: number): number => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback
}

export function readCartoonCards(value: unknown, start: number, end: number, actors: Set<string>): CartoonCard[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, CARTOON_MAX_CARDS * 2).flatMap((raw): CartoonCard[] => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return []
    const c = raw as Record<string, unknown>
    const kind = pickOf(c.kind, CARTOON_CARD_KINDS, 'tag')
    const at = clampTime(c.at, start, end, start)
    const until = clampTime(c.end, at, end, end)
    const text = typeof c.text === 'string' ? c.text.replace(/\s+/g, ' ').trim().slice(0, kind === 'speech' || kind === 'book' ? 90 : 40) : ''
    const icon = pickOf(c.icon, CARTOON_CARD_ICONS, 'none')
    const target = typeof c.target === 'string' && actors.has(c.target) ? c.target : ''
    // A bubble without its speaker would float over nobody; a card without anything to show is noise.
    if (until - at < MIN_CARD_SEC * 0.5) return []
    if ((kind === 'speech' || kind === 'thought') && !target) return []
    if (kind === 'speech' && !text) return []
    if (kind === 'compare' && (icon === 'none' || c.icon2 === 'none' || !c.icon2)) return []
    if ((kind === 'tag' || kind === 'line' || kind === 'book' || kind === 'calendar') && !text) return []
    return [{
      kind, at, end: until, text, icon, icon2: pickOf(c.icon2, CARTOON_CARD_ICONS, 'none'), target,
      position: pickOf(c.position, CARTOON_CARD_POSITIONS, kind === 'note' ? 'left' : kind === 'tag' || kind === 'line' ? 'top' : 'center'),
      tone: pickOf(c.tone, CARTOON_CARD_TONES, kind === 'tag' ? 'yellow' : 'dark'),
      trend: pickOf(c.trend, CARTOON_CARD_TRENDS, 'up')
    }]
  }).sort((a, b) => a.at - b.at).slice(0, CARTOON_MAX_CARDS)
}

const plainWords = (text: string): string[] => text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean)

/**
 * A line card that repeats a spoken sentence is a second caption: it says nothing the captions do not, and in a
 * vertical frame it lay across the speaker's head. Planners wrote them when a critique asked to "show" a sentence.
 * Short key phrases (up to three words), numbers and anything not said word for word stay.
 */
export function withoutSpokenLines<T extends { cards?: CartoonCard[] }>(shots: T[], narration: string): T[] {
  const spoken = ` ${plainWords(narration).join(' ')} `
  return shots.map((shot) => {
    const cards = (shot.cards ?? []).filter((c) => {
      if (c.kind !== 'line') return true
      const words = plainWords(c.text)
      return words.length < 4 || !spoken.includes(` ${words.join(' ')} `)
    })
    return cards.length === (shot.cards ?? []).length ? shot : { ...shot, cards }
  })
}

export const retimeCartoonCards =(cards: CartoonCard[] | undefined, scale: number): CartoonCard[] =>
  (cards ?? []).map((c) => ({ ...c, at: c.at * scale, end: c.end * scale }))

const STRING = { type: 'string' }
const NUMBER = { type: 'number' }
const enumOf = (list: readonly string[]): object => ({ type: 'string', enum: list })
export const CARTOON_CARD_SCHEMA = {
  type: 'array',
  items: {
    type: 'object', additionalProperties: false,
    properties: {
      kind: enumOf(CARTOON_CARD_KINDS), at: NUMBER, end: NUMBER, text: STRING, icon: enumOf(CARTOON_CARD_ICONS), icon2: enumOf(CARTOON_CARD_ICONS),
      target: STRING, position: enumOf(CARTOON_CARD_POSITIONS), tone: enumOf(CARTOON_CARD_TONES), trend: enumOf(CARTOON_CARD_TRENDS)
    },
    required: ['kind', 'at', 'end', 'text', 'icon', 'icon2', 'target', 'position', 'tone', 'trend']
  }
}

export const CARTOON_CARD_RULES = [
  `cards (at most ${CARTOON_MAX_CARDS} per shot, each shown at least ${MIN_CARD_SEC} s, in scene seconds inside the shot) carry what a flat explainer cartoon writes on screen. kinds:`,
  'speech: a comic speech bubble over target (an actor in the shot) with the exact short line they say (at most 90 characters, the words in quotes in the narration); thought: a cloud over target with icon (what they wish for or worry about) and optional 1 to 3 words;',
  'tag: a big label with a number, price, time jump or key word ("Rp 30 JUTA", "2 TAHUN KEMUDIAN"), tone yellow normally, red for a loss or warning; with target set to an actor in the shot it hangs over that person\'s head as a name badge ("PAK SALIM") or a count about them; chart: a line chart that draws itself, trend up or down, text its label ("TURUN 50%", "10 TAHUN KE DEPAN"), icon for the dots (coin, rice);',
  'note: a pinned sticky note with icon (check for the right choice, cross for the old way, money, sack, seed) and 1 to 3 words; calendar: a calendar page in the middle of the frame for a date, a deadline or time passing, text the period and its number ("HARI 14", "MUNDUR 2 MINGGU") or a weekday ("SENIN");',
  'line: one line written on the screen with an optional icon in front ("1x PANEN = Rp JUTAAN"), several lines stack in order; book: an open book or letter with one handwritten sentence circled; compare: icon crossed out, then icon2 chosen (a big motorbike crossed out, a small scooter chosen).',
  'icon is none when a kind needs none. position top, center, left or right (tag and line top, note left or right, others center). Keep every card above the bottom third, which belongs to captions. Use cards only for words, numbers and wishes the narration actually says, and never write a whole spoken sentence on a card: the captions already show every word, so a card carries a number, a price, a name or a key phrase of at most 4 words, and the sentence itself is shown by what the people do and the things in the picture.'
].join(' ')
