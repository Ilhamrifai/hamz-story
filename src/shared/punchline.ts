// "Suara punchline": in storytelling over gameplay a short line now and then drops into a deep, slow, dramatic voice for
// comedy ("…malah jadi buronan cewek di sekolah"). The script marks those lines with <berat>…</berat>; the narration
// voices them with a second, deeper Gemini voice in the same take and bakes a slowing-tape, bass and echo effect into
// just those words, so the preview and the export play one file and stay identical.
import type { WordTiming } from './types'

export const PUNCH_OPEN = '<berat>'
export const PUNCH_CLOSE = '</berat>'
/** The deep voice used when the project has not picked one: Gemini's gravelly male voice. */
export const PUNCH_DEFAULT_VOICE = 'Algenib'
/**
 * A record slowing down while it plays: the line starts a little under the voice and sinks further towards its end, as
 * in the reference shorts (first word about 128 Hz, last about 50 Hz). Slowing lowers pitch and tempo together; these
 * are the semitones at the line's start and end.
 */
export const PUNCH_START_ST = -2
export const PUNCH_END_ST = -10
/** A light echo whose taps grow apart like a room, in ms, with how loud each comes back. */
const ECHO_MS = [40, 80, 130, 200, 290]
const ECHO_DECAY = [0.35, 0.27, 0.2, 0.13, 0.07]
/**
 * How long the echo rings on after the line, which is also the dramatic beat before the narrator goes on. aecho plays
 * its taps out after the input ends, so the ring is exactly its longest tap; captions after the line move by this much.
 */
export const PUNCH_RING_SEC = ECHO_MS[ECHO_MS.length - 1] / 1000
/** Applied to the slowed line: thicker bass, a little less bite, the echo, and a limiter so stacked echoes never clip. */
export const PUNCH_FILTER = 'equalizer=f=95:t=q:w=1:g=6,equalizer=f=250:t=q:w=1:g=2,equalizer=f=3000:t=q:w=1:g=-2,'
  + `aecho=0.85:0.85:${ECHO_MS.join('|')}:${ECHO_DECAY.join('|')},`
  + 'alimiter=limit=0.89:attack=4:release=80:level=disabled:latency=1'
/** Sample rate the line is slowed at, so the speed curve means the same for every voice. */
export const PUNCH_SAMPLE_RATE = 48000
/** Margin kept around the punchline's words so their first and last sounds are not cut. */
const LEAD_SEC = 0.04
const TAIL_SEC = 0.1

/** The narration as a voice reads it when there is no second voice: the punchline marks are not words to speak. */
export const stripPunchTags = (text: string): string => text.replace(/<\/?berat>/gi, ' ').replace(/[ \t]{2,}/g, ' ')

const TOKEN = /<[^<>]{1,40}>|\[[^[\]]{1,40}\]|[^\s<>[\]]+/g
const isTag = (t: string): boolean => /^[<[]/.test(t)

/** Whether each spoken word of a narration sits inside <berat>…</berat> (tags themselves are not words). */
export function punchlineFlags(narration: string): boolean[] {
  const flags: boolean[] = []
  let on = false
  for (const t of narration.match(TOKEN) ?? []) {
    const lower = t.toLowerCase()
    if (lower === PUNCH_OPEN) on = true
    else if (lower === PUNCH_CLOSE) on = false
    else if (!isTag(t)) flags.push(on)
  }
  return flags
}

export const hasPunchline = (narration: string): boolean => punchlineFlags(narration).some(Boolean)

/**
 * The narration with spoken words [from, from + count) inside or outside the deep voice. Other tags and the words stay
 * as written; runs of marked words are rewritten as one <berat>…</berat> each, so toggling never stacks tags.
 */
export function setPunchline(narration: string, from: number, count: number, on: boolean): string {
  const flags = punchlineFlags(narration)
  for (let i = from; i < Math.min(flags.length, from + count); i++) flags[i] = on
  const out: string[] = []
  let word = 0
  let open = false
  // Line breaks between paragraphs are kept; only the tokens inside a line are re-joined.
  const lines = narration.split('\n')
  lines.forEach((line) => {
    const parts: string[] = []
    // The close goes right after the last marked word, so a pause tag after it stays with the narrator.
    let lastWord = -1
    for (const t of line.match(TOKEN) ?? []) {
      const lower = t.toLowerCase()
      if (lower === PUNCH_OPEN || lower === PUNCH_CLOSE) continue
      if (isTag(t)) { parts.push(t); continue }
      const want = flags[word++]
      if (want && !open) { parts.push(PUNCH_OPEN); open = true }
      if (!want && open) { parts[lastWord] += PUNCH_CLOSE; open = false }
      lastWord = parts.push(t) - 1
    }
    // A punchline never runs over a line break: it is closed at the end of its line and reopened if it goes on.
    if (open && lastWord >= 0) { parts[lastWord] += PUNCH_CLOSE; open = false }
    out.push(parts.join(' ').replace(new RegExp(`${PUNCH_OPEN} `, 'g'), PUNCH_OPEN))
  })
  return out.join('\n')
}

export interface ScriptSentence {
  clipId: string
  /** Index of the sentence's first spoken word in the clip's narration. */
  word: number
  count: number
  text: string
  punchline: boolean
}

/** The script as sentences before any voice exists, so punchlines can be marked before recording. */
export function scriptSentences(clips: { id: string; narration: string }[]): ScriptSentence[] {
  const out: ScriptSentence[] = []
  for (const c of clips) {
    const words = (c.narration.match(TOKEN) ?? []).filter((t) => !isTag(t))
    const flags = punchlineFlags(c.narration)
    let from = 0
    words.forEach((w, i) => {
      if (!/[.!?…]["”')]*$/.test(w) && i !== words.length - 1) return
      const n = i + 1 - from
      out.push({ clipId: c.id, word: from, count: n, text: words.slice(from, i + 1).join(' '), punchline: flags.slice(from, i + 1).every(Boolean) })
      from = i + 1
    })
  }
  return out
}

/** Spans of a recorded scene that are punchline, in seconds of that scene, from its words and the script's flags. */
export function punchlineSpans(words: WordTiming[], flags: boolean[], durationSec: number): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = []
  for (let i = 0; i < words.length; i++) {
    if (!flags[i]) continue
    let j = i
    while (j + 1 < words.length && flags[j + 1]) j++
    // The margins never reach into the neighbouring words, so the narrator's own voice is left untouched.
    const prevEnd = i > 0 ? words[i - 1].end : 0
    const nextStart = j + 1 < words.length ? words[j + 1].start : durationSec
    const start = Math.max(prevEnd, words[i].start - LEAD_SEC, 0)
    const end = Math.min(nextStart, words[j].end + TAIL_SEC, durationSec)
    if (end - start > 0.05) spans.push({ start, end })
    i = j
  }
  return spans
}

/** Playback speed at fraction `u` (0 start, 1 end) of a line: gentle at first, sinking faster towards the end. */
export function punchRate(u: number): number {
  const k = Math.min(1, Math.max(0, u))
  return Math.pow(2, (PUNCH_START_ST + (PUNCH_END_ST - PUNCH_START_ST) * Math.pow(k, 1.5)) / 12)
}

/** Seconds the first `x` seconds of a line `len` seconds long take once slowed (the ring not included). */
export function punchPlayedSec(len: number, x: number): number {
  if (len <= 0 || x <= 0) return 0
  const steps = 256
  const h = Math.min(x, len) / steps
  let t = 0
  for (let i = 0; i < steps; i++) t += h / punchRate(((i + 0.5) * h) / len)
  return t
}

/**
 * The line slowed like a record winding down (see punchRate), one mono sample array at PUNCH_SAMPLE_RATE in and out.
 * Done sample by sample rather than with ffmpeg pieces, so the pitch glides with no seam.
 */
export function tapeSlow(input: Float32Array): Float32Array {
  const n = input.length
  const out = new Float32Array(Math.ceil(n / punchRate(1)) + 4)
  const at = (k: number): number => input[Math.max(0, Math.min(n - 1, k))]
  let p = 0
  let i = 0
  while (p < n - 1 && i < out.length) {
    const k = Math.floor(p)
    const f = p - k
    // 4-point Hermite: smoother than a straight line between samples, so the slowed voice stays clean.
    const y0 = at(k - 1), y1 = at(k), y2 = at(k + 1), y3 = at(k + 2)
    const c1 = 0.5 * (y2 - y0)
    const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3
    const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2)
    out[i++] = ((c3 * f + c2) * f + c1) * f + y1
    p += punchRate(p / n)
  }
  return out.subarray(0, i)
}

/** Where a time of the original scene lands once every span is slowed and followed by its ring. */
export function stretchTime(t: number, spans: { start: number; end: number }[]): number {
  let shift = 0
  for (const s of spans) {
    if (t <= s.start) break
    const len = s.end - s.start
    shift += t >= s.end ? punchPlayedSec(len, len) + PUNCH_RING_SEC - len : punchPlayedSec(len, t - s.start) - (t - s.start)
  }
  return t + shift
}

/** The scene's words after the punchline spans were slowed, so captions still follow every word. */
export function stretchWords(words: WordTiming[], spans: { start: number; end: number }[]): WordTiming[] {
  return words.map((w) => ({ ...w, start: stretchTime(w.start, spans), end: stretchTime(w.end, spans) }))
}

export interface DuoTurn {
  punch: boolean
  text: string
}

/**
 * The take's text as turns for Gemini's two-speaker voice: each turn becomes one part whose speech metadata names its
 * speaker and style, so no speaker label is ever in the text to be read out. Tags other than <berat> stay in place.
 */
export function duoTurns(text: string): DuoTurn[] {
  const turns: DuoTurn[] = []
  let punch = false
  let buf = ''
  const flush = (): void => {
    // A turn is one line: the scene joints (a line break and a long pause) stay inside it as the pause tag.
    const s = buf.replace(/\s+/g, ' ').trim()
    if (s) turns.push({ punch, text: s })
    buf = ''
  }
  for (const piece of text.split(/(<\/?berat>)/i)) {
    const lower = piece.toLowerCase()
    if (lower === PUNCH_OPEN) { flush(); punch = true; continue }
    if (lower === PUNCH_CLOSE) { flush(); punch = false; continue }
    buf += piece
  }
  flush()
  return turns
}

/** How the second voice delivers a punchline: the deep, slow line of a movie trailer, played for comedy. */
export const PUNCH_STYLE = 'deep, slow, heavy dramatic movie-trailer voice, weighty and deadpan, a short beat before the line, every word landing hard for comic effect'
