import { spokenWords } from './speech'
import type { WordTiming } from './types'

/**
 * A narration edited after it was voiced. When only punctuation, capitals, spacing or vocal tags changed, the voice
 * still says exactly the new text, so the script and captions can follow the text without recording again. When a
 * word changed, the voice no longer matches and only a new recording fixes it.
 */

/** A word as it is heard: no punctuation or capitals. Empty for a token that is only punctuation. */
export function heardKey(token: string): string {
  return token.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
}

const heard = (text: string): string[] => spokenWords(text).map(heardKey).filter(Boolean)

/** same: unchanged; text: the same spoken words written differently; words: different words, record again. */
export type NarrationChange = 'same' | 'text' | 'words'

export function narrationChange(recorded: string, current: string): NarrationChange {
  if (recorded.trim() === current.trim()) return 'same'
  const a = heard(recorded)
  const b = heard(current)
  return a.length === b.length && a.every((w, i) => w === b[i]) ? 'text' : 'words'
}

/**
 * The caption words with the tokens of `text` and their recorded timings, or null when the captions do not follow
 * the same words (for example after the captions were corrected by hand). Punctuation written as its own token
 * ("—") stays with the word before it, as the caption shows it.
 */
export function retextWords(words: WordTiming[], text: string): WordTiming[] | null {
  const shown: string[] = []
  for (const token of spokenWords(text)) {
    if (heardKey(token)) shown.push(token)
    else if (shown.length) shown[shown.length - 1] += ` ${token}`
  }
  if (shown.length !== words.length) return null
  if (shown.some((t, i) => heardKey(t) !== heardKey(words[i].text))) return null
  return words.map((w, i) => ({ ...w, text: shown[i] }))
}
