// "Roblox Story": one long gameplay recording plays behind the whole video while a narrator tells a story over it.
// The recording is a project track like the music, not a clip picture, so it runs on across clip joints. The preview
// (Player, engine) and the export (exporter.ts) both read where in the recording a moment falls from here.
import { CAPTION_SENTENCE } from './captions'
import type { CameraFocus } from './types'

export interface GameplayBackground {
  assetId: string
  /** Where in the recording the video starts, in ms; the rest follows in order and loops at its end. */
  inMs: number
  /** The recording's own sound under the narration (it dips while the narrator speaks, like the music). */
  volumeDb: number
  /** Which part of a recording wider than the frame shows: 0 left edge, 0.5 middle, 1 right edge. */
  focusX: number
}

/** A picture idea for one spoken sentence ("Saran gambar dari AI"); nothing is generated until the user asks. */
export interface SentenceIdea {
  id: string
  /** The sentence it belongs to: its clip and the index of its first caption word (as ImageOverlay.cue). */
  clipId: string
  word: number
  /** What the picture shows, in Indonesian, for the user. */
  idea: string
  /** Words to search an image site with (free route: search, copy, paste). */
  search: string
  /** English prompt for an AI picture. */
  prompt: string
  /** The image job making it; cleared once the picture is pinned or the job fails. */
  jobId?: string
}

export interface GameplaySettings {
  background?: GameplayBackground
  ideas?: SentenceIdea[]
}

export const MAX_SENTENCE_IDEAS = 15

/**
 * Storytelling over gameplay, as in the reference shorts: a fast first-person narrator and, every 5 to 8 seconds, a short
 * comic or dramatic phrase of 2 to 4 words read by a second, deep voice. The marks are shared/punchline.ts <berat>…</berat>.
 */
export const GAMEPLAY_SCRIPT_RULES = [
  'This is storytelling over gameplay footage: a fast, playful narrator tells a short story with short punchy sentences, a hook in the first line and a twist near the end.',
  'About once every 5 to 8 seconds of narration, wrap the 2 to 4 words that hit hardest (a punchline, a reveal, a deadpan reaction, a dramatic understatement) in <berat>…</berat>, as in "I only wanted to help, and somehow became <berat>the most wanted kid</berat>." (the pattern only; write in the language of the script). A second, deep movie-trailer voice reads only those words, so they must land as a joke or a dramatic beat; they are usually the words that close a sentence. Never mark a whole long sentence, never mark the first sentence of the video, never mark two sentences in a row, and keep each mark inside one scene.'
].join('\n')

export const GAMEPLAY_DEFAULT_VOLUME_DB = -24
export const GAMEPLAY_DEFAULT_SEC = 60
export const GAMEPLAY_DURATIONS = [{ sec: 30, label: '30 detik' }, { sec: 60, label: '1 menit' }, { sec: 90, label: '1,5 menit' }, { sec: 180, label: '3 menit' }]
/** A recording format the preview can play directly; anything else is converted to MP4 when it is picked. */
export const GAMEPLAY_EXTENSIONS = ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'wmv', 'flv']

/**
 * The narrator of storytelling over gameplay: lively, 1.2× and pitched up a little, with punchlines in a second deep voice
 * (shared/punchline.ts). Applied when a Roblox Story project is created; every setting can still be changed.
 */
export const GAMEPLAY_VOICE = { voiceStyle: 'lively', voicePace: 1.2, voiceFx: 'tinggi' } as const

/** Captions sit at the top in big cartoon letters, as in storytelling over gameplay; the middle stays for pictures. */
export const GAMEPLAY_CAPTIONS = { captionPosition: 'atas', captionStyle: 'tebal', captionFont: 'luckiest', captionWords: CAPTION_SENTENCE } as const

/** The second of the recording shown at timeline second `t`: from the in-point onward, looping at the end. */
export function gameplaySourceSec(bg: Pick<GameplayBackground, 'inMs'>, durationMs: number | null | undefined, t: number): number {
  const raw = bg.inMs / 1000 + Math.max(0, t)
  const dur = (durationMs ?? 0) / 1000
  return dur > 0.5 ? raw % dur : raw
}

export const gameplayFocus = (bg: Pick<GameplayBackground, 'focusX'>): CameraFocus => ({ x: Math.max(0, Math.min(1, bg.focusX)), y: 0.5 })

/** The background a project plays, or null when it is not a gameplay project or no recording was picked yet. */
export function gameplayBackground(editor: { gameplay?: GameplaySettings }): GameplayBackground | null {
  const bg = editor.gameplay?.background
  return bg && typeof bg.assetId === 'string' && bg.assetId ? bg : null
}
