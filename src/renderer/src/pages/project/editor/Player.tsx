import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react'
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import {
  CAPTION_BOX_PAD,
  CAPTION_BOX_RADIUS,
  CAPTION_MARGIN,
  CAPTION_MAX_WIDTH,
  POPPINS_CELL,
  captionBlockAt,
  captionScaleOf,
  captionAt,
  toCaptionPlace,
  displayWord,
  layoutCaptionLines,
  resolveCaption,
  type CaptionChunk
} from '@shared/captions'
import { cameraAt, cameraCss, cropCss, transitionSecOf } from '@shared/motion'
import { animationPoster } from '@shared/animation'
import { gameplayBackground, gameplayFocus, gameplaySourceSec } from '@shared/gameplay'
import { anchorOffset, contrastColor, overlayEnd, overlayMotion, overlayVideoSec, overlayVisible, sceneLabelOverlays, textEffects } from '@shared/overlays'
import type { AspectRatio, Asset, EditorSettings, Overlay } from '@shared/types'
import { IconButton, cx } from '../../../components/ui'
import { timecode } from '../../../lib/format'
import { shotStyles } from '../../../lib/shots'
import { useProject } from '../../../store/project'
import { saveShots } from '../ClipShots'
import { auditionWindow, itemAt, updateOverlay, useAudition, useOverlayUi, useOverlays, usePlayback, useTransitionSoundAudition, type TimelineItem } from './engine'
import { transitionStyles } from './transitionStyle'

function hexA(hex: string, a: number): string {
  const h = hex.replace('#', '')
  return `rgba(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}, ${a})`
}

/** Keeps a video element at `vt` seconds into its file, playing along with the timeline or paused on that frame. */
function useVideoSync(video: RefObject<HTMLVideoElement | null>, vt: number, playing: boolean): void {
  useEffect(() => {
    const v = video.current
    if (!v) return
    if (playing) {
      if (v.paused) {
        // A clip that was waiting at its start just plays: seeking again would stall it at the joint.
        if (Math.abs(v.currentTime - vt) > 0.25) v.currentTime = Math.min(vt, (v.duration || Infinity) - 0.05)
        void v.play().catch(() => {})
      } else if (Math.abs(v.currentTime - vt) > 0.35 && vt < (v.duration || Infinity)) v.currentTime = vt
    } else {
      if (!v.paused) v.pause()
      if (Math.abs(v.currentTime - vt) > 0.04) v.currentTime = Math.min(vt, Math.max(0, (v.duration || Infinity) - 0.05))
    }
  })
}

/** A picture's imported video: it plays only while that picture is on screen, from its in-point. */
function ShotVideo({ url, vt, playing, style }: { url: string; vt: number; playing: boolean; style: CSSProperties }) {
  const ref = useRef<HTMLVideoElement>(null)
  useVideoSync(ref, vt, playing)
  return <video ref={ref} src={url} muted playsInline preload="auto" className="absolute inset-0 size-full object-cover" style={style} />
}

/**
 * A clip's pictures: the one for this moment cross-fades in over the one before, each still with its own camera
 * move and each video playing as it is, as the export renders them. All stay mounted so a picture is already
 * decoded when its turn comes.
 */
function Shots({ item, local, playing }: { item: TimelineItem; local: number; playing: boolean }) {
  const looks = shotStyles(item.shots, local)
  return (
    <>
      {item.shots.map((s, i) =>
        !s.asset ? null : s.videoAssetId ? (
          <ShotVideo
            key={`${i}-${s.assetId}`}
            url={s.asset.url}
            vt={s.mediaInSec + Math.max(0, local - s.start)}
            playing={playing && looks[i].opacity > 0}
            style={{ ...looks[i], objectPosition: cropCss(s.cropPos) }}
          />
        ) : (
          <img
            key={`${i}-${s.assetId}`}
            src={s.asset.url}
            alt=""
            draggable={false}
            className="absolute inset-0 size-full object-cover will-change-transform"
            style={{ ...looks[i], objectPosition: cropCss(s.cropPos) }}
          />
        )
      )}
    </>
  )
}

/** The gameplay recording behind a Roblox Story, at the same second of the recording the export shows. */
function GameplayLayer({ editor, assets, t, playing }: { editor: EditorSettings; assets: Record<string, Asset>; t: number; playing: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const bg = gameplayBackground(editor)
  const asset = bg ? assets[bg.assetId] : undefined
  useVideoSync(ref, bg && asset ? gameplaySourceSec(bg, asset.durationMs, t) : 0, playing && !!asset)
  if (!bg || !asset) return <div className="absolute inset-0 flex items-center justify-center bg-sand p-6 text-center text-sm text-muted">Pilih rekaman gameplay di tab Latar</div>
  return <video ref={ref} src={asset.url} muted playsInline preload="auto" className="absolute inset-0 size-full object-cover" style={{ objectPosition: cropCss(gameplayFocus(bg)) }} />
}

function Frame({ item, local, playing, style, gameplay = false }: { item: TimelineItem; local: number; playing: boolean; style?: CSSProperties; gameplay?: boolean }) {
  const video = useRef<HTMLVideoElement>(null)
  // One AI video for the whole clip; with further pictures the video is picture 1 of Shots instead.
  const useVideo = item.clip.motionType === 'video' && !!item.video && item.shots.length === 0
  // A video trimmed on the timeline starts that far into its file.
  useVideoSync(video, (item.clip.mediaInMs ?? 0) / 1000 + local, playing && useVideo)

  const own = item.clip.durationMs / 1000
  const p = Math.min(1, local / own)
  const videoCam = cameraAt(item.clip.videoCamera ?? 'static', item.clip.videoStrength ?? 'halus', p, local)
  // In a Roblox Story a clip without its own picture lets the gameplay underneath show through.
  const seeThrough = gameplay && !useVideo && item.shots.length === 0
  if (seeThrough) return <div data-clip={item.clip.id} className="absolute inset-0" style={style} />
  return (
    <div data-clip={item.clip.id} className="absolute inset-0 overflow-hidden bg-sand" style={style}>
      {useVideo ? (
        <video
          ref={video}
          src={item.video!.url}
          // Code animations replace the source picture, so their own first frame is the paused poster.
          poster={(item.clip.mediaInMs ?? 0) > 0 ? undefined : animationPoster(item.video) ?? (item.video?.provider === 'animation' ? undefined : item.image?.url)}
          muted
          playsInline
          className="absolute inset-0 size-full object-cover will-change-transform"
          // A moving video is kept just short of opaque so it is never promoted to a hardware overlay,
          // which would snap the camera move to whole pixels and make it tremble.
          style={{
            transform: cameraCss(videoCam),
            opacity: (item.clip.videoCamera ?? 'static') === 'static' ? 1 : 0.999,
            objectPosition: cropCss(item.clip.cropPos)
          }}
        />
      ) : item.shots.length > 0 ? (
        <Shots item={item} local={local} playing={playing} />
      ) : (
        <div className="flex size-full items-center justify-center text-sm text-muted">Klip {item.index + 1} belum punya gambar</div>
      )}
    </div>
  )
}

/**
 * The picture on screen as the frame shows it: which part of it is visible (cropPos) and how far it can slide. Only a
 * picture wider (or taller) than the frame has room, e.g. a 16:9 picture in a 9:16 Short.
 */
function cropTarget(item: TimelineItem, local: number, box: { w: number; h: number }) {
  const single = item.shots.length === 0
  let k = 0
  item.shots.forEach((s, i) => {
    if (local >= s.start) k = i
  })
  const span = single ? null : item.shots[k]
  const media = single ? item.video : span?.asset
  const pos = single ? item.clip.cropPos : (span?.cropPos ?? null)
  if (!media?.width || !media.height) return null
  const ratio = media.width / media.height
  const frame = box.w / box.h
  return {
    shotId: span?.shotId ?? null,
    pos: pos ?? { x: 0.5, y: 0.5 },
    // Pixels the picture overhangs the frame on each axis, once it covers the frame.
    roomX: ratio > frame ? box.h * ratio - box.w : 0,
    roomY: ratio < frame ? box.w / ratio - box.h : 0
  }
}

/**
 * Drag on the preview to slide the picture inside the frame (Klip tab). A click without dragging still plays or
 * pauses. The new position is saved on the clip (picture 1) or on its further picture, and the export crops there.
 */
function CropDrag({ item, local, box, onClick }: { item: TimelineItem; local: number; box: { w: number; h: number }; onClick: () => void }) {
  const drag = useRef<{ x: number; y: number; pos: { x: number; y: number }; moved: boolean } | null>(null)
  const target = cropTarget(item, local, box)
  const movable = !!target && (target.roomX > 1 || target.roomY > 1)

  const apply = (pos: { x: number; y: number }): void => {
    if (!target) return
    const p = { x: Math.round(pos.x * 10000) / 10000, y: Math.round(pos.y * 10000) / 10000 }
    if (target.shotId === null) useProject.getState().updateClip(item.clip.id, { cropPos: p })
    else
      void saveShots(
        item.clip.id,
        item.clip.shots.map((s) => (s.id === target.shotId ? { ...s, cropPos: p } : s)),
        300
      )
  }

  return (
    <div
      className={cx('absolute inset-0 z-[3] touch-none select-none', movable && 'cursor-grab active:cursor-grabbing')}
      onClick={(e) => {
        e.stopPropagation()
        if (!drag.current?.moved) onClick()
        drag.current = null
      }}
      onPointerDown={(e) => {
        if (!movable || !target) return
        // Without this the drag also selects text around the preview.
        e.preventDefault()
        drag.current = { x: e.clientX, y: e.clientY, pos: target.pos, moved: false }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || !target) return
        const dx = e.clientX - d.x
        const dy = e.clientY - d.y
        if (!d.moved && Math.hypot(dx, dy) < 4) return
        d.moved = true
        // Dragging the picture right brings its left side into view, so the position moves the other way.
        const unit = (v: number): number => Math.min(1, Math.max(0, v))
        apply({
          x: target.roomX > 1 ? unit(d.pos.x - dx / target.roomX) : d.pos.x,
          y: target.roomY > 1 ? unit(d.pos.y - dy / target.roomY) : d.pos.y
        })
      }}
    >
      {movable && (
        <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-ink/75 px-2.5 py-1 text-[11px] font-medium text-paper">
          Seret untuk menggeser gambar
        </span>
      )}
    </div>
  )
}

let measureCtx: CanvasRenderingContext2D | null = null

/** Text width in pixels with the caption font, for the same line breaks the export uses. */
function textWidth(font: string, text: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d')
  if (!measureCtx) return text.length * 10
  measureCtx.font = font
  return measureCtx.measureText(text).width
}

/** Within this distance of the frame's vertical centre line, a dragged caption snaps onto it. */
const CAPTION_SNAP = 0.02

/** The caption on screen at second `t`, laid out as the export burns it in; also used by the Clipper preview. */
export function Caption({ chunks, t, editor, width, height, editable }: { chunks: CaptionChunk[]; t: number; editor: EditorSettings; width: number; height: number; editable: boolean }) {
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null)
  const updateEditor = useProject((s) => s.updateEditor)
  const style = resolveCaption(editor)
  if (!style) return null
  const hit = captionAt(chunks, t)
  if (!hit) return null
  const size = style.size * height * captionScaleOf(editor)
  // As in libass, the margin places the text line and the box grows outward by its padding.
  const pad = style.box ? size * CAPTION_BOX_PAD : 0
  const highlight = style.highlight.toLowerCase() !== style.color.toLowerCase()
  const family = `'${style.fontInfo.family}', sans-serif`
  const words = hit.chunk.words.map((w) => displayWord(w.text, style))
  const font = `${style.weight} ${size}px ${family}`
  const lines = layoutCaptionLines(words, (s) => textWidth(font, s), width * CAPTION_MAX_WIDTH)
  const place = toCaptionPlace(editor.captionPlace)
  const block = { w: Math.max(...lines.map((l) => textWidth(font, l.join(' ')))), h: lines.length * size * style.fontInfo.cell, pad }
  const at = place ? captionBlockAt(place, block, { w: width, h: height }) : null
  const pos: CSSProperties = at
    ? { left: at.left - pad, top: at.top - pad }
    : editor.captionPosition === 'atas'
      ? { top: height * CAPTION_MARGIN - pad, left: '50%', transform: 'translateX(-50%)' }
      : editor.captionPosition === 'tengah'
        ? { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }
        : { bottom: height * CAPTION_MARGIN - pad, left: '50%', transform: 'translateX(-50%)' }
  // Where the text block's centre sits now, so a drag from a preset position starts from what is on screen.
  const centre = (): { x: number; y: number } => {
    if (at) return { x: (at.left + block.w / 2) / width, y: (at.top + block.h / 2) / height }
    const top = editor.captionPosition === 'atas' ? height * CAPTION_MARGIN : editor.captionPosition === 'tengah' ? (height - block.h) / 2 : height - height * CAPTION_MARGIN - block.h
    return { x: 0.5, y: (top + block.h / 2) / height }
  }
  const handlers = editable
    ? {
        onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
          e.stopPropagation()
          e.preventDefault()
          drag.current = { px: e.clientX, py: e.clientY, ...centre() }
          e.currentTarget.setPointerCapture(e.pointerId)
        },
        onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
          const d = drag.current
          if (!d) return
          const x = clamp01(d.x + (e.clientX - d.px) / width)
          const y = clamp01(d.y + (e.clientY - d.py) / height)
          updateEditor({ captionPlace: { x: Math.abs(x - 0.5) < CAPTION_SNAP ? 0.5 : x, y } })
        },
        onPointerUp: () => {
          drag.current = null
        },
        onClick: (e: React.MouseEvent) => e.stopPropagation()
      }
    : {}
  let index = 0
  return (
    <div
      {...handlers}
      className={cx('absolute select-none whitespace-nowrap text-center', editable ? 'cursor-move outline-dashed outline-1 outline-offset-4 outline-paper/80 hover:outline-2' : 'pointer-events-none')}
      style={{
        ...pos,
        fontFamily: family,
        fontWeight: style.weight,
        fontSize: size,
        lineHeight: style.fontInfo.cell,
        color: style.color,
        background: style.box ? hexA(style.box, style.boxAlpha) : 'transparent',
        padding: pad,
        borderRadius: style.box ? size * CAPTION_BOX_RADIUS : 0,
        // A CSS stroke is centred on the glyph edge; doubling it leaves the same width outside as libass.
        WebkitTextStroke: style.box ? undefined : `${Math.max(1, style.outline * height) * 2}px ${style.outlineColor}`,
        paintOrder: 'stroke fill'
      }}
    >
      {lines.map((line, l) => (
        <div key={l}>
          {line.map((word, k) => {
            const i = index++
            return (
              <span key={k} style={highlight && i === hit.word ? { color: style.highlight } : undefined}>
                {word}
                {k < line.length - 1 ? ' ' : ''}
              </span>
            )
          })}
        </div>
      ))}
    </div>
  )
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

/**
 * One logo or text drawn over the preview at the same spot the export uses. While the Overlay tab is open
 * it can be picked and dragged; otherwise it ignores the mouse so clicks still play and pause.
 */
function OverlayVideo({ url, vt, playing }: { url: string; vt: number; playing: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  useVideoSync(ref, vt, playing)
  return <video ref={ref} src={url} muted playsInline preload="auto" draggable={false} className="block w-full" />
}

function OverlayItem({ o, asset, box, editable, t = 0, end = Infinity, playing = false }: { o: Overlay; asset: Asset | null; box: { w: number; h: number }; editable: boolean; t?: number; end?: number; playing?: boolean }) {
  const selected = useOverlayUi((s) => s.selectedId === o.id)
  const select = useOverlayUi((s) => s.select)
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null)
  const { ax, ay } = anchorOffset(o.anchor)

  const handlers = editable
    ? {
        onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
          e.stopPropagation()
          e.preventDefault()
          select(o.id)
          drag.current = { px: e.clientX, py: e.clientY, x: o.x, y: o.y }
          e.currentTarget.setPointerCapture(e.pointerId)
        },
        onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
          const d = drag.current
          if (!d) return
          updateOverlay(o.id, { x: clamp01(d.x + (e.clientX - d.px) / box.w), y: clamp01(d.y + (e.clientY - d.py) / box.h) })
        },
        onPointerUp: () => {
          drag.current = null
        },
        onClick: (e: React.MouseEvent) => e.stopPropagation()
      }
    : {}

  // libass anchors the text itself and grows the box around it, so the padding shifts the element outward.
  const pad = o.kind === 'text' ? textEffects(o.style, o.size * box.h).pad : 0
  const place: CSSProperties = {
    position: 'absolute',
    left: `${o.x * 100}%`,
    top: `${o.y * 100}%`,
    transform: `translate(calc(${-ax * 100}% + ${pad * (2 * ax - 1)}px), calc(${-ay * 100}% + ${pad * (2 * ay - 1)}px))`
  }
  const ring = editable ? (selected ? 'cursor-move outline outline-2 outline-offset-2 outline-accent' : 'cursor-move hover:outline hover:outline-1 hover:outline-offset-2 hover:outline-paper') : 'pointer-events-none'

  if (o.kind === 'image') {
    if (!asset) return null
    // A picture moves into place, fades in and leaves on the curve the export uses (shared/overlays overlayMotion).
    const m = overlayMotion(o, t, end)
    return (
      <div {...handlers} className={cx('select-none', ring)} style={{ ...place, left: `calc(${o.x * 100}% + ${m.dx * box.w}px)`, top: `calc(${o.y * 100}% + ${m.dy * box.h}px)`, width: o.width * box.w, opacity: o.opacity * m.alpha }}>
        {asset.kind === 'video'
          ? <OverlayVideo url={asset.url} vt={overlayVideoSec(o, asset.durationMs, t)} playing={playing} />
          : <img src={asset.url} alt="" draggable={false} className="block w-full" />}
      </div>
    )
  }

  const fs = o.size * box.h
  const fx = textEffects(o.style, fs)
  const contrast = contrastColor(o.color)
  return (
    <div
      {...handlers}
      className={cx('select-none', ring)}
      style={{
        ...place,
        fontFamily: 'Poppins, sans-serif',
        fontWeight: o.bold ? 700 : 500,
        fontSize: fs,
        lineHeight: POPPINS_CELL,
        color: o.color,
        whiteSpace: 'pre',
        textAlign: ax === 0 ? 'left' : ax === 1 ? 'right' : 'center',
        ...(o.style === 'box' ? { background: hexA(contrast, 0.85), padding: fx.pad } : {}),
        ...(o.style === 'outline' ? { WebkitTextStroke: `${fx.outline * 2}px ${contrast}`, paintOrder: 'stroke fill' } : {}),
        ...(o.style === 'plain' ? { textShadow: `${fx.shadow}px ${fx.shadow}px 0 rgba(0, 0, 0, 0.56)` } : {})
      }}
    >
      {o.text}
    </div>
  )
}

export function Player({
  items,
  total,
  chunks,
  aspect,
  editor,
  assets,
  editOverlays,
  editCrop = false,
  editCaption = false
}: {
  items: TimelineItem[]
  total: number
  chunks: CaptionChunk[]
  aspect: AspectRatio
  editor: EditorSettings
  assets: Record<string, Asset>
  /** The Overlay tab is open: overlays can be selected and dragged. */
  editOverlays: boolean
  /** The Klip tab is open: the picture on screen can be dragged to choose which part of it the frame shows. */
  editCrop?: boolean
  /** The Caption tab is open: the caption can be dragged anywhere in the frame. */
  editCaption?: boolean
}) {
  const { t, playing, toggle, seek } = usePlayback()
  const audition = useAudition((s) => s.audition)
  const stopAudition = useAudition((s) => s.stop)
  const [clock, setClock] = useState(0)
  const stage = useRef<HTMLDivElement>(null)

  // An audition loops here only; narration, music and the real playhead do not move.
  useEffect(() => {
    if (!audition) return
    let raf = 0
    const loop = (now: number): void => {
      setClock(now)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [audition])
  const win = audition ? auditionWindow(audition, items) : null
  const viewT = audition && win ? win.from + ((Math.max(0, clock - audition.startedAt) / 1000) % Math.max(0.1, win.to - win.from)) : t
  const viewPlaying = audition && win ? true : playing
  useTransitionSoundAudition(audition, viewT, items, editor, assets, total)
  const [box, setBox] = useState({ w: 800, h: 450 })
  const ratio = aspect === '9:16' ? 9 / 16 : 16 / 9

  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const availW = el.clientWidth - 40
      const availH = el.clientHeight - 40 - 56 - 12
      const w = Math.max(1, Math.min(availW, availH * ratio))
      setBox({ w, h: w / ratio })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [ratio])

  const idx = itemAt(items, viewT)
  const cur = items[idx]
  const prev = idx > 0 ? items[idx - 1] : null
  const next = idx >= 0 && idx < items.length - 1 ? items[idx + 1] : null
  const local = cur ? viewT - cur.start : 0
  // An audition may try another transition type on this joint before it is picked.
  const prevClip =
    prev && audition?.kind === 'transition' && audition.override && audition.clipId === prev.clip.id ? { ...prev.clip, ...audition.override } : prev?.clip
  // As in the export: the clip's own transition length, never longer than either clip it joins.
  const trSec = prev && cur && prevClip ? Math.min(transitionSecOf(prevClip), prev.end - prev.start, cur.end - cur.start) : 0
  const inTransition = !!prev && trSec > 0 && local < trSec
  const fx = inTransition && prevClip ? transitionStyles(prevClip.transition, local / trSec) : null

  const gameplay = !!editor.gameplay
  const resolved = useOverlays()
  const shown = resolved.filter((o) => overlayVisible(o, viewT, total))
  // Scene labels come from the clips' titles, so they are drawn like overlay text but cannot be dragged.
  const labels = useMemo(
    () => (editor.sceneLabels ? sceneLabelOverlays(items.map((it) => ({ clipId: it.clip.id, title: it.clip.title, start: it.start, end: it.end })), ratio) : []),
    [editor.sceneLabels, items, ratio]
  )

  const jump = (dir: -1 | 1): void => {
    stopAudition()
    const at = itemAt(items, t)
    const target = items[Math.min(items.length - 1, Math.max(0, at + dir))]
    if (!target) return
    seek(dir === -1 && t - items[at].start > 1 ? items[at].start : target.start)
  }

  return (
    <section ref={stage} className="flex min-h-0 flex-col items-center justify-center gap-3 bg-[#EFEAE2] p-5">
      <div
        className="relative shrink-0 overflow-hidden rounded-xl border-[1.5px] border-ink bg-ink"
        data-testid="editor-preview-frame"
        style={{ width: box.w, height: box.h }}
        onClick={audition ? stopAudition : toggle}
      >
        {/*
          The clips around the playhead stay mounted, in timeline order, so moving on never creates a new video
          element (which would flash its first frame before seeking): the next clip waits hidden at its start,
          and the clip just played stays at its last frame for the transition.
        */}
        <div className="absolute inset-0 isolate">
          {gameplay && <GameplayLayer editor={editor} assets={assets} t={viewT} playing={viewPlaying} />}
          {prev && (
            <Frame
              key={prev.clip.id}
              gameplay={gameplay}
              item={prev}
              local={prev.end - prev.start}
              playing={false}
              style={fx ? { ...fx.prev, zIndex: 2 } : { opacity: 0, zIndex: 0 }}
            />
          )}
          {cur && <Frame key={cur.clip.id} gameplay={gameplay} item={cur} local={local} playing={viewPlaying} style={{ ...fx?.cur, zIndex: 1 }} />}
          {next && <Frame key={next.clip.id} gameplay={gameplay} item={next} local={0} playing={false} style={{ opacity: 0, zIndex: 0 }} />}
          {fx?.veil && <div className="pointer-events-none absolute inset-0" style={{ ...fx.veil, zIndex: 3 }} />}
        </div>
        {editCrop && cur && !audition && <CropDrag item={cur} local={local} box={box} onClick={toggle} />}
        {/* Logos sit under the captions and overlay text sits above them, as in the export. */}
        {shown
          .filter((o) => o.kind === 'image')
          .map((o) => (
            <OverlayItem key={o.id} o={o} asset={o.kind === 'image' ? (assets[o.assetId] ?? null) : null} box={box} editable={editOverlays} t={viewT} end={overlayEnd(o, total)} playing={viewPlaying} />
          ))}
        <Caption chunks={chunks} t={viewT} editor={editor} width={box.w} height={box.h} editable={editCaption && !audition} />
        {editCaption && !audition && (
          <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-ink/75 px-2.5 py-1 text-[11px] font-medium text-paper">
            Seret caption untuk menggesernya
          </span>
        )}
        {shown
          .filter((o) => o.kind === 'text')
          .map((o) => (
            <OverlayItem key={o.id} o={o} asset={null} box={box} editable={editOverlays} />
          ))}
        {labels
          .filter((o) => overlayVisible(o, viewT, total))
          .map((o) => (
            <OverlayItem key={o.id} o={o} asset={null} box={box} editable={false} />
          ))}
        {!items.length && <div className="flex size-full items-center justify-center text-paper">Belum ada klip</div>}
        {audition && win && (
          <span className="pointer-events-none absolute left-2.5 top-2.5 z-10 flex items-center gap-1.5 rounded-full bg-ink/80 px-2.5 py-1 text-xs font-medium text-paper">
            <span className="size-1.5 animate-pulse rounded-full bg-accent" />
            {audition.kind === 'clip' ? 'Pratinjau gerak kamera' : 'Pratinjau transisi'} · klik untuk berhenti
          </span>
        )}
      </div>
      <div className="flex w-full max-w-[640px] shrink-0 items-center justify-center gap-2.5" data-testid="editor-playback-controls">
        <IconButton label="Klip sebelumnya" className="border-transparent bg-transparent" onClick={() => jump(-1)}>
          <SkipBack className="size-5" />
        </IconButton>
        <button
          type="button"
          aria-label={playing ? 'Jeda' : 'Putar'}
          onClick={() => {
            stopAudition()
            if (!playing && t >= total - 0.05) seek(0)
            toggle()
          }}
          className="flex size-12 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink bg-ink text-paper hover:bg-ink-2"
        >
          {playing ? <Pause className="size-5" fill="currentColor" /> : <Play className="ml-0.5 size-5" fill="currentColor" />}
        </button>
        <IconButton label="Klip berikutnya" className="border-transparent bg-transparent" onClick={() => jump(1)}>
          <SkipForward className="size-5" />
        </IconButton>
        <span className="whitespace-nowrap font-mono text-sm">
          {timecode(t)} <span className="text-muted">/ {timecode(total)}</span>
        </span>
        <span className="ml-auto hidden text-xs text-ink-2 2xl:inline">Spasi untuk putar atau jeda</span>
      </div>
    </section>
  )
}
