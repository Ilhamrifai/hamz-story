import { useEffect, useMemo, useRef, useState } from 'react'
import { replaceCaptionWords } from '@shared/captions'
import { overlayEnd } from '@shared/overlays'
import { musicSpan } from '@shared/timeline'
import { musicFades, soundEffectLanes, soundEffectSpan } from '@shared/audioMix'
import { removeSoundEffect } from '@shared/motionSound'
import { duckPoints, musicDuckSpans, soundKindOf } from '@shared/ducking'
import { confirmDialog, cx } from '../../components/ui'
import { clipNumber, errorText } from '../../lib/format'
import { useVoiceFxUrls } from '../../lib/useVoiceFx'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'
import {
  removeOverlay,
  useAllSoundEffects,
  useAudition,
  useCaptionUi,
  useOverlayUi,
  useOverlays,
  usePlayback,
  usePlaybackEngine,
  useSoundEffectUi,
  useTimeline,
  voiceWindow,
  type TimelineItem
} from './editor/engine'
import { INSPECTOR_TABS, Inspector, type InspectorTab } from './editor/Inspector'
import { gameplayBackground } from '@shared/gameplay'
import { Player } from './editor/Player'
import { Timeline, overlayLanes, type TimelinePick, type TimelineSelection } from './editor/Timeline'

export function EditorStep() {
  const { project, assets, selectedClipId, select, clips, updateClip, updateEditor, removeClip, flush, load } = useProject()
  const { toast } = useApp()
  const { items, total, chunks } = useTimeline()
  // A Roblox Story opens on its gameplay background, which every clip shows.
  const [tab, setTab] = useState<InspectorTab>(project?.editor.gameplay ? 'latar' : 'klip')
  /** The clip whose transition into the next clip the Transisi panel shows. */
  const [transitionId, setTransitionId] = useState<string | null>(null)
  const selectedOverlayId = useOverlayUi((s) => s.selectedId)
  const selectOverlay = useOverlayUi((s) => s.select)
  const captionSel = useCaptionUi((s) => s.selected)
  const selectCaption = useCaptionUi((s) => s.select)
  const music = project?.editor.musicAssetId ? (assets[project.editor.musicAssetId] ?? null) : null
  const musicRange = project ? musicSpan(project.editor, total) : undefined
  const effectId = useSoundEffectUi((s) => s.selectedId)
  const selectEffect = useSoundEffectUi((s) => s.select)
  const allEffects = useAllSoundEffects()
  const effects = useMemo(() => allEffects.flatMap((e) => {
    const asset = assets[e.assetId]
    const span = asset?.kind === 'audio' ? soundEffectSpan(e, asset.durationMs, total) : null
    return span && asset ? [{ id: e.id, asset, span, auto: !!e.auto }] : []
  }), [allEffects, assets, total])
  const duckCurve = useMemo(() => duckPoints(musicDuckSpans({
    voices: items.flatMap((it) => { const w = voiceWindow(it); return w && w.to > w.from ? [{ start: w.from, end: w.to }] : [] }),
    effects: effects.map((e) => ({ start: e.span.startSec, end: e.span.endSec, kind: soundKindOf(e.asset) })),
    duckVoice: project?.editor.duckMusic ?? true,
    duckAmbience: project?.editor.duckAmbience ?? true
  })), [items, effects, project?.editor.duckMusic, project?.editor.duckAmbience])
  // Renders from before motion sounds existed, and copies that arrived without the sound files, catch up here.
  const projectId = project?.id
  useEffect(() => {
    if (projectId) void window.api.assets.prepareMotionSounds(projectId).catch((e) => console.warn('[motion sounds]', errorText(e)))
  }, [projectId])
  // With a narrator effect, the preview plays the rendered voices (the same files the export mixes).
  const fxUrls = useVoiceFxUrls(
    project?.id,
    project?.editor.voiceFx,
    items.flatMap((it) => (it.audio ? [it.audio.id] : []))
  )
  const playItems = useMemo(
    () => items.map((it) => (it.audio && fxUrls[it.audio.id] ? { ...it, audio: { ...it.audio, url: fxUrls[it.audio.id] } } : it)),
    [items, fxUrls]
  )
  const bgSetting = project ? gameplayBackground(project.editor) : null
  const bgAsset = bgSetting ? assets[bgSetting.assetId] : undefined
  const gameplayBed = useMemo(
    () => (bgSetting && bgAsset?.meta.hasAudio === true ? { url: bgAsset.url, db: bgSetting.volumeDb, inMs: bgSetting.inMs, durationMs: bgAsset.durationMs } : null),
    [bgSetting?.volumeDb, bgSetting?.inMs, bgAsset?.url, bgAsset?.durationMs, bgAsset?.meta.hasAudio]
  )
  usePlaybackEngine(
    playItems,
    total,
    music,
    project?.editor.musicVolumeDb ?? -18,
    duckCurve,
    project?.editor.voiceVolumeDb ?? 0,
    musicRange,
    musicFades(project?.editor ?? {}, musicRange ? musicRange.endSec - musicRange.startSec : 0),
    effects,
    gameplayBed
  )

  // Keyboard actions use the latest handlers, which are set on every render below.
  const actions = useRef({ split: async (): Promise<void> => {}, remove: async (): Promise<void> => {} })
  const deleting = useRef(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement
      const tag = el?.tagName
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el?.isContentEditable
      if (typing || document.querySelector('[role="dialog"]')) return
      if (e.code === 'Space') {
        e.preventDefault()
        const s = usePlayback.getState()
        if (!s.playing && s.t >= total - 0.05) s.seek(0)
        s.toggle()
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        void actions.current.remove()
      } else if ((e.key === 's' || e.key === 'S') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        void actions.current.split()
      } else if ((e.key === 'b' || e.key === 'B') && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        void actions.current.split()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [total])

  // A preview loop ends as soon as the real playback is used: play, or a move of the playhead.
  useEffect(
    () =>
      usePlayback.subscribe((s, p) => {
        if (s.t !== p.t || (s.playing && !p.playing)) useAudition.getState().stop()
      }),
    []
  )
  // ... and when the panel switches to something else. Cleanup runs before the next panel starts its own loop.
  useEffect(() => () => useAudition.getState().stop(), [tab, selectedClipId, transitionId])

  const overlays = useOverlays()
  /** What "Potong" cuts at the playhead: the selected overlay when the playhead is inside it, else the clip there. */
  const splitTarget = (t: number): { kind: 'overlay'; id: string } | { kind: 'effect'; id: string } | { kind: 'clip'; item: TimelineItem } | null => {
    // A motion sound is one short event: the cut goes to the clip under it.
    if (tab === 'musik' && effectId && !effects.find((x) => x.id === effectId)?.auto) {
      const e = effects.find((x) => x.id === effectId)
      return e && t > e.span.startSec + 0.1 && t < e.span.endSec - 0.1 ? { kind: 'effect', id: e.id } : null
    }
    if (tab === 'overlay' && selectedOverlayId) {
      const o = overlays.find((x) => x.id === selectedOverlayId)
      if (o && t > o.start + 0.1 && t < overlayEnd(o, total) - 0.1) return { kind: 'overlay', id: o.id }
    }
    const item = items.find((it) => t > it.start + 0.3 && t < it.end - 0.3)
    return item ? { kind: 'clip', item } : null
  }
  const canSplit = usePlayback((s) => splitTarget(s.t) !== null)

  if (!project) return null
  const selIndex = clips.findIndex((c) => c.id === selectedClipId)
  const sel = selIndex >= 0 ? clips[selIndex] : null

  // Every extra overlay row makes the timeline taller, up to about half the window.
  const timelineHeight = 368 + (Math.max(1, overlayLanes(overlays, total).length) - 1
    + Math.max(0, soundEffectLanes(allEffects, assets, total).length - 1)) * 38

  // The timeline marks whatever the open panel is editing, so only one thing ever looks selected.
  const selection = ((): TimelineSelection => {
    if (tab === 'klip' && selectedClipId) return { kind: 'clip', id: selectedClipId }
    if (tab === 'suara' && selectedClipId) return { kind: 'voice', id: selectedClipId }
    if (tab === 'transisi' && transitionId) return { kind: 'transition', id: transitionId }
    if (tab === 'caption' && captionSel) return { kind: 'caption', key: captionSel.key, from: captionSel.from }
    if (tab === 'musik' && effectId && allEffects.some((e) => e.id === effectId)) return { kind: 'effect', id: effectId }
    if (tab === 'musik' && music) return { kind: 'music' }
    if (tab === 'overlay' && selectedOverlayId) return { kind: 'overlay', id: selectedOverlayId }
    return null
  })()

  const onSplit = async (): Promise<void> => {
    const t = usePlayback.getState().t
    const target = splitTarget(t)
    if (!target) return
    useAudition.getState().stop()
    if (target.kind === 'effect') {
      const at = Math.round(t * 1000)
      const second = crypto.randomUUID()
      updateEditor({ soundEffects: (project.editor.soundEffects ?? []).flatMap((e) => {
        if (e.id !== target.id) return [e]
        const elapsed = at - e.startMs
        return [{ ...e, durationMs: elapsed, fadeOutMs: 0 }, { ...e, id: second, startMs: at, inMs: e.inMs + elapsed, durationMs: e.durationMs - elapsed, fadeInMs: 0 }]
      }) })
      selectEffect(second)
      return
    }
    if (target.kind === 'overlay') {
      const at = Math.round(t * 100) / 100
      const second = crypto.randomUUID()
      updateEditor({
        // Both halves lose their sentence pin: each now has its own place in time.
        overlays: overlays.flatMap((o) => (o.id === target.id ? [{ ...o, end: at, cue: undefined }, { ...o, id: second, start: at, cue: undefined }] : [o]))
      })
      selectOverlay(second)
      return
    }
    try {
      await flush()
      const bundle = await window.api.clips.split(target.item.clip.id, Math.round((t - target.item.start) * 1000))
      load(bundle)
      const i = bundle.clips.findIndex((c) => c.id === target.item.clip.id)
      const next = bundle.clips[i + 1]
      if (next) {
        select(next.id)
        setTab('klip')
      }
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const onDelete = async (): Promise<void> => {
    if (!selection || deleting.current) return
    deleting.current = true
    useAudition.getState().stop()
    try {
      if (selection.kind === 'clip') {
        const i = clips.findIndex((c) => c.id === selection.id)
        if (i < 0) return
        const ok = await confirmDialog({
          title: `Hapus klip ${clipNumber(i)}?`,
          body: `“${clips[i].title}” dihapus dari video, termasuk naskah, gambar, dan suaranya. Klip setelahnya bergeser maju.`,
          confirm: 'Hapus klip'
        })
        if (ok) removeClip(selection.id)
      } else if (selection.kind === 'voice') {
        await flush()
        await window.api.clips.detachVoice(selection.id)
      } else if (selection.kind === 'caption') {
        const chunk = chunks.find((c) => c.source?.key === selection.key && c.source.from === selection.from)
        const asset = assets[selection.key]
        if (chunk?.source && asset) {
          await window.api.assets.setWords(asset.id, replaceCaptionWords(asset.meta.words ?? [], chunk.source.from, chunk.source.count, ''))
          selectCaption(null)
        }
      } else if (selection.kind === 'music') updateEditor({ musicAssetId: null })
      else if (selection.kind === 'effect') {
        const effect = allEffects.find((e) => e.id === selection.id)
        if (effect) updateEditor(removeSoundEffect(project.editor, effect))
        selectEffect(null)
      }
      else if (selection.kind === 'overlay') removeOverlay(selection.id)
      else if (selection.kind === 'transition') updateClip(selection.id, { transition: 'cut' })
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      deleting.current = false
    }
  }
  actions.current = { split: onSplit, remove: onDelete }

  const onPick = (p: TimelinePick): void => {
    if (p.kind === 'clip' || p.kind === 'voice') {
      select(p.id)
      setTab(p.kind === 'clip' ? 'klip' : 'suara')
    } else if (p.kind === 'caption') {
      if (p.chunk.source) selectCaption({ key: p.chunk.source.key, from: p.chunk.source.from })
      setTab('caption')
    } else if (p.kind === 'music' || p.kind === 'effect') {
      selectEffect(p.kind === 'effect' ? p.id : null)
      setTab('musik')
    }
    else if (p.kind === 'transition') {
      setTransitionId(p.id)
      setTab('transisi')
    } else {
      selectOverlay(p.id)
      setTab('overlay')
    }
  }

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)]" style={{ gridTemplateRows: `minmax(0,1fr) min(${timelineHeight}px, 46vh)` }}>
      <div className="grid min-h-0 grid-cols-[84px_minmax(0,1fr)_360px]">
        <nav aria-label="Panel editor" className="scroll-thin flex min-h-0 flex-col items-center gap-1 overflow-y-auto border-r border-line bg-surface py-3">
          {INSPECTOR_TABS.filter((t) => !t.gameplay || !!project.editor.gameplay).map((t) => {
            const Icon = t.icon
            const on = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                title={t.id === 'musik' ? 'Musik & efek suara' : t.label}
                onClick={() => setTab(t.id)}
                className={cx(
                  'flex h-[62px] w-[68px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl text-xs',
                  on ? 'border-[1.5px] border-ink bg-sun-soft font-semibold text-ink' : 'font-medium text-ink-2 hover:bg-sand'
                )}
              >
                <Icon className="size-5" />
                {t.label}
              </button>
            )
          })}
        </nav>
        <Player
          items={items}
          total={total}
          chunks={chunks}
          aspect={project.aspectRatio}
          editor={project.editor}
          assets={assets}
          editOverlays={tab === 'overlay'}
          editCrop={tab === 'klip'}
          editCaption={tab === 'caption'}
        />
        <Inspector tab={tab} clip={sel} index={selIndex} total={total} transitionId={transitionId} />
      </div>
      <Timeline
        items={items}
        chunks={project.editor.captionStyle === 'none' ? [] : chunks}
        music={music}
        total={total}
        editor={project.editor}
        assets={assets}
        selection={selection}
        onPick={onPick}
        canSplit={canSplit}
        canDelete={!!selection}
        onSplit={() => void onSplit()}
        onDelete={() => void onDelete()}
      />
    </div>
  )
}
