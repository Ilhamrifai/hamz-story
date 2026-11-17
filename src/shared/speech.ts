/**
 * Inline vocal tags in narration, written the Gemini TTS way: English words in angle brackets, like
 * <short pause> or <chuckles>. They steer the voice and are never shown in captions.
 */
export const VOICE_TAGS = ['short pause', 'long pause', 'chuckles', 'laugh', 'sigh', 'gasp', 'whispers', 'breath']

const ANGLE = /<[^<>]{1,40}>/g
const SQUARE = /\[[^[\]]{1,40}\]/g

/** The words a listener hears: tags removed, spacing tidied. */
export function stripVoiceTags(text: string): string {
  return text.replace(ANGLE, ' ').replace(SQUARE, ' ').replace(/\s+/g, ' ').trim()
}

export function spokenWords(text: string): string[] {
  return stripVoiceTags(text).split(/\s+/).filter(Boolean)
}

/** Extra seconds the pause tags add to a line. */
export function tagPauseSec(text: string): number {
  const short = (text.match(/<short pause>/gi) ?? []).length
  const long = (text.match(/<long pause>/gi) ?? []).length
  return short * 0.4 + long * 1
}

/**
 * The same line for ElevenLabs: v3 models take tags in square brackets; older models only understand
 * <break> pauses, so other tags are dropped there.
 */
export function toElevenLabsText(text: string, model: string): string {
  // ElevenLabs has no second voice for punchlines (shared/punchline.ts); their marks would otherwise become audio tags.
  text = text.replace(/<\/?berat>/gi, ' ')
  if (/v3/i.test(model)) return text.replace(/<([^<>]{1,40})>/g, '[$1]')
  return text
    .replace(/<short pause>/gi, '<break time="0.4s" />')
    .replace(/<long pause>/gi, '<break time="1.0s" />')
    .replace(/<(?!break\b)[^<>]{1,40}>/gi, ' ')
    .replace(/\s{2,}/g, ' ')
}

/** True for word tokens that are only tag syntax (e.g. "[laughs]" or parts of a <break> tag). */
export function isTagToken(word: string): boolean {
  return /[<>[\]=]|^\/$/.test(word)
}

export type VoiceStyleId = 'natural' | 'story' | 'lively'

/**
 * How the narrator reads. Gemini TTS takes `style` as a delivery instruction next to the words; ElevenLabs has no such
 * control, so there the voice itself sets the delivery.
 */
export const VOICE_STYLES: { id: VoiceStyleId; label: string; desc: string; style: string }[] = [
  { id: 'natural', label: 'Natural', desc: 'Pencerita yang jelas dengan tempo stabil.', style: 'natural storytelling narrator, clear and engaging, steady pace' },
  {
    id: 'story',
    label: 'Mendongeng',
    desc: 'Seperti sedang bercerita: hangat, ekspresif, dan mengalir agak cepat.',
    style: 'captivating storyteller telling a story to an audience, warm and expressive, lively intonation, brisk flowing pace'
  },
  {
    id: 'lively',
    label: 'Bersemangat',
    desc: 'Cepat dan penuh energi, cocok untuk Shorts dan Reels.',
    style: 'energetic, excited narrator of a fast-paced short video, punchy and upbeat, fast pace'
  }
]

/** A narrator style copied from an audio reference (shared/audioReference.ts): its direction is written from what was heard. */
export const REFERENCE_VOICE_STYLE = 'reference'

export function voiceStyleOf(editor: { voiceStyle?: string; audioReference?: { apply: { voiceDirection: string } } }): { id: VoiceStyleId | typeof REFERENCE_VOICE_STYLE; label: string; desc: string; style: string } {
  const direction = editor.audioReference?.apply.voiceDirection?.trim()
  if (editor.voiceStyle === REFERENCE_VOICE_STYLE && direction)
    return { id: REFERENCE_VOICE_STYLE, label: 'Dari referensi audio', desc: 'Ditulis dari suara narator video referensimu.', style: direction }
  return VOICE_STYLES.find((s) => s.id === editor.voiceStyle) ?? VOICE_STYLES[0]
}

/**
 * Speed-ups for a finished take. The style only nudges the model's tempo; this makes it exact. Above 1.2 the voice
 * starts to sound machine-like, so the choices stop there.
 */
export const VOICE_PACES = [1, 1.1, 1.2]

export function voicePaceOf(editor: { voicePace?: number }): number {
  const pace = editor.voicePace ?? 1
  return VOICE_PACES.includes(pace) ? pace : 1
}
