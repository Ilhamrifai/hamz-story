import { SYNTH_MUSIC_MAX_SEC, SYNTH_MUSIC_MIN_SEC, type MusicMood } from '@shared/musicMoods'

// Background music written in code. Plucked strings carry it because a plucked note decays on its own: the narration
// sits on top for the whole video, and a sustained melody would fight the voice. Melodies come from pentatonic scales,
// so any note picked at random still fits the chord under it.

const RATE = 48_000
/** Room for the last chord to ring out (its longest note lasts 2.4 s). */
const TAIL_SEC = 2.6
const PEAK = 0.89

type Rng = () => number

function rngFrom(seed: number): Rng {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let x = Math.imul(s ^ (s >>> 15), 1 | s)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

const hz = (root: number, semitones: number): number => root * 2 ** (semitones / 12)

/** Short fade so a note cut at its end never clicks. */
const endFade = (i: number, n: number): number => Math.min(1, (n - 1 - i) / (0.01 * RATE))

class Instruments {
  private cache = new Map<string, Float32Array>()
  constructor(private rnd: Rng) {}

  /**
   * Karplus-Strong string: a burst of noise circulates in a delay line one period long, and averaging neighbours on
   * every pass takes the highs away the way a real string loses them. `bright` keeps more of the raw sample.
   */
  pluck(freq: number, sec: number, bright: number): Float32Array {
    const key = `p${freq.toFixed(2)}|${sec}|${bright}`
    const hit = this.cache.get(key)
    if (hit) return hit
    const n = Math.round(sec * RATE), period = Math.max(2, Math.round(RATE / freq))
    const line = new Float32Array(period)
    // Softened noise: raw white noise makes the attack sound like a harpsichord rather than a pizzicato.
    for (let i = 0, last = 0; i < period; i++) last = line[i] = 0.5 * (this.rnd() * 2 - 1) + 0.5 * last
    const out = new Float32Array(n)
    let prev = 0
    for (let i = 0; i < n; i++) {
      const k = i % period, v = line[k]
      line[k] = (bright * v + (1 - bright) * prev) * 0.996
      prev = v
      out[i] = v * Math.exp(-i / (RATE * sec * 0.35)) * endFade(i, n)
    }
    this.cache.set(key, out)
    return out
  }

  /** Glockenspiel-like: a bar's overtones sit near 2.76x and 5.4x the fundamental, and die out first. */
  bell(freq: number, sec: number): Float32Array {
    const key = `b${freq.toFixed(2)}|${sec}`
    const hit = this.cache.get(key)
    if (hit) return hit
    const n = Math.round(sec * RATE), out = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const t = i / RATE, w = 2 * Math.PI * freq * t
      out[i] = (Math.sin(w) + 0.35 * Math.sin(2.76 * w) * Math.exp(-t * 7) + 0.12 * Math.sin(5.4 * w) * Math.exp(-t * 14)) *
        Math.exp(-t * 2.8) * Math.min(1, t * 500) * endFade(i, n)
    }
    this.cache.set(key, out)
    return out
  }

  /** A soft held chord with a slow swell, so it reads as a bed rather than a new event. */
  pad(freqs: number[], sec: number): Float32Array {
    const n = Math.round(sec * RATE), out = new Float32Array(n)
    const rise = Math.min(0.8, sec / 3), fall = Math.min(1, sec / 3)
    for (let i = 0; i < n; i++) {
      const t = i / RATE
      let v = 0
      // A slight detune on a second voice makes the pad move instead of sounding like a test tone.
      for (const f of freqs) v += Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 1.004 * t) + 0.15 * Math.sin(4 * Math.PI * f * t)
      out[i] = (v / freqs.length) * Math.min(1, t / rise, (sec - t) / fall)
    }
    return out
  }

  /** Low drum: a sine that drops in pitch, the usual cartoon "bom". */
  tom(): Float32Array {
    const hit = this.cache.get('tom')
    if (hit) return hit
    const n = Math.round(0.32 * RATE), out = new Float32Array(n)
    let phase = 0
    for (let i = 0; i < n; i++) {
      const t = i / RATE
      phase += (2 * Math.PI * (55 + 75 * Math.exp(-t * 22))) / RATE
      out[i] = Math.sin(phase) * Math.exp(-t * 11) * Math.min(1, t * 800) * endFade(i, n)
    }
    this.cache.set('tom', out)
    return out
  }

  /** Closed hi-hat tick: very short high noise. */
  tick(): Float32Array {
    const hit = this.cache.get('tick')
    if (hit) return hit
    const n = Math.round(0.045 * RATE), out = new Float32Array(n)
    let low = 0
    for (let i = 0; i < n; i++) {
      const x = this.rnd() * 2 - 1
      low += 0.6 * (x - low)
      out[i] = (x - low) * Math.exp(-(i / RATE) * 90)
    }
    this.cache.set('tick', out)
    return out
  }
}

class Mix {
  readonly left: Float32Array
  readonly right: Float32Array
  constructor(seconds: number) {
    this.left = new Float32Array(Math.ceil(seconds * RATE))
    this.right = new Float32Array(this.left.length)
  }
  /** pan -1 is hard left, 1 hard right; the centre keeps full level on both sides. */
  add(sound: Float32Array, at: number, gain: number, pan = 0): void {
    const start = Math.round(at * RATE)
    const gl = gain * Math.min(1, 1 - pan), gr = gain * Math.min(1, 1 + pan)
    const end = Math.min(this.left.length, start + sound.length)
    for (let i = Math.max(0, start); i < end; i++) {
      this.left[i] += sound[i - start] * gl
      this.right[i] += sound[i - start] * gr
    }
  }
}

interface Song {
  bpm: number
  /** Bass note in Hz; chords and melody are counted in semitones above it. */
  root: number
  chords: number[][]
  /** Plays one bar starting at `t` with chord `chord`; `intro` is the sparse first bar. */
  bar(ctx: { mix: Mix; ins: Instruments; rnd: Rng; t: number; beat: number; chord: number[]; index: number; intro: boolean; f: (semi: number) => number }): void
}

const MAJOR_PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19]
const MINOR_PENTA = [0, 3, 5, 7, 10, 12, 15, 17, 19]

/** A melody that walks the scale in small steps, so it sounds composed rather than random. */
function walker(rnd: Rng, scale: number[]): () => number {
  let at = Math.floor(scale.length / 2)
  return () => {
    at = Math.max(1, Math.min(scale.length - 1, at + Math.floor(rnd() * 3) - 1))
    return scale[at]
  }
}

function songOf(mood: MusicMood, rnd: Rng): Song {
  if (mood === 'penasaran') {
    const melody = walker(rnd, MINOR_PENTA)
    return {
      bpm: 88,
      root: 110,
      chords: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]],
      bar: ({ mix, ins, t, beat, chord, intro, f, index }) => {
        mix.add(ins.pad([f(chord[0] - 12), f(chord[2] - 12)], beat * 4.2), t, 0.16)
        mix.add(ins.pluck(f(chord[0] - 12), 1.2, 0.3), t, 0.8)
        // Tiptoe figure: three chord notes climbing on the off-beats, the sound of someone sneaking.
        ;[1.5, 2.5, 3.5].forEach((b, k) => mix.add(ins.pluck(f(chord[k] + 12), 0.35, 0.55), t + b * beat, 0.32, k === 1 ? 0.3 : -0.3))
        if (!intro && rnd() < 0.8) mix.add(ins.bell(f(melody() + 24), 1.6), t + (index % 2 ? 3 : 0.5) * beat, 0.13, 0.35)
      }
    }
  }
  if (mood === 'tegang') {
    return {
      bpm: 126,
      root: 82.41,
      chords: [[0, 3, 7], [0, 3, 7], [8, 12, 15], [7, 11, 14]],
      bar: ({ mix, ins, t, beat, chord, intro, f }) => {
        for (let e = 0; e < 8; e++) mix.add(ins.pluck(f(chord[0]), 0.22, 0.25), t + e * beat * 0.5, 0.55)
        mix.add(ins.tom(), t, 0.7)
        mix.add(ins.tom(), t + 2 * beat, 0.6)
        if (intro) return
        // Sixteenth-note ostinato on the chord: the running figure of a chase scene.
        const figure = [chord[0] + 12, chord[2] + 12, chord[1] + 12, chord[2] + 12]
        for (let s = 0; s < 16; s++) mix.add(ins.pluck(f(figure[s % 4]), 0.16, 0.6), t + s * beat * 0.25, s % 4 === 0 ? 0.3 : 0.2, s % 2 ? 0.25 : -0.25)
        for (let e = 0; e < 8; e++) if (e % 2) mix.add(ins.tick(), t + e * beat * 0.5, 0.12, 0.4)
      }
    }
  }
  if (mood === 'hangat') {
    const melody = walker(rnd, MAJOR_PENTA)
    return {
      bpm: 80,
      root: 98,
      chords: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]],
      bar: ({ mix, ins, t, beat, chord, intro, f }) => {
        mix.add(ins.pad(chord.map((c) => f(c + 12)), beat * 4.3), t, 0.14)
        mix.add(ins.pluck(f(chord[0] - 12), 1.6, 0.3), t, 0.75)
        const arp = [chord[0], chord[1], chord[2], chord[1] + 12, chord[2] + 12, chord[1] + 12, chord[2], chord[1]]
        arp.forEach((n, e) => mix.add(ins.pluck(f(n + 12), 0.6, 0.4), t + e * beat * 0.5, 0.26, e % 2 ? 0.25 : -0.25))
        if (!intro) for (const b of [0, 1.5, 3]) if (rnd() < 0.7) mix.add(ins.pluck(f(melody() + 24), 0.9, 0.6), t + b * beat, 0.24, 0.1)
      }
    }
  }
  const melody = walker(rnd, MAJOR_PENTA)
  return {
    bpm: 108,
    root: 73.42,
    chords: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]],
    bar: ({ mix, ins, rnd: r, t, beat, chord, intro, f, index }) => {
      // Oom-pah: bass on beats 1 and 3, the chord on 2 and 4.
      mix.add(ins.pluck(f(chord[0]), 0.9, 0.35), t, 0.9)
      mix.add(ins.pluck(f(chord[0]), 0.9, 0.35), t + 2 * beat, 0.7)
      for (const b of [1, 3]) chord.forEach((n, k) => mix.add(ins.pluck(f(n + 12), 0.25, 0.6), t + b * beat, 0.28, k === 1 ? 0 : k ? 0.3 : -0.3))
      if (intro) return
      for (let e = 0; e < 8; e++) {
        if (r() < 0.3) continue
        const note = e % 2 === 0 ? chord[Math.floor(r() * 3)] + 24 : melody() + 24
        mix.add(ins.pluck(f(note), 0.3, 0.7), t + e * beat * 0.5, 0.32, 0.15)
      }
      if (index % 2) mix.add(ins.bell(f(chord[2] + 36), 1.4), t + 3.5 * beat, 0.11, -0.2)
    }
  }
}

/** Small room: a few delayed copies per side, at different times so the two sides differ and the music feels wide. */
function room(channel: Float32Array, taps: [number, number][]): void {
  for (const [sec, gain] of taps) {
    const d = Math.round(sec * RATE)
    for (let i = channel.length - 1; i >= d; i--) channel[i] += channel[i - d] * gain
  }
}

function toWav(left: Float32Array, right: Float32Array): Buffer {
  const n = left.length, wav = Buffer.alloc(44 + n * 4)
  wav.write('RIFF', 0, 'ascii')
  wav.writeUInt32LE(36 + n * 4, 4)
  wav.write('WAVEfmt ', 8, 'ascii')
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(2, 22)
  wav.writeUInt32LE(RATE, 24)
  wav.writeUInt32LE(RATE * 4, 28)
  wav.writeUInt16LE(4, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36, 'ascii')
  wav.writeUInt32LE(n * 4, 40)
  for (let i = 0; i < n; i++) {
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, left[i])) * 32767), 44 + i * 4)
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, right[i])) * 32767), 46 + i * 4)
  }
  return wav
}

/**
 * A 48 kHz stereo WAV in the mood, at least as long as `seconds` (whole bars plus a ringing last chord).
 * The same mood and seed always give the same file.
 */
export function synthMusicWav(mood: MusicMood, seconds: number, seed: number): { wav: Buffer; durationMs: number } {
  const rnd = rngFrom(seed), ins = new Instruments(rnd), song = songOf(mood, rnd)
  const beat = 60 / song.bpm, barSec = beat * 4
  const target = Math.min(SYNTH_MUSIC_MAX_SEC, Math.max(SYNTH_MUSIC_MIN_SEC, seconds))
  const bars = Math.ceil(target / barSec)
  const mix = new Mix(bars * barSec + TAIL_SEC)
  const f = (semi: number): number => hz(song.root, semi)
  for (let index = 0; index < bars; index++) {
    // Four-bar phrases: the progression comes round where a listener expects it.
    const chord = song.chords[index % song.chords.length]
    song.bar({ mix, ins, rnd, t: index * barSec, beat, chord, index, intro: index === 0, f })
  }
  // Ending: the home chord strummed once and left to ring, so the piece stops instead of being cut off.
  const end = bars * barSec, home = song.chords[0]
  mix.add(ins.pluck(f(home[0]), 2.4, 0.35), end, 0.9)
  home.forEach((n, k) => mix.add(ins.pluck(f(n + 12), 2.2, 0.5), end + k * 0.04, 0.3, (k - 1) * 0.4))
  mix.add(ins.bell(f(home[2] + 24), 2.4), end + 0.12, 0.12)
  room(mix.left, [[0.029, 0.3], [0.047, 0.22], [0.071, 0.16], [0.109, 0.1]])
  room(mix.right, [[0.033, 0.3], [0.053, 0.22], [0.079, 0.16], [0.097, 0.1]])
  let peak = 0
  for (let i = 0; i < mix.left.length; i++) peak = Math.max(peak, Math.abs(mix.left[i]), Math.abs(mix.right[i]))
  const gain = peak > 0 ? PEAK / peak : 0, fadeIn = 0.08 * RATE
  for (let i = 0; i < mix.left.length; i++) {
    const k = gain * Math.min(1, i / fadeIn)
    mix.left[i] *= k
    mix.right[i] *= k
  }
  return { wav: toWav(mix.left, mix.right), durationMs: Math.round((mix.left.length / RATE) * 1000) }
}
