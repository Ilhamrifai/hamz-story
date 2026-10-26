import { cameraAt, cameraCss } from '@shared/motion'
import { SHOT_FADE_SEC, type ShotSpan } from '@shared/timeline'

/**
 * How each picture of a clip looks `t` seconds into it: the current one cross-fades in over the one before, each
 * image with its own camera move. The export renders the same with xfade (exporter.ts renderSegment).
 */
export function shotStyles(shots: ShotSpan[], t: number): { transform: string; opacity: number; zIndex: number }[] {
  let k = 0
  shots.forEach((s, i) => {
    if (t >= s.start) k = i
  })
  const fade = k > 0 ? Math.min(1, (t - shots[k].start) / SHOT_FADE_SEC) : 1
  return shots.map((s, i) => {
    const local = Math.max(0, t - s.start)
    // A picture's video plays as it is, as in the export.
    const cam = s.videoAssetId ? { zoom: 1, x: 0, y: 0 } : cameraAt(s.cameraPreset, s.motionStrength, Math.min(1, local / (s.end - s.start)), local, s.cameraFocus)
    return { transform: cameraCss(cam), opacity: i === k ? fade : i === k - 1 && fade < 1 ? 1 : 0, zIndex: i === k ? 1 : 0 }
  })
}
