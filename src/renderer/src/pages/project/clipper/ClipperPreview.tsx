import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react'
import type { CaptionChunk } from '@shared/captions'
import {
  CLIPPER_FRAME,
  CLIPPER_MAX_ZOOM,
  FIT_BLUR,
  FIT_MAX_ZOOM,
  FIT_MIN_ZOOM,
  TRANSLATION_STYLE,
  bannerY,
  cropFromRect,
  cropRect,
  fitOf,
  fitRect,
  fitViews,
  followPanel,
  floatingHookLayout,
  hookFont,
  hookY,
  moveHookBlock,
  panelFrames,
  panelViews,
  trackAt,
  translationAt,
  translationBlock,
  zoomAt,
  type ClipperLayout,
  type ClipperMoment,
  type ClipperSettings,
  type ClipperTrack,
  type PanelCrop,
  type Size,
  type TranslatedLine,
  CUT_FLASH,
  cutFlashAt,
  flashCuts
} from '@shared/clipper'
import type { EditorSettings } from '@shared/types'
import { cx } from '../../../components/ui'
import { Caption } from '../editor/Player'
import { drawAlways, drawHook } from './draw'

const F = CLIPPER_FRAME
/** One colour per screen, the same on the preview and on the source picture, so it is clear which box is which. */
export const PANEL_COLORS = ['#E4572E', '#2F7FD6']
/** What the two screens of a layout are called: stacked ones by place, a pip clip's by role. */
export const panelNames = (layout: ClipperLayout): [string, string] => (layout.kind === 'pip' ? ['Layar utama', 'Kotak kecil'] : ['Layar atas', 'Layar bawah'])

/** Calls `draw` whenever the video shows another frame: every animation frame while it plays, on seeks while paused. */
function useVideoFrames(video: RefObject<HTMLVideoElement | null>, draw: () => void): void {
  const latest = useRef(draw)
  latest.current = draw
  useEffect(() => {
    const v = video.current
    if (!v) return
    let raf = 0
    const tick = (): void => {
      latest.current()
      raf = v.paused ? 0 : requestAnimationFrame(tick)
    }
    const kick = (): void => {
      if (!raf) raf = requestAnimationFrame(tick)
    }
    const once = (): void => latest.current()
    v.addEventListener('play', kick)
    for (const name of ['seeked', 'loadeddata', 'timeupdate'] as const) v.addEventListener(name, once)
    kick()
    return () => {
      cancelAnimationFrame(raf)
      v.removeEventListener('play', kick)
      for (const name of ['seeked', 'loadeddata', 'timeupdate'] as const) v.removeEventListener(name, once)
    }
  }, [video])
  // Every render may have changed what is drawn (a dragged screen, a new size), so the frame is redrawn after it.
  useEffect(() => latest.current())
}

/**
 * Playback of one stretch of the source: clip time `t` (seconds from the stretch's start), looping at its end. A new
 * stretch starts paused at its first frame.
 */
export function useClipPlayback(video: RefObject<HTMLVideoElement | null>, startMs: number, endMs: number): { t: number; playing: boolean; toggle: () => void; seek: (sec: number) => void } {
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const range = useRef({ start: 0, end: 0 })
  range.current = { start: startMs / 1000, end: endMs / 1000 }
  useEffect(() => {
    const v = video.current
    if (!v) return
    v.pause()
    v.currentTime = startMs / 1000
    setT(0)
  }, [video, startMs, endMs])
  useEffect(() => {
    const v = video.current
    if (!v) return
    let raf = 0
    const tick = (): void => {
      const { start, end } = range.current
      if (v.currentTime >= end - 0.03) v.currentTime = start
      setT(Math.max(0, v.currentTime - start))
      raf = v.paused ? 0 : requestAnimationFrame(tick)
    }
    const onPlay = (): void => {
      setPlaying(true)
      if (!raf) raf = requestAnimationFrame(tick)
    }
    const onPause = (): void => setPlaying(false)
    const onSeeked = (): void => setT(Math.max(0, Math.min(range.current.end, v.currentTime) - range.current.start))
    v.addEventListener('play', onPlay)
    v.addEventListener('pause', onPause)
    v.addEventListener('seeked', onSeeked)
    return () => {
      cancelAnimationFrame(raf)
      v.removeEventListener('play', onPlay)
      v.removeEventListener('pause', onPause)
      v.removeEventListener('seeked', onSeeked)
    }
  }, [video])
  return {
    t,
    playing,
    toggle: () => {
      const v = video.current
      if (!v) return
      const { start, end } = range.current
      if (!v.paused) return v.pause()
      if (v.currentTime < start || v.currentTime >= end - 0.05) v.currentTime = start
      void v.play().catch(() => undefined)
    },
    seek: (sec) => {
      const v = video.current
      if (!v) return
      const { start, end } = range.current
      v.currentTime = start + Math.max(0, Math.min(end - start, sec))
    }
  }
}

function useBox(ref: RefObject<HTMLElement | null>, ratio: number): Size {
  const [box, setBox] = useState<Size>({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = (): void => {
      const w = el.clientWidth
      const h = el.clientHeight
      // The largest box of the wanted shape inside the element, in whole pixels.
      const width = Math.floor(Math.min(w, h * ratio))
      setBox((b) => (b.w === width ? b : { w: width, h: Math.round(width / ratio) }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref, ratio])
  return box
}

let measureCtx: CanvasRenderingContext2D | null = null
function textWidth(font: string, text: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d')
  if (!measureCtx) return text.length * 10
  measureCtx.font = font
  return measureCtx.measureText(text).width
}

/** The translated line, laid out by the same function as the export's subtitle file. */
function Translation({ lines, t, y, width, height }: { lines: TranslatedLine[]; t: number; y: number; width: number; height: number }) {
  const line = translationAt(lines, t)
  if (!line) return null
  const s = TRANSLATION_STYLE
  const b = translationBlock(line.text, (text, px) => textWidth(`${s.weight} ${px}px '${s.family}'`, text), { w: width, h: height }, y)
  const alpha = Math.round(s.boxAlpha * 255).toString(16).padStart(2, '0')
  return (
    <div
      className="pointer-events-none absolute whitespace-nowrap text-center"
      style={{ left: b.left - b.pad, top: b.top - b.pad, width: b.w + b.pad * 2, padding: b.pad, borderRadius: b.radius, background: `${s.box}${alpha}`, color: s.color, fontFamily: `'${s.family}', sans-serif`, fontWeight: s.weight, fontSize: b.px, lineHeight: s.cell }}
    >
      {b.lines.map((l, i) => <div key={i}>{l}</div>)}
    </div>
  )
}

/** A screen's crop after a drag, normalised so its centre never drifts past the edge the picture stops at. */
function settle(crop: PanelCrop, aspect: number, src: Size): PanelCrop {
  return cropFromRect(cropRect(crop, aspect, src), aspect, src)
}

const withPanel = (layout: ClipperLayout, i: number, crop: PanelCrop): ClipperLayout => ({ ...layout, panels: i === 0 ? [crop, layout.panels[1]] : [layout.panels[0], crop] })

/**
 * The clip as it will be rendered: the screens drawn from the one source video, the hook and banner pictures the
 * render also uses, and captions and translation laid out by the export's own rules. With `edit`, a screen can be
 * dragged to move its picture, scrolled to zoom, and the seam between two screens dragged up or down.
 */
export function ClipperPreview({
  video, src, layout, area, track, startSec, settings, moment, chunks, translation, t, editor, edit, editCaption, banner, fonts, onLayout, onHookPosition
}: {
  video: RefObject<HTMLVideoElement | null>
  /** The source's frame size, as the render reads it. */
  src: Size
  layout: ClipperLayout
  /** The room the screens are laid out in: the whole frame, or what a hook bar leaves under it (shared clipArea). */
  area: { top: number; size: Size }
  /** The camera path of the face-following screen for this cut, when it is current; null shows the screens as placed. */
  track: ClipperTrack | null
  /** Where the clip starts in the source, in seconds: the camera path runs in clip time. */
  startSec: number
  settings: ClipperSettings
  moment: ClipperMoment | null
  chunks: CaptionChunk[]
  translation: TranslatedLine[] | null
  t: number
  editor: EditorSettings
  edit: boolean
  editCaption: boolean
  banner: HTMLImageElement | null
  /** Changes once the caption fonts have loaded, so the text pictures are drawn again in the right face. */
  fonts: number
  onLayout: (layout: ClipperLayout) => void
  onHookPosition: (position: { x: number; y: number }) => void
}) {
  const holder = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const always = useRef<HTMLCanvasElement>(null)
  const hook = useRef<HTMLCanvasElement>(null)
  const box = useBox(holder, F.w / F.h)
  const drag = useRef<{ px: number; py: number; crop: PanelCrop; box: { x: number; y: number } } | null>(null)
  const fitDrag = useRef<{ px: number; py: number; x: number; y: number } | null>(null)
  const hookDrag = useRef<{ px: number; py: number; x: number; y: number } | null>(null)

  useVideoFrames(video, () => {
    const v = video.current
    const c = canvas.current
    if (!v || !c || !box.w || v.readyState < 2) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.round(box.w * dpr)
    const h = Math.round(box.h * dpr)
    if (c.width !== w || c.height !== h) {
      c.width = w
      c.height = h
    }
    const ctx = c.getContext('2d')
    if (!ctx) return
    const k = w / F.w
    // The file may store other pixel dimensions than the picture it shows; crops are in the picture's own.
    const sx = v.videoWidth / src.w
    const sy = v.videoHeight / src.h
    const put = (view: { src: { x: number; y: number; w: number; h: number }; dst: { x: number; y: number; w: number; h: number } }): void =>
      ctx.drawImage(v, view.src.x * sx, view.src.y * sy, view.src.w * sx, view.src.h * sy, view.dst.x * k, (view.dst.y + area.top) * k, view.dst.w * k, view.dst.h * k)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, w, h)
    if (layout.kind === 'fit') {
      const fit = fitOf(layout)
      const { back, front, round } = fitViews(src, area.size, fit)
      if (fit.bg === 'white') {
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, area.top * k, area.size.w * k, area.size.h * k)
      }
      if (back) {
        // A canvas blur fades to transparent at the edges, where FFmpeg's repeats the edge pixels; the sharp copy
        // underneath fills that fade with picture instead of black.
        put(back)
        ctx.filter = `blur(${FIT_BLUR * k}px)`
        put(back)
        ctx.filter = 'none'
      }
      ctx.save()
      if (round) {
        const { rect, radius } = round
        ctx.beginPath()
        ctx.roundRect(rect.x * k, (rect.y + area.top) * k, rect.w * k, rect.h * k, radius * k)
        ctx.clip()
      }
      put(front)
      ctx.restore()
    } else {
      // The followed screen is drawn where the camera path puts it at the frame the video shows right now.
      const follow = track ? followPanel(layout) : null
      const clipT = v.currentTime - startSec
      const at = track && follow !== null ? { panel: follow, ...trackAt(track, clipT) } : null
      // Inside a zoom the screens are the zoomed ones: a jump cut, as the render makes it.
      for (const view of panelViews(layout, src, area.size, at, zoomAt(moment?.zooms, clipT) ? settings.zoom : null)) put(view)
      // The flash at the source's cuts covers the screens only, under the hook and captions, as the render lays it.
      const flash = cutFlashAt(flashCuts(settings, track), clipT)
      if (flash > 0) {
        ctx.globalAlpha = flash
        ctx.fillStyle = CUT_FLASH.color
        ctx.fillRect(0, area.top * k, area.size.w * k, area.size.h * k)
        ctx.globalAlpha = 1
      }
    }
  })

  // Where the hook and banner sit follows the screens unless the user placed them, so both are redrawn with the layout.
  const hookAt = hookY(settings, layout)
  const bannerAt = bannerY(settings, layout, area)
  useEffect(() => {
    const ctx = always.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, F.w, F.h)
    drawAlways(ctx, settings, layout, banner, area)
  }, [settings.banner, settings.watermark, bannerAt, banner, fonts])

  const hookText = settings.hook.show ? (moment?.hook ?? '') : ''
  useEffect(() => {
    const ctx = hook.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, F.w, F.h)
    if (hookText) drawHook(ctx, hookText, settings.hook, hookAt, area.top)
  }, [hookText, settings.hook, hookAt, area.top, fonts])

  const scale = box.w / F.w
  const frames = layout.kind === 'fit' ? [] : panelFrames(layout, area.size)
  const names = panelNames(layout)
  const fill: CSSProperties = { width: box.w, height: box.h }
  // A bar hook is the top of the layout and never leaves; the other looks may show for the first seconds only.
  const hookOn = !!hookText && (settings.hook.look === 'bar' || settings.hook.sec <= 0 || t < settings.hook.sec)
  const hookBounds = hookOn && settings.hook.look !== 'bar'
    ? floatingHookLayout(hookText, settings.hook, hookAt, (text, px) => textWidth(hookFont(px, settings.hook.look), text)).bounds
    : null

  return (
    <div ref={holder} className="flex size-full min-h-0 items-center justify-center">
      <div className="relative overflow-hidden rounded-xl bg-black shadow-ink" style={fill}>
        <canvas ref={canvas} className="absolute inset-0" style={fill} />
        <canvas ref={always} width={F.w} height={F.h} className="pointer-events-none absolute inset-0" style={fill} />
        <canvas ref={hook} width={F.w} height={F.h} className="pointer-events-none absolute inset-0" style={{ ...fill, visibility: hookOn ? 'visible' : 'hidden' }} />
        {edit && frames.map((f, i) => (
          <div
            key={i}
            title={layout.kind === 'pip' && i === 1 ? 'Seret untuk memindahkan kotaknya, gulir untuk zoom isinya' : 'Seret untuk menggeser gambar, gulir untuk zoom'}
            className="absolute cursor-grab touch-none active:cursor-grabbing"
            style={{ left: f.x * scale, top: (f.y + area.top) * scale, width: f.w * scale, height: f.h * scale, boxShadow: `inset 0 0 0 2px ${PANEL_COLORS[i]}` }}
            onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
              drag.current = { px: e.clientX, py: e.clientY, crop: layout.panels[i], box: { x: (f.x + f.w / 2) / area.size.w, y: (f.y + f.h / 2) / area.size.h } }
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              const d = drag.current
              if (!d) return
              // The small screen of a pip clip is moved as a whole; what it shows is chosen on the source picture.
              if (layout.kind === 'pip' && i === 1) {
                const pip = layout.pip ?? { x: d.box.x, y: d.box.y, w: f.w / area.size.w, aspect: f.w / f.h }
                const x = Math.min(1, Math.max(0, d.box.x + (e.clientX - d.px) / scale / area.size.w))
                const y = Math.min(1, Math.max(0, d.box.y + (e.clientY - d.py) / scale / area.size.h))
                return onLayout({ ...layout, pip: { ...pip, x, y } })
              }
              const aspect = f.w / f.h
              const shown = cropRect(d.crop, aspect, src)
              // The picture follows the pointer, so the crop moves the other way.
              const dx = ((e.clientX - d.px) / scale) * (shown.w / f.w)
              const dy = ((e.clientY - d.py) / scale) * (shown.h / f.h)
              onLayout(withPanel(layout, i, settle({ ...d.crop, x: d.crop.x - dx / src.w, y: d.crop.y - dy / src.h }, aspect, src)))
            }}
            onPointerUp={() => (drag.current = null)}
            onWheel={(e) => {
              const zoom = Math.min(CLIPPER_MAX_ZOOM, Math.max(1, layout.panels[i].zoom * Math.exp(-e.deltaY * 0.0015)))
              onLayout(withPanel(layout, i, settle({ ...layout.panels[i], zoom }, f.w / f.h, src)))
            }}
          >
            <span className="absolute left-1.5 top-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-white" style={{ background: PANEL_COLORS[i] }}>
              {frames.length > 1 ? names[i] : 'Layar'}
            </span>
          </div>
        ))}
        {edit && layout.kind === 'fit' && (() => {
          const fit = fitOf(layout)
          const { front, round } = fitViews(src, area.size, fit)
          const shown = front.dst
          return (
            <div
              title="Seret untuk menggeser gambar, gulir untuk mengubah ukurannya"
              className="absolute cursor-grab touch-none active:cursor-grabbing"
              style={{ left: shown.x * scale, top: (shown.y + area.top) * scale, width: shown.w * scale, height: shown.h * scale, borderRadius: round && shown.w === round.rect.w && shown.h === round.rect.h ? round.radius * scale : 0, boxShadow: `inset 0 0 0 2px ${PANEL_COLORS[0]}` }}
              onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
                // The drag starts from where the picture really lies, not from a stored place it was held back from.
                const whole = fitRect(src, area.size, fit)
                fitDrag.current = { px: e.clientX, py: e.clientY, x: (whole.x + whole.w / 2) / area.size.w, y: (whole.y + whole.h / 2) / area.size.h }
                e.currentTarget.setPointerCapture(e.pointerId)
              }}
              onPointerMove={(e) => {
                const d = fitDrag.current
                if (!d) return
                const x = Math.min(1, Math.max(0, d.x + (e.clientX - d.px) / scale / area.size.w))
                const y = Math.min(1, Math.max(0, d.y + (e.clientY - d.py) / scale / area.size.h))
                onLayout({ ...layout, fit: { ...fit, x, y } })
              }}
              onPointerUp={() => (fitDrag.current = null)}
              onWheel={(e) => onLayout({ ...layout, fit: { ...fit, zoom: Math.min(FIT_MAX_ZOOM, Math.max(FIT_MIN_ZOOM, fit.zoom * Math.exp(-e.deltaY * 0.0015))) } })}
            >
              <span className="absolute left-1.5 top-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-white" style={{ background: PANEL_COLORS[0] }}>Gambar</span>
            </div>
          )
        })()}
        {edit && layout.kind === 'split' && (
          <div
            title="Seret untuk mengubah tinggi kedua layar"
            className="absolute inset-x-0 z-10 flex h-4 -translate-y-1/2 cursor-row-resize touch-none items-center justify-center"
            style={{ top: (frames[0].h + area.top) * scale }}
            onPointerDown={(e: PointerEvent<HTMLDivElement>) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
              const top = e.currentTarget.parentElement!.getBoundingClientRect().top
              onLayout({ ...layout, splitAt: Math.min(0.8, Math.max(0.2, (e.clientY - top - area.top * scale) / (area.size.h * scale))) })
            }}
          >
            <span className="h-1.5 w-14 rounded-full border border-ink bg-white" />
          </div>
        )}
        {settings.subtitles.show && settings.subtitles.mode !== 'translation' && <Caption chunks={chunks} t={t} editor={editor} width={box.w} height={box.h} editable={editCaption} />}
        {translation && <Translation lines={translation} t={t} y={settings.subtitles.translationY} width={box.w} height={box.h} />}
        {editCaption && hookBounds && (
          <div
            role="button"
            aria-label="Geser teks hook"
            title="Seret untuk memindahkan teks hook; tombol panah untuk menggeser sedikit"
            tabIndex={0}
            className="absolute z-20 cursor-grab touch-none rounded-sm outline outline-1 outline-dashed outline-accent/60 hover:outline-2 focus-visible:outline-2 active:cursor-grabbing"
            style={{ left: hookBounds.x * scale, top: hookBounds.y * scale, width: hookBounds.w * scale, height: hookBounds.h * scale }}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              e.preventDefault()
              e.currentTarget.focus({ preventScroll: true })
              hookDrag.current = { px: e.clientX, py: e.clientY, x: (hookBounds.x + hookBounds.w / 2) / F.w, y: (hookBounds.y + hookBounds.h / 2) / F.h }
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              const d = hookDrag.current
              if (!d || !scale || !e.currentTarget.hasPointerCapture(e.pointerId)) return
              // Store the visible centre, so dragging away from a clamped edge starts without a jump.
              onHookPosition(moveHookBlock(hookBounds, d.x + (e.clientX - d.px) / scale / F.w, d.y + (e.clientY - d.py) / scale / F.h, settings.hook.look))
            }}
            onPointerUp={() => (hookDrag.current = null)}
            onPointerCancel={() => (hookDrag.current = null)}
            onLostPointerCapture={() => (hookDrag.current = null)}
            onKeyDown={(e) => {
              const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
              if (!delta) return
              e.preventDefault()
              e.stopPropagation()
              const step = e.shiftKey ? 20 : 4
              onHookPosition(moveHookBlock(hookBounds, (hookBounds.x + hookBounds.w / 2 + delta[0] * step) / F.w, (hookBounds.y + hookBounds.h / 2 + delta[1] * step) / F.h, settings.hook.look))
            }}
          />
        )}
      </div>
    </div>
  )
}

/**
 * The whole source picture with a box for each screen: drag a box to choose what that screen shows, drag its corner
 * to zoom. The boxes keep their screen's shape, so what is inside the box is exactly what the clip shows.
 */
export function SourceMap({
  video, src, layout, frame, at, onLayout
}: {
  video: RefObject<HTMLVideoElement | null>
  src: Size
  layout: ClipperLayout
  /** The room the screens are laid out in (clipArea): it decides each screen's shape. */
  frame: Size
  /** Where the camera of a face-following screen stands now, so its box moves with it. */
  at?: { panel: number; x: number; y: number } | null
  onLayout: (layout: ClipperLayout) => void
}) {
  const holder = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const box = useBox(holder, src.w / src.h)
  const drag = useRef<{ px: number; py: number; x: number; y: number; w: number; resize: boolean } | null>(null)

  useVideoFrames(video, () => {
    const v = video.current
    const c = canvas.current
    if (!v || !c || !box.w || v.readyState < 2) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.round(box.w * dpr)
    const h = Math.round(box.h * dpr)
    if (c.width !== w || c.height !== h) {
      c.width = w
      c.height = h
    }
    c.getContext('2d')?.drawImage(v, 0, 0, w, h)
  })

  const k = box.w / src.w
  const frames = layout.kind === 'fit' ? [] : panelFrames(layout, frame)
  return (
    <div ref={holder} className="w-full" style={{ aspectRatio: `${src.w} / ${src.h}` }}>
      <div className="relative overflow-hidden rounded-lg bg-black" style={{ width: box.w, height: box.h }}>
        <canvas ref={canvas} className="absolute inset-0" style={{ width: box.w, height: box.h }} />
        {frames.map((f, i) => {
          const aspect = f.w / f.h
          const r = cropRect(at && at.panel === i ? { ...layout.panels[i], x: at.x, y: at.y } : layout.panels[i], aspect, src)
          const start = (e: PointerEvent<HTMLElement>, resize: boolean): void => {
            e.stopPropagation()
            drag.current = { px: e.clientX, py: e.clientY, x: r.x, y: r.y, w: r.w, resize }
            e.currentTarget.setPointerCapture(e.pointerId)
          }
          const move = (e: PointerEvent<HTMLElement>): void => {
            const d = drag.current
            if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return
            const dx = (e.clientX - d.px) / k
            const dy = (e.clientY - d.py) / k
            onLayout(withPanel(layout, i, d.resize ? cropFromRect({ x: d.x, y: d.y, w: d.w + dx }, aspect, src) : cropFromRect({ x: d.x + dx, y: d.y + dy, w: d.w }, aspect, src)))
          }
          return (
            <div
              key={i}
              title="Seret untuk memilih bagian yang tampil"
              className={cx('absolute cursor-move touch-none')}
              style={{ left: r.x * k, top: r.y * k, width: r.w * k, height: r.h * k, boxShadow: `inset 0 0 0 2px ${PANEL_COLORS[i]}, 0 0 0 1px rgba(0,0,0,0.5)`, background: `${PANEL_COLORS[i]}22` }}
              onPointerDown={(e) => start(e, false)}
              onPointerMove={move}
              onPointerUp={() => (drag.current = null)}
            >
              <span className="absolute left-1 top-1 rounded px-1 text-[10px] font-semibold leading-4 text-white" style={{ background: PANEL_COLORS[i] }}>
                {frames.length > 1 ? (layout.kind === 'pip' ? (i === 0 ? 'Utama' : 'Kotak') : i === 0 ? 'Atas' : 'Bawah') : 'Layar'}
              </span>
              <span
                title="Seret untuk memperbesar atau memperkecil"
                className="absolute -bottom-1 -right-1 size-3.5 cursor-nwse-resize rounded-sm border border-white"
                style={{ background: PANEL_COLORS[i] }}
                onPointerDown={(e) => start(e, true)}
                onPointerMove={move}
                onPointerUp={() => (drag.current = null)}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}
