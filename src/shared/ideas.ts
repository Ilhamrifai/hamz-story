/**
 * "Saran AI" for the idea box: video ideas for a story or a motion cartoon, and viewer angles for a hadith. Each idea
 * carries its own angle and the reason the audience would watch, so picking one is a decision rather than a guess.
 */

export type IdeaKind = 'story' | 'cartoon' | 'hikmah'

export interface IdeaSuggestion {
  title: string
  /** The one thing that makes this take different from every other video on the topic. */
  angle: string
  /** Why the audience clicks and stays to the end. */
  why: string
  /** Ready to paste into the idea box. */
  synopsis: string
}

export interface IdeaRequest {
  kind: IdeaKind
  language: string
  /** What the user already typed; ideas are built around it when it is there. */
  theme?: string
  /** The cartoon look the ideas should suit; unset mixes everyday office stories with surprising true ones. */
  look?: 'standard' | 'classic' | 'daily' | 'flat'
  hadithId?: string
  /** Lets an open project's own copy of an imported hadith be used even after it left the picker. */
  projectId?: string
  /** Titles already shown, so "Minta saran lain" never repeats them. */
  avoid?: string[]
}

export const IDEA_COUNT = 6

/**
 * Directions to push the model in. Asked for "ideas" twice, a model returns the same famous topics twice; three random
 * lenses per request steer each batch somewhere new.
 */
const STORY_LENSES = [
  'local Indonesian history few people know', 'everyday science hiding in a common object', 'a forgotten inventor or worker',
  'a record or extreme of nature', 'how a familiar food, word or habit began', 'a historic mistake that turned out well',
  'a place with a strange rule or law', 'animal behaviour that looks almost human', 'the hidden cost of something cheap',
  'a decision that changed a whole city', 'a myth most people still believe', 'a disaster that led to a safety rule we all use',
  'money and prices through time', 'transport, ships and trains', 'sports moments decided by a tiny detail', 'the human body doing something odd'
]
const OFFICE_LENSES = [
  'salary and money at work', 'a new employee on the first day', 'the boss finds out something', 'office gossip that spreads',
  'meetings that could have been a chat', 'the pantry and shared food', 'overtime and going home late', 'a coworker who is secretly brilliant',
  'payday and the end of the month', 'office rules nobody follows', 'working from home vs the office', 'an interview or a promotion',
  'the group chat at work', 'commuting and the parking lot', 'a mistake sent to the whole company', 'the boss on holiday'
]
const LIFE_LENSES = [
  'an inheritance and the choice to sell or keep it', 'a village farmer who tries a new way', 'a son and the father he lost', 'saving up versus buying now',
  'a neighbour who laughs, then learns', 'a small shop against a big one', 'a promise kept for years', 'debt and the end of the month',
  'leaving the village for the city', 'a habit that pays back slowly', 'a gift that was really a lesson', 'the first harvest after failing'
]
const HIKMAH_LENSES = [
  'students and exams', 'first jobbers and their salary', 'social media and comparing lives', 'friendship and who you sit with',
  'parents and going home', 'small habits that add up', 'money, debt and wanting more', 'tiredness and burnout',
  'kindness nobody sees', 'being busy and forgetting what matters', 'online arguments and words', 'patience when plans fail'
]

const shuffled = <T,>(list: readonly T[], random: () => number): T[] => {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const k = Math.floor(random() * (i + 1))
    ;[out[i], out[k]] = [out[k], out[i]]
  }
  return out
}

export function ideaLenses(kind: IdeaKind, look: IdeaRequest['look'], random: () => number = Math.random): string[] {
  const list = kind === 'hikmah' ? HIKMAH_LENSES : kind === 'cartoon' && look === 'daily' ? OFFICE_LENSES : kind === 'cartoon' && look === 'flat' ? LIFE_LENSES
    : kind === 'cartoon' && !look ? [...OFFICE_LENSES.slice(0, 8), ...STORY_LENSES.slice(0, 8)] : STORY_LENSES
  return shuffled(list, random).slice(0, 3)
}

const SHARED = [
  `Give exactly ${IDEA_COUNT} ideas. They differ from each other in topic, angle and feeling; no two may be variations of one idea.`,
  'For each: title is a short title that makes people curious; angle is one sentence naming the unique lens of this take (what nobody else says about it);',
  'why is one sentence on why this audience clicks and watches to the end (a need, a fear, a question they already have);',
  'synopsis is 2 to 4 sentences ready to paste into the idea box: the hook question, what happens, and the payoff that answers the hook.',
  'Use lenses as inspiration so the batch feels fresh. Never repeat or rephrase anything in avoid.',
  'If theme is given, every idea is built around that theme, each from a different angle.'
]

export function ideaRules(req: IdeaRequest, language: string): string {
  if (req.kind === 'hikmah') return [
    'You suggest viewpoints for a short Islamic reminder video built on one authentic hadith, made for young people today.',
    `Give exactly ${IDEA_COUNT} viewpoints. Each names a specific audience and a real, modern situation the hadith's lesson speaks to (school, first job, social media, family, money, friendship, tiredness), and each is different from the others.`,
    'For each: title is a short warm title; angle is one sentence on how the video looks at the hadith from that situation; why is one sentence on why that audience needs it now;',
    'synopsis is one or two sentences in the form of a viewpoint for the writer, for example "untuk anak muda yang ...".',
    'Tone is warm and respectful, no jokes and no slang. Never quote, paraphrase or invent the words of the hadith, never put words in the mouth of the Prophet, never add other hadith or verses, and never suggest showing prophets, companions or angels.',
    'Use lenses as inspiration. Never repeat or rephrase anything in avoid.',
    `Write everything in ${language}.`
  ].join(' ')
  const cartoon = req.kind === 'cartoon'
  const what = !cartoon
    ? 'You suggest ideas for short narrated YouTube videos (story, history, science, facts). Every idea must be true and well documented; no conspiracy theories, nothing unproven, no ongoing wars or tragedies. Prefer topics close to viewers of the target language.'
    : req.look === 'flat'
      ? 'You suggest ideas for short narrated flat 2D cartoon stories about ordinary Indonesian life: one lead with a name, a few people around them, a real choice about money, family, work or patience, and a payoff that teaches something without preaching. The app paints rice fields, a village lane, a dark room with a lamp, a market, an office and a chalkboard for numbers; stories turn on one concrete object (a plot of land, a motorbike, a notebook) and a number the narration can show.'
      : req.look === 'daily'
      ? 'You suggest ideas for short narrated 3D cartoon videos in an everyday office look: one lead character with coworkers, told as a relatable "what if" or POV story ("Apa yang terjadi kalau ..."). The app can show an office floor, the boss\'s room, a meeting room, a pantry, a lobby, a parking lot and a rented room at home. Every idea happens in those places, with a clear lead, a few coworkers and one concrete object the story turns on (an envelope, a payslip, a laptop, a phone, a lunchbox).'
      : req.look
        ? 'You suggest ideas for short narrated 3D cartoon videos about surprising true stories: history, science and odd events that a cartoon can show with people, places (towns, cities, villages, markets, stations, the sea, nature, space) and props. Every idea must be true and well documented.'
        : 'You suggest ideas for short narrated 3D cartoon videos. Give half as relatable office "what if" or POV stories (one lead, coworkers, office, boss room, pantry, meeting room) and half as surprising true stories from history or science that a cartoon can show with people, places and props.'
  return [what, ...SHARED, `Write everything in ${language}.`].join(' ')
}

const STRING = { type: 'string' }
export const IDEAS_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    ideas: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, properties: { title: STRING, angle: STRING, why: STRING, synopsis: STRING }, required: ['title', 'angle', 'why', 'synopsis'] }
    }
  },
  required: ['ideas']
}

const clean = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

export function readIdeas(value: unknown, avoid: string[] = []): IdeaSuggestion[] {
  const raw = (value && typeof value === 'object' ? (value as { ideas?: unknown }).ideas : undefined)
  const seen = new Set(avoid.map((t) => t.toLowerCase()))
  return (Array.isArray(raw) ? raw : [])
    .map((i: Record<string, unknown> | null) => ({ title: clean(i?.title, 120), angle: clean(i?.angle, 300), why: clean(i?.why, 300), synopsis: clean(i?.synopsis, 1200) }))
    .filter((i) => i.title && i.synopsis && !seen.has(i.title.toLowerCase()) && (seen.add(i.title.toLowerCase()), true))
    .slice(0, IDEA_COUNT)
}
