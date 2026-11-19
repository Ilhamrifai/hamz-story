"""Field Guide soundtrack: narration + soft procedural effects + a calm pond score + water ambience, all made here with
numpy only (no samples, no AI audio, no downloads).

  python3 tools/mix.py [project=.]          -> data/mix.wav (48 kHz stereo)

Reads data/cues.json (node tools/capture.mjs cues), data/narration.wav if it exists (voice.py or words.py --audio),
and script.json "music": "pond" (the procedural score, default) · "none" · "audio/your-track.mp3" (your own royalty-free
track, any format ffmpeg reads). The music ducks under the voice; a quiet water-and-birds ambience always plays.

Sound rules (STYLE.md): quiet and natural. Water sounds, soft chimes, nothing harsh, nothing above ~6 kHz.
Cue types: whoosh plop ripple splash chime shimmer tick page thump swish flap   (+ gain, dur, pan)
"""
import json, subprocess, sys, wave
from pathlib import Path
import numpy as np

P = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
SR = 48000
rng = np.random.default_rng(7)
cj = json.loads((P / 'data/cues.json').read_text(encoding='utf-8'))
script = json.loads((P / 'script.json').read_text(encoding='utf-8'))
DUR = float(cj['duration'])
N = int(DUR * SR) + SR // 10


# ---------- filters (zero-phase, in the frequency domain: Butterworth-shaped magnitude) ----------
def _shape(x, gain):
    n = len(x); m = 1 << int(np.ceil(np.log2(max(2, n))))
    X = np.fft.rfft(x, m); f = np.fft.rfftfreq(m, 1 / SR); return np.fft.irfft(X * gain(f), m)[:n]
def lp(x, fc, o=2): return _shape(x, lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * o)))
def hp(x, fc, o=2): return _shape(x, lambda f: 1 / np.sqrt(1 + (fc / np.maximum(f, 1e-3)) ** (2 * o)))
def bp(x, f0, f1, o=2): return hp(lp(x, f1, o), f0, o)
def db(x): return 10 ** (x / 20)
def tt(d): return np.arange(int(d * SR)) / SR
def env(n, a=0.005, r=5):
    e = np.ones(n); na = max(1, int(a * SR)); e[:na] = np.linspace(0, 1, na)
    if n > na: e[na:] = np.exp(-np.linspace(0, r, n - na))
    return e
def sweep(f0, f1, d):
    t = tt(d); f = f0 * (f1 / f0) ** (t / d); return np.sin(2 * np.pi * np.cumsum(f) / SR)
def noise(d): return rng.standard_normal(int(d * SR))
def norm(x, g=1.0): return x / (np.abs(x).max() + 1e-9) * g
def bell(f, d=1.6, g=1.0):
    t = tt(d); return sum(np.sin(2 * np.pi * f * k * t) * a * np.exp(-t * (2.2 + k * 1.6)) for k, a in [(1, 1), (2.01, 0.28), (3.0, 0.1)]) * env(len(t), 0.004, 0.01) * g


# ---------- the effects ----------
def whoosh(d=0.5, **_):
    n = noise(d); k = np.sin(np.pi * np.linspace(0, 1, len(n))) ** 2
    return norm(lp(n, 900) * (1 - k) * k + lp(n, 2400) * k ** 2, 0.5)
def plop(**_):                                   # a drop / float bobbing: a quick falling sine with a bubble tail
    a = sweep(900, 260, 0.09) * env(int(0.09 * SR), 0.001, 5); b = sweep(500, 700, 0.06) * env(int(0.06 * SR), 0.002, 6) * 0.4
    return lp(np.concatenate([a, b]), 3500)
def ripple(d=0.8, **_):                          # water lapping: soft filtered noise pulses
    x = np.zeros(int(d * SR))
    for k in range(4):
        i = int(k * d / 4 * SR); y = bp(noise(0.18), 300, 1400) * env(int(0.18 * SR), 0.02, 4) * (1 - k * 0.2); x[i:i + len(y)] += y[:len(x) - i]
    return x
def splash(**_):
    x = bp(noise(0.5), 400, 4500) * env(int(0.5 * SR), 0.003, 6); p = plop(); x[:len(p)] += norm(p, 0.8); return x
def chime(**_): return bell(1046.5, 1.6) + bell(1568, 1.6, 0.35)        # C6 + G6, soft
def shimmer(d=1.2, **_):
    x = np.zeros(int((d + 1.2) * SR))
    for k, f in enumerate([784, 988, 1175, 1568]): i = int(k * d / 4 * SR); y = bell(f, 1.2, 0.5); x[i:i + len(y)] += y
    return x
def tick(**_): return bell(1318.5, 0.5, 1) * env(int(0.5 * SR), 0.002, 4)
def page(**_):
    n = bp(noise(0.35), 600, 4000); k = np.linspace(0, 1, len(n)); return n * np.sin(np.pi * k) ** 3 * 0.6
def thump(**_):
    t = tt(0.4); x = np.sin(2 * np.pi * (55 + 45 * np.exp(-t * 28)) * t) * env(len(t), 0.002, 7)
    return x + lp(noise(0.4), 250) * env(len(t), 0.001, 14) * 0.4
def swish(**_):
    n = bp(noise(0.35), 250, 1800); k = np.linspace(0, 1, len(n)); return n * np.sin(np.pi * k) ** 1.5
def flap(d=1.4, **_):
    x = np.zeros(int(d * SR)); one = lp(noise(0.09), 700) * env(int(0.09 * SR), 0.01, 5)
    for k, st in enumerate(np.arange(0, d - 0.1, 0.22)): i = int(st * SR); x[i:i + len(one)] += one * (0.6 + 0.4 * np.sin(k))
    return x

FX = dict(whoosh=whoosh, plop=plop, ripple=ripple, splash=splash,
          chime=chime, shimmer=shimmer, tick=tick, page=page, thump=thump, swish=swish, flap=flap)
LEVEL = dict(whoosh=-22, plop=-16, ripple=-22, splash=-18, chime=-21, shimmer=-23, tick=-22, page=-22, thump=-13, swish=-20, flap=-22)


# ---------- the pond score: slow warm pad (maj7 colours) + sparse kalimba-like plucks, 72 BPM ----------
def music_pond():
    bpm = 72; beat = 60 / bpm; bar = beat * 4; x = np.zeros(N)
    chords = [[130.8, 196.0, 246.9, 329.6], [110.0, 164.8, 196.0, 261.6], [87.3, 130.8, 174.6, 220.0], [98.0, 146.8, 196.0, 246.9]]
    for b in range(int(np.ceil(DUR / bar)) + 1):
        ch = chords[b % 4]; st = int(b * bar * SR); n = int(bar * 1.15 * SR)
        if st >= N: break
        t = tt(bar * 1.15); e = np.minimum(1, t / 1.2) * np.minimum(1, (bar * 1.15 - t) / 1.0)
        pad = sum(np.sin(2 * np.pi * f * t + np.sin(t * 0.7 + f) * 0.3) * (0.9 if i == 0 else 0.5) for i, f in enumerate(ch)) * e
        m = min(n, N - st); x[st:st + m] += pad[:m] * 0.09
        for k, (beatpos, idx) in enumerate([(0, 3), (1.5, 2), (2.5, 3), (3, 1)] if b % 2 == 0 else [(0.5, 2), (2, 3), (3.5, 2)]):
            f = ch[idx] * 2; ps = st + int(beatpos * beat * SR); y = bell(f, 1.5, 0.11)
            if ps + len(y) < N: x[ps:ps + len(y)] += y
    x = lp(x, 3000)
    fade = np.ones(N); fi = int(1.5 * SR); fo = int(2.0 * SR); fade[:fi] = np.linspace(0, 1, fi); fade[-fo:] = np.linspace(1, 0, fo)
    return norm(x) * fade

def ambience():
    """still water lapping + a few distant birds, very low"""
    w = bp(noise(N / SR + 0.01), 120, 900)[:N]
    w = w * (0.6 + 0.4 * np.sin(2 * np.pi * np.arange(N) / SR * 0.17) ** 2)
    birds = np.zeros(N)
    for st in np.arange(2.5, DUR - 1.5, 7.3):
        i = int((st + rng.uniform(0, 2)) * SR); f = rng.uniform(2600, 3600)
        for k in range(rng.integers(2, 4)):
            y = sweep(f, f * 1.25, 0.09) * env(int(0.09 * SR), 0.006, 4) * 0.5; j = i + int(k * 0.13 * SR)
            if j + len(y) < N: birds[j:j + len(y)] += y
    return norm(w, 1) * db(-12) + lp(birds, 5000) * db(-16)

def load_audio(f):
    out = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(f), '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(out, dtype=np.float32).reshape(-1, 2).astype(np.float64)


mix = np.zeros((N, 2))
vf = P / 'data/narration.wav'; voice = None
if vf.exists():
    v = load_audio(vf)[:N]; voice = np.zeros((N, 2)); voice[:len(v)] = v
    voice *= db(-19) / np.sqrt(np.mean(voice ** 2) + 1e-12); mix += voice
mus = script.get('music', 'pond')
if mus and mus != 'none':
    m = music_pond() if mus in ('pond', 'bed') else None
    if m is None:
        a = load_audio(P / mus)[:N]; m = np.zeros(N); m[:len(a)] = a.mean(1); m = norm(m)
    m = np.stack([m, m * 0.96], 1) * db(-23 if voice is not None else -19)
    if voice is not None:                                                        # duck under the voice (20 ms blocks, smoothed)
        blk = int(0.02 * SR); lev = np.abs(voice.mean(1)); nb = len(lev) // blk
        r = np.repeat(np.sqrt(np.mean(lev[:nb * blk].reshape(nb, blk) ** 2, 1)), blk); r = np.pad(r, (0, N - len(r)))
        r = np.convolve(r, np.ones(int(0.3 * SR)) / int(0.3 * SR), 'same'); r /= r.max() + 1e-9
        m *= (1 - 0.5 * np.clip(r * 3, 0, 1))[:, None]
    mix += m
amb = ambience(); mix += np.stack([amb, np.roll(amb, 900)], 1) * db(-30)
for c in cj['cues']:
    fn = FX.get(c['type'])
    if not fn: print('unknown cue type, skipped:', c['type']); continue
    x = fn(**({'d': c['dur']} if c.get('dur') else {}))
    x = norm(lp(x, 6000)) * db(LEVEL[c['type']]) * c.get('gain', 1.0)
    i = int(c['t'] * SR); n = min(len(x), N - i)
    if n > 0 and i >= 0: pan = c.get('pan', 0.0); mix[i:i + n, 0] += x[:n] * (1 - max(0, pan)); mix[i:i + n, 1] += x[:n] * (1 + min(0, pan))
mix = np.tanh(mix * 1.2) / 1.2
mix *= db(-1) / (np.abs(mix).max() + 1e-9)
with wave.open(str(P / 'data/mix.wav'), 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype('<i2').tobytes())
print(f"data/mix.wav: {DUR:.2f} s · voice: {'yes' if voice is not None else 'NO (captions-only)'} · music: {mus} · {len(cj['cues'])} cues")
