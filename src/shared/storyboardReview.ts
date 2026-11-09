// The AI storyboard review: whether each clip's picture shows what its narration says. Shared so the Storyboard can
// tell a review that still matches the clips from one made before they changed.
import type { Clip, StoryboardReviewItem } from './types'
import { textHash } from './hikmahCheck'

export const REVIEW_VERDICTS: Record<StoryboardReviewItem['verdict'], { label: string; tone: 'ok' | 'warn' | 'bad' }> = {
  match: { label: 'Cocok', tone: 'ok' },
  weak: { label: 'Kurang kena', tone: 'warn' },
  mismatch: { label: 'Tidak cocok', tone: 'bad' }
}

/** Changes when a clip's words or pictures change, so an old review is shown as old instead of as current. */
export function storyboardReviewKey(clips: Clip[]): string {
  return textHash(JSON.stringify(clips.map((c) => [c.id, c.narration, c.visualPrompt, c.motionType, c.imageAssetId, c.videoAssetId,
    c.shots.map((s) => [s.prompt, s.motionType, s.imageAssetId, s.videoAssetId])])))
}
