import { soundRuleFor } from './higgsfield'
import { spokenWords, tagPauseSec } from './speech'
import type { Clip } from './types'

/** Silence kept after each narration line, so scenes do not feel rushed. */
export const VOICE_PAD_MS = 400

/**
 * Scene length before a voice exists: about 2.6 spoken words per second plus a breath. Once the narration
 * is voiced, the clip follows the real audio length instead.
 */
export function estimateNarrationMs(narration: string, maxSeconds = 15): number {
  const words = spokenWords(narration).length
  return Math.round(Math.min(maxSeconds, Math.max(3, words / 2.6 + 0.6 + tagPauseSec(narration))) * 1000)
}

/**
 * The shortest a voiced clip is made. Scenes split into short pieces (`clipSec` set) are pieces of one flowing take,
 * so they keep their real length: a floor would add silence between the words.
 */
export function minVoicedClipMs(clipSec: number | null, editor?: { geo?: { segmentSec: number } }): number {
  // A chained segment shows its whole video, because the next one starts from its last frame.
  if (editor?.geo) return editor.geo.segmentSec * 1000
  return clipSec ? 300 : 1500
}

/**
 * Splits a scene into pieces of about `clipSec` seconds of speech for fast cuts. Breaks only fall between words,
 * preferably after punctuation; a vocal tag stays with the word after it. Each piece gets its share of the scene's
 * estimated length by word count.
 */
export function splitNarration(narration: string, clipSec: number): { narration: string; durationMs: number }[] {
  const words: string[] = []
  let tags = ''
  for (const token of narration.match(/<[^>]*>|\[[^\]]*\]|\S+/g) ?? []) {
    if (spokenWords(token).length === 0) tags += `${token} `
    else {
      words.push(tags + token)
      tags = ''
    }
  }
  if (tags && words.length) words[words.length - 1] += ` ${tags.trim()}`
  const totalMs = estimateNarrationMs(narration)
  const spokenSec = words.length / 2.6 + tagPauseSec(narration)
  const n = Math.max(1, Math.min(words.length, Math.round(spokenSec / clipSec)))
  if (n === 1) return [{ narration: narration.trim(), durationMs: totalMs }]

  const ends = /[.,;:!?…—–-]["'”’)]*$/
  // A break moves to nearby punctuation only when pieces are several words long; at a word or two each, moving it
  // would double a piece.
  const reach = words.length / n >= 3 ? 1 : 0
  const breaks: number[] = []
  for (let k = 1; k < n; k++) {
    // Measured from the last break, so a break moved to a comma does not leave the next piece one word long.
    const prev = breaks[breaks.length - 1] ?? 0
    const ideal = prev + Math.round((words.length - prev) / (n - k + 1))
    const lo = Math.max(prev + 1, ideal - reach)
    const hi = Math.min(words.length - (n - k), ideal + reach)
    let at = Math.min(hi, Math.max(lo, ideal))
    let near = Infinity
    for (let i = lo; i <= hi; i++) {
      if (ends.test(words[i - 1]) && Math.abs(i - ideal) < near) {
        near = Math.abs(i - ideal)
        at = i
      }
    }
    breaks.push(at)
  }
  const bounds = [0, ...breaks, words.length]
  return bounds.slice(1).map((end, k) => {
    const piece = words.slice(bounds[k], end)
    return { narration: piece.join(' '), durationMs: Math.max(300, Math.round((totalMs * piece.length) / words.length)) }
  })
}

/** Spoken words only; vocal tags such as <short pause> do not count. */
export function wordCount(text: string): number {
  return spokenWords(text).length
}

/** The text a scene's visual plan is written from: its story, or its narration when it has no story. */
export function visualSourceOf(clip: Pick<Clip, 'story' | 'narration'>): string {
  return (clip.story.trim() || clip.narration.trim()).replace(/\s+/g, ' ')
}

/** Splits the storyboard's "Avoid:" line off the scene, so it can be phrased as a clear instruction. */
export function splitAvoid(visual: string): { scene: string; avoid: string } {
  const lines = visual.split('\n')
  const i = lines.findIndex((l) => /^\s*avoid\s*:/i.test(l))
  if (i < 0) return { scene: visual.trim(), avoid: '' }
  const avoid = lines[i].replace(/^\s*avoid\s*:\s*/i, '').replace(/\.$/, '').trim()
  lines.splice(i, 1)
  return { scene: lines.join('\n').trim(), avoid }
}

/**
 * What a picture's AI video should show: the written motion direction, or a gentle move built from the picture's
 * scene. Used for the Higgsfield request and for the text the storyboard copies for other video AIs.
 */
export function videoPromptFor(visualPrompt: string, videoPrompt: string): string {
  return (
    videoPrompt.trim() ||
    `${splitAvoid(visualPrompt).scene.replace(/\.$/, '')}. Subtle natural motion of the characters and environment, the camera slowly pushes in. Keep the art style of the first frame.`
  )
}

/**
 * A picture's video prompt ready to paste into another video AI (Kling, Sora, Veo, …): the same motion text Bang Story
 * sends to Higgsfield, plus the no-music line.
 */
export function pasteableVideoPrompt(visualPrompt: string, videoPrompt: string): string {
  const prompt = videoPromptFor(visualPrompt, videoPrompt)
  return `${prompt} ${soundRuleFor(prompt)}`.trim()
}

/** A scene needs a (new) visual plan when it has none, or when its story changed after the plan was written. */
export function needsVisual(clip: Pick<Clip, 'story' | 'narration' | 'visualPrompt' | 'visualSource'>): boolean {
  if (!clip.visualPrompt.trim()) return true
  return clip.visualSource != null && clip.visualSource !== visualSourceOf(clip)
}
