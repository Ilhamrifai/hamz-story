import { visualSourceOf } from './script'
import type { Asset, Clip } from './types'

/** An animation supplies its own visual plan, tied to the narration it explains. */
export function hasAnimationVisual(clip: Clip, assets: Record<string, Asset>): boolean {
  const asset = clip.motionType === 'video' && clip.videoAssetId ? assets[clip.videoAssetId] : null
  const source = asset?.provider === 'animation' ? asset.meta.animation as { source?: string; narration?: string } | undefined : undefined
  return source?.source === visualSourceOf(clip) && source?.narration === clip.narration
}

/** A generated animation starts from its own pixels, rather than the picture it replaced. */
export function animationPoster(asset: Asset | null | undefined): string | undefined {
  const poster = asset?.provider === 'animation' ? asset.meta.animationPoster : null
  return typeof poster === 'string' && poster.length < 600_000 && poster.startsWith('data:image/png;base64,') ? poster : undefined
}
