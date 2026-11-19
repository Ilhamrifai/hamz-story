import { useEffect, useMemo, useRef } from 'react'
import { create } from 'zustand'
import { captionWordsOf, timelineChunks, type CaptionChunk } from '@shared/captions'
import { transitionSecOf } from '@shared/motion'
import { audioEnvelope, soundEffectSpan, type AudioSpan } from '@shared/audioMix'
import { duckDbAt, type DuckPoint } from '@shared/ducking'
import { gameplaySourceSec } from '@shared/gameplay'
import { resolveOverlayCues, type CueClip } from '@shared/overlays'
import { TRANSITION_SOUNDS, allSoundEffects } from '@shared/motionSound'
import { clipCaptionWords, clipShots, usesShots, voiceSpan, type ShotSpan } from '@shared/timeline'
import type { Asset, Clip, EditorSettings, Overlay, SoundEffect, TransitionId, WordTiming } from '@shared/types'
import { useProject } from '../../../store/project'

export interface TimelineItem {
  clip: Clip
  index: number
  start: number
  end: number
  image: Asset | null
  video: Asset | null
  audio: Asset | null
  /** The pictures (stills or imported videos) a clip shows one after another; empty when it shows one AI video. */
  shots: (ShotSpan & { asset: Asset | null })[]
}

interface PlaybackState {
  t: number
  playing: boolean
  seek(t: number): void
  play(): void
  pause(): void
  toggle(): void
}

export const usePlayback = create<PlaybackState>((set, get) => ({
  t: 0,
  playing: false,
  seek: (t) => set({ t: Math.max(0, t) }),
  play: () => set({ playing: true }),
  pause: () => set({ playing: false }),
  toggle: () => set({ playing: !get().playing })
}))

/** Which overlay the Overlay panel, the preview and the timeline have selected. */
export const useOverlayUi = create<{ selectedId: string | null; select(id: string | null): void }>((set) => ({
  selectedId: null,
  select: (id) => set({ selectedId: id })
}))

export const useSoundEffectUi = create<{ selectedId: string | null; select(id: string | null): void }>((set) => ({
  selectedId: null,
  select: (id) => set({ selectedId: id })
}))

export interface PlaybackEffect {
  id: string
  asset: Asset
  span: AudioSpan
}
const NO_EFFECTS: PlaybackEffect[] = []
/** Chromium refuses new media players past about 75 per page, and a long motion video can have hundreds of sounds. */
const EFFECT_LOAD_AHEAD_SEC = 3

/** The whole effects track: manual sounds, video events and transition cues. */
export function useAllSoundEffects(): SoundEffect[] {
  const clips = useProject((s) => s.clips)
  const assets = useProject((s) => s.assets)
  const soundEffects = useProject((s) => s.project?.editor.soundEffects)
  const motionSound = useProject((s) => s.project?.editor.motionSound)
  const overlays = useProject((s) => s.project?.editor.overlays)
  return useMemo(() => allSoundEffects({ soundEffects, motionSound, overlays }, clips, assets), [soundEffects, motionSound, overlays, clips, assets])
}

/**
 * A part of the timeline played in the preview only, on a loop, while a setting is being chosen: one clip
 * (camera move) or the joint after a clip (transition, optionally trying another type). The playhead and
 * narration and music stay where they are; transition auditions can play the joint's whoosh.
 */
export type Audition =
  | { kind: 'clip'; clipId: string }
  | { kind: 'transition'; clipId: string; override?: { transition: TransitionId } }

export const useAudition = create<{
  audition: (Audition & { startedAt: number }) | null
  start(a: Audition): void
  stop(): void
}>((set, get) => ({
  audition: null,
  start: (a) => set({ audition: { ...a, startedAt: performance.now() } }),
  stop: () => {
    if (get().audition) set({ audition: null })
  }
}))

/** The stretch of timeline an audition loops over: the whole clip, or the joint with a little before and after. */
export function auditionWindow(a: Audition, items: TimelineItem[]): { from: number; to: number } | null {
  const i = items.findIndex((it) => it.clip.id === a.clipId)
  if (i < 0) return null
  const it = items[i]
  if (a.kind === 'clip') return { from: it.start, to: it.end }
  const next = items[i + 1]
  if (!next) return null
  const clip = a.kind === 'transition' && a.override ? { ...it.clip, ...a.override } : it.clip
  const sec = Math.min(transitionSecOf(clip), it.end - it.start, next.end - next.start)
  return { from: Math.max(it.start, next.start - 0.8), to: Math.min(next.end, next.start + sec + 0.8) }
}

/** Audition only the joint's whoosh; narration, music and the real playhead remain untouched. */
export function useTransitionSoundAudition(audition: Audition | null, t: number, items: TimelineItem[], editor: EditorSettings, assets: Record<string, Asset>, total: number): void {
  const audio = useRef(new Map<string, HTMLAudioElement>())
  const effects = useMemo(() => {
    if (audition?.kind !== 'transition') return []
    const clips = items.map((it) => it.clip.id === audition.clipId && audition.override ? { ...it.clip, ...audition.override } : it.clip)
    const i = clips.findIndex((c) => c.id === audition.clipId)
    const next = clips[i + 1]
    const kind = i < 0 ? null : TRANSITION_SOUNDS[clips[i].transition]
    if (!next || !kind) return []
    const key = `transition:${clips[i].id}:${next.id}`
    return allSoundEffects(editor, clips, assets).flatMap((e) => {
      const asset = assets[e.assetId]
      // A video event may replace the generated joint cue to avoid two whooshes at the same moment.
      const joint = e.auto?.key === key || (e.auto && asset?.meta.motionSound === kind && Math.abs(e.startMs - items[i + 1].start * 1000) < 120)
      const span = joint && asset ? soundEffectSpan(e, asset.durationMs, total) : null
      return span ? [{ effect: e, asset, span }] : []
    })
  }, [audition, items, editor.motionSound, editor.soundEffects, assets, total])
  useEffect(() => {
    const map = audio.current
    for (const e of effects) {
      const a = new Audio(e.asset.url)
      a.preload = 'auto'
      map.set(e.effect.id, a)
    }
    return () => {
      for (const a of map.values()) a.pause()
      map.clear()
    }
  }, [effects])
  useEffect(() => {
    for (const e of effects) {
      const a = audio.current.get(e.effect.id)
      if (!a) continue
      if (t >= e.span.startSec && t < e.span.endSec) {
        const target = e.span.inSec + t - e.span.startSec
        a.volume = Math.min(1, Math.pow(10, e.span.volumeDb / 20) * audioEnvelope(e.span, t))
        if (a.paused) {
          a.currentTime = target
          void a.play().catch(() => {})
        } else if (Math.abs(a.currentTime - target) > 0.15) a.currentTime = target
      } else a.pause()
    }
  }, [effects, t])
}

/** The caption chunk picked on the timeline for editing: its voice asset and first word. */
export const useCaptionUi = create<{ selected: { key: string; from: number } | null; select(s: { key: string; from: number } | null): void }>(
  (set) => ({
    selected: null,
    select: (s) => set({ selected: s })
  })
)

// Overlay edits read the store at call time, so rapid drags never work from a stale list.
const overlaysNow = (): Overlay[] => useProject.getState().project?.editor.overlays ?? []

export function addOverlay(o: Overlay): void {
  useProject.getState().updateEditor({ overlays: [...overlaysNow(), o] })
  useOverlayUi.getState().select(o.id)
}

export function updateOverlay(id: string, patch: Partial<Overlay>): void {
  // Moving a picture in time unpins it from its sentence; otherwise the pin would pull it straight back.
  const unpin = 'start' in patch ? { cue: undefined } : {}
  useProject.getState().updateEditor({ overlays: overlaysNow().map((o) => (o.id === id ? ({ ...o, ...patch, ...(o.kind === 'image' ? unpin : {}) } as Overlay) : o)) })
}

export function removeOverlay(id: string): void {
  useProject.getState().updateEditor({ overlays: overlaysNow().filter((o) => o.id !== id) })
  if (useOverlayUi.getState().selectedId === id) useOverlayUi.getState().select(null)
}

export function useTimeline(): { items: TimelineItem[]; total: number; chunks: CaptionChunk[]; cueClips: (CueClip & { words: WordTiming[] })[] } {
  const clips = useProject((s) => s.clips)
  const assets = useProject((s) => s.assets)
  const captionWords = useProject((s) => (s.project ? captionWordsOf(s.project.editor) : undefined))
  return useMemo(() => {
    let acc = 0
    const items = clips.map((clip, index) => {
      const start = acc
      acc += clip.durationMs / 1000
      const video = clip.videoAssetId ? (assets[clip.videoAssetId] ?? null) : null
      const audio = clip.audioAssetId ? (assets[clip.audioAssetId] ?? null) : null
      // Picture changes land in pauses of the voice, as in the export.
      const words = audio ? clipCaptionWords(clip, audio.meta.words ?? [], audio.durationMs ?? UNKNOWN_AUDIO_MS).words : []
      // A single AI video plays on its own (Frame); with further pictures it is picture 1 of the sequence.
      const single = clip.motionType === 'video' && video && !usesShots(clip)
      const shots = single ? [] : clipShots(clip, words).map((s) => ({ ...s, asset: assets[s.assetId] ?? null }))
      return {
        clip,
        index,
        start,
        end: acc,
        image: clip.imageAssetId ? (assets[clip.imageAssetId] ?? null) : null,
        video,
        audio,
        shots
      }
    })
    // Captions follow each clip's voice as trimmed and placed on the timeline (as in the export).
    const spoken = items.map((it) => {
      if (!it.audio) return { start: it.start, words: [] }
      const shown = clipCaptionWords(it.clip, it.audio.meta.words ?? [], it.audio.durationMs ?? UNKNOWN_AUDIO_MS)
      return { start: it.start, words: shown.words, key: it.audio.id, offset: shown.offset }
    })
    const chunks = timelineChunks(spoken, captionWords)
    // The same words pin pictures to sentences (resolveOverlayCues), as the export does.
    const cueClips = spoken.map((s, i) => ({ id: items[i].clip.id, start: s.start, words: s.words }))
    return { items, total: acc, chunks, cueClips }
  }, [clips, assets, captionWords])
}

/** The project's overlays with sentence-pinned pictures moved to where their sentence is spoken now. */
export function useOverlays(): Overlay[] {
  const overlays = useProject((s) => s.project?.editor.overlays)
  const { cueClips } = useTimeline()
  return useMemo(() => resolveOverlayCues(overlays ?? [], cueClips), [overlays, cueClips])
}

/** An audio length to assume when an older asset never recorded its duration. */
export const UNKNOWN_AUDIO_MS = 10 * 60 * 1000

/** Where a clip's voice plays on the timeline, in seconds, and where in its file it starts. */
export function voiceWindow(it: TimelineItem): { from: number; to: number; inSec: number } | null {
  if (!it.audio) return null
  const span = voiceSpan(it.clip, it.audio.durationMs ?? UNKNOWN_AUDIO_MS)
  const from = it.start + span.startMs / 1000
  return { from, to: from + span.playMs / 1000, inSec: span.inMs / 1000 }
}

export function itemAt(items: TimelineItem[], t: number): number {
  if (!items.length) return -1
  const i = items.findIndex((it) => t >= it.start && t < it.end)
  return i === -1 ? items.length - 1 : i
}

const dbToGain = (db: number): number => Math.pow(10, db / 20)

/**
 * Drives the clock and keeps narration and music audio in step with it. An audio element cannot play louder
 * than its file, so when a volume is raised above 0 dB everything is scaled down together: the preview gets
 * quieter overall but keeps the balance the export will have.
 */
export function usePlaybackEngine(
  items: TimelineItem[],
  total: number,
  music: Asset | null,
  musicDb: number,
  /** The music's dip over time (shared/ducking.ts), the same curve the export applies. */
  duck: DuckPoint[],
  voiceDb = 0,
  musicRange: { startSec: number; endSec: number; inSec: number } = { startSec: 0, endSec: Infinity, inSec: 0 },
  fades: { fadeInSec: number; fadeOutSec: number } = { fadeInSec: 0, fadeOutSec: 0 },
  effects: PlaybackEffect[] = NO_EFFECTS,
  /** A Roblox Story's gameplay sound (shared/gameplay.ts): its file, level, in-point and length. */
  bed: { url: string; db: number; inMs: number; durationMs: number | null } | null = null
): void {
  const voices = useRef(new Map<string, HTMLAudioElement>())
  const musicEl = useRef<HTMLAudioElement | null>(null)
  const bedEl = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    bedEl.current?.pause()
    if (!bed?.url) {
      bedEl.current = null
      return
    }
    const a = new Audio(bed.url)
    a.preload = 'auto'
    bedEl.current = a
    return () => a.pause()
  }, [bed?.url])
  const effectEls = useRef(new Map<string, { url: string; audio: HTMLAudioElement }>())

  useEffect(() => {
    const map = effectEls.current
    const keep = new Set(effects.map((e) => e.id))
    for (const [id, entry] of map) if (!keep.has(id)) {
      entry.audio.pause()
      map.delete(id)
    }
  }, [effects])
  useEffect(() => () => {
    for (const entry of effectEls.current.values()) entry.audio.pause()
    effectEls.current.clear()
  }, [])

  useEffect(() => {
    const map = voices.current
    const keep = new Set<string>()
    for (const it of items) {
      if (!it.audio) continue
      const key = `${it.clip.id}|${it.audio.id}`
      keep.add(key)
      // The same voice plays from another file once a narrator effect is picked or its files are ready (and the plain
      // file again for "natural"); an element kept from before would go on playing the old one.
      const loaded = map.get(key)
      if (loaded && loaded.getAttribute('src') !== it.audio.url) {
        loaded.pause()
        map.delete(key)
      }
      if (!map.has(key)) {
        const a = new Audio(it.audio.url)
        a.preload = 'auto'
        map.set(key, a)
      }
    }
    for (const [id, a] of map) {
      if (!keep.has(id)) {
        a.pause()
        map.delete(id)
      }
    }
  }, [items])

  useEffect(() => {
    musicEl.current?.pause()
    if (!music) {
      musicEl.current = null
      return
    }
    const m = new Audio(music.url)
    m.loop = true
    m.preload = 'auto'
    musicEl.current = m
    return () => m.pause()
  }, [music?.id])

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const voiceGain = (it: TimelineItem): number => dbToGain(voiceDb + (it.clip.voiceGainDb ?? 0))
    const loudest = Math.max(1, dbToGain(musicDb), ...(bed ? [dbToGain(bed.db)] : []), ...effects.map((e) => dbToGain(e.span.volumeDb)), ...items.filter((it) => it.audio).map(voiceGain))
    const sync = (t: number, playing: boolean): void => {
      items.forEach((it) => {
        const w = voiceWindow(it)
        if (!w || !it.audio) return
        const a = voices.current.get(`${it.clip.id}|${it.audio.id}`)
        if (!a) return
        a.volume = Math.min(1, voiceGain(it) / loudest)
        // The voice as trimmed and placed in its clip; it stops at the clip's end.
        const target = w.inSec + (t - w.from)
        if (playing && t >= w.from && t < w.to) {
          if (a.paused) {
            a.currentTime = target
            void a.play().catch(() => {})
          } else if (Math.abs(a.currentTime - target) > 0.3) a.currentTime = target
        } else if (!a.paused) a.pause()
      })
      const m = musicEl.current
      if (m) {
        m.volume = Math.min(1, (dbToGain(musicDb) * audioEnvelope({ ...musicRange, ...fades }, t) * dbToGain(duckDbAt(duck, t))) / loudest)
        if (playing && t >= musicRange.startSec && t < musicRange.endSec) {
          const raw = musicRange.inSec + (t - musicRange.startSec)
          const target = m.duration ? raw % m.duration : raw
          if (m.paused) {
            m.currentTime = target
            void m.play().catch(() => {})
          } else if (Math.abs(m.currentTime - target) > 0.4 && m.duration - Math.abs(m.currentTime - target) > 0.4) m.currentTime = target
        } else if (!m.paused) m.pause()
      }
      const g = bedEl.current
      if (g && bed) {
        g.volume = Math.min(1, (bed.db <= -60 ? 0 : dbToGain(bed.db) * dbToGain(duckDbAt(duck, t))) / loudest)
        if (playing) {
          const target = gameplaySourceSec(bed, bed.durationMs, t)
          if (g.paused) {
            g.currentTime = target
            void g.play().catch(() => {})
          } else if (Math.abs(g.currentTime - target) > 0.4) g.currentTime = target
        } else if (!g.paused) g.pause()
      }
      for (const e of effects) {
        let entry = effectEls.current.get(e.id)
        if (t < e.span.startSec - EFFECT_LOAD_AHEAD_SEC || t >= e.span.endSec + 0.5) {
          if (entry) {
            entry.audio.pause()
            effectEls.current.delete(e.id)
          }
          continue
        }
        if (entry?.url !== e.asset.url) {
          entry?.audio.pause()
          const created = new Audio(e.asset.url)
          created.preload = 'auto'
          entry = { url: e.asset.url, audio: created }
          effectEls.current.set(e.id, entry)
        }
        const a = entry!.audio
        a.volume = Math.min(1, dbToGain(e.span.volumeDb) * audioEnvelope(e.span, t) / loudest)
        if (playing && t >= e.span.startSec && t < e.span.endSec) {
          const target = e.span.inSec + t - e.span.startSec
          if (a.paused) {
            a.currentTime = target
            void a.play().catch(() => {})
          } else if (Math.abs(a.currentTime - target) > 0.15) a.currentTime = target
        } else if (!a.paused) a.pause()
      }
    }
    const tick = (now: number): void => {
      const s = usePlayback.getState()
      if (s.playing) {
        const t = s.t + (now - last) / 1000
        if (t >= total) usePlayback.setState({ t: total, playing: false })
        else usePlayback.setState({ t })
      }
      last = now
      const st = usePlayback.getState()
      sync(st.t, st.playing)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      for (const a of voices.current.values()) a.pause()
      musicEl.current?.pause()
      bedEl.current?.pause()
      for (const entry of effectEls.current.values()) entry.audio.pause()
    }
  }, [bed?.url, bed?.db, bed?.inMs, bed?.durationMs, items, total, musicDb, duck, voiceDb, musicRange.startSec, musicRange.endSec, musicRange.inSec, fades.fadeInSec, fades.fadeOutSec, effects])

  useEffect(() => () => usePlayback.setState({ playing: false }), [])
}
