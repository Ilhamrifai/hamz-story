// "Suara punchline": in storytelling over gameplay a few words now and then drop into a deep, slow, dramatic voice for
// comedy ("…malah jadi <berat>buronan cewek di sekolah</berat>"). The script marks those words with <berat>…</berat>; the narration
// voices them with a second, deeper Gemini voice in the same take and bakes a slowing-tape, bass and echo effect into
// just those words, so the preview and the export play one file and stay identical.
import type { WordTiming } from './types'

export const PUNCH_OPEN = '<berat>'
export const PUNCH_CLOSE = '</berat>'
/** The deep voice used when the project has not picked one: Gemini's gravelly male voice. */
export const PUNCH_DEFAULT_VOICE = 'Algenib'
/**
 * How a line sinks, measured on the reference shorts: its words are said one by one, the first at the voice's own
 * pitch, each later one lower (0, about -5, about -7 semitones), with a short pause between them that is longest
 * before the last word, and a bass drop under the line from its second word on. Slowing lowers pitch and tempo
 * together, so the lower words are also slower.
 */
export const PUNCH_LAST_ST = -8
/** Below 1 the drop comes early: the second of three words is already well down. */
const STEP_CURVE = 0.6
/** The last word sinks this much further from its start to its end. */
const LAST_FALL_ST = 2
/**
 * Pauses put between the words of a line, whatever the voice left there: before the last word, and before the others.
 * Each word also keeps its own PAD_SEC of silence on both sides, so what is heard is about 0.3 s and 0.15 s, as in the
 * reference.
 */
const LAST_PAUSE_SEC = 0.16
const MID_PAUSE_SEC = 0.03
/** A pause this long in the deep voice's delivery separates two of its words. */
const WORD_GAP_SEC = 0.14
/**
 * A voice asked to say words one by one drags each of them (about 0.9 s a word in real takes; the reference's words
 * take 0.3 to 0.5 s). Each word is brought back to a brisk length for its letters, at the same pitch, before it is
 * slowed: never stretched, and never sped up beyond what still sounds like speech.
 */
const WORD_BASE_SEC = 0.1
const WORD_LETTER_SEC = 0.05
const MAX_TEMPO = 1.8
/** Silence left after a line that closes its scene; the ring before it is already the pause. */
const CLOSING_TAIL_SEC = 0.25
/**
 * A line the voice did not say word by word (one voice, or no pauses) cannot be stepped: it glides down as a whole,
 * a record slowing while it plays, from these semitones to these.
 */
export const PUNCH_START_ST = -2
export const PUNCH_END_ST = -10
/** A light echo whose taps grow apart like a room, in ms, with how loud each comes back. */
const ECHO_MS = [40, 80, 130, 200, 290]
const ECHO_DECAY = [0.35, 0.27, 0.2, 0.13, 0.07]
/**
 * How long a line rings on after its last word, which is also the dramatic beat before the narrator goes on: the bass
 * drop fades out over it and the echo's last tap falls inside it. Captions after the line move by this much.
 */
export const PUNCH_RING_SEC = 0.5
/** Applied to the line's voice: thicker bass, a little less bite, and the echo. */
export const PUNCH_VOICE_FILTER = 'equalizer=f=95:t=q:w=1:g=6,equalizer=f=250:t=q:w=1:g=2,equalizer=f=3000:t=q:w=1:g=-2,'
  + `aecho=0.85:0.85:${ECHO_MS.join('|')}:${ECHO_DECAY.join('|')}`
/** Applied to the voice and the bass drop together, so their sum never clips. */
export const PUNCH_MIX_FILTER = 'alimiter=limit=0.89:attack=4:release=80:level=disabled:latency=1'
/** Sample rate the line is slowed at, so the speed curve means the same for every voice. */
export const PUNCH_SAMPLE_RATE = 48000
/** Silence kept on each side of every sound of a line, so soft first and last consonants are not cut. */
const PAD_SEC = 0.06
/** The pause left between the narrator's last sound and a line (plus the line's own pad): a beat, not a wait. */
const BEAT_SEC = 0.1
/** How long before the narrator's next sound the scene resumes after a line; the echo's ring is the pause there. */
const RESUME_SEC = 0.05
/** Sound shorter than this at a line's edge, with a pause at least this long behind it, belongs to the narrator. */
const SLIVER_SEC = 0.12
const SLIVER_GAP_SEC = 0.08
/** The deep voice and the narrator count as different voices when their pitch is at least this far apart. */
const VOICES_APART_ST = 3
/** How far outside the timed bounds a stretch in the deep voice is still taken as the line's. */
const REACH_SEC = 0.5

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
  /** The sentence's spoken words, and whether the deep voice reads each. */
  words: string[]
  marks: boolean[]
  /** Every word of the sentence is marked. */
  punchline: boolean
}

/** Words an AI suggests for the deep voice, with the sentence they sit in (all as word indexes of the clip's narration). */
export interface PunchlinePick {
  clipId: string
  word: number
  count: number
  sentenceWord: number
  sentenceCount: number
}

/** The deep voice lands best on a few words, not a whole speech: AI marks and the quick picks stay in this range. */
export const PUNCH_MIN_WORDS = 2
export const PUNCH_MAX_WORDS = 4

const plain = (w: string): string => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/**
 * Where a phrase quoted from a sentence sits in that sentence's words, kept to 2–4 words: a longer quote keeps its
 * last words (the end of a line hits hardest), a one-word quote takes the word before it too. Its last occurrence
 * wins. Null when the sentence does not contain the phrase.
 */
export function phraseSpan(words: string[], phrase: string): { from: number; count: number } | null {
  const want = phrase.split(/\s+/).map(plain).filter(Boolean)
  // Tokens that are only punctuation ("—") are skipped on both sides, so a quote without them still matches.
  const have = words.map((w, i) => ({ w: plain(w), i })).filter((x) => x.w)
  if (!want.length) return null
  for (let at = have.length - want.length; at >= 0; at--) {
    if (!want.every((w, k) => have[at + k].w === w)) continue
    const last = have[at + want.length - 1].i
    let from = Math.max(have[at].i, last - PUNCH_MAX_WORDS + 1)
    if (last - from + 1 < PUNCH_MIN_WORDS) from = Math.max(0, last - PUNCH_MIN_WORDS + 1)
    return { from, count: Math.min(words.length - from, Math.max(last - from + 1, PUNCH_MIN_WORDS)) }
  }
  return null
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
      const marks = flags.slice(from, i + 1)
      out.push({ clipId: c.id, word: from, count: n, text: words.slice(from, i + 1).join(' '), words: words.slice(from, i + 1), marks, punchline: marks.every(Boolean) })
      from = i + 1
    })
  }
  return out
}

export interface Span {
  from: number
  to: number
}

const spanSec = (spans: Span[]): number => spans.reduce((n, p) => n + p.to - p.from, 0)

/**
 * The stretches of a scene that hold sound, in seconds: 10 ms frames no more than 30 dB under the loudest one (and never
 * under -50 dBFS). A voice's breaths and room tone fall below that, its consonants do not.
 */
export function audibleParts(samples: Float32Array, sampleRate: number): Span[] {
  const frame = Math.max(1, Math.round(sampleRate * 0.01))
  const n = Math.floor(samples.length / frame)
  const rms = new Float32Array(n)
  let peak = 0
  for (let i = 0; i < n; i++) {
    let e = 0
    for (let k = i * frame; k < (i + 1) * frame; k++) e += samples[k] * samples[k]
    rms[i] = Math.sqrt(e / frame)
    if (rms[i] > peak) peak = rms[i]
  }
  const floor = Math.max(peak * 0.0316, 0.00316)
  const sec = frame / sampleRate
  const parts: Span[] = []
  let start = -1
  for (let i = 0; i <= n; i++) {
    const loud = i < n && rms[i] > floor
    if (loud && start < 0) start = i
    // A single loud frame is a click, not speech.
    if (!loud && start >= 0) {
      if (i - start >= 2) parts.push({ from: start * sec, to: i * sec })
      start = -1
    }
  }
  return parts
}

const PITCH_RATE = 8000
const PITCH_FRAME_SEC = 0.01

/**
 * The voice's pitch in every 10 ms of a scene, in Hz (0 where nothing is voiced). Only good enough to tell a deep voice
 * from a higher one: autocorrelation on the signal thinned to 8 kHz, taking the shortest period that is nearly as strong
 * as the best one, so a high voice is not read an octave down.
 */
export function pitchTrack(samples: Float32Array, sampleRate: number): Float32Array {
  const step = Math.max(1, Math.round(sampleRate / PITCH_RATE))
  const rate = sampleRate / step
  const x = new Float32Array(Math.floor(samples.length / step))
  for (let i = 0; i < x.length; i++) {
    let sum = 0
    for (let k = 0; k < step; k++) sum += samples[i * step + k]
    x[i] = sum / step
  }
  const hop = Math.round(rate * PITCH_FRAME_SEC)
  const win = Math.round(rate * 0.04)
  const minLag = Math.floor(rate / 420)
  const maxLag = Math.ceil(rate / 60)
  const out = new Float32Array(Math.ceil(x.length / hop))
  const r = new Float32Array(maxLag + 1)
  for (let f = 0; f < out.length; f++) {
    const at = f * hop
    if (at + win > x.length) break
    let energy = 0
    for (let i = 0; i < win; i++) energy += x[at + i] * x[at + i]
    if (energy / win < 1e-5) continue
    let best = 0
    for (let lag = minLag; lag <= maxLag; lag++) {
      let c = 0, e1 = 0, e2 = 0
      for (let i = 0; i + lag < win; i++) {
        const p = x[at + i], q = x[at + i + lag]
        c += p * q
        e1 += p * p
        e2 += q * q
      }
      r[lag] = c / Math.sqrt(e1 * e2 + 1e-12)
      if (r[lag] > best) best = r[lag]
    }
    if (best < 0.6) continue
    for (let lag = minLag + 1; lag < maxLag; lag++) {
      if (r[lag] >= 0.9 * best && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1]) {
        out[f] = rate / lag
        break
      }
    }
  }
  return out
}

/** The middle pitch of the voiced frames between two times, or null when fewer than three are voiced. */
function medianPitch(pitch: Float32Array, from: number, to: number): number | null {
  const voiced: number[] = []
  for (let f = Math.max(0, Math.floor(from / PITCH_FRAME_SEC)); f < Math.min(pitch.length, Math.ceil(to / PITCH_FRAME_SEC)); f++) if (pitch[f] > 0) voiced.push(pitch[f])
  if (voiced.length < 3) return null
  voiced.sort((a, b) => a - b)
  return voiced[voiced.length >> 1]
}

const semitones = (a: number, b: number): number => Math.abs(12 * Math.log2(a / b))

/**
 * One punchline of a scene: the sound that is kept, and which of the scene's words it says. `units` are the words as
 * the voice said them, each a list of kept stretches: one unit per word when the voice paused between all of them,
 * fewer when it ran some together, and a single unit when it said the line in one go. `tempo` is how much faster each
 * unit is played before it is slowed (1 = as recorded).
 */
export interface PunchLine {
  units: Span[][]
  tempo: number[]
  first: number
  last: number
}

/**
 * How a scene is rebuilt: the narrator's stretches as they are, with each punchline between two of them
 * (narrator.length is lines.length + 1). Silence that is in neither is dropped.
 */
export interface PunchPlan {
  narrator: Span[]
  lines: PunchLine[]
}

/**
 * The sound of one line, given where the narrator's words on either side of it were timed (`a`, `b`). When the deep
 * voice and the narrator are clearly apart in pitch, the voice decides: a stretch of sound in the narrator's pitch at an
 * edge is the narrator's word (its timing ran short or long), and a stretch in the deep voice just outside is the line's.
 * Otherwise the timings decide, and only a sliver at an edge is given back to the narrator.
 */
function lineSound(parts: Span[], a: number, b: number, cursor: number, durationSec: number, pitch: Float32Array | undefined, narratorPitch: number | null): Span[] {
  const linePitch = pitch ? medianPitch(pitch, a + (b - a) / 4, b - (b - a) / 4) ?? medianPitch(pitch, a, b) : null
  if (pitch && narratorPitch && linePitch && semitones(linePitch, narratorPitch) >= VOICES_APART_ST) {
    const near = parts.filter((p) => p.to > Math.max(cursor, a - REACH_SEC) && p.from < Math.min(durationSec, b + REACH_SEC)).map((p) => ({ from: Math.max(p.from, cursor), to: p.to }))
    // true: the deep voice; false: the narrator; null: no clear pitch (a consonant, a breath).
    const deep = near.map((p) => {
      const f = medianPitch(pitch, p.from, p.to)
      return f == null ? null : semitones(f, linePitch) < semitones(f, narratorPitch)
    })
    let lo = near.findIndex((p) => p.to > a)
    let hi = near.length - 1
    while (hi >= 0 && near[hi].from >= b) hi--
    if (lo < 0 || hi < lo) return []
    while (lo <= hi && deep[lo] === false) lo++
    while (hi >= lo && deep[hi] === false) hi--
    if (hi < lo) return []
    while (lo > 0 && deep[lo - 1] === true) lo--
    while (hi < near.length - 1 && deep[hi + 1] === true) hi++
    return near.slice(lo, hi + 1).map((p, k, all) => ({
      // An edge stretch with no clear voice is only trusted as far as the word timings reach.
      from: k === 0 && deep[lo] !== true ? Math.max(p.from, a) : p.from,
      to: k === all.length - 1 && deep[hi] !== true ? Math.min(p.to, b) : p.to
    })).filter((p) => p.to - p.from > 0.005)
  }
  let inside = parts.map((p) => ({ from: Math.max(p.from, a), to: Math.min(p.to, b) })).filter((p) => p.to - p.from > 0.005)
  // A sliver of sound at an edge with a pause behind it is the end (or start) of the narrator's own word, whose
  // timing ran a little short: it stays with the narrator.
  if (inside.length > 1 && inside[0].from <= a + 0.011 && inside[0].to - inside[0].from < SLIVER_SEC && inside[1].from - inside[0].to >= SLIVER_GAP_SEC) inside = inside.slice(1)
  if (inside.length > 1) {
    const z = inside[inside.length - 1]
    if (z.to >= b - 0.011 && z.to - z.from < SLIVER_SEC && z.from - inside[inside.length - 2].to >= SLIVER_GAP_SEC) inside = inside.slice(0, -1)
  }
  return inside
}

/**
 * Where the punchlines of a recorded scene are. Word timings of the deep voice cannot be trusted (it speaks in another
 * voice and rhythm, so a line's last word often ends early), so a line is all the sound between the narrator's words on
 * either side of it, found in the audio itself (`parts`, from audibleParts) and, with `pitch` (pitchTrack), by whose
 * voice it is. Pauses are tightened as storytelling over gameplay does it: a short beat before the line, none inside
 * it, and the echo's ring as the beat after. Null when the scene has no audible punchline.
 */
export function punchPlan(words: WordTiming[], flags: boolean[], durationSec: number, parts: Span[], pitch?: Float32Array): PunchPlan | null {
  const narrator: Span[] = []
  const lines: PunchLine[] = []
  // The narrator's own pitch, from its words that do not touch a line (those next to one may be timed over the line).
  let narratorPitch: number | null = null
  if (pitch) {
    const own: number[] = []
    words.forEach((w, i) => {
      if (flags[i] || flags[i - 1] || flags[i + 1]) return
      for (let f = Math.max(0, Math.floor(w.start / PITCH_FRAME_SEC)); f < Math.min(pitch.length, Math.ceil(w.end / PITCH_FRAME_SEC)); f++) if (pitch[f] > 0) own.push(pitch[f])
    })
    own.sort((x, y) => x - y)
    if (own.length >= 10) narratorPitch = own[own.length >> 1]
  }
  let cursor = 0
  // Whether the last line found runs to the end of the scene's sound.
  let closing = false
  for (let i = 0; i < words.length; i++) {
    if (!flags[i]) continue
    const first = i
    while (i + 1 < words.length && flags[i + 1]) i++
    const a = Math.max(cursor, first > 0 ? words[first - 1].end : 0)
    const b = Math.max(a, i + 1 < words.length ? words[i + 1].start : durationSec)
    const inside = lineSound(parts, a, b, cursor, durationSec, pitch, narratorPitch)
    if (!inside.length) continue
    const lineStart = inside[0].from
    const lineEnd = inside[inside.length - 1].to
    // Where the narrator's sound stops before the line and starts again after it (null at the scene's own edges, whose
    // silence is left as recorded).
    const before = parts.filter((p) => p.from < lineStart - 0.005).map((p) => Math.min(p.to, lineStart))
    const after = parts.filter((p) => p.to > lineEnd + 0.005).map((p) => Math.max(p.from, lineEnd))
    const soundBefore = before.length ? Math.max(cursor, ...before) : null
    const soundAfter = after.length ? Math.min(...after) : null
    const keepFrom = Math.max(soundBefore ?? cursor, lineStart - PAD_SEC)
    const keepTo = Math.min(soundAfter ?? durationSec, lineEnd + PAD_SEC)
    // The words of the line are where the voice paused: its longest pauses, at most one fewer than the words. A stop
    // consonant's own gap is shorter than WORD_GAP_SEC and never splits a word.
    const breaks = inside.slice(1)
      .map((p, k) => ({ at: k + 1, len: p.from - inside[k].to }))
      .filter((g) => g.len >= WORD_GAP_SEC)
      .sort((x, y) => y.len - x.len)
      .slice(0, i - first)
      .map((g) => g.at)
      .sort((x, y) => x - y)
    const units: Span[][] = []
    let from = 0
    for (const to of [...breaks, inside.length]) {
      const kept: Span[] = []
      for (const p of inside.slice(from, to)) {
        const start = Math.max(keepFrom, p.from - PAD_SEC)
        const end = Math.min(keepTo, p.to + PAD_SEC)
        const last = kept[kept.length - 1]
        if (last && start <= last.to) last.to = Math.max(last.to, end)
        else kept.push({ from: start, to: end })
      }
      units.push(kept)
      from = to
    }
    // Words said one by one are brought back to a brisk length: each by its own letters when every word was found,
    // else all by the same amount. A line said in one go already has the voice's own pace.
    const brisk = (from: number, to: number): number => words.slice(from, to + 1).reduce((n, w) => n + WORD_BASE_SEC + WORD_LETTER_SEC * w.text.replace(/[^\p{L}\p{N}]+/gu, '').length, 0)
    const faster = (heard: number, wanted: number): number => Math.min(MAX_TEMPO, Math.max(1, heard / wanted))
    const whole = faster(units.reduce((n, u) => n + spanSec(u), 0), brisk(first, i) + units.length * 2 * PAD_SEC)
    const tempo = units.map((u, k) => (units.length === 1 ? 1 : units.length === i - first + 1 ? faster(spanSec(u), brisk(first + k, first + k) + 2 * PAD_SEC) : whole))
    narrator.push({ from: cursor, to: Math.max(cursor, soundBefore == null ? keepFrom : Math.min(keepFrom, soundBefore + BEAT_SEC)) })
    lines.push({ units, tempo, first, last: i })
    cursor = soundAfter == null ? keepTo : Math.max(keepTo, soundAfter - RESUME_SEC)
    closing = soundAfter == null
  }
  if (!lines.length) return null
  narrator.push({ from: cursor, to: Math.max(cursor, closing ? Math.min(durationSec, cursor + CLOSING_TAIL_SEC) : durationSec) })
  return { narrator, lines }
}

/** One word of a line in the rebuilt scene: where it starts after the line's start, how long it plays, and how it sinks. */
export interface PunchUnitOut {
  at: number
  len: number
  st0: number
  st1: number
  curve: number
}

/**
 * How a line plays: each word at its own, lower pitch with a pause before it (see PUNCH_LAST_ST), or the whole line
 * gliding down when the voice gave no words to step. `voice` is the length up to the last word's end; the ring follows.
 * `bassAt` is where the bass drop starts: with the second word, or a little into a line said in one go.
 */
export function lineLayout(line: PunchLine): { units: PunchUnitOut[]; voice: number; bassAt: number } {
  const count = line.units.length
  let at = 0
  const units = line.units.map((kept, k) => {
    let st0 = PUNCH_START_ST
    let st1 = PUNCH_END_ST
    let curve = 1.5
    if (count > 1) {
      const st = PUNCH_LAST_ST * Math.pow(k / (count - 1), STEP_CURVE)
      const fall = k === count - 1 ? LAST_FALL_ST / 2 : 0
      st0 = st + fall
      st1 = st - fall
      curve = 1
    }
    if (k > 0) at += k === count - 1 ? LAST_PAUSE_SEC : MID_PAUSE_SEC
    const unit = { at, len: slowedSec(spanSec(kept) / (line.tempo[k] || 1), st0, st1, curve), st0, st1, curve }
    at += unit.len
    return unit
  })
  return { units, voice: at, bassAt: count > 1 ? Math.max(0, units[1].at - BASS_LEAD_SEC) : at * 0.3 }
}

/** How long a rebuilt scene plays. */
export function planDuration(plan: PunchPlan): number {
  return spanSec(plan.narrator) + plan.lines.reduce((n, l) => n + lineLayout(l).voice + PUNCH_RING_SEC, 0)
}

/** Where each line (with its ring) sits in the rebuilt scene: the stretches a narrator effect must leave alone. */
export function planSpans(plan: PunchPlan): Span[] {
  let at = 0
  return plan.lines.map((line, k) => {
    at += plan.narrator[k].to - plan.narrator[k].from
    const from = at
    at += lineLayout(line).voice + PUNCH_RING_SEC
    return { from, to: at }
  })
}

/**
 * Where a time of the recorded scene lands in the rebuilt one. A time in dropped silence lands where the cut is, and a
 * time inside a line lands in its sound in proportion (only a narrator word mistimed over a line asks for that).
 */
export function planTime(plan: PunchPlan, t: number): number {
  let out = 0
  for (let k = 0; k < plan.narrator.length; k++) {
    const n = plan.narrator[k]
    if (t <= n.to) return out + Math.max(0, t - n.from)
    out += n.to - n.from
    const line = plan.lines[k]
    if (!line) break
    const voice = lineLayout(line).voice
    if (t < plan.narrator[k + 1].from) {
      const kept = line.units.flat()
      let at = 0
      for (const p of kept) {
        if (t < p.to) { at += Math.max(0, t - p.from); break }
        at += p.to - p.from
      }
      return out + (voice * at) / Math.max(spanSec(kept), 1e-6)
    }
    out += voice + PUNCH_RING_SEC
  }
  return out
}

/**
 * The scene's words in the rebuilt scene, so captions still follow every word. The narrator's words keep their own
 * timing. A line's words take the times of its units when the voice said them one by one; otherwise they share the
 * line's sound by their length, since their recorded timing is not reliable.
 */
export function planWords(words: WordTiming[], plan: PunchPlan): WordTiming[] {
  const out = words.map((w) => ({ ...w, start: planTime(plan, w.start), end: planTime(plan, w.end) }))
  let at = 0
  plan.lines.forEach((line, k) => {
    at += plan.narrator[k].to - plan.narrator[k].from
    const layout = lineLayout(line)
    const count = line.last - line.first + 1
    if (layout.units.length === count) {
      layout.units.forEach((u, j) => { out[line.first + j] = { ...words[line.first + j], start: at + u.at, end: at + u.at + u.len } })
    } else {
      const weights = words.slice(line.first, line.last + 1).map((w) => w.text.replace(/[^\p{L}\p{N}]+/gu, '').length + 1)
      const total = weights.reduce((a, b) => a + b, 0)
      let acc = 0
      for (let i = line.first; i <= line.last; i++) {
        const start = at + (layout.voice * acc) / total
        acc += weights[i - line.first]
        out[i] = { ...words[i], start, end: at + (layout.voice * acc) / total }
      }
    }
    at += layout.voice + PUNCH_RING_SEC
    // The narrator's next word was often timed over the end of the line; it is not heard before the narrator is back.
    const next = out[line.last + 1]
    if (next && next.start < at) out[line.last + 1] = { ...next, start: at, end: Math.max(next.end, at) }
  })
  for (let i = 0; i < out.length; i++) {
    // A narrator word timed inside a line's sound must not show before the line's own words have.
    if (i > 0 && out[i].start < out[i - 1].end) out[i] = { ...out[i], start: out[i - 1].end, end: Math.max(out[i].end, out[i - 1].end) }
    // A word squeezed to nothing (it was timed inside a line or a dropped pause) gets its own length back, up to the
    // next word, so its caption still shows.
    const own = words[i].end - words[i].start
    if (out[i].end - out[i].start < Math.min(own, 0.1)) {
      const room = i + 1 < out.length ? Math.max(out[i].start, out[i + 1].start) : Infinity
      out[i] = { ...out[i], end: Math.min(room, out[i].start + Math.max(own, 0.15)) }
    }
  }
  return out
}

/** Playback speed at fraction `v` (0 start, 1 end) of a stretch that sinks from `st0` to `st1` semitones; a `curve` above 1 sinks gently at first and faster towards the end. */
export function slowRate(v: number, st0: number, st1: number, curve: number): number {
  const k = Math.min(1, Math.max(0, v))
  return Math.pow(2, (st0 + (st1 - st0) * Math.pow(k, curve)) / 12)
}

/** Seconds the first `x` seconds of a stretch `len` seconds long take once slowed. */
export function slowedSec(len: number, st0: number, st1: number, curve: number, x = len): number {
  if (len <= 0 || x <= 0) return 0
  const steps = 256
  const h = Math.min(x, len) / steps
  let t = 0
  for (let i = 0; i < steps; i++) t += h / slowRate(((i + 0.5) * h) / len, st0, st1, curve)
  return t
}

/**
 * A stretch slowed like a record (see slowRate), one mono sample array in and out. Done sample by sample rather than
 * with ffmpeg pieces, so the pitch moves with no seam.
 */
export function tapeSlow(input: Float32Array, st0: number, st1: number, curve: number): Float32Array {
  const n = input.length
  const out = new Float32Array(Math.ceil(n / Math.min(slowRate(0, st0, st1, curve), slowRate(1, st0, st1, curve))) + 4)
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
    p += slowRate(p / n, st0, st1, curve)
  }
  return out.subarray(0, i)
}

const BASS_FROM_HZ = 80
const BASS_TO_HZ = 34
const BASS_GLIDE_SEC = 0.5
/** The drop starts this long before the word it lands on, inside the pause, as in the reference. */
const BASS_LEAD_SEC = 0.06

/**
 * The bass drop under a line, measured on the reference shorts: a low tone that starts at 80 Hz and slides to 34 Hz,
 * as loud as the voice, held to the end of the line and faded over its ring. A little drive adds overtones, so it is
 * still heard on a phone's speaker. `lengthSec` of samples, silent until `startSec`.
 */
export function bassDrop(lengthSec: number, startSec: number, peak: number, sampleRate: number): Float32Array {
  const out = new Float32Array(Math.max(0, Math.round(lengthSec * sampleRate)))
  const from = Math.min(out.length, Math.max(0, Math.round(startSec * sampleRate)))
  const n = out.length - from
  const attack = Math.max(1, Math.round(0.012 * sampleRate))
  const release = Math.max(1, Math.min(n, Math.round(PUNCH_RING_SEC * 0.9 * sampleRate)))
  const drive = 1.8
  let phase = 0
  for (let i = 0; i < n; i++) {
    phase += (2 * Math.PI * (BASS_TO_HZ + (BASS_FROM_HZ - BASS_TO_HZ) * Math.exp(-i / sampleRate / BASS_GLIDE_SEC))) / sampleRate
    const fade = Math.min(1, (n - i) / release)
    out[from + i] = (peak * Math.min(1, i / attack) * fade * fade * Math.tanh(drive * Math.sin(phase))) / Math.tanh(drive)
  }
  return out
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

/**
 * How the second voice delivers a punchline: the deep line of a movie trailer, played for comedy, one word at a time.
 * It must not be asked to be slow: it then drags two words over three seconds, which the slowing effect makes longer
 * still. The pauses between the words come from wordByWord and the slowness from the effect.
 */
export const PUNCH_STYLE = 'deep, low, heavy movie-trailer voice, deadpan, every word short and clipped, said quickly on its own, never drawn out'

/**
 * A line's text as the deep voice gets it: a short pause between its words, so it says them one by one and the effect
 * can give each word its own pitch. Tags already in the text stay; the script and the captions keep the plain words.
 */
export function wordByWord(text: string): string {
  const out: string[] = []
  let afterWord = false
  for (const t of text.match(TOKEN) ?? []) {
    const word = !isTag(t)
    if (word && afterWord) out.push('<short pause>')
    out.push(t)
    afterWord = word
  }
  return out.join(' ')
}
