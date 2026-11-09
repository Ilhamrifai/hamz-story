// Background music the app writes itself (services/musicSynth.ts): no licence to track and nothing to download, which
// is why the animated-shorts workflow this follows builds its music in code instead of using stock tracks.

export const MUSIC_MOODS = [
  { id: 'ceria', label: 'Ceria', hint: 'Petikan senar ringan dan lonceng kecil, cocok untuk kisah lucu' },
  { id: 'penasaran', label: 'Penasaran', hint: 'Petikan pelan bernada minor, untuk misteri dan fakta aneh' },
  { id: 'tegang', label: 'Tegang', hint: 'Petikan cepat berulang dan ketukan rendah, untuk kejar-kejaran' },
  { id: 'hangat', label: 'Hangat', hint: 'Tempo santai dan akor lembut, untuk kisah yang menyentuh' }
] as const

export type MusicMood = (typeof MUSIC_MOODS)[number]['id']

/** Shortest and longest piece the synth writes; a longer video loops it like any other music file. */
export const SYNTH_MUSIC_MIN_SEC = 10
export const SYNTH_MUSIC_MAX_SEC = 900
