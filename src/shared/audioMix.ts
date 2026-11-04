import type { Asset, EditorSettings, SoundEffect } from './types'

export interface AudioSpan {
  startSec: number
  endSec: number
  inSec: number
  volumeDb: number
  fadeInSec: number
  fadeOutSec: number
}

const finite = (n: number | undefined, fallback: number): number => Number.isFinite(n) ? n! : fallback
export const audioDb = (db: number): number => Math.min(0, Math.max(-60, finite(db, -12)))

/** Clamp both fades to the audible span; overlapping fades multiply in preview and FFmpeg. */
export function audioFades(length: number, fadeIn = 0, fadeOut = 0): { fadeInSec: number; fadeOutSec: number } {
  const clamp = (n: number): number => Math.min(Math.max(0, length), Math.max(0, finite(n, 0)))
  return { fadeInSec: clamp(fadeIn), fadeOutSec: clamp(fadeOut) }
}

export function musicFades(editor: Pick<EditorSettings, 'musicFadeInMs' | 'musicFadeOutMs'>, length: number): ReturnType<typeof audioFades> {
  return audioFades(length, finite(editor.musicFadeInMs, 0) / 1000, finite(editor.musicFadeOutMs, 2000) / 1000)
}

export function audioEnvelope(span: Pick<AudioSpan, 'startSec' | 'endSec' | 'fadeInSec' | 'fadeOutSec'>, t: number): number {
  if (t < span.startSec || t >= span.endSec) return 0
  const into = t - span.startSec
  const left = span.endSec - t
  return Math.min(1, span.fadeInSec > 0 ? into / span.fadeInSec : 1)
    * Math.min(1, span.fadeOutSec > 0 ? left / span.fadeOutSec : 1)
}

/** Keep the filter chain and preview envelope on the same linear ramps. */
export function audioFadeFilters(span: Pick<AudioSpan, 'startSec' | 'endSec' | 'fadeInSec' | 'fadeOutSec'>): string[] {
  const length = span.endSec - span.startSec
  return [
    ...(span.fadeInSec > 0 ? [`afade=t=in:st=0:d=${span.fadeInSec.toFixed(6)}`] : []),
    ...(span.fadeOutSec > 0 ? [`afade=t=out:st=${Math.max(0, length - span.fadeOutSec).toFixed(6)}:d=${span.fadeOutSec.toFixed(6)}`] : [])
  ]
}

/** Effects never loop or extend past their source or the project. */
export function soundEffectSpan(effect: SoundEffect, audioMs: number | null, total: number): AudioSpan | null {
  if (!audioMs || !Number.isFinite(audioMs) || audioMs <= 0 || total <= 0) return null
  const startSec = Math.max(0, finite(effect.startMs, 0) / 1000)
  const inSec = Math.min(audioMs / 1000, Math.max(0, finite(effect.inMs, 0) / 1000))
  const endSec = Math.min(total, startSec + Math.max(0, Math.min(audioMs / 1000 - inSec, finite(effect.durationMs, 0) / 1000)))
  if (endSec <= startSec) return null
  return { startSec, endSec, inSec, volumeDb: audioDb(effect.volumeDb), ...audioFades(endSec - startSec, finite(effect.fadeInMs, 10) / 1000, finite(effect.fadeOutMs, 10) / 1000) }
}

export function soundEffectLanes(effects: SoundEffect[], assets: Record<string, Asset>, total: number): { effect: SoundEffect; span: AudioSpan }[][] {
  const lanes: { effect: SoundEffect; span: AudioSpan }[][] = []
  for (const effect of effects) {
    const asset = assets[effect.assetId]
    const span = asset?.kind === 'audio' ? soundEffectSpan(effect, asset.durationMs, total) : null
    if (!span) continue
    const free = lanes.find((lane) => lane.every((x) => x.span.endSec <= span.startSec || x.span.startSec >= span.endSec))
    if (free) free.push({ effect, span })
    else lanes.push([{ effect, span }])
  }
  return lanes
}

/** Move the retained parts into a shorter edit; merge adjacent ranges to avoid splitting continuous effects. */
export function soundEffectsForRanges(effects: SoundEffect[], assets: Record<string, Asset>, ranges: { fromMs: number; toMs: number }[]): SoundEffect[] {
  const joined: typeof ranges = []
  for (const r of ranges) {
    const previous = joined.at(-1)
    if (previous && previous.toMs === r.fromMs) previous.toMs = r.toMs
    else joined.push({ ...r })
  }
  let positionMs = 0
  return joined.flatMap((range) => {
    const start = positionMs
    positionMs += range.toMs - range.fromMs
    return effects.flatMap((effect) => {
      const span = soundEffectSpan(effect, assets[effect.assetId]?.durationMs ?? null, range.toMs / 1000)
      if (!span) return []
      const from = Math.max(range.fromMs, Math.round(span.startSec * 1000))
      const to = Math.min(range.toMs, Math.round(span.endSec * 1000))
      return to > from ? [{ ...effect, startMs: start + from - range.fromMs, inMs: Math.round(span.inSec * 1000) + from - effect.startMs, durationMs: to - from,
        fadeInMs: Math.max(0, (effect.fadeInMs ?? 10) - (from - effect.startMs)),
        fadeOutMs: Math.max(0, (effect.fadeOutMs ?? 10) - (effect.startMs + effect.durationMs - to)) }] : []
    })
  })
}
