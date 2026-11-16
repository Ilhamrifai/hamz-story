import type { ImageOverlay, Overlay, TextOverlay, TextOverlayStyle } from './types'

/**
 * Logos, watermarks and text drawn over the video. The editor preview and the FFmpeg export both read
 * these helpers, so an overlay lands in the same spot in both.
 */

export type Anchor = Overlay['anchor']

/** Gap between a corner overlay and the frame edge, as a fraction of the frame width. */
export const OVERLAY_MARGIN = 0.035

export const TEXT_SIZES: { id: string; label: string; size: number }[] = [
  { id: 'kecil', label: 'Kecil', size: 0.045 },
  { id: 'sedang', label: 'Sedang', size: 0.065 },
  { id: 'besar', label: 'Besar', size: 0.09 }
]

export const TEXT_COLORS = ['#FFFFFF', '#1F1D1A', '#FFD43B', '#E4572E', '#4DABF7', '#51CF66']

export const TEXT_STYLES: { id: TextOverlayStyle; label: string }[] = [
  { id: 'box', label: 'Kotak' },
  { id: 'outline', label: 'Garis' },
  { id: 'plain', label: 'Polos' }
]

/** Where the anchor sits on the overlay itself: 0, 0.5 or 1 of its width (ax) and height (ay). Numpad layout. */
export function anchorOffset(anchor: Anchor): { ax: number; ay: number } {
  const col = (anchor - 1) % 3
  const row = Math.floor((anchor - 1) / 3)
  return { ax: col / 2, ay: row === 2 ? 0 : row === 1 ? 0.5 : 1 }
}

/** The frame point matching an anchor preset, with the same pixel margin from the side and the top or bottom. */
export function anchorPoint(anchor: Anchor, frameAspect: number): { x: number; y: number } {
  const { ax, ay } = anchorOffset(anchor)
  const mx = OVERLAY_MARGIN
  const my = OVERLAY_MARGIN * frameAspect
  return { x: ax === 0 ? mx : ax === 1 ? 1 - mx : 0.5, y: ay === 0 ? my : ay === 1 ? 1 - my : 0.5 }
}

export function overlayEnd(o: Overlay, total: number): number {
  return Math.min(o.end ?? total, total)
}

export function overlayVisible(o: Overlay, t: number, total: number): boolean {
  return t >= o.start && t < overlayEnd(o, total)
}

/** How long a popping picture takes to rise into place and fade in. */
export const OVERLAY_POP_SEC = 0.3
/** How far below its spot a popping picture starts, as a fraction of the frame height. */
const POP_RISE = 0.04

/** A popping picture's lift (fraction of frame height, positive is lower) and opacity factor at timeline second `t`. */
export function overlayPop(o: Pick<ImageOverlay, 'pop' | 'start'>, t: number): { dy: number; alpha: number } {
  if (!o.pop) return { dy: 0, alpha: 1 }
  const u = Math.max(0, Math.min(1, (t - o.start) / OVERLAY_POP_SEC))
  return { dy: POP_RISE * Math.pow(1 - u, 3), alpha: u }
}

/** The same rise as an FFmpeg overlay y expression, for a picture whose resting top edge is `y` px in a frame `h` px tall. */
export function overlayPopYExpr(o: Pick<ImageOverlay, 'start'>, y: number, h: number): string {
  return `${y}+${(POP_RISE * h).toFixed(2)}*pow(1-clip((t-${o.start.toFixed(3)})/${OVERLAY_POP_SEC},0,1),3)`
}

export interface CueClip {
  id: string
  /** The clip's start on the timeline, in seconds. */
  start: number
  /** The clip's caption words as shown, in seconds from the clip's start (shared/timeline clipCaptionWords). */
  words: { start: number }[]
}

/**
 * Overlays pinned to a spoken word moved onto that word's current time, keeping their length. The preview and the
 * export both call it with the same clip words, so a re-recorded narration never leaves a picture on the old sentence.
 */
export function resolveOverlayCues<T extends Overlay>(overlays: T[], clips: CueClip[]): T[] {
  const byId = new Map(clips.map((c) => [c.id, c]))
  return overlays.map((o) => {
    if (o.kind !== 'image' || !o.cue) return o
    const clip = byId.get(o.cue.clipId)
    if (!clip) return o
    const word = clip.words[Math.min(o.cue.word, clip.words.length - 1)]
    const start = Math.round((clip.start + (word?.start ?? 0)) * 1000) / 1000
    const shift = start - o.start
    return { ...o, start, end: o.end == null ? null : Math.round((o.end + shift) * 1000) / 1000 }
  })
}

export interface StorySentence {
  clipId: string
  /** Index of the sentence's first word among the clip's caption words. */
  word: number
  start: number
  end: number
  text: string
}

/** The narration as sentences on the timeline, for pinning pictures to what is being said. */
export function storySentences(clips: { id: string; start: number; words: { text: string; start: number; end: number }[] }[]): StorySentence[] {
  const out: StorySentence[] = []
  for (const c of clips) {
    let from = 0
    c.words.forEach((w, i) => {
      const last = i === c.words.length - 1
      if (!/[.!?…]["”')]*$/.test(w.text) && !last) return
      const ws = c.words.slice(from, i + 1)
      out.push({ clipId: c.id, word: from, start: c.start + ws[0].start, end: c.start + w.end, text: ws.map((x) => x.text).join(' ') })
      from = i + 1
    })
  }
  return out
}

/** Dark ink for light text and white for dark text: used for boxes and outlines. */
export function contrastColor(hex: string): string {
  const h = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? '#1F1D1A' : '#FFFFFF'
}

/** Box padding, outline width and shadow offset, in pixels, for text of `fontPx`. */
export function textEffects(style: TextOverlayStyle, fontPx: number): { pad: number; outline: number; shadow: number } {
  return {
    pad: style === 'box' ? Math.round(fontPx * 0.28) : 0,
    outline: style === 'outline' ? Math.max(1, Math.round(fontPx * 0.08)) : 0,
    shadow: style === 'plain' ? Math.max(1, Math.round(fontPx * 0.05)) : 0
  }
}

export function newImageOverlay(assetId: string, frameAspect: number): ImageOverlay {
  return {
    id: crypto.randomUUID(),
    kind: 'image',
    assetId,
    anchor: 9,
    ...anchorPoint(9, frameAspect),
    width: frameAspect >= 1 ? 0.14 : 0.24,
    opacity: 0.9,
    start: 0,
    end: null
  }
}

/**
 * The on-screen label a scene title gives: without the "(2/3)" that fast-cut pieces carry, and none for the
 * "Adegan 4" fallback names, which say nothing to the viewer. Long titles break into two balanced lines,
 * because text overlays never wrap on their own (\q2 in the export, white-space: pre in the preview).
 */
export function sceneLabelText(title: string): string {
  const t = title.replace(/\s*\(\d+\/\d+\)\s*$/, '').trim()
  if (!t || /^adegan \d+$/i.test(t)) return ''
  const words = t.split(/\s+/)
  if (t.length <= 18 || words.length < 2) return t
  let at = 1
  for (let k = 1; k < words.length; k++) {
    const worst = (i: number): number => Math.max(words.slice(0, i).join(' ').length, words.slice(i).join(' ').length)
    if (worst(k) < worst(at)) at = k
  }
  return `${words.slice(0, at).join(' ')}\n${words.slice(at).join(' ')}`
}

/**
 * Scene labels as text overlays, so the preview and the export draw them like any other overlay text: dark
 * text on a light box near the top. Neighbouring clips with the same label (the pieces of one scene) share
 * one overlay, so the box does not blink at each cut. `items` are the clips' spans on the timeline.
 */
export function sceneLabelOverlays(items: { clipId: string; title: string; start: number; end: number }[], frameAspect: number): TextOverlay[] {
  const out: TextOverlay[] = []
  for (const it of items) {
    const text = sceneLabelText(it.title)
    const last = out[out.length - 1]
    if (last && last.text === text && Math.abs((last.end ?? 0) - it.start) < 0.05) {
      last.end = it.end
      continue
    }
    if (!text) continue
    out.push({
      id: `scene-label-${it.clipId}`,
      kind: 'text',
      text,
      anchor: 8,
      x: 0.5,
      y: frameAspect < 1 ? 0.08 : 0.06,
      size: frameAspect < 1 ? 0.03 : 0.045,
      color: '#1F1D1A',
      style: 'box',
      bold: true,
      start: it.start,
      end: it.end
    })
  }
  return out
}

export function newTextOverlay(start: number, end: number, frameAspect: number): TextOverlay {
  return {
    id: crypto.randomUUID(),
    kind: 'text',
    text: 'Teks baru',
    anchor: 8,
    ...anchorPoint(8, frameAspect),
    size: 0.065,
    color: '#FFFFFF',
    style: 'box',
    bold: true,
    start,
    end
  }
}
