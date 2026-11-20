// The preview's sound: background music and sound effects played along with the source video, by the same rules the
// render mixes them with (shared musicGainAt, soundDb). The render levels the speech to a set loudness, which the
// preview cannot do to a playing video, so it keeps the same balance by moving everything else instead
// (shared previewLevels).
import { useEffect, useRef, type RefObject } from 'react'
import { musicGainAt, previewLevels, soundDb, type ClipperMoment } from '@shared/clipper'

export interface ClipSound {
  /** Where the clip starts in the source and how long it runs, in seconds. */
  startSec: number
  lengthSec: number
  moment: ClipperMoment | null
  musicUrl: string | null
  musicDb: number
  sfxDb: number
  /** The project's sound effect files, by sound kind. */
  soundUrls: Record<string, string>
  /** The cut's measured loudness (LUFS); null while unknown. */
  loudness: number | null
}

const linear = (db: number): number => 10 ** (db / 20)
const unit = (v: number): number => Math.min(1, Math.max(0, v))

/** Plays one sound effect by itself, as the mix would level it. */
export function audition(url: string | undefined, db: number): void {
  if (!url) return
  const a = new Audio(url)
  a.volume = unit(linear(db))
  void a.play().catch(() => undefined)
}

export function useClipSound(video: RefObject<HTMLVideoElement | null>, sound: ClipSound): void {
  const latest = useRef(sound)
  latest.current = sound
  useEffect(() => {
    const v = video.current
    if (!v) return
    const music = new Audio()
    music.loop = true
    music.preload = 'auto'
    let loaded = ''
    const ringing = new Set<HTMLAudioElement>()
    let raf = 0
    // The clip second the last frame was at; effects between it and now are due.
    let last = 0
    const hush = (): void => {
      if (!music.paused) music.pause()
      for (const a of ringing) a.pause()
      ringing.clear()
    }
    const frame = (): void => {
      // A frame already queued when the video paused must not start the music again.
      if (v.paused) {
        raf = 0
        hush()
        return
      }
      const s = latest.current
      const t = v.currentTime - s.startSec
      const levels = previewLevels(s.loudness)
      v.volume = levels.speech
      if (s.musicUrl && s.moment) {
        if (loaded !== s.musicUrl) {
          loaded = s.musicUrl
          music.src = s.musicUrl
        }
        const into = t - (s.moment.musicStart ?? 0)
        if (into < 0 || t >= s.lengthSec) {
          if (!music.paused) music.pause()
        } else if (Number.isFinite(music.duration) && music.duration > 0) {
          music.volume = unit(linear(s.musicDb) * musicGainAt(s.moment, s.lengthSec, t) * levels.others)
          const want = into % music.duration
          // A drift of a quarter second is corrected; chasing every frame would stutter the song.
          if (music.paused || Math.abs(music.currentTime - want) > 0.25) music.currentTime = want
          if (music.paused) void music.play().catch(() => undefined)
        }
      } else if (!music.paused) music.pause()
      // A jump back (the clip looping, a seek) starts over from where it landed instead of firing what was skipped.
      if (t < last || t - last > 0.5) last = t - 0.001
      for (const cue of s.moment?.sounds ?? []) {
        if (cue.kind === 'silence' || cue.at <= last || cue.at > t) continue
        const url = s.soundUrls[cue.kind]
        if (!url) continue
        const a = new Audio(url)
        a.volume = unit(linear(soundDb(cue.kind, s.sfxDb)) * levels.others)
        ringing.add(a)
        a.addEventListener('ended', () => ringing.delete(a))
        void a.play().catch(() => ringing.delete(a))
      }
      last = t
      raf = requestAnimationFrame(frame)
    }
    const onPlay = (): void => {
      last = v.currentTime - latest.current.startSec - 0.001
      if (!raf) raf = requestAnimationFrame(frame)
    }
    v.addEventListener('play', onPlay)
    v.addEventListener('pause', hush)
    return () => {
      cancelAnimationFrame(raf)
      v.removeEventListener('play', onPlay)
      v.removeEventListener('pause', hush)
      hush()
      music.removeAttribute('src')
      v.volume = 1
    }
  }, [video])
}
