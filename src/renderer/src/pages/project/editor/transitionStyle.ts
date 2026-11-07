import type { CSSProperties } from 'react'
import type { TransitionId } from '@shared/types'

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n))
const smooth = (n: number): number => {
  const c = clamp01(n)
  return c * c * (3 - 2 * c)
}

/**
 * How the outgoing clip (prev, drawn on top) and the incoming clip (cur) look at transition progress k
 * (0 to 1), plus an optional colour veil over both. Matches the FFmpeg xfade transitions of the export closely
 * enough to judge them in the preview; the curves were read off xfade renders of two flat colours.
 */
export function transitionStyles(transition: TransitionId, k: number): { prev: CSSProperties; cur: CSSProperties; veil?: CSSProperties } {
  if (transition === 'slideleft') return { prev: { transform: `translateX(${-k * 100}%)` }, cur: { transform: `translateX(${(1 - k) * 100}%)` } }
  if (transition === 'slideup') return { prev: { transform: `translateY(${-k * 100}%)` }, cur: { transform: `translateY(${(1 - k) * 100}%)` } }
  if (transition === 'zoomin') return { prev: { transform: `scale(${1 + k * 0.6})`, opacity: 1 - k }, cur: {} }
  if (transition === 'fadeblack' || transition === 'fadewhite') {
    // xfade reaches the colour within the first fifth, then spends the rest fading into the next clip.
    const background = transition === 'fadeblack' ? '#000' : '#fff'
    const opacity = k < 0.2 ? smooth(k / 0.2) : 1 - smooth((k - 0.2) / 0.8)
    return { prev: { opacity: k < 0.2 ? 1 : 0 }, cur: {}, veil: { background, opacity } }
  }
  if (transition === 'circleopen') {
    // A soft-edged hole in the outgoing clip grows from the centre; 71% of the gradient reaches the corners.
    const r = 85 * clamp01((k - 0.3) / 0.6) - 15
    const mask = `radial-gradient(circle at 50% 50%, transparent ${r}%, #000 ${r + 15}%)`
    return { prev: { maskImage: mask, WebkitMaskImage: mask }, cur: {} }
  }
  return { prev: { opacity: 1 - k }, cur: {} }
}
