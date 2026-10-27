import { useRef, type PointerEvent } from 'react'
import { cropCss, focusWindow } from '@shared/motion'
import type { AspectRatio, CameraFocus, CameraPresetId, MotionStrength } from '@shared/types'
import { cx } from './ui'

const unit = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000

/**
 * Picks where a focus camera move heads: click or drag on the picture. The dashed box is the frame the move ends on
 * (starts on, for "Mundur dari titik"), from the same rule the preview and the export use (focusWindow).
 */
export function FocusPicker({
  url,
  aspect,
  preset,
  focus,
  crop = null,
  strength,
  onChange
}: {
  url: string | null
  aspect: AspectRatio
  preset: CameraPresetId
  focus: CameraFocus | null
  /** The part of the picture the frame shows (cropPos), so the point is picked on what the video shows. */
  crop?: CameraFocus | null
  strength: MotionStrength
  onChange: (focus: CameraFocus) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const at = focus ?? { x: 0.5, y: 0.5 }
  const frame = focusWindow(focus, strength)

  const pick = (e: PointerEvent<HTMLDivElement>): void => {
    const r = box.current?.getBoundingClientRect()
    if (!r?.width || !r.height) return
    onChange({ x: unit((e.clientX - r.left) / r.width), y: unit((e.clientY - r.top) / r.height) })
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div
        ref={box}
        role="button"
        tabIndex={0}
        aria-label="Pilih titik tujuan zoom"
        onPointerDown={(e) => {
          dragging.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
          pick(e)
        }}
        onPointerMove={(e) => dragging.current && pick(e)}
        onPointerUp={() => {
          dragging.current = false
        }}
        className={cx(
          'relative cursor-crosshair touch-none select-none overflow-hidden rounded-lg border border-line-2 bg-sand',
          aspect === '9:16' ? 'mx-auto aspect-[9/16] w-1/2' : 'aspect-video w-full'
        )}
      >
        {url ? (
          <img src={url} alt="" draggable={false} className="pointer-events-none size-full object-cover" style={{ objectPosition: cropCss(crop) }} />
        ) : (
          <span className="absolute inset-0 grid place-items-center text-xs text-muted">Belum ada gambar</span>
        )}
        <div
          className="pointer-events-none absolute border-2 border-dashed border-paper shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]"
          style={{ left: `${frame.left * 100}%`, top: `${frame.top * 100}%`, width: `${frame.width * 100}%`, height: `${frame.height * 100}%` }}
        />
        <span
          className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-paper bg-accent shadow"
          style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
        />
      </div>
      <span className="text-xs text-ink-2">
        Klik atau geser di gambar ke karakter atau objek yang dituju. Kotak putus-putus adalah bingkai {preset === 'focusout' ? 'awal' : 'akhir'}-nya.
      </span>
    </div>
  )
}
