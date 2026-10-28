import { getCaptionFont } from '@shared/captions'
import type { ThumbnailDesign, ThumbnailFormat, ThumbnailPhoto, ThumbnailText } from '@shared/types'

/**
 * Thumbnail drawing. The preview canvas and the saved file both go through drawThumbnail, so what the user sees
 * is exactly what YouTube gets.
 */

// YouTube's recommended sizes (a video, and a Short's full-screen frame); files must stay under 2 MB.
export const THUMB_SIZES: Record<ThumbnailFormat, { w: number; h: number }> = { video: { w: 1280, h: 720 }, shorts: { w: 1080, h: 1920 } }
export const THUMB_MAX_BYTES = 2 * 1024 * 1024

/**
 * A new text block. Text size is a fraction of the frame height, so a tall Shorts frame needs a much smaller one;
 * its title sits centered in the top part, as the Shorts player covers the bottom with the title and buttons.
 */
export function newThumbnailText(text: string, y = 0.3, format: ThumbnailFormat = 'video'): ThumbnailText {
  const t: ThumbnailText = { id: crypto.randomUUID(), text, font: 'anton', size: 0.17, color: '#FFFFFF', outline: '#1F1D1A', x: 0.3, y, uppercase: true }
  return format === 'shorts' ? { ...t, size: 0.075, x: 0.5 } : t
}

/** More than two words go on two short lines, so the title can stay big. Text that already has line breaks is kept. */
export function twoLines(text: string): string {
  if (text.includes('\n')) return text
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length <= 2) return words.join(' ')
  const half = Math.ceil(words.length / 2)
  return `${words.slice(0, half).join(' ')}\n${words.slice(half).join(' ')}`
}

/**
 * The tilted clickbait look: a big white hook word, a smaller yellow line under it and a row of emoji, all leaning
 * the same way with a hard shadow. Built from the given title, so only the words need changing afterwards.
 */
export function viralThumbnailTexts(title: string, format: ThumbnailFormat = 'video'): ThumbnailText[] {
  const words = title.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  const hook = words.slice(0, words.length >= 4 ? 2 : 1).join(' ') || 'Judul'
  const rest = words.slice(words.length >= 4 ? 2 : 1).join(' ')
  const shorts = format === 'shorts'
  const look = { tilt: -5, slant: true, shadow: true, uppercase: true }
  const text = (s: string, y: number, size: number, color: string): ThumbnailText => ({
    ...newThumbnailText(s, y, format),
    ...look,
    size,
    color
  })
  return [
    text(hook, shorts ? 0.11 : 0.22, shorts ? 0.11 : 0.2, '#FFFFFF'),
    ...(rest ? [text(rest, shorts ? 0.21 : 0.44, shorts ? 0.065 : 0.12, '#FFD43B')] : []),
    // Emoji keep their own colors, and an outline around them reads as a smudge.
    { ...text('😱😱😱', rest ? (shorts ? 0.285 : 0.6) : shorts ? 0.21 : 0.44, shorts ? 0.04 : 0.08, '#FFFFFF'), outline: null, uppercase: false }
  ]
}

export function defaultThumbnailDesign(title: string, bgAssetId: string | null, format: ThumbnailFormat = 'video'): ThumbnailDesign {
  // A thumbnail title works best as a few big words, not the whole video title.
  const text = twoLines(title.trim().split(/\s+/).slice(0, 4).join(' '))
  const first = newThumbnailText(text || 'Judul', format === 'shorts' ? 0.2 : 0.3, format)
  return { bgAssetId, zoom: 1, focusX: 0.5, focusY: 0.5, shade: 0.5, texts: [first], chosenAssetId: null }
}

function fontOf(t: ThumbnailText, px: number): string {
  const f = getCaptionFont(t.font)
  return `${f.id === 'poppins' ? 800 : 400} ${px}px '${f.family}', sans-serif`
}

/** Waits for every font the design uses, so the first draw does not fall back to a system font. */
export async function loadThumbnailFonts(design: ThumbnailDesign): Promise<void> {
  await Promise.all(design.texts.map((t) => document.fonts.load(fontOf(t, 40)).catch(() => [])))
}

interface TextBox {
  id: string
  x0: number
  y0: number
  x1: number
  y1: number
}

// How far slanted letters lean: the top of a line moves right by this much of its height.
const SLANT = 0.2

interface TextLayout {
  lines: string[]
  px: number
  lineH: number
  /** The upright block, before tilting, around its center (cx, cy). */
  width: number
  height: number
  cx: number
  cy: number
  angle: number
  /** What the tilted block covers on the canvas; used for keeping it in frame and for clicks. */
  box: TextBox
}

/** Each text block's lines, size and box on a w×h canvas; shared by drawing and by hit testing for drags. */
function layout(ctx: CanvasRenderingContext2D, w: number, h: number, t: ThumbnailText): TextLayout {
  const lines = (t.uppercase ? t.text.toLocaleUpperCase('id') : t.text).split('\n')
  const angle = ((t.tilt ?? 0) * Math.PI) / 180
  const cos = Math.abs(Math.cos(angle))
  const sin = Math.abs(Math.sin(angle))
  let px = Math.max(8, t.size * h)
  ctx.font = fontOf(t, px)
  const lean = t.slant ? SLANT * px * 1.08 : 0
  let width = Math.max(1, ...lines.map((l) => ctx.measureText(l).width)) + lean
  // A long line shrinks to fit the frame instead of running off its edges; a tilted one by its slanted span.
  const maxW = w * 0.92
  const span = width * cos + px * 1.08 * lines.length * sin
  if (span > maxW) {
    px *= maxW / span
    width *= maxW / span
  }
  const lineH = px * 1.08
  const height = lineH * lines.length
  const outerW = width * cos + height * sin
  const outerH = width * sin + height * cos
  // The block always stays inside the frame, wherever it was dragged.
  const keep = (v: number, half: number, size: number): number => (half * 2 >= size ? size / 2 : Math.min(size - half, Math.max(half, v)))
  const cx = keep(t.x * w, outerW / 2 + w * 0.01, w)
  const cy = keep(t.y * h, outerH / 2 + h * 0.01, h)
  return {
    lines,
    px,
    lineH,
    width,
    height,
    cx,
    cy,
    angle,
    box: { id: t.id, x0: cx - outerW / 2, y0: cy - outerH / 2, x1: cx + outerW / 2, y1: cy + outerH / 2 }
  }
}

export function textBoxes(ctx: CanvasRenderingContext2D, w: number, h: number, design: ThumbnailDesign): TextBox[] {
  return design.texts.map((t) => layout(ctx, w, h, t).box)
}

/** Loaded pictures of the thumbnail's photos, by asset id. */
export type PhotoImages = Record<string, HTMLImageElement | undefined>

export function newThumbnailPhoto(assetId: string, format: ThumbnailFormat = 'video'): ThumbnailPhoto {
  const p: ThumbnailPhoto = { id: crypto.randomUUID(), assetId, x: 0.76, y: 0.58, size: 0.28, shape: 'circle', border: '#FFFFFF' }
  return format === 'shorts' ? { ...p, x: 0.5, y: 0.52, size: 0.5 } : p
}

/** A photo's box on a w×h canvas, kept inside the frame like the texts; shared by drawing and by dragging. */
function photoBox(w: number, h: number, p: ThumbnailPhoto, img: HTMLImageElement | undefined): TextBox {
  const width = p.size * w
  const ratio = p.shape === 'circle' || !img?.naturalWidth ? 1 : img.naturalHeight / img.naturalWidth
  const height = Math.min(h * 0.96, width * ratio)
  const keep = (v: number, half: number, size: number): number => (half * 2 >= size ? size / 2 : Math.min(size - half, Math.max(half, v)))
  const cx = keep(p.x * w, width / 2 + w * 0.01, w)
  const cy = keep(p.y * h, height / 2 + h * 0.01, h)
  return { id: p.id, x0: cx - width / 2, y0: cy - height / 2, x1: cx + width / 2, y1: cy + height / 2 }
}

export function photoBoxes(w: number, h: number, design: ThumbnailDesign, pics: PhotoImages): TextBox[] {
  return (design.photos ?? []).map((p) => photoBox(w, h, p, pics[p.assetId]))
}

function photoPath(ctx: CanvasRenderingContext2D, b: TextBox, shape: ThumbnailPhoto['shape']): void {
  const bw = b.x1 - b.x0
  const bh = b.y1 - b.y0
  ctx.beginPath()
  if (shape === 'circle') ctx.ellipse(b.x0 + bw / 2, b.y0 + bh / 2, bw / 2, bh / 2, 0, 0, Math.PI * 2)
  else ctx.roundRect(b.x0, b.y0, bw, bh, Math.min(bw, bh) * 0.1)
}

/** Photos fill their frame like a cover crop, with a thick border and a soft shadow so they stand off the picture. */
function drawPhotos(ctx: CanvasRenderingContext2D, w: number, h: number, design: ThumbnailDesign, pics: PhotoImages, selectedId?: string | null): void {
  for (const p of design.photos ?? []) {
    const img = pics[p.assetId]
    if (!img?.naturalWidth) continue
    const b = photoBox(w, h, p, img)
    const bw = b.x1 - b.x0
    const bh = b.y1 - b.y0
    const s = Math.max(bw / img.naturalWidth, bh / img.naturalHeight)
    const sw = bw / s
    const sh = bh / s
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.5)'
    ctx.shadowBlur = bw * 0.06
    ctx.shadowOffsetY = bw * 0.02
    photoPath(ctx, b, p.shape)
    ctx.fillStyle = p.border ?? '#000000'
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.clip()
    ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, b.x0, b.y0, bw, bh)
    ctx.restore()
    if (p.border) {
      ctx.save()
      photoPath(ctx, b, p.shape)
      ctx.lineWidth = Math.max(2, bw * 0.035)
      ctx.strokeStyle = p.border
      ctx.stroke()
      ctx.restore()
    }
    if (p.id === selectedId) {
      ctx.save()
      ctx.setLineDash([w * 0.008, w * 0.006])
      ctx.lineWidth = Math.max(1, w * 0.002)
      ctx.strokeStyle = '#E4572E'
      const pad = bw * 0.04
      ctx.strokeRect(b.x0 - pad, b.y0 - pad, bw + pad * 2, bh + pad * 2)
      ctx.restore()
    }
  }
}

export function drawThumbnail(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  design: ThumbnailDesign,
  bg: HTMLImageElement | null,
  pics: PhotoImages = {},
  selectedId?: string | null
): void {
  ctx.save()
  ctx.fillStyle = '#1F1D1A'
  ctx.fillRect(0, 0, w, h)
  if (bg && bg.naturalWidth) {
    // Cover the frame, then zoom; focus 0..1 slides the crop from one edge to the other.
    const s = Math.max(w / bg.naturalWidth, h / bg.naturalHeight) * Math.max(1, design.zoom)
    const dw = bg.naturalWidth * s
    const dh = bg.naturalHeight * s
    ctx.drawImage(bg, (w - dw) * design.focusX, (h - dh) * design.focusY, dw, dh)
  }
  if (design.shade > 0) {
    // The title sits on the left of a video thumbnail and at the top of a Shorts one, so the shade starts there.
    const g = h > w ? ctx.createLinearGradient(0, 0, 0, h * 0.55) : ctx.createLinearGradient(0, 0, w * 0.7, 0)
    g.addColorStop(0, `rgba(0,0,0,${0.78 * design.shade})`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  }
  // Photos go under the texts, so a title laid over a photo still reads.
  drawPhotos(ctx, w, h, design, pics, selectedId)
  for (const t of design.texts) {
    if (!t.text.trim()) continue
    const { lines, px, lineH, width, height, cx, cy, angle } = layout(ctx, w, h, t)
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(angle)
    ctx.font = fontOf(t, px)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    const drop = px * 0.07
    lines.forEach((line, i) => {
      const y = -height / 2 + lineH * (i + 0.5)
      ctx.save()
      // Slant each line about its own middle, so the block keeps its place and only the letters lean.
      if (t.slant) ctx.transform(1, 0, -SLANT, 1, SLANT * y, 0)
      if (t.shadow) {
        // A solid copy behind, shifted down-right: the raised sticker look of clickbait titles.
        ctx.fillStyle = 'rgba(0,0,0,0.85)'
        ctx.strokeStyle = 'rgba(0,0,0,0.85)'
        ctx.lineWidth = t.outline ? px * 0.16 : 0
        if (t.outline) ctx.strokeText(line, drop, y + drop)
        ctx.fillText(line, drop, y + drop)
      }
      if (t.outline) {
        // A thick outline with a soft shadow keeps the title readable on any picture, even at phone size.
        if (!t.shadow) {
          ctx.shadowColor = 'rgba(0,0,0,0.45)'
          ctx.shadowBlur = px * 0.12
          ctx.shadowOffsetY = px * 0.05
        }
        ctx.lineWidth = px * 0.16
        ctx.strokeStyle = t.outline
        ctx.strokeText(line, 0, y)
        ctx.shadowColor = 'transparent'
      }
      ctx.fillStyle = t.color
      ctx.fillText(line, 0, y)
      ctx.restore()
    })
    if (t.id === selectedId) {
      ctx.setLineDash([w * 0.008, w * 0.006])
      ctx.lineWidth = Math.max(1, w * 0.002)
      ctx.strokeStyle = '#E4572E'
      const pad = px * 0.15
      ctx.strokeRect(-width / 2 - pad, -height / 2 - pad, width + pad * 2, height + pad * 2)
    }
    ctx.restore()
  }
  ctx.restore()
}

/** The finished file (1280×720, or 1080×1920 for Shorts) as a JPEG data URL under YouTube's 2 MB limit (no selection frame). */
export function renderThumbnail(design: ThumbnailDesign, bg: HTMLImageElement | null, pics: PhotoImages = {}, format: ThumbnailFormat = 'video'): string {
  const { w, h } = THUMB_SIZES[format]
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  drawThumbnail(canvas.getContext('2d')!, w, h, design, bg, pics)
  for (const q of [0.92, 0.85, 0.75, 0.6]) {
    const url = canvas.toDataURL('image/jpeg', q)
    if (url.length * 0.75 < THUMB_MAX_BYTES) return url
  }
  return canvas.toDataURL('image/jpeg', 0.5)
}
