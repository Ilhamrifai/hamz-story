// The still pictures over a clip: the hook text, the user's banner and the channel name. They are drawn once, here,
// on a canvas the size of the output frame. The preview shows that canvas scaled down and the render lays the very
// same pixels over the video as a PNG, so the two cannot differ (and emoji keep their colours, which libass cannot do).
import { CLIPPER_FRAME, bannerY, clipArea, hookY, momentLayout, type ClipperHook, type ClipperLayers, type ClipperLayout, type ClipperMoment, type ClipperSettings, type HookLook, type Size } from '@shared/clipper'

const F = CLIPPER_FRAME
/** Poppins for the letters; emoji fall through to the system's colour emoji font. */
const FAMILY = "'Poppins', 'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', sans-serif"
const HOOK_LOOKS: Record<HookLook, { box: string; ink: string }> = {
  light: { box: '#FFFFFF', ink: '#111111' },
  dark: { box: '#141414', ink: '#FFFFFF' },
  yellow: { box: '#FFE500', ink: '#111111' },
  bar: { box: '#FFFFFF', ink: '#111111' }
}
/** Hook text size at scale 1, as a fraction of the frame height. */
const HOOK_SIZE = 0.023
const HOOK_MAX_WIDTH = 0.86

/** The canvas text needs the caption fonts loaded; an unloaded font would silently draw in the fallback face. */
export async function ensureClipperFonts(): Promise<void> {
  await Promise.all([document.fonts.load("700 40px 'Poppins'"), document.fonts.load("600 40px 'Poppins'")]).catch(() => undefined)
}

function greedy(ctx: CanvasRenderingContext2D, words: string[], max: number): string[] {
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (cur && ctx.measureText(next).width > max) {
      lines.push(cur)
      cur = w
    } else cur = next
  }
  if (cur) lines.push(cur)
  return lines
}

/** Lines of about equal width: the fewest lines that fit, then the narrowest width that still gives that many. */
function balanced(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  let best = greedy(ctx, words, max)
  for (let w = max * 0.96; w > max * 0.4; w -= max * 0.04) {
    const lines = greedy(ctx, words, w)
    if (lines.length > best.length) break
    best = lines
  }
  return best
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2))
}

/**
 * The hook as a band across the top of the frame, `height` pixels tall, with the text set from the left as a title
 * above the picture. The text shrinks until its lines fit the band.
 */
function drawBar(ctx: CanvasRenderingContext2D, text: string, hook: ClipperHook, height: number): void {
  const look = HOOK_LOOKS.bar
  const side = F.w * 0.045
  ctx.save()
  ctx.fillStyle = look.box
  ctx.fillRect(0, 0, F.w, height)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  let px = F.h * 0.0245 * hook.scale
  let lines: string[] = []
  for (let tries = 0; tries < 14; tries++) {
    ctx.font = `700 ${px}px ${FAMILY}`
    lines = greedy(ctx, text.split(/\s+/).filter(Boolean), F.w - side * 2)
    if (lines.length * px * 1.3 <= height - px * 0.7) break
    px *= 0.93
  }
  const lineH = px * 1.3
  const top = (height - lines.length * lineH) / 2
  ctx.fillStyle = look.ink
  lines.forEach((l, i) => ctx.fillText(l, side, top + i * lineH + lineH / 2 + px * 0.03))
  ctx.restore()
}

/**
 * The hook as stacked rounded boxes, one per line, each as wide as its words, centred on `y` (a fraction of the
 * height). With the "bar" look and a band of `bar` pixels reserved at the top (clipArea), it is that band instead.
 */
export function drawHook(ctx: CanvasRenderingContext2D, text: string, hook: ClipperHook, y: number, bar = 0): void {
  const clean = text.trim()
  if (!clean) return
  if (hook.look === 'bar' && bar > 0) return drawBar(ctx, clean, hook, bar)
  const px = F.h * HOOK_SIZE * hook.scale
  const look = HOOK_LOOKS[hook.look]
  ctx.save()
  ctx.font = `700 ${px}px ${FAMILY}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const padX = px * 0.6
  const padY = px * 0.26
  const lineH = px * 1.36
  const lines = balanced(ctx, clean, F.w * HOOK_MAX_WIDTH - padX * 2)
  const total = lines.length * lineH
  const top = Math.min(Math.max(y * F.h - total / 2, padY + 12), F.h - total - padY - 12)
  const boxes = lines.map((l, i) => {
    const w = ctx.measureText(l).width + padX * 2
    return { x: (F.w - w) / 2, y: top + i * lineH - padY, w, h: lineH + padY * 2 }
  })
  // One soft shadow under the whole shape: drawn first, so overlapping boxes do not darken each other.
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)'
  ctx.shadowBlur = px * 0.5
  ctx.shadowOffsetY = px * 0.1
  ctx.fillStyle = look.box
  for (const b of boxes) {
    roundRect(ctx, b.x, b.y, b.w, b.h, px * 0.42)
    ctx.fill()
  }
  ctx.shadowColor = 'transparent'
  for (const b of boxes) {
    roundRect(ctx, b.x, b.y, b.w, b.h, px * 0.42)
    ctx.fill()
  }
  ctx.fillStyle = look.ink
  lines.forEach((l, i) => ctx.fillText(l, F.w / 2, top + i * lineH + lineH / 2 + px * 0.03))
  ctx.restore()
}

/** Banner and channel name: what stays on screen for the whole clip. Returns whether anything was drawn. */
export function drawAlways(ctx: CanvasRenderingContext2D, settings: ClipperSettings, layout: ClipperLayout, banner: HTMLImageElement | null, area: { top: number; size: Size } = { top: 0, size: F }): boolean {
  let drawn = false
  if (settings.banner && banner && banner.naturalWidth > 0) {
    const w = settings.banner.width * F.w
    const h = (w * banner.naturalHeight) / banner.naturalWidth
    ctx.drawImage(banner, (F.w - w) / 2, bannerY(settings, layout, area) * F.h - h / 2, w, h)
    drawn = true
  }
  if (settings.watermark) {
    const px = F.h * 0.0165
    ctx.save()
    ctx.font = `600 ${px}px ${FAMILY}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)'
    ctx.shadowBlur = px * 0.35
    ctx.fillStyle = 'rgba(255, 255, 255, 0.86)'
    ctx.fillText(settings.watermark.text, F.w / 2, settings.watermark.y * F.h)
    ctx.restore()
    drawn = true
  }
  return drawn
}

const banners = new Map<string, Promise<HTMLImageElement | null>>()

/** The banner picture as an image a canvas can be exported with (a data URL keeps the canvas origin-clean). */
export function loadBanner(assetId: string | undefined): Promise<HTMLImageElement | null> {
  if (!assetId) return Promise.resolve(null)
  let hit = banners.get(assetId)
  if (!hit) {
    hit = window.api.assets
      .dataUrl(assetId)
      .then(async (url) => {
        const img = new Image()
        img.src = url
        await img.decode()
        return img
      })
      .catch(() => {
        banners.delete(assetId)
        return null
      })
    banners.set(assetId, hit)
  }
  return hit
}

function canvas(): { el: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const el = document.createElement('canvas')
  el.width = F.w
  el.height = F.h
  return { el, ctx: el.getContext('2d')! }
}

/** The two pictures the render lays over a moment, as PNG data URLs; a layer with nothing on it is null. */
export async function layersFor(settings: ClipperSettings, moment: ClipperMoment): Promise<ClipperLayers> {
  await ensureClipperFonts()
  const banner = await loadBanner(settings.banner?.assetId)
  const layout = momentLayout(settings, moment)
  const area = clipArea(settings, moment)
  const always = canvas()
  const hasAlways = drawAlways(always.ctx, settings, layout, banner, area)
  const hook = canvas()
  const hasHook = settings.hook.show && !!moment.hook.trim()
  if (hasHook) drawHook(hook.ctx, moment.hook, settings.hook, hookY(settings, layout), area.top)
  return { always: hasAlways ? always.el.toDataURL('image/png') : null, hook: hasHook ? hook.el.toDataURL('image/png') : null }
}
