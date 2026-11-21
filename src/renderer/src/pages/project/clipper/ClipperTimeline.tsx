// The clip's timeline under the preview: subtitles, zooms, sound effects and music on one time axis, in the look of
// the editor's timeline. It edits the same moment fields the Sound tab and the Zoom section do; nothing is kept here.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { AudioLines, ChevronDown, ChevronUp, Music, Pause, Play, Plus, Trash2, Type, VolumeX, ZoomIn } from 'lucide-react'
import type { CaptionChunk } from '@shared/captions'
import { clipperSoundKey, CLIPPER_SOUNDS, hushSpan, type ClipperMoment, type ClipperSoundCue, type ClipperZoomSpan } from '@shared/clipper'
import type { Asset } from '@shared/types'
import { Badge, cx } from '../../../components/ui'
import { clock } from './ClipperPanels'

const LABEL_W = 112
/** Space between the track labels and the start of the time axis. */
const PAD = 8
const ORIGIN = LABEL_W + PAD
const ROW_H = 26
const ROW_GAP = 6
const TICK_STEPS = [1, 2, 5, 10, 15, 30, 60]
/** The same "this is selected" look as the editor's timeline. */
const SELECTED = 'z-[1] ring-2 ring-accent ring-offset-1 ring-offset-surface'
const MIN_ZOOM_LEN = 0.3
const OPEN_KEY = 'clipper.timeline'

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
const r2 = (s: number): number => Math.round(s * 100) / 100
const byId = <T extends { id: string }>(list: readonly T[]): T[] => [...list].sort((a, b) => (a.id < b.id ? -1 : 1))

type Picked = { kind: 'sound' | 'zoom'; id: string } | { kind: 'music' } | null

function Row({ label, icon, children }: { label: string; icon?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex" style={{ height: ROW_H + ROW_GAP }}>
      <div className="sticky left-0 z-20 flex shrink-0 items-center gap-2 bg-surface pl-4 text-[13px] font-semibold" style={{ width: LABEL_W, marginRight: PAD, height: ROW_H }}>
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className="relative flex-1 self-start" style={{ height: ROW_H }}>
        {children}
      </div>
    </div>
  )
}

export function ClipperTimeline({
  lengthSec, t, playing, chunks, moment, music, soundSec, soundNames, canZoom, onToggle, onSeek, onMoment, onOpen
}: {
  lengthSec: number
  /** Clip second the preview is at. */
  t: number
  playing: boolean
  chunks: CaptionChunk[]
  moment: ClipperMoment | null
  music: Asset | undefined
  /** How long each sound effect's file runs, by kind, in seconds. */
  soundSec: Record<string, number>
  soundNames: Record<string, string>
  /** Whether this clip's shape can zoom (a fitted picture cannot). */
  canZoom: boolean
  onToggle: () => void
  onSeek: (sec: number) => void
  onMoment: (patch: Partial<ClipperMoment>) => void
  /** Shows the panel that holds the details of what was double-clicked or added. */
  onOpen: (tab: 'sound' | 'layout') => void
}) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(OPEN_KEY) !== '0'
    } catch {
      return true
    }
  })
  const [zoom, setZoom] = useState(1)
  const [picked, setPicked] = useState<Picked>(null)
  const [readout, setReadout] = useState<string | null>(null)
  const [width, setWidth] = useState(0)
  const scroller = useRef<HTMLDivElement>(null)
  const sounds = moment?.sounds ?? []
  const zooms = moment?.zooms ?? []
  const musicStart = moment?.musicStart ?? 0

  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const measure = (): void => setWidth(el.clientWidth)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [open])
  // At zoom 1 the whole clip fits the panel; more zoom scrolls sideways.
  const pps = (Math.max(120, width - ORIGIN - 16) / Math.max(1, lengthSec)) * zoom
  // A selection belongs to one clip.
  useEffect(() => setPicked(null), [moment?.id])
  // The playhead stays in view while a zoomed-in timeline plays.
  useEffect(() => {
    const el = scroller.current
    if (!el || zoom <= 1) return
    const x = ORIGIN + t * pps
    if (x < el.scrollLeft + ORIGIN || x > el.scrollLeft + el.clientWidth - 24) el.scrollLeft = Math.max(0, x - ORIGIN - 40)
  }, [t, pps, zoom])

  const setSounds = (next: ClipperSoundCue[]): void => onMoment({ sounds: [...next].sort((a, b) => a.at - b.at) })
  const setZooms = (next: ClipperZoomSpan[]): void => onMoment({ zooms: [...next].sort((a, b) => a.at - b.at) })
  const removePicked = (): void => {
    if (picked?.kind === 'sound') setSounds(sounds.filter((c) => c.id !== picked.id))
    else if (picked?.kind === 'zoom') setZooms(zooms.filter((z) => z.id !== picked.id))
    else return
    setPicked(null)
  }
  // Bound once; reads the latest handler, like the page's space-bar listener.
  const remove = useRef(removePicked)
  remove.current = removePicked
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null
      if ((e.key !== 'Delete' && e.key !== 'Backspace') || (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) || el?.isContentEditable) return
      remove.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /** A press picks the item; moving the pointer drags it. `move` gets the seconds moved and returns the time to show. */
  const drag = (pick: Picked, move: (d: number) => number) => (e: ReactPointerEvent<HTMLElement>): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    const el = e.currentTarget
    const x0 = e.clientX
    let moved = false
    setPicked(pick)
    el.setPointerCapture(e.pointerId)
    const onMove = (ev: PointerEvent): void => {
      if (!moved && Math.abs(ev.clientX - x0) < 3) return
      moved = true
      setReadout(clock(move((ev.clientX - x0) / pps) * 1000))
    }
    const onUp = (): void => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      setReadout(null)
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
  }
  const soundDrag = (c: ClipperSoundCue) =>
    drag({ kind: 'sound', id: c.id }, (d) => {
      const at = r2(clamp(c.at + d, 0, lengthSec - 0.05))
      setSounds(sounds.map((x) => (x.id === c.id ? { ...x, at } : x)))
      return at
    })
  const zoomDrag = (z: ClipperZoomSpan, mode: 'move' | 'left' | 'right') =>
    drag({ kind: 'zoom', id: z.id }, (d) => {
      const end = z.at + z.len
      const next =
        mode === 'move' ? { at: r2(clamp(z.at + d, 0, Math.max(0, lengthSec - z.len))), len: z.len }
        : mode === 'left' ? (() => {
            const at = r2(clamp(z.at + d, 0, end - MIN_ZOOM_LEN))
            return { at, len: r2(end - at) }
          })()
        : { at: z.at, len: r2(clamp(z.len + d, MIN_ZOOM_LEN, Math.max(MIN_ZOOM_LEN, lengthSec - z.at))) }
      setZooms(zooms.map((x) => (x.id === z.id ? { ...x, ...next } : x)))
      return mode === 'right' ? next.at + next.len : next.at
    })
  const musicDrag = drag({ kind: 'music' }, (d) => {
    const start = r2(clamp(musicStart + d, 0, Math.max(0, lengthSec - 1)))
    onMoment({ musicStart: start })
    return start
  })
  const seekFrom = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const el = e.currentTarget
    onSeek(clamp((e.clientX - el.getBoundingClientRect().left + el.scrollLeft - ORIGIN) / pps, 0, lengthSec))
  }
  const addSound = (): void => {
    const id = crypto.randomUUID()
    setSounds([...sounds, { id, kind: 'pop', at: r2(clamp(t, 0, lengthSec - 0.05)), why: '' }])
    setPicked({ kind: 'sound', id })
    // The kind of sound is chosen in the Sound tab.
    onOpen('sound')
  }
  const addZoom = (): void => {
    const id = crypto.randomUUID()
    const at = r2(clamp(t, 0, Math.max(0, lengthSec - 0.5)))
    setZooms([...zooms, { id, at, len: r2(Math.min(2, lengthSec - at)) }])
    setPicked({ kind: 'zoom', id })
  }

  const step = TICK_STEPS.find((s) => s * pps >= 56) ?? 60
  const ticks = Array.from({ length: Math.floor(lengthSec / step) + 1 }, (_, i) => i * step)
  const btn = 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line-2 bg-surface px-2 text-[13px] font-medium text-ink hover:border-ink-2 disabled:cursor-not-allowed disabled:opacity-40'
  const edge = (z: ClipperZoomSpan, side: 'left' | 'right'): ReactNode => (
    <span
      onPointerDown={zoomDrag(z, side)}
      aria-hidden
      className={cx('absolute inset-y-0 z-[4] w-2 cursor-ew-resize hover:bg-ink/20', side === 'left' ? 'left-0 rounded-l-md' : 'right-0 rounded-r-md')}
    />
  )
  const label = (kind: string): string => CLIPPER_SOUNDS.find((s) => s.id === kind)?.label ?? kind
  const toggleOpen = (): void => {
    const next = !open
    setOpen(next)
    try {
      localStorage.setItem(OPEN_KEY, next ? '1' : '0')
    } catch {
      // Remembering the choice is a convenience only.
    }
  }

  return (
    <section className="@container flex shrink-0 flex-col border-t border-line bg-surface">
      <div className="flex h-12 shrink-0 items-center gap-2 px-4 text-[13px] text-ink-2">
        <button type="button" className="flex size-9 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-ink bg-ink text-white" aria-label={playing ? 'Jeda' : 'Putar'} title="Putar / jeda (Spasi)" onClick={onToggle}>
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </button>
        <span className="w-[118px] shrink-0 whitespace-nowrap font-mono text-xs">{clock(t * 1000)} / {clock(lengthSec * 1000)}</span>
        {open && moment ? (
          <>
            <button type="button" className={btn} onClick={addSound} title="Tambah efek suara di posisi playhead" aria-label="Tambah efek suara di posisi playhead">
              <Plus className="size-4" />
              <AudioLines className="size-4" />
              <span className="hidden @[620px]:inline">Efek</span>
            </button>
            <button type="button" className={btn} disabled={!canZoom} onClick={addZoom} title={canZoom ? 'Tambah zoom di posisi playhead' : 'Bentuk Utuh tidak bisa di-zoom'} aria-label="Tambah zoom di posisi playhead">
              <Plus className="size-4" />
              <ZoomIn className="size-4" />
              <span className="hidden @[620px]:inline">Zoom</span>
            </button>
            <button type="button" className={btn} disabled={!picked || picked.kind === 'music'} onClick={removePicked} title="Hapus yang dipilih (Delete)" aria-label="Hapus yang dipilih">
              <Trash2 className="size-4" />
            </button>
            <span className="min-w-0 flex-1 truncate">
              {readout ? <span className="font-mono text-ink">{readout}</span> : <span className="hidden @[760px]:inline">Klik untuk memilih, geser untuk memindahkan, tarik tepi zoom untuk mengubah panjangnya.</span>}
            </span>
            <label className="flex shrink-0 items-center gap-1.5" title="Zoom timeline">
              <ZoomIn className="size-4" />
              <input type="range" min={1} max={6} step={0.25} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom timeline" className="w-16 @[620px]:w-24" />
            </label>
          </>
        ) : (
          <input type="range" min={0} max={lengthSec} step={0.01} value={Math.min(lengthSec, t)} onChange={(e) => onSeek(Number(e.target.value))} aria-label="Posisi pemutaran" className="min-w-0 flex-1" />
        )}
        {!moment && <Badge tone="info">Seluruh video</Badge>}
        {moment && (
          <button type="button" className={cx(btn, 'px-1.5')} onClick={toggleOpen} aria-expanded={open} title={open ? 'Sembunyikan timeline' : 'Tampilkan timeline'} aria-label={open ? 'Sembunyikan timeline' : 'Tampilkan timeline'}>
            {open ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
          </button>
        )}
      </div>
      {open && moment && (
        <div
          ref={scroller}
          className="scroll-thin relative overflow-x-auto overflow-y-hidden border-t border-line pb-1 pt-1.5"
          onPointerDown={(e) => {
            if (e.button !== 0 || e.clientX - e.currentTarget.getBoundingClientRect().left < LABEL_W) return
            e.currentTarget.setPointerCapture(e.pointerId)
            setPicked(null)
            seekFrom(e)
          }}
          onPointerMove={(e) => e.buttons === 1 && e.currentTarget.hasPointerCapture(e.pointerId) && seekFrom(e)}
        >
          {/* Clipped, not scrollable: a chip that runs past the clip's end must not add a scrollbar of its own. */}
          <div className="relative overflow-x-clip" style={{ width: ORIGIN + lengthSec * pps + 16 }}>
            <div className="flex" style={{ height: 20 }}>
              <div className="sticky left-0 z-20 shrink-0 bg-surface" style={{ width: LABEL_W, marginRight: PAD }} />
              <div className="relative flex-1">
                {ticks.map((s) => (
                  <span key={s} className="absolute top-0 h-[18px] border-l border-line-2 pl-1 font-mono text-[11px] text-muted" style={{ left: s * pps }}>
                    {Math.floor(s / 60)}:{String(Math.round(s % 60)).padStart(2, '0')}
                  </span>
                ))}
              </div>
            </div>

            <Row label="Subtitle" icon={<Type className="size-4" />}>
              {chunks.map((c, i) => {
                const text = c.words.map((w) => w.text).join(' ')
                return (
                  <button
                    key={i}
                    type="button"
                    title={`${text} (klik untuk lompat ke sini)`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onSeek(c.start)}
                    className="absolute top-0 flex cursor-pointer select-none items-center overflow-hidden whitespace-nowrap rounded-md border border-[#E3C46A] bg-sun-soft px-1.5 text-xs text-sun-ink hover:border-sun-ink"
                    style={{ left: c.start * pps + 1, width: Math.max(4, (c.end - c.start) * pps - 2), height: ROW_H }}
                  >
                    <span className="pointer-events-none truncate">{text}</span>
                  </button>
                )
              })}
            </Row>

            <Row label="Zoom" icon={<ZoomIn className="size-4" />}>
              {byId(zooms).map((z) => {
                const on = picked?.kind === 'zoom' && picked.id === z.id
                return (
                  <div
                    key={z.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={on}
                    aria-label={`Zoom di ${clock(z.at * 1000)}`}
                    title={`Zoom ${clock(z.at * 1000)} sampai ${clock((z.at + z.len) * 1000)} (klik dua kali untuk pengaturannya)`}
                    onPointerDown={zoomDrag(z, 'move')}
                    onDoubleClick={() => onOpen('layout')}
                    className={cx('absolute top-0 flex cursor-grab select-none items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-md border border-[#D9A9C9] bg-[#F9E9F2] px-2.5 text-xs text-[#8A2F63] hover:border-[#8A2F63]', !canZoom && 'opacity-50', on && SELECTED)}
                    style={{ left: z.at * pps + 1, width: Math.max(10, z.len * pps - 2), height: ROW_H }}
                  >
                    <ZoomIn className="pointer-events-none size-3.5 shrink-0" />
                    <span className="pointer-events-none truncate">Zoom</span>
                    {edge(z, 'left')}
                    {edge(z, 'right')}
                  </div>
                )
              })}
            </Row>

            <Row label="Efek suara" icon={<AudioLines className="size-4" />}>
              {byId(sounds).map((c) => {
                const on = picked?.kind === 'sound' && picked.id === c.id
                const hush = c.kind === 'silence' ? hushSpan(c.at) : null
                const start = hush ? Math.max(0, hush.start) : c.at
                const span = Math.min(lengthSec - start, hush ? hush.end - start : (soundSec[clipperSoundKey(c)] ?? 0))
                return (
                  <div
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={on}
                    aria-label={`${(soundNames[clipperSoundKey(c)] ?? label(c.kind))} di ${clock(c.at * 1000)}`}
                    title={`${(soundNames[clipperSoundKey(c)] ?? label(c.kind))} di ${clock(c.at * 1000)}${c.why ? `: ${c.why}` : ''} (klik dua kali untuk mengganti bunyinya)`}
                    onPointerDown={soundDrag(c)}
                    onDoubleClick={() => onOpen('sound')}
                    className={cx(
                      'absolute top-0 flex cursor-grab select-none items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-md border px-1.5 text-xs',
                      hush ? 'border-line-2 bg-sand text-ink-2 hover:border-ink-2' : 'border-[#A9C3E3] bg-info-soft text-info-ink hover:border-info-ink',
                      on && SELECTED
                    )}
                    style={{ left: start * pps + 1, width: Math.max(24, span * pps - 2), height: ROW_H }}
                  >
                    {hush ? <VolumeX className="pointer-events-none size-3.5 shrink-0" /> : <AudioLines className="pointer-events-none size-3.5 shrink-0" />}
                    <span className="pointer-events-none truncate">{(soundNames[clipperSoundKey(c)] ?? label(c.kind))}</span>
                  </div>
                )
              })}
            </Row>

            <Row label="Musik" icon={<Music className="size-4" />}>
              {music ? (
                <div
                  role="button"
                  tabIndex={0}
                  aria-pressed={picked?.kind === 'music'}
                  aria-label="Musik latar"
                  title={`${music.prompt ?? 'Musik latar'}: masuk di ${clock(musicStart * 1000)}. Geser untuk mengubah kapan musik masuk; klik dua kali untuk volumenya.`}
                  onPointerDown={musicDrag}
                  onDoubleClick={() => onOpen('sound')}
                  className={cx('absolute top-0 flex cursor-grab select-none items-center gap-2 overflow-hidden whitespace-nowrap rounded-md border border-[#9CC596] bg-ok-soft px-2.5 text-xs text-ok-ink hover:border-ok-ink', picked?.kind === 'music' && SELECTED)}
                  style={{ left: musicStart * pps + 1, width: Math.max(10, (lengthSec - musicStart) * pps - 2), height: ROW_H }}
                >
                  <Music className="pointer-events-none size-3.5 shrink-0" />
                  <span className="pointer-events-none truncate">{music.prompt ?? 'Musik latar'}</span>
                </div>
              ) : (
                <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => onOpen('sound')} className="absolute left-0 top-0 flex items-center gap-1.5 rounded-md border border-dashed border-line-2 px-2.5 text-xs text-muted hover:border-ink-2 hover:text-ink" style={{ height: ROW_H }}>
                  <Plus className="size-3.5" />
                  Tambah musik
                </button>
              )}
            </Row>

            <div className="pointer-events-none absolute bottom-0 top-0 z-10 w-0.5 bg-accent" style={{ left: ORIGIN + Math.min(lengthSec, t) * pps }}>
              <span className="absolute -left-[6px] -top-0.5 size-3.5 rounded-[3px] border-[1.5px] border-ink bg-accent" />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
