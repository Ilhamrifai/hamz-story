/**
 * Narrator voice effects. Each is one FFmpeg filter chain that the main process renders into a new voice file;
 * the preview plays that file and the export mixes it, so both hear exactly the same sound. None of the filters
 * delays the voice, so caption word timings stay in sync.
 */

export type VoiceFxId = 'natural' | 'jernih' | 'podcast' | 'dramatis' | 'tinggi'

export interface VoiceFx {
  id: VoiceFxId
  label: string
  desc: string
  /** FFmpeg audio filters; null leaves the voice as recorded. */
  filter: string | null
}

/** Bump when a filter changes, so files rendered with the old one are made again. */
export const VOICE_FX_VERSION = 2

// A brick-wall limiter after the makeup gain keeps peaks under -1 dB. latency=1 shifts its look-ahead back, so the
// voice does not move against the caption timings (measured: 0 ms).
const LIMIT = 'alimiter=limit=0.89:attack=4:release=60:level=disabled:latency=1'

export const VOICE_FX: VoiceFx[] = [
  { id: 'natural', label: 'Natural', desc: 'Suara apa adanya dari TTS.', filter: null },
  {
    id: 'jernih',
    label: 'Jernih',
    desc: 'Dengung rendah dibuang, kata-kata lebih maju dan mudah ditangkap. Cocok untuk edukasi dan penjelasan.',
    // Cut rumble, thin out boxiness, lift presence (3 kHz) and air, then even out loud and soft words (about +4 dB).
    filter:
      'highpass=f=90,equalizer=f=280:t=q:w=1:g=-2.5,equalizer=f=3200:t=q:w=1.2:g=4,highshelf=f=9000:g=2,acompressor=threshold=0.1:ratio=3:attack=8:release=120:makeup=3.5,' + LIMIT
  },
  {
    id: 'podcast',
    label: 'Podcast',
    desc: 'Lebih tebal, padat, dan konsisten seperti penyiar radio. Cocok untuk cerita panjang.',
    // Warmth at 150 Hz plus presence, with firmer compression so every sentence sits at the same level.
    filter: 'highpass=f=70,equalizer=f=150:t=q:w=1:g=3,equalizer=f=3000:t=q:w=1:g=3,acompressor=threshold=0.063:ratio=5:attack=5:release=100:makeup=5,' + LIMIT
  },
  {
    id: 'dramatis',
    label: 'Dramatis',
    desc: 'Sedikit gema ruangan dan nada lebih berat. Cocok untuk sejarah, misteri, dan horor.',
    // Short early reflections read as a room without washing the words out; the dry voice is not delayed.
    filter: 'highpass=f=60,equalizer=f=120:t=q:w=1:g=2.5,aecho=0.85:0.5:55|95:0.22|0.14,acompressor=threshold=0.1:ratio=2.5:attack=10:release=200:makeup=4.2,' + LIMIT
  },
  {
    id: 'tinggi',
    label: 'Cepat & Tinggi',
    desc: 'Nada sedikit dinaikkan dan lebih renyah, khas narator cerita gameplay yang cepat. Paling pas dengan kecepatan 1,2×.',
    // About 1.5 semitones up with the tempo put back (asetrate then atempo), so the words keep their times; the sample
    // rate is fixed first so the same factor means the same pitch for every TTS provider.
    filter: 'aresample=48000,asetrate=52344,aresample=48000,atempo=0.917,highpass=f=110,equalizer=f=3500:t=q:w=1.2:g=3,acompressor=threshold=0.1:ratio=3:attack=6:release=100:makeup=3.5,' + LIMIT
  }
]

export function getVoiceFx(id: string | undefined): VoiceFx {
  return VOICE_FX.find((f) => f.id === id) ?? VOICE_FX[0]
}
