import type { CameraFocus, CameraPresetId, MotionStrength, TransitionId } from './types'

/**
 * Camera motion shared by the live preview (CSS transforms) and the FFmpeg export (perspective),
 * so what the user sees in the editor is what lands in the MP4.
 *
 * zoom >= 1. x and y are the camera centre offset inside the free space: -1 = far left/top, 1 = far right/bottom.
 */
export interface CameraFrame {
  zoom: number
  x: number
  y: number
}

export const CAMERA_PRESETS: { id: CameraPresetId; label: string }[] = [
  { id: 'zoomin', label: 'Zoom in' },
  { id: 'zoomout', label: 'Zoom out' },
  { id: 'panleft', label: 'Geser kiri' },
  { id: 'panright', label: 'Geser kanan' },
  { id: 'kenburns', label: 'Ken Burns' },
  { id: 'shake', label: 'Goyang halus' },
  { id: 'focusin', label: 'Zoom ke titik' },
  { id: 'focusout', label: 'Mundur dari titik' },
  { id: 'static', label: 'Diam' }
]

/** Moves that head for a point the user picks on the picture (CameraFocus). */
export const FOCUS_PRESETS: CameraPresetId[] = ['focusin', 'focusout']

export const isFocusPreset = (preset: CameraPresetId): boolean => FOCUS_PRESETS.includes(preset)

export const MOTION_STRENGTHS: { id: MotionStrength; label: string; amount: number }[] = [
  { id: 'halus', label: 'Halus', amount: 0.08 },
  { id: 'sedang', label: 'Sedang', amount: 0.15 },
  { id: 'kuat', label: 'Kuat', amount: 0.25 }
]

/** A focus move goes much closer than a plain zoom, so one object can fill the frame: 1.3×, 1.6× or 2×. */
const FOCUS_ZOOM: Record<MotionStrength, number> = { halus: 0.3, sedang: 0.6, kuat: 1 }

export function focusZoom(strength: MotionStrength): number {
  return 1 + (FOCUS_ZOOM[strength] ?? FOCUS_ZOOM.halus)
}

const clampUnit = (v: number): number => Math.min(1, Math.max(-1, v))

/**
 * The camera offset (-1..1, as in CameraFrame) that centres a frame fraction `f` at zoom `z`, pushed back inside the
 * picture when the point is too near an edge. Near zoom 1 there is no room to move, so the offset sits at the edge
 * nearest the point and glides to the point as the zoom grows.
 */
export function focusOffset(f: number, z: number): number {
  return clampUnit((2 * (f - 1 / (2 * z))) / Math.max(1 - 1 / z, 1e-6) - 1)
}

/** A stored or sent focus point, or null when it is missing or malformed. */
export function toCameraFocus(v: unknown): CameraFocus | null {
  const f = v as { x?: unknown; y?: unknown } | null
  if (!f || typeof f.x !== 'number' || typeof f.y !== 'number' || !Number.isFinite(f.x) || !Number.isFinite(f.y)) return null
  const unit = (n: number): number => Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000
  return { x: unit(f.x), y: unit(f.y) }
}

/** The part of the frame a focus move ends on (fractions of the frame), drawn by the point picker. */
export function focusWindow(focus: CameraFocus | null, strength: MotionStrength): { left: number; top: number; width: number; height: number } {
  const z = focusZoom(strength)
  const f = focus ?? { x: 0.5, y: 0.5 }
  const size = 1 / z
  return {
    left: ((1 - size) * (1 + focusOffset(f.x, z))) / 2,
    top: ((1 - size) * (1 + focusOffset(f.y, z))) / 2,
    width: size,
    height: size
  }
}

export const TRANSITIONS: { id: TransitionId; label: string; ffmpeg: string | null }[] = [
  { id: 'fade', label: 'Pudar', ffmpeg: 'fade' },
  { id: 'slideleft', label: 'Geser ke kiri', ffmpeg: 'slideleft' },
  { id: 'zoomin', label: 'Zoom tembus', ffmpeg: 'zoomin' },
  { id: 'fadeblack', label: 'Celup hitam', ffmpeg: 'fadeblack' },
  { id: 'fadewhite', label: 'Kilat putih', ffmpeg: 'fadewhite' },
  { id: 'slideup', label: 'Geser ke atas', ffmpeg: 'slideup' },
  { id: 'circleopen', label: 'Lingkaran membuka', ffmpeg: 'circleopen' },
  { id: 'cut', label: 'Potong langsung', ffmpeg: null }
]

export const TRANSITION_SEC = 0.4

/** Transition lengths the editor offers, in seconds. */
export const TRANSITION_MIN_SEC = 0.2
export const TRANSITION_MAX_SEC = 2

/** How long the transition from a clip into the next one lasts, in seconds; 0 for a cut. */
export function transitionSecOf(clip: { transition: TransitionId; transitionMs: number | null }): number {
  if (clip.transition === 'cut') return 0
  const ms = clip.transitionMs ?? TRANSITION_SEC * 1000
  return Math.min(TRANSITION_MAX_SEC, Math.max(TRANSITION_MIN_SEC, ms / 1000))
}

export function strengthAmount(strength: MotionStrength): number {
  return MOTION_STRENGTHS.find((s) => s.id === strength)?.amount ?? 0.08
}

const smooth = (p: number): number => {
  const c = Math.min(1, Math.max(0, p))
  return c * c * (3 - 2 * c)
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

/** p is progress 0..1 through the clip, t is seconds since the clip started; `focus` is where focus moves head. */
export function cameraAt(preset: CameraPresetId, strength: MotionStrength, p: number, t: number, focus: CameraFocus | null = null): CameraFrame {
  const s = strengthAmount(strength)
  const e = smooth(p)
  if (preset === 'focusin' || preset === 'focusout') {
    const far = focusZoom(strength)
    const zoom = preset === 'focusin' ? lerp(1, far, e) : lerp(far, 1, e)
    const f = focus ?? { x: 0.5, y: 0.5 }
    return { zoom, x: focusOffset(f.x, zoom), y: focusOffset(f.y, zoom) }
  }
  switch (preset) {
    case 'zoomin':
      return { zoom: lerp(1, 1 + s, e), x: 0, y: 0 }
    case 'zoomout':
      return { zoom: lerp(1 + s, 1, e), x: 0, y: 0 }
    case 'panleft':
      return { zoom: 1 + s, x: lerp(0.9, -0.9, e), y: 0 }
    case 'panright':
      return { zoom: 1 + s, x: lerp(-0.9, 0.9, e), y: 0 }
    case 'kenburns':
      return { zoom: lerp(1 + s * 0.3, 1 + s, e), x: lerp(-0.5, 0.5, e), y: lerp(0.3, -0.3, e) }
    case 'shake':
      return {
        zoom: 1 + Math.max(0.04, s * 0.5),
        x: 0.35 * Math.sin(2 * Math.PI * 1.3 * t),
        y: 0.3 * Math.sin(2 * Math.PI * 1.7 * t + 1)
      }
    default:
      return { zoom: 1, x: 0, y: 0 }
  }
}

const REVERSED: Partial<Record<CameraPresetId, CameraPresetId>> = {
  zoomin: 'zoomout',
  zoomout: 'zoomin',
  panleft: 'panright',
  panright: 'panleft',
  focusin: 'focusout',
  focusout: 'focusin'
}

/** The move over a clip's k-th picture: every other picture runs it backwards, so they don't all push the same way. */
export function shotCamera(preset: CameraPresetId, index: number): CameraPresetId {
  return index % 2 === 1 ? (REVERSED[preset] ?? preset) : preset
}

/**
 * Which part of a picture that is wider or taller than its frame shows, as CSS object-position. The export crops at the
 * same place (cropOffset), so a Short shows the character the user moved into view.
 */
export function cropCss(pos: CameraFocus | null): string {
  const p = pos ?? { x: 0.5, y: 0.5 }
  return `${(p.x * 100).toFixed(2)}% ${(p.y * 100).toFixed(2)}%`
}

/** FFmpeg crop x and y for the same position, after the picture was scaled to cover the frame. */
export function cropOffset(pos: CameraFocus | null): string {
  const p = pos ?? { x: 0.5, y: 0.5 }
  return `(iw-ow)*${p.x.toFixed(4)}:(ih-oh)*${p.y.toFixed(4)}`
}

/** CSS transform for an image that exactly covers its frame. */
export function cameraCss(frame: CameraFrame): string {
  const free = ((frame.zoom - 1) / 2) * 100
  return `translate(${(-frame.x * free).toFixed(3)}%, ${(-frame.y * free).toFixed(3)}%) scale(${frame.zoom.toFixed(4)})`
}

/**
 * FFmpeg `perspective` options for the same motion, evaluated per frame, or null for a still camera.
 * The crop window is given in source pixels with fractions and resampled with cubic interpolation, so slow
 * moves glide. (zoompan rounds its window to whole pixels every frame, which makes thin lines shimmer and
 * the picture look shaky.) `frames` is the clip length in output frames.
 */
export function cameraPerspective(
  preset: CameraPresetId,
  strength: MotionStrength,
  frames: number,
  fps: number,
  focus: CameraFocus | null = null
): string | null {
  if (preset === 'static') return null
  const s = strengthAmount(strength)
  const n = Math.max(1, frames - 1)
  // perspective counts frames from 1.
  const f = '(on-1)'
  const p = `min(${f}/${n},1)`
  const e = `(${p}*${p}*(3-2*${p}))`
  const t = `(${f}/${fps})`
  const lin = (a: number, b: number): string => `(${a}+(${b - a})*${e})`
  let z = '1'
  let x = '0'
  let y = '0'
  switch (preset) {
    case 'zoomin':
      z = lin(1, 1 + s)
      break
    case 'zoomout':
      z = lin(1 + s, 1)
      break
    case 'panleft':
      z = `${1 + s}`
      x = lin(0.9, -0.9)
      break
    case 'panright':
      z = `${1 + s}`
      x = lin(-0.9, 0.9)
      break
    case 'kenburns':
      z = lin(1 + s * 0.3, 1 + s)
      x = lin(-0.5, 0.5)
      y = lin(0.3, -0.3)
      break
    case 'shake':
      z = `${1 + Math.max(0.04, s * 0.5)}`
      x = `(0.35*sin(2*PI*1.3*${t}))`
      y = `(0.3*sin(2*PI*1.7*${t}+1))`
      break
    case 'focusin':
    case 'focusout': {
      const far = focusZoom(strength)
      z = preset === 'focusin' ? lin(1, far) : lin(far, 1)
      const f = focus ?? { x: 0.5, y: 0.5 }
      // focusOffset, written as an FFmpeg expression of the zoom.
      const offset = (v: number): string => `clip((2*(${v.toFixed(4)}-1/(2*${z})))/max(1-1/${z},0.000001)-1,-1,1)`
      x = offset(f.x)
      y = offset(f.y)
      break
    }
  }
  // The visible window: 1/zoom of the frame, placed in the free space by x and y (-1 to 1), as in cameraCss.
  const w = `(W/${z})`
  const h = `(H/${z})`
  const left = `((W-${w})*(1+${x})/2)`
  const top = `((H-${h})*(1+${y})/2)`
  const right = `(${left}+${w})`
  const bottom = `(${top}+${h})`
  return `perspective=x0='${left}':y0='${top}':x1='${right}':y1='${top}':x2='${left}':y2='${bottom}':x3='${right}':y3='${bottom}':interpolation=cubic:sense=source:eval=frame`
}
