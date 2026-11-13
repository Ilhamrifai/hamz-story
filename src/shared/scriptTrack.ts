import type { EditorSettings } from './types'

/**
 * Every narrated format writes its voice-over on its own track. The tracks share one spine: a hook that opens a
 * question, and an ending that answers it, because a script that never pays off its hook reads as clickbait. They
 * differ in register, humour and closing call:
 * - A joke that lifts a science Short cheapens a hadith reminder.
 * - A follow request breaks the loop a cartoon ends on.
 * - An affiliate video already has one call (the purchase), and a second one would dilute it.
 * Masak Anime has no narrator, so it has no track.
 */
export type ScriptTrack = 'story' | 'explainer' | 'editorial' | 'cartoon' | 'affiliate' | 'geo' | 'hikmah'

/** How the last scene ends: always invite to follow, only when the user wrote a line, or never. */
type Closing = 'follow' | 'onlyIfSet' | 'none'

interface TrackSpec {
  label: string
  summary: string
  closing: Closing
  /** For the model, in English. The first rule is the register, also used for single lines such as hooks. */
  rules: string[]
}

/** Long enough for a channel name and a short phrase, short enough that a pasted paragraph cannot crowd out the answer. */
export const FOLLOW_LINE_MAX = 80

const SPOKEN =
  'Write like a person talking to a friend, not a textbook: short spoken sentences in the casual register of the target language (in Indonesian say "kamu", "nggak", "banget", "kayak", and avoid "Anda", "merupakan", "tersebut"). Spell casual words out in full so text-to-speech and captions read them right.'
const LOGIC =
  "Each scene follows from the one before it (because of this, so that), and the ending answers the exact question the hook asked, using the hook's own key words. Never leave the hook unanswered."
const SAFE_JOKES = 'Never joke about deaths, victims, disasters, illness or religion, and never during the answer itself.'
// The same model reads the user's pasted "use as is" scripts; without this it tacks a follow line onto them.
const VERBATIM = 'If the idea already contains a finished script to be used as is, keep its narration word for word and add nothing to it, not even the closing invitation.'

export const SCRIPT_TRACKS: Record<ScriptTrack, TrackSpec> = {
  story: {
    label: 'Santai & bikin penasaran',
    summary: 'Bahasanya santai seperti ngobrol. Dibuka dengan pertanyaan, ada kejutan kecil di tengah, dan dua-tiga candaan yang nyambung ke topik. Jawabannya pasti keluar di akhir.',
    closing: 'follow',
    rules: [
      SPOKEN,
      'The hook asks a question or says something that sounds wrong, and the full answer is held back until near the end. About halfway, add a second small hook that turns the story (in Indonesian "Eits," or "Tapi tunggu,").',
      `Add two or three light jokes that come from the topic itself: an everyday comparison, a playful exaggeration, a relatable reaction. ${SAFE_JOKES} When the topic is tragic, drop the jokes and stay warm.`,
      LOGIC,
      'In a long video, open a new small question every few scenes and answer each one, and keep the main answer for the end.'
    ]
  },
  explainer: {
    label: 'Guru yang asyik',
    summary: 'Menjelaskan seperti teman yang pintar. Ada satu perumpamaan sehari-hari, salah kaprah yang diluruskan, dan paling banyak dua candaan ringan. Penutupnya menjawab pertanyaan di awal.',
    closing: 'follow',
    rules: [
      SPOKEN,
      `Explain like a relaxed, clever friend: one everyday analogy the viewer has felt, a misconception they probably believe and why it is wrong, and at most one or two light jokes tied to the topic. ${SAFE_JOKES}`,
      LOGIC
    ]
  },
  editorial: {
    label: 'Cepat & nempel',
    summary: 'Kalimatnya pendek dan langsung kena, dengan paling banyak satu candaan cepat. Kalimat penutupnya menjawab pertanyaan di awal. Ajakan ikuti ikut dihitung dalam batas kata.',
    closing: 'follow',
    rules: [
      SPOKEN,
      `Punchy and quick, with at most one fast joke tied to the topic. ${SAFE_JOKES} The closing line answers the hook and sticks in the mind.`,
      LOGIC,
      'The follow invitation counts toward the word limit.'
    ]
  },
  cartoon: {
    label: 'Kartun kocak',
    summary: 'Kisah nyata yang terdengar mustahil diceritakan dengan lucu dan dilebih-lebihkan. Penutupnya sindiran yang menyambung lagi ke kalimat pertama. Tidak ada ajakan ikuti supaya videonya bisa berputar mulus; taruh ajakannya di komentar yang disematkan.',
    closing: 'none',
    rules: [SPOKEN, LOGIC]
  },
  affiliate: {
    label: 'Rekomendasi teman',
    summary: 'Terdengar seperti teman yang merekomendasikan barang temuannya, bukan iklan. Boleh ada satu candaan soal masalah sehari-hari. Ajakannya cuma satu, yaitu ajakan membeli yang kamu isi, jadi tidak ada ajakan ikuti.',
    closing: 'none',
    rules: [SPOKEN, "Sound like a friend recommending something they found, not an advert. At most one light joke about the everyday problem, never at the buyer's expense."]
  },
  geo: {
    label: 'Misteri santai',
    summary: 'Suara dokumenter misteri yang tetap santai. Isinya fakta yang terdengar mustahil, lalu twist, lalu jawabannya, dengan paling banyak satu celetukan ringan.',
    closing: 'follow',
    rules: [
      SPOKEN,
      `Keep the mysterious documentary pull, but casual, with at most one light quip. ${SAFE_JOKES}`,
      LOGIC,
      "The follow invitation fits inside the last segment's word limit."
    ]
  },
  hikmah: {
    label: 'Hangat & khidmat',
    summary: 'Tenang, hangat, dan sopan, tanpa candaan atau bahasa gaul. Ajakan ikuti hanya muncul kalau kamu mengisinya, dan tidak pernah berada di adegan yang mengutip hadis.',
    closing: 'onlyIfSet',
    rules: ['Keep the tone warm, calm and respectful: no jokes, slang or teasing.']
  }
}

/** The track a project's script is written on, or null for a format without a narrator. Mirrors generateScript's routing. */
export function scriptTrackOf(editor: Pick<EditorSettings, 'affiliate' | 'cooking' | 'geo' | 'cartoon' | 'explainer' | 'hikmah'>): ScriptTrack | null {
  if (editor.affiliate) return 'affiliate'
  if (editor.cooking) return null
  if (editor.geo) return 'geo'
  if (editor.cartoon) return 'cartoon'
  if (editor.explainer && editor.hikmah) return 'hikmah'
  if (editor.explainer?.style === 'editorial') return 'editorial'
  if (editor.explainer) return 'explainer'
  return 'story'
}

/** Whether the user's follow line is used on this track; the UI hides the field where it would be ignored. */
export function trackTakesFollowLine(track: ScriptTrack): boolean {
  return SCRIPT_TRACKS[track].closing !== 'none'
}

export function cleanFollowLine(line: string | undefined): string {
  return (line ?? '').replace(/\s+/g, ' ').replace(/"/g, "'").trim().slice(0, FOLLOW_LINE_MAX)
}

function closingRule(closing: Closing, followLine: string | undefined): string {
  const line = cleanFollowLine(followLine)
  if (closing === 'none') return ''
  if (closing === 'onlyIfSet')
    return line
      ? `After the closing reflection, end the last scene with one gentle invitation to follow based on the user's line "${line}", at most 12 words, in the same respectful tone. Keep the channel name exactly as written. Never put it in the scene that quotes the hadith.`
      : 'Do not ask viewers to follow, like, comment or subscribe.'
  // One call only: the channel's own data showed requests to comment drew no comments.
  return line
    ? `End the last scene, after the answer, with one short invitation to follow based on the user's line "${line}": keep the channel name exactly as written and add a short reason tied to this video, at most 14 words in all. Vary the wording instead of repeating the line word for word. Do not also ask viewers to like, comment or share.`
    : 'End the last scene, after the answer, with one short invitation to follow for more videos like this one, at most 12 words and without a channel name. Do not also ask viewers to like, comment or share.'
}

/** Everything the model needs about this track: register, humour, logic and how the last scene ends. */
export function scriptTrackRules(track: ScriptTrack, followLine: string | undefined): string {
  const spec = SCRIPT_TRACKS[track]
  return [...spec.rules, closingRule(spec.closing, followLine), VERBATIM].filter(Boolean).join(' ')
}

/** The register alone, for writing a single line such as an alternative opening. */
export function scriptTrackVoice(track: ScriptTrack): string {
  return SCRIPT_TRACKS[track].rules[0]
}
