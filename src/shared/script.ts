import { spokenWords, tagPauseSec } from './speech'
import type { Clip } from './types'

/** Silence kept after each narration line, so scenes do not feel rushed. */
export const VOICE_PAD_MS = 400

/**
 * Scene length before a voice exists: about 2.6 spoken words per second plus a breath. Once the narration
 * is voiced, the clip follows the real audio length instead.
 */
export function estimateNarrationMs(narration: string): number {
  const words = spokenWords(narration).length
  return Math.round(Math.min(15, Math.max(3, words / 2.6 + 0.6 + tagPauseSec(narration))) * 1000)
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

/** A scene needs a (new) visual plan when it has none, or when its story changed after the plan was written. */
export function needsVisual(clip: Pick<Clip, 'story' | 'narration' | 'visualPrompt' | 'visualSource'>): boolean {
  if (!clip.visualPrompt.trim()) return true
  return clip.visualSource != null && clip.visualSource !== visualSourceOf(clip)
}
