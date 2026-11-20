import type { SynthSoundKind } from '@shared/motionSound'

// Motion sounds are synthesised here rather than shipped as samples: no licence to track, nothing to download, and the
// same bytes every time. They are simple on purpose; any of them can be replaced by the user's own file in the editor.

const RATE = 48_000
const PEAK = 0.8

type Sample = (t: number, i: number) => number

/** Seeded so a project copied or rebuilt gets identical files. */
function noiseFrom(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let x = Math.imul(s ^ (s >>> 15), 1 | s)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 2147483648 - 1
  }
}

function render(seconds: number, sample: Sample): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE))
  for (let i = 0; i < out.length; i++) out[i] = sample(i / RATE, i)
  return out
}

const decay = (t: number, tau: number): number => Math.exp(-t / tau)
const attack = (t: number, sec: number): number => Math.min(1, t / sec)
/** Phase of a sine whose pitch falls exponentially from `from` to `to`, so the sweep stays continuous. */
const sweep = (t: number, from: number, to: number, tau: number): number => 2 * Math.PI * (to * t + (from - to) * tau * (1 - Math.exp(-t / tau)))

/** One-pole filter with a cutoff that may change over time; enough for noise colour. */
function lowpass(): (x: number, cutoff: number) => number {
  let y = 0
  return (x, cutoff) => {
    y += (1 - Math.exp((-2 * Math.PI * cutoff) / RATE)) * (x - y)
    return y
  }
}
function highpass(): (x: number, cutoff: number) => number {
  const low = lowpass()
  return (x, cutoff) => x - low(x, cutoff)
}

function pluck(t: number, at: number, hz: number, tau: number): number {
  const u = t - at
  return u < 0 ? 0 : decay(u, tau) * attack(u, 0.003) * (Math.sin(2 * Math.PI * hz * u) + 0.25 * Math.sin(4 * Math.PI * hz * u))
}

function step(seed: number, pitch: number): Float32Array {
  const noise = noiseFrom(seed), low = lowpass()
  return render(0.16, (t) => decay(t, 0.03) * (0.8 * Math.sin(sweep(t, pitch * 1.6, pitch, 0.02)) + 0.9 * low(noise(), 900)))
}

const RECIPES: Record<SynthSoundKind, () => Float32Array> = {
  chop: () => {
    const noise = noiseFrom(61), low = lowpass()
    return render(0.2, (t) => decay(t, 0.03) * (0.9 * Math.sin(sweep(t, 420, 170, 0.012)) + 0.7 * low(noise(), 3200)))
  },
  sizzle: () => {
    const noise = noiseFrom(67), noise2 = noiseFrom(71), high = highpass()
    // Slow random swells keep the long hiss from sounding like a steady tone.
    return render(2.2, (t) => attack(t, 0.08) * (0.65 + 0.35 * Math.sin(2 * Math.PI * (3.1 * t + 0.4 * Math.sin(7 * t)))) * (high(noise(), 3500) + (noise2() > 0.992 ? 0.8 : 0)))
  },
  bubble: () => {
    const times = Array.from({ length: 14 }, (_, n) => 0.05 + n * 0.14 + ((n * 37) % 11) * 0.006)
    return render(2.2, (t) => times.reduce((sum, at, n) => {
      const u = t - at
      return u < 0 || u > 0.09 ? sum : sum + decay(u, 0.025) * Math.sin(sweep(u, 260 + ((n * 53) % 5) * 60, 620 + ((n * 29) % 7) * 70, -0.04))
    }, 0))
  },
  crackle: () => {
    const noise = noiseFrom(73), bed = noiseFrom(79), pops = noiseFrom(83), low = lowpass(), high = highpass()
    let hit = 0
    return render(2.2, (t) => {
      if (pops() > 0.9991) hit = 1
      hit *= 0.992
      return attack(t, 0.1) * (0.18 * low(bed(), 500) + hit * high(noise(), 1800))
    })
  },
  thud: () => {
    const noise = noiseFrom(11), low = lowpass()
    return render(0.42, (t) => decay(t, 0.11) * Math.sin(sweep(t, 130, 46, 0.06)) + 0.5 * decay(t, 0.025) * low(noise(), 1400))
  },
  burst: () => {
    const noise = noiseFrom(12), low = lowpass()
    return render(0.6, (t) => decay(t, 0.14) * low(noise(), 400 + 6000 * decay(t, 0.09)) * 2 + 0.6 * decay(t, 0.1) * Math.sin(sweep(t, 110, 55, 0.08)))
  },
  splash: () => {
    const noise = noiseFrom(13), high = highpass()
    const bubbles = [0.05, 0.12, 0.2, 0.31, 0.43, 0.58].map((at, i) => ({ at, hz: 420 + i * 110 }))
    return render(1, (t) => {
      let drops = 0
      for (const b of bubbles) {
        const u = t - b.at
        if (u >= 0 && u < 0.09) drops += decay(u, 0.03) * Math.sin(2 * Math.PI * (b.hz * u + 1600 * u * u))
      }
      return attack(t, 0.012) * decay(t, 0.24) * high(noise(), 1500) + 0.35 * drops
    })
  },
  puff: () => {
    const noise = noiseFrom(14), low = lowpass()
    return render(0.45, (t) => attack(t, 0.03) * decay(t, 0.1) * low(noise(), 1100))
  },
  stars: () => render(0.7, (t) => [1760, 2349, 2960, 3520].reduce((sum, hz, i) => sum + pluck(t, i * 0.06, hz, 0.12), 0)),
  ring: () => render(1.1, (t) => attack(t, 0.002) * decay(t, 0.34) * (Math.sin(2 * Math.PI * 880 * t) + 0.5 * Math.sin(2 * Math.PI * 2429 * t) * decay(t, 0.18) + 0.25 * Math.sin(2 * Math.PI * 4752 * t) * decay(t, 0.08))),
  notes: () => render(1.3, (t) => pluck(t, 0, 523, 0.22) + pluck(t, 0.3, 659, 0.22) + pluck(t, 0.6, 784, 0.3)),
  creak: () => {
    // A slow, wobbling train of clicks through a wooden-sounding resonance reads as a hinge.
    const low = lowpass(), high = highpass()
    let phase = 0
    return render(1.3, (t) => {
      phase += (32 + 22 * Math.sin(2 * Math.PI * 1.7 * t) + 12 * Math.sin(2 * Math.PI * 5.3 * t)) / RATE
      const click = (phase % 1) < 0.05 ? 1 : 0
      return Math.sin(Math.PI * Math.min(1, t / 1.3)) * high(low(click, 1800), 350)
    })
  },
  step1: () => step(15, 88),
  step2: () => step(16, 76),
  whoosh: () => {
    const noise = noiseFrom(17), low = lowpass(), high = highpass()
    return render(0.75, (t) => {
      const u = t / 0.75
      return Math.sin(Math.PI * u) ** 2 * high(low(noise(), 700 + 3200 * Math.sin(Math.PI * u)), 280 + 700 * u)
    })
  },
  flash: () => {
    const noise = noiseFrom(18), high = highpass()
    return render(0.5, (t) => attack(t, 0.004) * (decay(t, 0.09) * high(noise(), 4000) + 0.35 * decay(t, 0.16) * Math.sin(2 * Math.PI * (2600 * t + 2400 * t * t))))
  },
  // A rising slide with fast vibrato is the classic cartoon double take.
  shock: () => render(0.5, (t) => Math.sin(Math.PI * Math.min(1, t / 0.5)) ** 0.5 * Math.sin(2 * Math.PI * (480 * t + 1000 * t * t + 2.2 * Math.sin(2 * Math.PI * 16 * t)))),
  // Map sounds: they start at full strength so the cue lands on the frame where the zoom, line or pin begins.
  scan: () => {
    const low = lowpass()
    let phase = 0
    return render(0.9, (t) => {
      phase += (520 + 2200 * (t / 0.9)) / RATE
      // A fast gate over a rising soft square reads as a digital sweep rather than a plain tone.
      const gate = Math.sin(2 * Math.PI * 28 * t) > -0.2 ? 1 : 0.15
      return Math.sin(Math.PI * Math.min(1, t / 0.9)) ** 0.6 * gate * low(Math.sign(Math.sin(2 * Math.PI * phase)), 3000)
    })
  },
  beep: () => render(0.55, (t) => attack(t, 0.002) * decay(t, 0.13) * (Math.sin(2 * Math.PI * 1250 * t) + 0.3 * Math.sin(2 * Math.PI * 2500 * t) * decay(t, 0.05))),
  subdrop: () => {
    const noise = noiseFrom(89), low = lowpass()
    return render(1.5, (t) => attack(t, 0.004) * (decay(t, 0.5) * Math.sin(sweep(t, 115, 32, 0.35)) + 0.35 * decay(t, 0.18) * low(noise(), 260 + 900 * decay(t, 0.12))))
  },
  pop: () => render(0.14,(t) => attack(t, 0.001) * decay(t, 0.03) * Math.sin(sweep(t, 980, 280, 0.022))),
  tick: () => render(0.07, (t) => attack(t, 0.0005) * decay(t, 0.009) * Math.sin(2 * Math.PI * 2100 * t)),
  rasp: () => {
    // A saw stroke: bright noise chopped by the teeth passing, swelling and fading over one push.
    const noise = noiseFrom(89), high = highpass(), low = lowpass()
    return render(0.32, (t) => Math.sin(Math.PI * Math.min(1, t / 0.32)) * (0.55 + 0.45 * Math.sin(2 * Math.PI * 38 * t)) * low(high(noise(), 1800), 6500))
  },
  knock: () => {
    // A hammer blow: a short pitched knock with a little ring.
    const noise = noiseFrom(97), low = lowpass()
    return render(0.3, (t) => decay(t, 0.05) * Math.sin(sweep(t, 620, 300, 0.01)) + 0.25 * decay(t, 0.12) * Math.sin(2 * Math.PI * 1860 * t) + 0.5 * decay(t, 0.012) * low(noise(), 3000))
  }
}

function finish(samples: Float32Array): Float32Array {
  let peak = 0
  for (const v of samples) peak = Math.max(peak, Math.abs(v))
  const gain = peak > 0 ? PEAK / peak : 0
  // A tail cut mid-wave would click on every playback.
  const tail = Math.min(samples.length, Math.round(0.008 * RATE))
  return samples.map((v, i) => v * gain * Math.min(1, (samples.length - 1 - i) / tail))
}

/**
 * A riser for the Clipper: hiss and a tone that climb for two seconds and stop dead, to lead into a reveal. It is not
 * one of the synth kinds: everywhere else a riser plays only from the user's sound library, and that stays so.
 */
export function riserWav(): { wav: Buffer; durationMs: number } {
  const noise = noiseFrom(131), low = lowpass(), high = highpass()
  const seconds = 2
  return encode(finish(render(seconds, (t) => {
    const u = t / seconds
    const rise = u ** 1.7
    // Both the tone and the brightness of the hiss climb, faster towards the end.
    const tone = Math.sin(2 * Math.PI * (160 * t + (1500 - 160) * seconds * (u ** 3) / 3))
    return rise * (0.55 * low(high(noise(), 300 + 900 * u), 500 + 9000 * u * u) + 0.4 * tone)
  })))
}

/** A 48 kHz mono 16-bit WAV of the sound, with its length. */
export function motionSoundWav(kind: SynthSoundKind): { wav: Buffer; durationMs: number } {
  return encode(finish(RECIPES[kind]()))
}

function encode(samples: Float32Array): { wav: Buffer; durationMs: number } {
  const wav = Buffer.alloc(44 + samples.length * 2)
  wav.write('RIFF', 0, 'ascii')
  wav.writeUInt32LE(36 + samples.length * 2, 4)
  wav.write('WAVEfmt ', 8, 'ascii')
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(RATE, 24)
  wav.writeUInt32LE(RATE * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36, 'ascii')
  wav.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((v, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2))
  return { wav, durationMs: Math.round((samples.length / RATE) * 1000) }
}
