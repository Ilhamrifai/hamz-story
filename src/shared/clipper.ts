// "Clipper": one long video (a stream, a podcast, a tutorial) is transcribed, the AI picks its best moments, and each
// moment becomes a vertical short with captions, a hook text and, when wanted, two stacked screens cut from the same
// source. Everything that decides what a clip looks like is here, read by the preview (renderer/pages/project/clipper)
// and by the FFmpeg render (main/clipper.ts), so the two cannot drift apart.
import { chunkWords, layoutCaptionLines, POPPINS_CELL, type CaptionChunk } from './captions'
import { isClipperFileKey } from './clipperSoundLibrary'
import type { Asset, WordTiming } from './types'
import { momentCategories, momentSearchOptions, type MomentCategory, type MomentSearchOptions, type MomentSearchReport } from './clipperSearch'

export interface Size {
  w: number
  h: number
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Clips are always 9:16 at 1080p, the size TikTok, Reels and Shorts all take. */
export const CLIPPER_FRAME: Size = { w: 1080, h: 1920 }
export const CLIPPER_FPS = 30

/** What the AI is asked for: 15 to 60 second moments, as the short-video feeds favour. */
export const CLIPPER_MIN_SEC = 15
export const CLIPPER_MAX_SEC = 60
export const CLIPPER_SPEECH_PAUSE = 0.7
/** A moment set by hand may be shorter or longer than the AI's range (three minutes is the platforms' own limit). */
export const CLIPPER_HARD_MIN_SEC = 3
export const CLIPPER_HARD_MAX_SEC = 180
export const CLIPPER_COUNTS = [3, 5, 8, 10, 15]
export const CLIPPER_DEFAULT_COUNT = 8
export const CLIPPER_MAX_ZOOM = 6
/** A source the preview can play directly, or one FFmpeg converts once (as for a gameplay recording). */
export const CLIPPER_EXTENSIONS = ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'wmv', 'flv']
export const CLIPPER_MAX_SOURCE_SEC = 4 * 60 * 60

/**
 * Captions as short clips show them: a few big uppercase words at a time, in the lower third. Applied when a Clipper
 * project is created; every setting can still be changed.
 */
export const CLIPPER_CAPTIONS = { captionStyle: 'tebal', captionFont: 'anton', captionScale: 0.8, captionWords: 3, captionPlace: { x: 0.5, y: 0.7 } } as const

export type ClipperLayoutKind = 'single' | 'split' | 'fit' | 'pip'

/**
 * The small screen of a picture-in-picture clip: its centre as fractions of the picture area, its width as a share
 * of the area's width, and its shape (width / height).
 */
export interface PipBox {
  x: number
  y: number
  w: number
  aspect: number
}

/**
 * The part of the source a screen shows: its centre as fractions of the source picture, and how far it is zoomed in
 * (1 is the largest piece of the screen's shape that fits in the source).
 */
export interface PanelCrop {
  x: number
  y: number
  zoom: number
}

/** A fitted picture: its background, its centre as a fraction of the picture area, and its size (1 = as wide as the frame). */
export interface FitBox {
  bg: 'blur' | 'black' | 'white'
  x: number
  y: number
  zoom: number
  shape?: 'rectangle'
  /** Corner radius in 1080p output pixels; only used by the rectangle style. */
  radius?: number
}

export const FIT_MIN_ZOOM = 0.5
export const FIT_MAX_ZOOM = 3
export const RECTANGLE_MAX_RADIUS = 120
export const RECTANGLE_FIT = { bg: 'white', x: 0.5, y: 0.38, zoom: 0.9, shape: 'rectangle', radius: 36 } satisfies FitBox

export type FitStyle = 'fit' | 'fit-black' | 'rectangle'

/** Entering a style gives it useful defaults; selecting the current rectangle keeps manual adjustments. */
export function withFitStyle(layout: ClipperLayout, style: FitStyle): ClipperLayout {
  const fit = fitOf(layout)
  if (style === 'rectangle') return { ...layout, kind: 'fit', fit: fit.shape === 'rectangle' ? fit : { ...RECTANGLE_FIT } }
  const { shape: _shape, radius: _radius, ...plain } = fit
  return { ...layout, kind: 'fit', fit: { ...plain, bg: style === 'fit' ? 'blur' : 'black' } }
}

export interface ClipperLayout {
  /**
   * single: one screen; split: two stacked screens from the same source; fit: the whole picture over a blurred copy;
   * pip: one screen fills the picture and a second, small one sits on top of it (a reaction cam in a corner).
   */
  kind: ClipperLayoutKind
  /** split: the top screen's share of the frame height. */
  splitAt: number
  /** single uses the first; split uses both, top then bottom; pip uses both, the full screen then the small one. */
  panels: [PanelCrop, PanelCrop]
  /** pip: where the small screen sits and how big it is. */
  pip?: PipBox
  /** fit: what lies behind the whole picture, where it sits and how big it is. Unset: centred over a blurred copy. */
  fit?: FitBox
  /**
   * The screen (0: the only or top one, 1: the bottom one) whose picture follows a face through the clip, along the
   * camera path tracked for each moment (ClipperTrack). Unset keeps every screen where it was placed.
   */
  follow?: 0 | 1
}

/** A face found in a frame, as fractions of the source picture. */
export interface FaceBox {
  x: number
  y: number
  w: number
  h: number
  score: number
}

/** The faces seen at one instant of a moment (seconds from its start). */
export interface FaceSample {
  t: number
  faces: FaceBox[]
}

/** One camera move: from `at`, over `len` seconds, the crop's centre shifts by (dx, dy), easing in and out. */
export interface TrackRamp {
  at: number
  len: number
  dx: number
  dy: number
}

/**
 * The camera path of a screen that follows a face: where the crop's centre starts (fractions of the source) and the
 * few moves it makes. The camera rests between moves, like one on a heavy tripod, so the path is short however long
 * the clip is; the preview evaluates it per frame (trackAt) and FFmpeg gets the same sum as a crop expression.
 */
export interface ClipperTrack {
  /** trackKey of what it was tracked for; another cut or other screens make it stale. */
  key: string
  x0: number
  y0: number
  ramps: TrackRamp[]
  /** How many of the looked-at instants showed the face, for the user. */
  found: number
  samples: number
  /** Clip seconds at which the source itself cuts to another shot: the camera jumps on that very frame. */
  cuts?: number[]
}

/**
 * light, dark, yellow: rounded boxes over the picture. bar: a white band across the top with the text in it, and the
 * picture laid out in the room below (clipArea), as "question on top, clip underneath" shorts are built.
 */
export type HookLook = 'light' | 'dark' | 'yellow' | 'bar' | 'quote'

export interface ClipperHook {
  show: boolean
  /** Horizontal centre of the whole block; absent keeps the style's default alignment. */
  x?: number
  /**
   * Centre of the text block, as a fraction of the frame height. Null follows each clip's own screens (hookY): under
   * the seam of two screens, otherwise near the top.
   */
  y: number | null
  /** Size as a multiple of the default. */
  scale: number
  look: HookLook
  /** Seconds it stays on screen from the start; 0 keeps it for the whole clip. */
  sec: number
}

export type SubtitleMode = 'original' | 'translation' | 'both'

export interface ClipperSubtitles {
  show: boolean
  mode: SubtitleMode
  /** Language code the spoken words are translated into; empty when no translation is wanted. */
  translateTo: string
  /** Centre of the translated line's first row, as a fraction of the frame height. */
  translationY: number
}

/** The user's own picture across the frame (a channel bar on the seam of two screens, a logo strip). */
export interface ClipperBanner {
  assetId: string
  /** Centre, as a fraction of the frame height. Null follows each clip's own screens (bannerY): on the seam of two, otherwise along the top. */
  y: number | null
  /** Width as a fraction of the frame width; the height follows the picture. */
  width: number
}

/** A small channel name over the picture, so a re-upload still shows whose clip it is. */
export interface ClipperWatermark {
  text: string
  y: number
}

export interface TranslatedLine {
  /** Seconds from the start of the moment. */
  start: number
  end: number
  text: string
}

export interface ClipperMoment {
  id: string
  /** Where it sits in the source. */
  startMs: number
  endMs: number
  /** Title for YouTube Shorts (at most 100 characters). */
  title: string
  /** The text shown over the clip. */
  hook: string
  /** Caption for TikTok and Instagram, with hashtags. */
  description: string
  /** Why the AI picked it, for the user. Empty for a moment added by hand. */
  reason: string
  /** The AI's guess at how well it will do, 0 to 100. */
  score: number
  categories?: MomentCategory[]
  /** This clip's own screens; unset follows the project's layout. */
  layout?: ClipperLayout
  /** The spoken words in another language; `key` is translationKey of what it was made from. */
  translation?: { lang: string; key: string; lines: TranslatedLine[] }
  /** The camera path of the screen that follows a face (layout.follow), tracked for this cut. */
  track?: ClipperTrack
  /** Stretches where the picture jumps closer (or the small screen of a pip clip grows), in clip seconds. */
  zooms?: ClipperZoomSpan[]
  /** Sound effects placed on the clip. */
  sounds?: ClipperSoundCue[]
  /** Clip second at which the background music enters (after the hook); unset or 0 plays it from the start. */
  musicStart?: number
  /** Which local voice enhancement to use; the original source is never replaced. */
  voiceFocus?: { strength: VoiceFocusStrength; enabled: boolean }
}

export const VOICE_FOCUS_VERSION = 1
/** FFmpeg's RNNoise filter delays both the wet and dry signal by one 10 ms frame at 48 kHz. */
export const VOICE_FOCUS_DELAY_SAMPLES = 480
export const VOICE_FOCUS_STRENGTHS = [
  { id: 'light', label: 'Ringan', mix: 0.45 },
  { id: 'medium', label: 'Sedang', mix: 0.75 },
  { id: 'strong', label: 'Kuat', mix: 1 }
] as const
export type VoiceFocusStrength = (typeof VOICE_FOCUS_STRENGTHS)[number]['id']
export const voiceFocusStrength = (value: unknown): VoiceFocusStrength => value === 'light' || value === 'strong' ? value : 'medium'

/** Source paths survive project duplication and change on every import, unlike asset ids or video titles. */
export function voiceFocusKey(sourcePath: string, moment: Pick<ClipperMoment, 'startMs' | 'endMs'>, strength: VoiceFocusStrength): string {
  return JSON.stringify([VOICE_FOCUS_VERSION, sourcePath, moment.startMs, moment.endMs, voiceFocusStrength(strength)])
}

export function voiceFocusAsset(assets: readonly Asset[], sourcePath: string, moment: ClipperMoment): Asset | null {
  const key = voiceFocusKey(sourcePath, moment, moment.voiceFocus?.strength ?? 'medium')
  let best: Asset | null = null
  for (const asset of assets) if (asset.kind === 'audio' && asset.meta.clipperVoiceFocusKey === key && (!best || asset.createdAt > best.createdAt)) best = asset
  return best
}

/** A jump cut closer: from `at`, for `len` seconds. */
export interface ClipperZoomSpan {
  id: string
  at: number
  len: number
}

/** How much closer a zoom goes: `punch` multiplies a screen's zoom, `pip` the size of a pip clip's small screen. */
export interface ClipperZoom {
  punch: number
  pip: number
}

/**
 * The sounds a clip can carry, after the usual short-video recipe: `use` says when each fits. "silence" is no sound
 * file: the music dips for a moment so a key word or punchline lands in quiet.
 */
export const CLIPPER_SOUNDS = [
  { id: 'impact', label: 'Dentuman', use: 'pembuka yang mengejutkan, atau satu kejutan besar', db: -9 },
  { id: 'pop', label: 'Pop', use: 'angka atau poin penting disebut', db: -13 },
  { id: 'click', label: 'Klik', use: 'detail kecil yang ingin disorot', db: -14 },
  { id: 'ding', label: 'Ding', use: 'jawaban atau poin kunci', db: -13 },
  { id: 'riser', label: 'Riser (nada naik)', use: '1 sampai 2 detik menjelang jawaban; berhenti pas rahasianya terungkap', db: -13 },
  { id: 'whoosh', label: 'Whoosh', use: 'pindah topik atau adegan', db: -15 },
  { id: 'silence', label: 'Hening sesaat', use: 'musik mengecil tepat sebelum kata kunci atau sesudah punchline', db: 0 }
] as const
export type ClipperSoundKind = (typeof CLIPPER_SOUNDS)[number]['id']

export interface ClipperSoundCue {
  /** Exact imported sound; the generic kind still controls its mix level. */
  fileKey?: string
  id: string
  kind: ClipperSoundKind
  /** Clip second at which the sound starts (for "silence": the word the quiet is for). */
  at: number
  /** Why it is there, for the user; empty when placed by hand. */
  why: string
}

export const clipperSoundKey = (cue: ClipperSoundCue): string => cue.kind !== 'silence' && isClipperFileKey(cue.fileKey) ? cue.fileKey : cue.kind

export interface ClipperSettings {
  /** The link the source was downloaded from. */
  url?: string
  layout: ClipperLayout
  moments: ClipperMoment[]
  momentSearch: MomentSearchOptions
  momentSearchReport?: MomentSearchReport
  hook: ClipperHook
  subtitles: ClipperSubtitles
  banner?: ClipperBanner | null
  watermark?: ClipperWatermark | null
  zoom: ClipperZoom
  /** Loudness of every sound effect, in dB on top of each sound's own level. */
  sfxDb: number
  /** A short flash of light over the screens wherever the followed source cuts to another shot (cutFlashAt). */
  cutFlash?: boolean
}

/** The rendered file of one moment: an asset of kind "export" carries this in its meta. */
export interface ClipperUploadResult {
  id: string
  ok: boolean
  message: string
  url: string | null
}

export interface ClipperUpload {
  at: number
  requestId: string | null
  platforms: ClipperUploadResult[]
}

/** Where Upload-Post can send a vertical clip. `titled`: the network has a title apart from its caption. */
export const UPLOAD_PLATFORMS: { id: string; label: string; titled: boolean }[] = [
  { id: 'tiktok', label: 'TikTok', titled: false },
  { id: 'instagram', label: 'Instagram Reels', titled: false },
  { id: 'youtube', label: 'YouTube Shorts', titled: true },
  { id: 'facebook', label: 'Facebook Reels', titled: true }
]

export const YOUTUBE_TITLE_MAX = 100

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

// ---------- settings as stored ----------

const centre = (): PanelCrop => ({ x: 0.5, y: 0.5, zoom: 1 })

function toCrop(value: unknown): PanelCrop {
  const v = (value ?? {}) as Partial<PanelCrop>
  return { x: clamp(num(v.x, 0.5), 0, 1), y: clamp(num(v.y, 0.5), 0, 1), zoom: clamp(num(v.zoom, 1), 1, CLIPPER_MAX_ZOOM) }
}

export function toClipperLayout(value: unknown): ClipperLayout {
  const v = (value ?? {}) as Partial<ClipperLayout>
  const panels = Array.isArray(v.panels) ? v.panels : []
  return {
    kind: v.kind === 'split' || v.kind === 'fit' || v.kind === 'pip' ? v.kind : 'single',
    splitAt: clamp(num(v.splitAt, 0.4), 0.2, 0.8),
    panels: [toCrop(panels[0]), toCrop(panels[1])],
    ...(v.follow === 0 || v.follow === 1 ? { follow: v.follow } : {}),
    // Only where a small screen exists, so layouts stored before it read back as they were.
    ...(v.kind === 'pip' || v.pip ? { pip: toPip(v.pip) } : {}),
    // Only once the fitted picture was changed, so older fitted layouts read back as they were.
    ...(v.fit ? { fit: toFit(v.fit) } : {})
  }
}

function toFit(value: unknown): FitBox {
  const v = (value ?? {}) as Partial<FitBox>
  return {
    bg: v.bg === 'black' || v.bg === 'white' ? v.bg : 'blur',
    x: clamp(num(v.x, 0.5), 0, 1), y: clamp(num(v.y, 0.5), 0, 1), zoom: clamp(num(v.zoom, 1), FIT_MIN_ZOOM, FIT_MAX_ZOOM),
    ...(v.shape === 'rectangle' ? { shape: 'rectangle', radius: clamp(num(v.radius, RECTANGLE_FIT.radius), 0, RECTANGLE_MAX_RADIUS) } : {})
  }
}

/** How a layout's fitted picture is shown: as set, or centred over a blurred copy. */
export const fitOf = (layout: Pick<ClipperLayout, 'fit'>): FitBox => layout.fit ?? toFit(null)

export const PIP_SHAPES = [{ aspect: 16 / 9, label: '16:9' }, { aspect: 4 / 3, label: '4:3' }, { aspect: 1, label: '1:1' }, { aspect: 3 / 4, label: '3:4' }]

function toPip(value: unknown): PipBox {
  const v = (value ?? {}) as Partial<PipBox>
  return { x: clamp(num(v.x, 0.74), 0, 1), y: clamp(num(v.y, 0.84), 0, 1), w: clamp(num(v.w, 0.46), 0.15, 0.9), aspect: clamp(num(v.aspect, 4 / 3), 0.5, 2.4) }
}

const SOUND_KINDS: readonly string[] = CLIPPER_SOUNDS.map((s) => s.id)

/** Times are kept to the millisecond, so the preview and the render's expressions work from the very same numbers. */
const ms = (v: number): number => Math.round(v * 1000) / 1000

function toZooms(value: unknown, lengthSec: number): ClipperZoomSpan[] {
  return (Array.isArray(value) ? (value as Partial<ClipperZoomSpan>[]) : [])
    .flatMap((z) => (z && typeof z.id === 'string' && Number.isFinite(z.at) && Number.isFinite(z.len) && z.at! < lengthSec ? [{ id: z.id, at: ms(Math.max(0, z.at!)), len: ms(clamp(z.len!, 0.3, Math.max(0.3, Math.min(20, lengthSec - Math.max(0, z.at!))))) }] : []))
    .sort((a, b) => a.at - b.at)
    .slice(0, 40)
}

function toSounds(value: unknown, lengthSec: number): ClipperSoundCue[] {
  return (Array.isArray(value) ? (value as Partial<ClipperSoundCue>[]) : [])
    .flatMap((c) => (c && typeof c.id === 'string' && SOUND_KINDS.includes(c.kind as string) && Number.isFinite(c.at) && c.at! < lengthSec ? [{ id: c.id, kind: c.kind!, ...(c.kind !== 'silence' && isClipperFileKey(c.fileKey) ? { fileKey: c.fileKey } : {}), at: ms(Math.max(0, c.at!)), why: text(c.why, 200) }] : []))
    .sort((a, b) => a.at - b.at)
    .slice(0, 40)
}

function toTrack(value: unknown): ClipperTrack | null {
  const v = (value ?? {}) as Partial<ClipperTrack>
  if (typeof v.key !== 'string' || !Number.isFinite(v.x0) || !Number.isFinite(v.y0) || !Array.isArray(v.ramps)) return null
  const ramps = v.ramps.flatMap((r) => (r && [r.at, r.len, r.dx, r.dy].every((n) => Number.isFinite(n)) && r.len > 0 ? [{ at: Math.max(0, r.at), len: r.len, dx: r.dx, dy: r.dy }] : []))
  const cuts = Array.isArray(v.cuts) ? v.cuts.filter((c) => typeof c === 'number' && Number.isFinite(c) && c > 0).slice(0, TRACK_MAX_RAMPS) : []
  return { key: v.key, x0: clamp(v.x0!, 0, 1), y0: clamp(v.y0!, 0, 1), ramps: ramps.slice(0, TRACK_MAX_RAMPS), found: Math.max(0, Math.round(num(v.found, 0))), samples: Math.max(0, Math.round(num(v.samples, 0))), ...(cuts.length ? { cuts } : {}) }
}

/**
 * Where the hook sits unless the user moved it: under the seam of two screens (below the banner, when one lies on
 * the seam), otherwise near the top.
 */
function defaultHookY(layout: ClipperLayout, banner = false): number {
  return layout.kind === 'split' ? clamp(layout.splitAt + (banner ? 0.095 : 0.065), 0.1, 0.9) : banner ? 0.2 : 0.16
}

/** Where a banner sits unless the user moved it: on the seam of two screens, otherwise along the top edge. */
function defaultBannerY(layout: ClipperLayout): number {
  return layout.kind === 'split' ? layout.splitAt : 0.06
}

function toMoment(value: unknown): ClipperMoment | null {
  const v = (value ?? {}) as Partial<ClipperMoment>
  if (typeof v.id !== 'string' || !v.id) return null
  const startMs = Math.max(0, Math.round(num(v.startMs, 0)))
  const endMs = Math.round(num(v.endMs, startMs))
  if (endMs - startMs < CLIPPER_HARD_MIN_SEC * 1000) return null
  const t = v.translation
  const lines = t && Array.isArray(t.lines)
    ? t.lines.flatMap((l) => (l && typeof l.text === 'string' && Number.isFinite(l.start) && Number.isFinite(l.end) ? [{ start: l.start, end: l.end, text: l.text.slice(0, 300) }] : []))
    : []
  const track = v.track ? toTrack(v.track) : null
  const lengthSec = (Math.min(endMs, startMs + CLIPPER_HARD_MAX_SEC * 1000) - startMs) / 1000
  const zooms = toZooms(v.zooms, lengthSec)
  const sounds = toSounds(v.sounds, lengthSec)
  const musicStart = ms(clamp(num(v.musicStart, 0), 0, lengthSec))
  return {
    id: v.id,
    startMs,
    endMs: Math.min(endMs, startMs + CLIPPER_HARD_MAX_SEC * 1000),
    title: text(v.title, 160),
    hook: text(v.hook, 160),
    description: text(v.description, 2200),
    reason: text(v.reason, 400),
    score: clamp(Math.round(num(v.score, 0)), 0, 100),
    ...(momentCategories(v.categories).length ? { categories: momentCategories(v.categories) } : {}),
    ...(v.layout ? { layout: toClipperLayout(v.layout) } : {}),
    ...(t && typeof t.lang === 'string' && typeof t.key === 'string' && lines.length ? { translation: { lang: t.lang, key: t.key, lines } } : {}),
    ...(track ? { track } : {}),
    ...(zooms.length ? { zooms } : {}),
    ...(sounds.length ? { sounds } : {}),
    ...(musicStart > 0 ? { musicStart } : {}),
    ...(v.voiceFocus && typeof v.voiceFocus === 'object' ? { voiceFocus: { strength: voiceFocusStrength(v.voiceFocus.strength), enabled: v.voiceFocus.enabled === true } } : {})
  }
}

/** A project's Clipper settings with every field present, or null when it is not a Clipper project. */
export function clipperSettings(editor: { clipper?: unknown }): ClipperSettings | null {
  if (!editor.clipper || typeof editor.clipper !== 'object') return null
  const v = editor.clipper as Partial<ClipperSettings>
  const layout = toClipperLayout(v.layout)
  const hook = (v.hook ?? {}) as Partial<ClipperHook>
  const sub = (v.subtitles ?? {}) as Partial<ClipperSubtitles>
  const banner = v.banner
  const mark = v.watermark
  return {
    ...(typeof v.url === 'string' && v.url ? { url: v.url.slice(0, 2000) } : {}),
    layout,
    moments: (Array.isArray(v.moments) ? v.moments : []).flatMap((m) => toMoment(m) ?? []),
    momentSearch: momentSearchOptions(v.momentSearch),
    ...(v.momentSearchReport && typeof v.momentSearchReport === 'object' ? { momentSearchReport: {
      requested: clamp(Math.round(num(v.momentSearchReport.requested, CLIPPER_DEFAULT_COUNT)), 1, 15),
      found: clamp(Math.round(num(v.momentSearchReport.found, 0)), 0, 15),
      summary: text(v.momentSearchReport.summary, 600),
      ...momentSearchOptions(v.momentSearchReport),
      sourceId: text(v.momentSearchReport.sourceId, 100)
    } } : {}),
    hook: {
      show: hook.show !== false,
      ...(typeof hook.x === 'number' && Number.isFinite(hook.x) ? { x: clamp(hook.x, 0, 1) } : {}),
      y: typeof hook.y === 'number' && Number.isFinite(hook.y) ? clamp(hook.y, 0.04, 0.96) : null,
      scale: clamp(num(hook.scale, 1), 0.6, 1.6),
      look: hook.look === 'dark' || hook.look === 'yellow' || hook.look === 'bar' || hook.look === 'quote' ? hook.look : 'light',
      sec: clamp(num(hook.sec, 0), 0, CLIPPER_HARD_MAX_SEC)
    },
    subtitles: {
      show: sub.show !== false,
      mode: sub.mode === 'translation' || sub.mode === 'both' ? sub.mode : 'original',
      translateTo: text(sub.translateTo, 8),
      translationY: clamp(num(sub.translationY, 0.785), 0.04, 0.96)
    },
    banner: banner && typeof banner.assetId === 'string' && banner.assetId
      ? { assetId: banner.assetId, y: typeof banner.y === 'number' && Number.isFinite(banner.y) ? clamp(banner.y, 0, 1) : null, width: clamp(num(banner.width, 1), 0.2, 1) }
      : null,
    watermark: mark && typeof mark.text === 'string' && mark.text.trim() ? { text: mark.text.trim().slice(0, 40), y: clamp(num(mark.y, 0.62), 0.04, 0.96) } : null,
    zoom: { punch: clamp(num(v.zoom?.punch, 1.35), 1.1, 2.5), pip: clamp(num(v.zoom?.pip, 2.1), 1.2, 4) },
    sfxDb: clamp(num(v.sfxDb, 0), -18, 12),
    ...(v.cutFlash === true ? { cutFlash: true } : {})
  }
}

/** The share of the frame's height a "bar" hook takes at the top. */
export const HEADER_SHARE = 0.15

/**
 * Where a clip's picture goes: the whole frame, or the room under the hook's band when the hook is a bar. Screens
 * are laid out in `size` and everything drawn from them moves down by `top`.
 */
export function clipArea(settings: ClipperSettings, moment: Pick<ClipperMoment, 'hook'> | null, frame: Size = CLIPPER_FRAME): { top: number; size: Size } {
  const band = settings.hook.show && settings.hook.look === 'bar' && !!moment?.hook.trim()
  const top = band ? even(frame.h * HEADER_SHARE) : 0
  return { top, size: { w: frame.w, h: frame.h - top } }
}

/** Where the hook sits in a clip with these screens: where the user put it, or the place that suits the screens. */
export const hookY = (settings: ClipperSettings, layout: ClipperLayout): number => settings.hook.y ?? (settings.hook.look === 'quote' && layout.kind !== 'split' ? 0.58 : defaultHookY(layout, !!settings.banner))

export const QUOTE_HOOK = { font: 'Poppins', weight: 800, paper: '#FFFFFF', ink: '#151515', accent: '#26A893' } as const

export const hookFont = (px: number, look: HookLook): string => look === 'quote'
  ? `${QUOTE_HOOK.weight} ${px}px '${QUOTE_HOOK.font}', sans-serif`
  : `700 ${px}px 'Poppins', 'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', sans-serif`

interface HookBlock {
  px: number
  bounds: Rect
  rows: { text: string; box: Rect }[]
}

function hookBlockBounds(w: number, h: number, x: number, y: number, margin: number): Rect {
  return { x: clamp(x * CLIPPER_FRAME.w - w / 2, margin, CLIPPER_FRAME.w - w - margin), y: clamp(y * CLIPPER_FRAME.h - h / 2, margin, CLIPPER_FRAME.h - h - margin), w, h }
}

/** Return a persisted centre from a pointer/keyboard move, using the drawing's own edge constraints. */
export function moveHookBlock(bounds: Rect, x: number, y: number, look: HookLook): { x: number; y: number } {
  const placed = hookBlockBounds(bounds.w, bounds.h, x, clamp(y, 0.04, 0.96), look === 'quote' ? 24 : 12)
  return { x: (placed.x + placed.w / 2) / CLIPPER_FRAME.w, y: (placed.y + placed.h / 2) / CLIPPER_FRAME.h }
}

/** The same fitted rows and badge feed the preview canvas and the PNG used for export. Newlines are editorial cuts. */
export function quoteHookLayout(text: string, scale: number, y: number, measure: (text: string, px: number) => number, x?: number): HookBlock & { badge: Rect } {
  const defaultLeft = CLIPPER_FRAME.w * 0.07
  const maxWidth = CLIPPER_FRAME.w - defaultLeft * 2
  let px = CLIPPER_FRAME.w * 0.055 * clamp(num(scale, 1), 0.6, 1.6)
  let lines: string[] = []
  for (let attempt = 0; attempt < 60; attempt++) {
    lines = []
    const width = maxWidth - px * 0.32
    for (const paragraph of text.trim().toUpperCase().split(/\r?\n/).filter((line) => line.trim())) {
      let line = ''
      for (const word of paragraph.trim().split(/\s+/)) {
        const next = line ? `${line} ${word}` : word
        if (measure(next, px) <= width) { line = next; continue }
        if (line) lines.push(line)
        line = ''
        // URLs and long unspaced words still need to stay inside the vertical canvas.
        for (const char of Array.from(word)) {
          if (line && measure(line + char, px) > width) { lines.push(line); line = '' }
          line += char
        }
      }
      if (line) lines.push(line)
    }
    if ((lines.length * 1.18 + 1.75) * px <= CLIPPER_FRAME.h * 0.7) break
    px *= 0.9
  }
  const rowH = px * 1.08
  const step = px * 1.18
  const badgeH = px * 1.35
  const gap = px * 0.4
  const height = badgeH + gap + Math.max(0, lines.length - 1) * step + rowH
  const width = Math.max(px * 2.05, ...lines.map((line) => Math.min(maxWidth, measure(line, px) + px * 0.32)))
  const bounds = hookBlockBounds(width, height, x ?? (defaultLeft + width / 2) / CLIPPER_FRAME.w, num(y, 0.58), 24)
  const { x: left, y: top } = bounds
  return {
    px,
    bounds,
    badge: { x: left, y: top, w: px * 2.05, h: badgeH },
    rows: lines.map((text, i) => ({ text, box: { x: left, y: top + badgeH + gap + i * step, w: Math.min(maxWidth, measure(text, px) + px * 0.32), h: rowH } }))
  }
}

/** The hit target and the drawn boxes share their geometry, including clamping at the frame's edges. */
export function floatingHookLayout(text: string, hook: ClipperHook, y: number, measure: (text: string, px: number) => number): HookBlock {
  if (hook.look === 'quote') return quoteHookLayout(text, hook.scale, y, measure, hook.x)
  const px = CLIPPER_FRAME.h * 0.023 * hook.scale
  const padX = px * 0.6
  const padY = px * 0.26
  const lineH = px * 1.36
  const max = CLIPPER_FRAME.w * 0.86 - padX * 2
  const words = text.trim().split(/\s+/).filter(Boolean)
  const wrap = (width: number): string[] => {
    const lines: string[] = []
    let line = ''
    for (const word of words) {
      const next = line ? `${line} ${word}` : word
      if (line && measure(next, px) > width) { lines.push(line); line = word }
      else line = next
    }
    if (line) lines.push(line)
    return lines
  }
  let lines = wrap(max)
  for (let width = max * 0.96; width > max * 0.4; width -= max * 0.04) {
    const next = wrap(width)
    if (next.length > lines.length) break
    lines = next
  }
  const total = lines.length * lineH
  const width = Math.max(0, ...lines.map((line) => measure(line, px) + padX * 2))
  const bounds = hookBlockBounds(width, total + padY * 2, hook.x ?? 0.5, y, 12)
  const centre = bounds.x + width / 2
  const top = bounds.y + padY
  return {
    px,
    bounds,
    rows: lines.map((text, i) => {
      const w = measure(text, px) + padX * 2
      return { text, box: { x: centre - w / 2, y: top + i * lineH - padY, w, h: lineH + padY * 2 } }
    })
  }
}

/** Where the banner sits in a clip with these screens: where the user put it, or on the seam inside the picture area. */
export function bannerY(settings: ClipperSettings, layout: ClipperLayout, area: { top: number; size: Size } = { top: 0, size: CLIPPER_FRAME }): number {
  const y = defaultBannerY(layout)
  // Without a title bar the default is the plain number, as it always was (no rounding drift in stored comparisons).
  return settings.banner?.y ?? (area.top ? (area.top + y * area.size.h) / (area.top + area.size.h) : y)
}

/** The screens a moment is cut with: its own, or the project's. */
export const momentLayout = (settings: ClipperSettings, moment: Pick<ClipperMoment, 'layout'>): ClipperLayout => moment.layout ?? settings.layout

// ---------- screens ----------

const even = (v: number): number => Math.max(2, Math.round(v / 2) * 2)

/**
 * The small screen of a pip clip in the picture area. `grow` above 1 is a zoom: it gets that much bigger, growing out
 * of the corner of the area it sits nearest to, so it never slides across the picture.
 */
function pipFrame(pip: PipBox, frame: Size, grow: number): Rect {
  const w = Math.min(even(frame.w * pip.w), frame.w)
  const h = Math.min(even(w / pip.aspect), frame.h)
  const x = Math.round(clamp(pip.x * frame.w - w / 2, 0, frame.w - w))
  const y = Math.round(clamp(pip.y * frame.h - h / 2, 0, frame.h - h))
  if (grow <= 1) return { x, y, w, h }
  const scale = Math.min(grow, (frame.w * 0.96) / w, (frame.h * 0.9) / h)
  const bw = even(w * scale)
  const bh = even(bw / pip.aspect)
  return {
    x: Math.round(clamp(x + w / 2 > frame.w / 2 ? x + w - bw : x, 0, frame.w - bw)),
    y: Math.round(clamp(y + h / 2 > frame.h / 2 ? y + h - bh : y, 0, frame.h - bh)),
    w: bw,
    h: bh
  }
}

/**
 * Where each screen sits in the picture area. Heights are even: H.264 4:2:0 cannot hold an odd-sized panel. `grow` is
 * the size of a pip clip's small screen during a zoom.
 */
export function panelFrames(layout: ClipperLayout, frame: Size = CLIPPER_FRAME, grow = 1): Rect[] {
  const whole = { x: 0, y: 0, w: frame.w, h: frame.h }
  if (layout.kind === 'pip') return [whole, pipFrame(layout.pip ?? toPip(null), frame, grow)]
  if (layout.kind !== 'split') return [whole]
  const top = Math.round((frame.h * clamp(layout.splitAt, 0.2, 0.8)) / 2) * 2
  return [{ x: 0, y: 0, w: frame.w, h: top }, { x: 0, y: top, w: frame.w, h: frame.h - top }]
}

/**
 * The same screens in another shape. Two screens keep the face on top and the content below, and a small-screen clip
 * shows the content behind and the face in the box, so going between those two swaps the screens (and which one
 * follows a face) instead of putting the face behind and the game in the box.
 */
export function withLayoutKind(layout: ClipperLayout, kind: ClipperLayoutKind): ClipperLayout {
  const swap = (layout.kind === 'split' && kind === 'pip') || (layout.kind === 'pip' && kind === 'split')
  if (!swap) return { ...layout, kind }
  const { follow, ...rest } = layout
  return { ...rest, kind, panels: [layout.panels[1], layout.panels[0]], ...(follow === undefined ? {} : { follow: follow === 0 ? 1 : 0 }) }
}

/** The screen a zoom jumps closer on (null in a pip clip, where the small screen grows instead, and in a fitted one). */
export function punchPanel(layout: ClipperLayout): 0 | 1 | null {
  if (layout.kind === 'single') return 0
  return layout.kind === 'split' ? (layout.follow ?? 0) : null
}

/** Whether clip second `t` falls inside a zoom. */
export function zoomAt(zooms: readonly ClipperZoomSpan[] | undefined, t: number): boolean {
  return !!zooms?.some((z) => t >= z.at && t < z.at + z.len)
}

/** The largest piece of the source with a screen's shape (width / height), in source pixels. */
function fullCrop(aspect: number, src: Size): Size {
  const w = Math.min(src.w, src.h * aspect)
  return { w, h: w / aspect }
}

/** The source pixels a screen shows, kept inside the picture. */
export function cropRect(crop: PanelCrop, aspect: number, src: Size): Rect {
  const full = fullCrop(aspect, src)
  const zoom = clamp(crop.zoom, 1, CLIPPER_MAX_ZOOM)
  const w = full.w / zoom
  const h = full.h / zoom
  return { x: clamp(crop.x * src.w - w / 2, 0, src.w - w), y: clamp(crop.y * src.h - h / 2, 0, src.h - h), w, h }
}

/** The crop a rectangle dragged on the source stands for: its centre, and the zoom its width implies. */
export function cropFromRect(rect: Pick<Rect, 'x' | 'y' | 'w'>, aspect: number, src: Size): PanelCrop {
  const full = fullCrop(aspect, src)
  const w = clamp(rect.w, full.w / CLIPPER_MAX_ZOOM, full.w)
  const h = w / aspect
  const x = clamp(rect.x, 0, src.w - w)
  const y = clamp(rect.y, 0, src.h - h)
  return { x: (x + w / 2) / src.w, y: (y + h / 2) / src.h, zoom: full.w / w }
}

export interface PanelView {
  /** Place in the output frame. */
  dst: Rect
  /** Piece of the source shown there. */
  src: Rect
}

/**
 * Every screen of a single or split layout: where it goes and which piece of the source fills it. `at` is where the
 * camera of a face-following screen stands at this instant (trackAt); without it every screen shows what was placed.
 */
export function panelViews(layout: ClipperLayout, src: Size, frame: Size = CLIPPER_FRAME, at?: { panel: number; x: number; y: number } | null, zoom?: ClipperZoom | null): PanelView[] {
  // During a zoom one screen shows a closer piece of the source, or a pip clip's small screen is bigger.
  const punch = zoom ? punchPanel(layout) : null
  return panelFrames(layout, frame, zoom ? zoom.pip : 1).map((dst, i) => {
    const placed = at && at.panel === i ? { ...layout.panels[i], x: at.x, y: at.y } : layout.panels[i]
    return { dst, src: cropRect(punch === i && zoom ? { ...placed, zoom: placed.zoom * zoom.punch } : placed, dst.w / dst.h, src) }
  })
}

// ---------- a screen that follows a face ----------

/** How often the source is looked at for faces. A camera that rests between moves needs no more. */
export const TRACK_FPS = 5
export const TRACK_MAX_RAMPS = 120
/** A detection below this is more often a pattern in the picture than a face. */
const FACE_MIN_SCORE = 0.7
/** How far (as a share of the crop's size) the face may wander from the centre before the camera follows. */
const TRACK_DEAD_ZONE = 0.2
/** How long the face must stay out there, so one odd detection never moves the camera. */
const TRACK_TRIGGER_SEC = 0.4
/** After this long without the face, the camera looks for a face again instead of waiting where it was. */
const TRACK_LOST_SEC = 1.2
/** A face to follow is chosen from what is seen over this long, and counts as staying when seen this share of it. */
const TRACK_ACQUIRE_SEC = 2
const TRACK_STEADY = 0.6
/** Pan speed in crop widths per second, and the shortest and longest a move may take. */
const TRACK_SPEED = 0.9
const TRACK_MIN_MOVE = 0.35
const TRACK_MAX_MOVE = 1.2
/** A face that reappears more than this many crop widths away is another shot: the camera cuts instead of panning. */
const TRACK_CUT_DISTANCE = 1.1
const TRACK_CUT_MOVE = 0.08
/** The camera aims a little below the middle of the face, so the chin and shoulders are in the picture. */
const TRACK_HEADROOM = 0.12
/** A jump at a cut of the source: over before the next frame, so no frame shows a place in between. */
const TRACK_STEP = 0.001
/** A frame this close to a cut may belong to either shot, so it speaks for neither. */
const TRACK_CUT_BLUR = 0.02
/** A jump lands half a frame before the first frame of the new shot. */
const TRACK_HALF_FRAME = 0.5 / CLIPPER_FPS

/** The screen that follows a face in this layout, or null when none does. */
export function followPanel(layout: ClipperLayout): 0 | 1 | null {
  if (layout.follow === undefined || layout.kind === 'fit') return null
  return layout.kind === 'split' || layout.kind === 'pip' ? layout.follow : 0
}

/** The followed screen's crop as placed: centre and size as fractions of the source. */
export function followView(layout: ClipperLayout, src: Size, frame: Size = CLIPPER_FRAME): { x: number; y: number; w: number; h: number } | null {
  const panel = followPanel(layout)
  if (panel === null) return null
  const dst = panelFrames(layout, frame)[panel]
  const r = cropRect(layout.panels[panel], dst.w / dst.h, src)
  return { x: (r.x + r.w / 2) / src.w, y: (r.y + r.h / 2) / src.h, w: r.w / src.w, h: r.h / src.h }
}

/**
 * What a camera path was tracked for: the cut, and the followed screen's shape, zoom and placed spot. `frame` is the
 * picture area the screens are laid out in (clipArea); it only shows in the key when it is not the whole frame, so
 * paths tracked before a hook bar existed stay current.
 */
export function trackKey(sourceId: string, m: Pick<ClipperMoment, 'startMs' | 'endMs'>, layout: ClipperLayout, frame: Size = CLIPPER_FRAME): string {
  const panel = followPanel(layout)
  if (panel === null) return ''
  const p = layout.panels[panel]
  const dst = panelFrames(layout, frame)[panel]
  return [
    sourceId, m.startMs, m.endMs, layout.kind, panel, layout.kind === 'split' ? layout.splitAt.toFixed(3) : '', p.zoom.toFixed(2), p.x.toFixed(2), p.y.toFixed(2),
    ...(layout.kind === 'pip' && panel === 1 ? [(dst.w / dst.h).toFixed(3)] : []),
    ...(frame.h !== CLIPPER_FRAME.h ? [`h${frame.h}`] : [])
  ].join(':')
}

/** The camera path to use for a moment, or null when no screen follows a face or the path is stale. */
export function activeTrack(settings: ClipperSettings, m: ClipperMoment, sourceId: string): ClipperTrack | null {
  const layout = momentLayout(settings, m)
  return followPanel(layout) !== null && m.track && m.track.key === trackKey(sourceId, m, layout, clipArea(settings, m).size) ? m.track : null
}

const smooth = (u: number): number => u * u * (3 - 2 * u)

/** Where the followed screen's centre is at clip second `t`. The render's crop expression is this same sum. */
export function trackAt(track: Pick<ClipperTrack, 'x0' | 'y0' | 'ramps'>, t: number): { x: number; y: number } {
  let x = track.x0
  let y = track.y0
  for (const r of track.ramps) {
    const u = smooth(clamp((t - r.at) / r.len, 0, 1))
    x += r.dx * u
    y += r.dy * u
  }
  return { x, y }
}

const round = (v: number, digits: number): number => Math.round(v * 10 ** digits) / 10 ** digits

/**
 * A camera path from the faces seen through a moment. One face is followed: the largest inside the screen as it was
 * placed (else the largest anywhere), then whichever face is nearest to where it last was, so two people in the
 * picture do not make the camera jump between them. The camera holds still while the face stays near the centre and
 * re-centres with one eased move when it leaves, as a person behind a tripod would.
 *
 * `cuts` are the clip seconds at which the source itself changes shot (a podcast edited from several cameras). Each
 * shot gets its own path, with the face chosen afresh, and the camera jumps between them on the very frame of the cut:
 * a pan across a cut would show the new shot framed for the old one.
 */
export function buildTrack(samples: FaceSample[], view: { x: number; y: number; w: number; h: number }, cuts: number[] = []): Omit<ClipperTrack, 'key'> {
  const sorted = [...samples].sort((a, b) => a.t - b.t)
  const last = sorted.length ? sorted[sorted.length - 1].t : 0
  const edges = [...new Set(cuts.filter((c) => Number.isFinite(c) && c > TRACK_CUT_BLUR && c < last).map((c) => round(c, 4)))].sort((a, b) => a - b).slice(0, TRACK_MAX_RAMPS / 2)
  const ramps: TrackRamp[] = []
  let start = { x: 0.5, y: 0.5 }
  let cam = start
  let found = 0
  for (let k = 0; k <= edges.length; k++) {
    const since = k ? edges[k - 1] : -Infinity
    const until = k < edges.length ? edges[k] : Infinity
    const shot = sorted.filter((s) => s.t >= since + TRACK_CUT_BLUR && s.t < until - TRACK_CUT_BLUR)
    // Every cut still to come keeps one move for its jump.
    const path = shotTrack(shot, view, k ? { cam, since } : null, until, TRACK_MAX_RAMPS - ramps.length - (edges.length - k))
    if (!k) start = { x: path.x0, y: path.y0 }
    else {
      const dx = round(path.x0 - cam.x, 5)
      const dy = round(path.y0 - cam.y, 5)
      if (dx || dy) ramps.push({ at: round(since - TRACK_HALF_FRAME, 4), len: TRACK_STEP, dx, dy })
    }
    ramps.push(...path.ramps)
    cam = path.end
    found += path.found
  }
  return { x0: start.x, y0: start.y, ramps, found, samples: sorted.length, ...(edges.length ? { cuts: edges } : {}) }
}

/**
 * The camera path through one shot. `after` is set for a shot that follows a cut: where the camera stood and when the
 * shot began. `until` is when the shot ends, which no move may outlast.
 */
function shotTrack(
  sorted: FaceSample[], view: { x: number; y: number; w: number; h: number }, after: { cam: { x: number; y: number }; since: number } | null, until: number, budget: number
): { x0: number; y0: number; ramps: TrackRamp[]; found: number; end: { x: number; y: number } } {
  // The crop cannot leave the picture, so neither can a camera position worth moving to.
  const fit = (p: { x: number; y: number }): { x: number; y: number } => ({
    x: view.w >= 1 ? 0.5 : clamp(p.x, view.w / 2, 1 - view.w / 2),
    y: view.h >= 1 ? 0.5 : clamp(p.y, view.h / 2, 1 - view.h / 2)
  })
  const mid = (f: FaceBox): { x: number; y: number } => ({ x: f.x + f.w / 2, y: f.y + f.h / 2 })
  const facesOf = (s: FaceSample): FaceBox[] => s.faces.filter((f) => f.score >= FACE_MIN_SCORE && f.w > 0 && f.h > 0)
  /** How far `f` is from where `from` was, in sizes of that face. */
  const apart = (f: FaceBox, from: FaceBox): number => Math.hypot((mid(f).x - mid(from).x) / from.w, (mid(f).y - mid(from).y) / from.h)

  // 1. Which face, instant by instant.
  const seen: ({ x: number; y: number } | null)[] = []
  let last: FaceBox | null = null
  let aim = { x: view.x, y: view.y }
  let lostFor = 0
  /**
   * The face to follow from instant `from` on, judged over the next moments rather than one frame: a face that is
   * there most of that time, preferring one inside the screen as placed (or where the face last was), then the
   * largest. A pattern the detector takes for a face flickers in and out, so it loses to any face that stays.
   */
  const acquire = (from: number): FaceBox | null => {
    const until = sorted[from].t + TRACK_ACQUIRE_SEC
    const groups: { first: FaceBox; latest: FaceBox; count: number; area: number }[] = []
    let looked = 0
    for (let k = from; k < sorted.length && sorted[k].t <= until; k++) {
      looked++
      for (const f of facesOf(sorted[k])) {
        const g = groups.find((x) => apart(f, x.latest) < 1)
        if (g) {
          g.latest = f
          g.count++
          g.area += f.w * f.h
        } else groups.push({ first: f, latest: f, count: 1, area: f.w * f.h })
      }
    }
    if (!groups.length) return null
    const size = (g: (typeof groups)[number]): number => g.area / g.count
    const inside = (g: (typeof groups)[number]): boolean => Math.abs(mid(g.first).x - aim.x) <= view.w / 2 && Math.abs(mid(g.first).y - aim.y) <= view.h / 2
    const steady = groups.filter((g) => g.count >= looked * TRACK_STEADY)
    if (!steady.length) return groups.reduce((best, g) => (g.count > best.count || (g.count === best.count && size(g) > size(best)) ? g : best)).first
    const pool = steady.some(inside) ? steady.filter(inside) : steady
    return pool.reduce((best, g) => (size(g) > size(best) ? g : best)).first
  }
  sorted.forEach((s, i) => {
    const dt = i ? s.t - sorted[i - 1].t : 0
    const faces = facesOf(s)
    const nearest = (to: FaceBox, reach: number): FaceBox | null => {
      let pick: FaceBox | null = null
      let best = reach
      for (const f of faces) {
        const d = apart(f, to)
        if (d < best) {
          best = d
          pick = f
        }
      }
      return pick
    }
    // The same face has moved less than about a face and a half since it was last seen; a longer absence allows more.
    let pick: FaceBox | null = last ? nearest(last, 1.5 + lostFor * 2) : null
    if (!pick && (!last || lostFor + dt >= TRACK_LOST_SEC)) {
      // The chosen face may only appear a few instants from now; until then nothing is followed.
      const chosen = acquire(i)
      if (chosen) pick = nearest(chosen, 1)
    }
    if (pick) {
      last = pick
      lostFor = 0
      aim = mid(pick)
      seen.push(fit({ x: aim.x, y: aim.y + TRACK_HEADROOM * pick.h }))
    } else {
      lostFor += dt
      seen.push(null)
    }
  })

  // 2. A detector's box trembles by a pixel or two; the middle of three neighbours does not.
  const median = (a: number, b: number, c: number): number => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c))
  const targets = seen.map((p, i) => {
    const a = seen[i - 1]
    const b = seen[i + 1]
    return p && a && b ? { x: median(a.x, p.x, b.x), y: median(a.y, p.y, b.y) } : p
  })

  // 3. The camera: still while the face is near the centre, one eased move when it has left for a moment.
  const first = targets.findIndex((p) => p)
  const settled = (from: number): { x: number; y: number } => {
    const ahead = targets.filter((q, k) => q && sorted[k].t >= from && sorted[k].t <= from + 0.6) as { x: number; y: number }[]
    return { x: ahead.reduce((n, q) => n + q.x, 0) / ahead.length, y: ahead.reduce((n, q) => n + q.y, 0) / ahead.length }
  }
  // A new shot opens framed on where its face settles, so the jump is the only move the cut needs. Without a face in
  // its first second the camera stays where the last shot left it.
  const held = !!after && !(first >= 0 && sorted[first].t <= after.since + 1)
  let cam = after
    ? held ? after.cam : settled(sorted[first].t)
    : first >= 0 && sorted[first].t <= 1 ? { ...targets[first]! } : fit(view)
  const start = held ? { ...cam } : { x: round(cam.x, 5), y: round(cam.y, 5) }
  cam = { ...start }
  const ramps: TrackRamp[] = []
  let busyUntil = 0
  let outSince: number | null = null
  targets.forEach((p, i) => {
    const t = sorted[i].t
    if (t < busyUntil || !p || ramps.length >= budget) {
      if (t < busyUntil) outSince = null
      return
    }
    if (Math.abs(p.x - cam.x) <= TRACK_DEAD_ZONE * view.w && Math.abs(p.y - cam.y) <= TRACK_DEAD_ZONE * view.h) {
      outSince = null
      return
    }
    outSince ??= t
    if (t - outSince < TRACK_TRIGGER_SEC) return
    // Aim where the face settles over the next moment, not where it is mid-stride.
    const to = settled(t)
    const dx = round(to.x - cam.x, 5)
    const dy = round(to.y - cam.y, 5)
    const far = Math.max(Math.abs(dx) / view.w, Math.abs(dy) / view.h)
    // The whole clip is known, so the move starts when the face first left the centre, not when that was confirmed.
    const at = round(outSince, 3)
    // A move still running at the cut would carry into the next shot; with no room left the cut does the reframing.
    const room = Math.floor((until - TRACK_HALF_FRAME - at) * 1000) / 1000
    if (room < TRACK_CUT_MOVE) return
    const len = Math.min(room, far > TRACK_CUT_DISTANCE ? TRACK_CUT_MOVE : round(clamp(far / TRACK_SPEED, TRACK_MIN_MOVE, TRACK_MAX_MOVE), 3))
    ramps.push({ at, len, dx, dy })
    cam = { x: cam.x + dx, y: cam.y + dy }
    busyUntil = at + len
    outSince = null
  })
  return { x0: start.x, y0: start.y, ramps, found: seen.filter(Boolean).length, end: cam }
}

/** The flash at a cut: its colour, how long the light rises before the cut and fades after it, and its strongest. */
export const CUT_FLASH = { color: '#FFE2B8', lead: 0.07, tail: 0.3, peak: 0.85 }

/** The cuts a moment flashes at: those of its current camera path, when the flash is on. */
export function flashCuts(settings: ClipperSettings, track: ClipperTrack | null): number[] {
  return settings.cutFlash && track?.cuts?.length ? track.cuts : []
}

/**
 * How strongly the flash covers the screens at clip second `t`, 0 to CUT_FLASH.peak: it rises just before the cut, so
 * the cut itself hides in the light, and fades away over the new shot. cutFlashExpr is this same sum for FFmpeg.
 */
export function cutFlashAt(cuts: number[], t: number): number {
  const { lead, tail, peak } = CUT_FLASH
  let sum = 0
  for (const c of cuts) {
    if (t >= c - lead && t < c) sum += (t - (c - lead)) / lead
    else if (t >= c && t < c + tail) sum += (1 - (t - c) / tail) ** 2
  }
  return peak * Math.min(1, sum)
}

/** cutFlashAt as an FFmpeg expression of the time variable `T` (geq's name for it), 0 to CUT_FLASH.peak. */
export function cutFlashExpr(cuts: number[], T = 'T'): string {
  const { lead, tail, peak } = CUT_FLASH
  const parts = cuts.map((c) => {
    const a = round(c - lead, 4)
    return `gte(${T},${a})*lt(${T},${c})*(${T}-${a})/${lead}+gte(${T},${c})*lt(${T},${round(c + tail, 4)})*pow(1-(${T}-${c})/${tail},2)`
  })
  return `${peak}*min(1,${parts.join('+') || '0'})`
}

/** Blur of the copy behind a fitted picture, as the standard deviation in output pixels (CSS blur() uses the same unit). */
export const FIT_BLUR = 28

/**
 * Where the whole picture of a fitted clip lies in the picture area, before anything outside the area is cut off.
 * At size 1 it is as wide as the frame (or as tall, for a vertical source). A picture smaller than the area stays
 * inside it; a bigger one always covers it on that axis, so no drag leaves an empty strip beside it.
 */
export function fitRect(src: Size, frame: Size = CLIPPER_FRAME, fit: FitBox = toFit(null)): Rect {
  const baseH = Math.min(frame.h, (frame.w * src.h) / src.w)
  const zoom = clamp(fit.zoom, FIT_MIN_ZOOM, FIT_MAX_ZOOM)
  const w = even(((baseH * src.w) / src.h) * zoom)
  const h = even(baseH * zoom)
  // Whole even pixels (zero and negative ones too): the render pads and overlays at these offsets in 4:2:0.
  const place = (at: number, size: number, room: number): number => Math.round((size <= room ? clamp(at - size / 2, 0, room - size) : clamp(at - size / 2, room - size, 0)) / 2) * 2
  return { x: place(fit.x * frame.w, w, frame.w), y: place(fit.y * frame.h, h, frame.h), w, h }
}

/**
 * "fit": the whole picture over a copy that fills the frame (`back`), or over a solid colour (`back` null). `front` is the
 * part of the picture inside the picture area and the piece of the source it shows.
 */
export function fitViews(src: Size, frame: Size = CLIPPER_FRAME, fit: FitBox = toFit(null)): { back: PanelView | null; front: PanelView; round?: { rect: Rect; radius: number } } {
  const whole = fitRect(src, frame, fit)
  const x = Math.max(0, whole.x)
  const y = Math.max(0, whole.y)
  const dst = { x, y, w: Math.min(frame.w, whole.x + whole.w) - x, h: Math.min(frame.h, whole.y + whole.h) - y }
  return {
    back: fit.bg === 'blur' ? { dst: { x: 0, y: 0, w: frame.w, h: frame.h }, src: cropRect(centre(), frame.w / frame.h, src) } : null,
    front: { dst, src: { x: ((x - whole.x) / whole.w) * src.w, y: ((y - whole.y) / whole.h) * src.h, w: (dst.w / whole.w) * src.w, h: (dst.h / whole.h) * src.h } },
    // Round the original picture, not its visible crop, so zooming beyond the frame cannot introduce false corners.
    ...(fit.shape === 'rectangle' ? { round: { rect: whole, radius: Math.min(whole.w / 2, whole.h / 2, clamp(num(fit.radius, RECTANGLE_FIT.radius), 0, RECTANGLE_MAX_RADIUS) * frame.w / CLIPPER_FRAME.w) } } : {})
  }
}

/** Antialiased coverage at an output pixel's centre, for the export's static rounded-picture mask. */
export function rectangleAlpha(x: number, y: number, round: { rect: Rect; radius: number }): number {
  const { rect, radius } = round
  const dx = Math.abs(x - rect.x - rect.w / 2) - (rect.w / 2 - radius)
  const dy = Math.abs(y - rect.y - rect.h / 2) - (rect.h / 2 - radius)
  const distance = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - radius
  return Math.round(255 * clamp(0.5 - distance, 0, 1))
}

/** A box the AI found in a frame, as fractions of the source picture. */
export interface FoundBox {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Screens from what the AI saw in a few frames: a webcam box inside a screen recording becomes two screens (the
 * face on top, the main content below), a person filling the frame becomes one screen centred on them, anything else
 * shows the whole picture. The boxes are rough, so the result is a starting point the user adjusts.
 */
export function layoutFromBoxes(found: { scene: 'facecam' | 'person' | 'screen'; face: FoundBox | null; content: FoundBox | null }, src: Size, frame: Size = CLIPPER_FRAME): ClipperLayout {
  const base: ClipperLayout = { kind: 'single', splitAt: 0.4, panels: [centre(), centre()] }
  const { face, content } = found
  if (found.scene === 'facecam' && face) {
    const layout: ClipperLayout = { ...base, kind: 'split' }
    const [top, bottom] = panelFrames(layout, frame)
    // The largest piece of the top screen's shape inside the webcam box, so no game picture leaks in around the face.
    const topAspect = top.w / top.h
    const w = Math.min(face.w * src.w, face.h * src.h * topAspect)
    const faceCrop = cropFromRect({ x: (face.x + face.w / 2) * src.w - w / 2, y: (face.y + face.h / 2) * src.h - w / topAspect / 2, w }, topAspect, src)
    const main = content ?? { x: 0, y: 0, w: 1, h: 1 }
    const bottomAspect = bottom.w / bottom.h
    // The content screen keeps the picture's full height unless the AI found a clearly smaller region.
    const cw = clamp(Math.min(main.w * src.w, main.h * src.h * bottomAspect), fullCrop(bottomAspect, src).w / 2, src.w)
    const contentCrop = cropFromRect({ x: (main.x + main.w / 2) * src.w - cw / 2, y: (main.y + main.h / 2) * src.h - cw / bottomAspect / 2, w: cw }, bottomAspect, src)
    return { ...layout, panels: [faceCrop, contentCrop] }
  }
  if (found.scene === 'person' && face) {
    // The face sits in the upper third of a vertical frame, so the crop centres a little below it.
    return { ...base, panels: [{ x: clamp(face.x + face.w / 2, 0, 1), y: clamp(face.y + face.h / 2 + 0.12, 0, 1), zoom: 1 }, centre()] }
  }
  return { ...base, kind: found.scene === 'screen' ? 'fit' : 'single' }
}

// ---------- words, captions and translation ----------

/** A moment's words in clip time (seconds from its start). */
export function momentWords(words: WordTiming[], m: Pick<ClipperMoment, 'startMs' | 'endMs'>): WordTiming[] {
  const from = m.startMs / 1000
  const to = m.endMs / 1000
  const out: WordTiming[] = []
  for (const w of words) {
    if (w.start >= to - 0.05) break
    if (w.start < from - 0.05) continue
    const start = Math.max(0, w.start - from)
    out.push({ text: w.text, start, end: Math.min(to - from, Math.max(start, w.end - from)) })
  }
  return out
}

/** Phrases short enough to read as one subtitle line; each is translated as a unit and shown while it is spoken. */
export function translationPhrases(words: WordTiming[]): CaptionChunk[] {
  return chunkWords(words, 9, 56)
}

/** What a translation was made from; a moved cut or another language makes the stored one stale. */
export function translationKey(m: Pick<ClipperMoment, 'startMs' | 'endMs'>, lang: string): string {
  return `${lang}:${m.startMs}-${m.endMs}`
}

/** The translation to show for a moment, or null when there is none, it is stale, or the mode hides it. */
export function activeTranslation(settings: ClipperSettings, m: ClipperMoment): TranslatedLine[] | null {
  const { subtitles } = settings
  if (!subtitles.show || subtitles.mode === 'original' || !subtitles.translateTo) return null
  const t = m.translation
  return t && t.lang === subtitles.translateTo && t.key === translationKey(m, t.lang) ? t.lines : null
}

/** The translated line on screen at clip second `t`; it holds through short pauses like a caption does. */
export function translationAt(lines: TranslatedLine[], t: number): TranslatedLine | null {
  for (let i = 0; i < lines.length; i++) {
    const next = lines[i + 1]
    const until = next ? Math.min(next.start, lines[i].end + 0.6) : lines[i].end + 0.6
    if (t >= lines[i].start && t < until) return lines[i]
  }
  return null
}

/** The translated line's look: smaller than the captions, in a dark rounded box so it reads over any picture. */
export const TRANSLATION_STYLE = {
  /** Font size as a fraction of the frame height. */
  size: 0.024,
  family: 'Poppins',
  weight: 600,
  /** The same face for libass: its file in resources/fonts and its own family name there. */
  file: 'Poppins-SemiBold.ttf',
  assFont: 'Poppins SemiBold',
  cell: POPPINS_CELL,
  color: '#FFFFFF',
  box: '#1F1D1A',
  boxAlpha: 0.78,
  /** Padding and corner radius as shares of the font size. */
  pad: 0.42,
  radius: 0.45,
  maxWidth: 0.86
} as const

export interface TranslationBlock {
  lines: string[]
  /** Font size in pixels. */
  px: number
  lineH: number
  pad: number
  radius: number
  /** The text block (padding excluded), kept inside the frame. */
  left: number
  top: number
  w: number
  h: number
}

/**
 * Lines and place of one translated line. Its first row is centred on `y` and further rows go below it, so a long
 * line never climbs into the caption above. `measure` gives a text's width in pixels at the returned size: the
 * preview measures with a canvas, the export with the font file, and both get the same breaks.
 */
export function translationBlock(textLine: string, measure: (t: string, px: number) => number, frame: Size, y: number): TranslationBlock {
  const s = TRANSLATION_STYLE
  const px = s.size * frame.h
  const broken = layoutCaptionLines(textLine.split(/\s+/).filter(Boolean), (t) => measure(t, px), frame.w * s.maxWidth)
  const lines = broken.map((l) => l.join(' '))
  const w = Math.max(0, ...lines.map((l) => measure(l, px)))
  const lineH = px * s.cell
  const h = lines.length * lineH
  const pad = px * s.pad
  return { lines, px, lineH, pad, radius: px * s.radius, left: (frame.w - w) / 2, top: clamp(y * frame.h - lineH / 2, pad, Math.max(pad, frame.h - h - pad)), w, h }
}

// ---------- transcript for the AI ----------

export interface TranscriptLine {
  /** Seconds in the source. */
  start: number
  end: number
  text: string
}

const LINE_WORDS = 16
const LINE_CHARS = 100

/**
 * The transcript as numbered lines for the model: one sentence or breath each, so a line break is always a natural
 * place to cut. The model answers with line numbers, which cannot fall inside a word the way free seconds can.
 */
export function transcriptLines(words: WordTiming[]): TranscriptLine[] {
  const lines: TranscriptLine[] = []
  let cur: WordTiming[] = []
  let chars = 0
  const flush = (): void => {
    if (!cur.length) return
    lines.push({ start: cur[0].start, end: Math.max(cur[0].start, cur[cur.length - 1].end), text: cur.map((w) => w.text).join(' ') })
    cur = []
    chars = 0
  }
  words.forEach((w, i) => {
    cur.push(w)
    chars += w.text.length + 1
    const next = words[i + 1]
    if (/[.!?…]["')\]]?$/.test(w.text) || !next || next.start - w.end > CLIPPER_SPEECH_PAUSE || cur.length >= LINE_WORDS || chars >= LINE_CHARS) flush()
  })
  return lines
}

/**
 * The cut for lines `first`..`last` (0-based, inclusive): widened or narrowed by whole lines until it fits the length
 * range, then padded a little so the first and last word are not clipped. Null when the lines make no usable clip.
 */
export function cutFromLines(lines: TranscriptLine[], first: number, last: number, durationSec: number, minSec = CLIPPER_MIN_SEC, maxSec = CLIPPER_MAX_SEC): { startMs: number; endMs: number } | null {
  if (!lines.length) return null
  let a = clamp(Math.round(Math.min(first, last)), 0, lines.length - 1)
  let b = clamp(Math.round(Math.max(first, last)), 0, lines.length - 1)
  const length = (): number => lines[b].end - lines[a].start
  while (length() > maxSec && b > a) b--
  while (length() < minSec && b < lines.length - 1 && lines[b + 1].end - lines[a].start <= maxSec) b++
  while (length() < minSec && a > 0 && lines[b].end - lines[a - 1].start <= maxSec) a--
  // The pad never reaches into the neighbouring line's words.
  const start = Math.max(0, lines[a].start - 0.25, a > 0 ? lines[a - 1].end : 0)
  const end = Math.min(durationSec > 0 ? durationSec : Infinity, lines[b].end + 0.35, b < lines.length - 1 ? Math.max(lines[b].end, lines[b + 1].start) : Infinity)
  if (end - start < CLIPPER_HARD_MIN_SEC) return null
  return { startMs: Math.round(start * 1000), endMs: Math.round(Math.min(end, start + CLIPPER_HARD_MAX_SEC) * 1000) }
}

/**
 * Word times from YouTube's json3 captions. Automatic captions carry one word per segment with its own offset;
 * captions typed by a person carry whole sentences, whose words share the caption's time by length.
 */
export function wordsFromJson3(json: unknown): WordTiming[] {
  const events = (json as { events?: unknown })?.events
  if (!Array.isArray(events)) return []
  const out: WordTiming[] = []
  for (const ev of events as { tStartMs?: unknown; dDurationMs?: unknown; segs?: unknown }[]) {
    if (!ev || !Array.isArray(ev.segs) || typeof ev.tStartMs !== 'number') continue
    const evStart = ev.tStartMs / 1000
    const evEnd = evStart + (typeof ev.dDurationMs === 'number' ? ev.dDurationMs : 0) / 1000
    const segs = (ev.segs as { utf8?: unknown; tOffsetMs?: unknown }[]).filter((s) => s && typeof s.utf8 === 'string')
    segs.forEach((seg, i) => {
      const tokens = (seg.utf8 as string).split(/\s+/).filter(Boolean)
      if (!tokens.length) return
      const start = evStart + (typeof seg.tOffsetMs === 'number' ? seg.tOffsetMs : 0) / 1000
      const nextSeg = segs.slice(i + 1).find((s) => (s.utf8 as string).trim())
      const end = Math.max(start, nextSeg && typeof nextSeg.tOffsetMs === 'number' ? evStart + nextSeg.tOffsetMs / 1000 : evEnd)
      if (tokens.length === 1) return void out.push({ text: tokens[0], start, end })
      const weights = tokens.map((t) => Math.max(2, t.length))
      const total = weights.reduce((x, y) => x + y, 0)
      let t = start
      tokens.forEach((tok, k) => {
        const d = ((end - start) * weights[k]) / total
        out.push({ text: tok, start: t, end: t + d })
        t += d
      })
    })
  }
  out.sort((x, y) => x.start - y.start)
  // Automatic captions stay on screen long after a word is said; a word ends when the next begins, or after a moment.
  out.forEach((w, i) => {
    const next = out[i + 1]
    w.end = Math.max(w.start, Math.min(w.end, next ? next.start : w.end, w.start + 1.2))
  })
  return out
}

// ---------- render identity ----------

function hash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

/**
 * Everything that decides a moment's pixels and sound, as one short key. The render stores it on the file, so the
 * workspace can tell a clip that is up to date from one whose cut, screens or texts changed since.
 */
export function momentRenderKey(
  editor: { captionStyle?: unknown; captionFont?: unknown; captionColor?: unknown; captionHighlight?: unknown; captionBg?: unknown; captionScale?: unknown; captionSize?: unknown; captionWords?: unknown; captionPlace?: unknown; captionPosition?: unknown; musicAssetId?: unknown; musicVolumeDb?: unknown },
  settings: ClipperSettings,
  moment: ClipperMoment,
  sourceId: string
): string {
  return hash(JSON.stringify([
    sourceId, moment.startMs, moment.endMs, momentLayout(settings, moment),
    // Only present when a screen follows a face, so clips rendered before this existed keep their key.
    ...(followPanel(momentLayout(settings, moment)) !== null ? [activeTrack(settings, moment, sourceId)] : []),
    settings.hook.show ? [settings.hook, moment.hook] : null,
    settings.subtitles.show ? [settings.subtitles, activeTranslation(settings, moment), editor.captionStyle, editor.captionFont, editor.captionColor, editor.captionHighlight, editor.captionBg, editor.captionScale, editor.captionSize, editor.captionWords, editor.captionPlace, editor.captionPosition] : null,
    settings.banner ?? null, settings.watermark ?? null,
    // Zooms, sound effects and music appear only on clips that have them, so older clips keep their key.
    ...(moment.zooms?.length ? [moment.zooms, settings.zoom] : []),
    ...(moment.sounds?.length ? [moment.sounds, settings.sfxDb] : []),
    ...(flashCuts(settings, activeTrack(settings, moment, sourceId)).length ? ['cut-flash'] : []),
    ...(editor.musicAssetId ? [editor.musicAssetId, editor.musicVolumeDb ?? null, moment.musicStart ?? 0] : []),
    ...(moment.voiceFocus?.enabled ? [['voice-focus', VOICE_FOCUS_VERSION, moment.voiceFocus.strength]] : [])
  ]))
}

// ---------- sound: effects, music and levels ----------

/** A sound effect's level in the mix, in dB: its own, moved by the project's effects volume. */
export function soundDb(kind: ClipperSoundKind, sfxDb: number): number {
  return (CLIPPER_SOUNDS.find((s) => s.id === kind)?.db ?? -12) + sfxDb
}

/** Music that enters after the hook fades in over this long, and every clip's music fades out over the last moments. */
const MUSIC_FADE_IN = 1
const MUSIC_FADE_OUT = 1.2
/** A "silence" cue: the music is gone this long before its word, stays away, then returns. */
const HUSH_BEFORE = 0.35
const HUSH_HOLD = 1.1
const HUSH_AFTER = 0.6

/** The stretch of the clip a "silence" cue at `at` keeps the music away for, fades included (what a timeline draws). */
export const hushSpan = (at: number): { start: number; end: number } => ({ start: at - HUSH_BEFORE * 2, end: at + HUSH_HOLD + HUSH_AFTER })

const hushes = (m: Pick<ClipperMoment, 'sounds'>): number[] => (m.sounds ?? []).filter((c) => c.kind === 'silence').map((c) => c.at)

/**
 * How loud the background music is at clip second `t`, from 0 to 1 of its set volume: nothing before it enters, a
 * fade in when it enters after the hook, a fade out at the end, and a dip to silence around every "silence" cue.
 */
export function musicGainAt(m: Pick<ClipperMoment, 'sounds' | 'musicStart'>, lengthSec: number, t: number): number {
  const start = m.musicStart ?? 0
  let gain = (start > 0 ? clamp((t - start) / MUSIC_FADE_IN, 0, 1) : 1) * clamp((lengthSec - t) / MUSIC_FADE_OUT, 0, 1)
  for (const at of hushes(m)) gain *= 1 - clamp(Math.min((t - (at - HUSH_BEFORE * 2)) / HUSH_BEFORE, (at + HUSH_HOLD + HUSH_AFTER - t) / HUSH_AFTER), 0, 1)
  return gain
}

/** musicGainAt as an FFmpeg expression of `t`, term for term, for the render's volume filter. */
export function musicGainExpr(m: Pick<ClipperMoment, 'sounds' | 'musicStart'>, lengthSec: number): string {
  const start = m.musicStart ?? 0
  return [
    ...(start > 0 ? [`clip((t-${start})/${MUSIC_FADE_IN},0,1)`] : []),
    `clip((${ms(lengthSec)}-t)/${MUSIC_FADE_OUT},0,1)`,
    ...hushes(m).map((at) => `(1-clip(min((t-${ms(at - HUSH_BEFORE * 2)})/${HUSH_BEFORE},(${ms(at + HUSH_HOLD + HUSH_AFTER)}-t)/${HUSH_AFTER}),0,1))`)
  ].join('*')
}

/** The loudness (LUFS) the render levels a clip's speech to. */
export const CLIPPER_LOUDNESS = -14

/**
 * Preview levels that keep the render's balance. The render lifts (or lowers) the speech to CLIPPER_LOUDNESS; the
 * preview plays the source as it is, so it moves music and effects the other way by the same amount, or turns the
 * source down when the render would. `loudness` is the cut's measured LUFS, null while it is not known.
 */
export function previewLevels(loudness: number | null): { speech: number; others: number } {
  const gain = loudness === null ? 0 : clamp(CLIPPER_LOUDNESS - loudness, -12, 20)
  return gain >= 0 ? { speech: 1, others: 10 ** (-gain / 20) } : { speech: 10 ** (gain / 20), others: 1 }
}

/** A title as a file or folder name Windows accepts. */
export function safeFileName(title: string, fallback: string): string {
  return title.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70).replace(/[. ]+$/, '') || fallback
}

/** A clip's file name: its number first, so the folder sorts like the list. */
export function clipFileName(index: number, title: string): string {
  return `${String(index + 1).padStart(2, '0')} ${safeFileName(title, 'klip')}`
}

// ---------- what crosses the IPC boundary ----------

/** A Clipper project's title until its source video names it. */
export const CLIPPER_UNTITLED = 'Clipper tanpa judul'

export interface ClipperTranscript {
  language: string
  /** Where the word times came from: local Whisper, or the video site's own captions. */
  source: 'whisper' | 'youtube'
  words: WordTiming[]
}

export interface ClipperUrlOptions {
  height: 720 | 1080
  /** Use the site's captions for word times when it has them (seconds instead of minutes of Whisper). */
  siteCaptions: boolean
}

/** The pictures the renderer drew for a clip, as PNG data URLs the size of the frame; null when a layer is empty. */
export interface ClipperLayers {
  /** Banner and watermark: on screen for the whole clip. */
  always: string | null
  /** The hook text: on screen for the hook's time. */
  hook: string | null
}

export interface ClipperUploadRequest {
  platforms: string[]
  /** YouTube and Facebook title. */
  title: string
  /** The caption on TikTok and Instagram, the description elsewhere. */
  description: string
}

/** yt-dlp, the downloader behind "paste a link": fetched once from its GitHub releases, refreshed on request. */
export interface YtdlpStatus {
  state: 'missing' | 'downloading' | 'ready'
  /** The release date yt-dlp names its versions by, e.g. "2026.10.22". */
  version: string | null
  error: string | null
}

export interface UploadPostProfile {
  /** The value sent as `user` with an upload. */
  username: string
  /** Ids of UPLOAD_PLATFORMS this profile has an account connected for, with the account's name. */
  accounts: { id: string; name: string }[]
}
