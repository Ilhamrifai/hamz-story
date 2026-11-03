import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Check, Copy, Download, Eye, EyeOff, Film, ImagePlus, Lightbulb, Lock, Plus, Redo2, Save, Scissors, Sparkles, Trash2, Undo2, Unlock, Upload, Zap } from 'lucide-react'
import { CAPTION_FONTS, getCaptionFont } from '@shared/captions'
import { TEXT_COLORS } from '@shared/overlays'
import { thumbnailBackgrounds, thumbnailLayers, thumbnailVersions } from '@shared/thumbnails'
import { animationPoster } from '@shared/animation'
import type { Asset, ThumbnailDesign, ThumbnailFormat, ThumbnailIdea, ThumbnailPhoto, ThumbnailText } from '@shared/types'
import { AutoTextarea } from '../../components/AutoTextarea'
import { CharacterAvatar } from '../../components/CharacterAvatar'
import { Select } from '../../components/Select'
import { Button, IconButton, Progress, Segmented, Switch, cx, inputCls } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useElapsed, useVisualsProgress } from '../../lib/progress'
import { useThumbnailHistory } from '../../lib/useThumbnailHistory'
import {
  THUMB_SIZES,
  defaultThumbnailDesign,
  drawThumbnail,
  drawThumbnailGuides,
  loadThumbnailFonts,
  newThumbnailPhoto,
  newThumbnailText,
  resizeHandles,
  renderThumbnail,
  thumbnailBoxes,
  twoLines,
  viralThumbnailTexts,
  type PhotoImages,
  type TextBox
} from '../../lib/thumbnail'
import { useApp } from '../../store/app'
import { isRunning, useProject } from '../../store/project'

const OUTLINES: { value: string | null; label: string }[] = [
  { value: '#1F1D1A', label: 'Garis tepi hitam' },
  { value: '#FFFFFF', label: 'Garis tepi putih' },
  { value: '#E4572E', label: 'Garis tepi oranye' },
  { value: null, label: 'Tanpa garis tepi' }
]

// Pictures drawn on the canvas come in as data URLs (see assetDataUrl), loaded once per asset.
const images = new Map<string, HTMLImageElement>()
const loadingImages = new Map<string, Promise<HTMLImageElement>>()

function loadAssetImage(assetId: string): Promise<HTMLImageElement> {
  const cached = images.get(assetId)
  if (cached) return Promise.resolve(cached)
  const pending = loadingImages.get(assetId)
  if (pending) return pending
  const task = window.api.assets.dataUrl(assetId).then(
    (url) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image()
        el.onload = () => {
          images.set(assetId, el)
          resolve(el)
        }
        el.onerror = reject
        el.src = url
      })
  ).finally(() => loadingImages.delete(assetId))
  loadingImages.set(assetId, task)
  return task
}

/** The loaded pictures of the thumbnail's photos; each appears as soon as it has loaded. */
function useAssetImages(ids: string[]): PhotoImages {
  const key = [...new Set(ids)].sort().join(',')
  const [pics, setPics] = useState<PhotoImages>({})
  useEffect(() => {
    let alive = true
    for (const id of key ? key.split(',') : []) {
      void loadAssetImage(id)
        .then((img) => alive && setPics((p) => (p[id] === img ? p : { ...p, [id]: img })))
        .catch(() => {})
    }
    return () => {
      alive = false
    }
  }, [key])
  return pics
}

const PHOTO_BORDERS: { value: string | null; label: string }[] = [
  { value: '#FFFFFF', label: 'Bingkai putih' },
  { value: '#FFD400', label: 'Bingkai kuning' },
  { value: '#E4572E', label: 'Bingkai oranye' },
  { value: '#1F1D1A', label: 'Bingkai hitam' },
  { value: null, label: 'Tanpa bingkai' }
]

function useAssetImage(assetId: string | null): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(assetId ? (images.get(assetId) ?? null) : null)
  useEffect(() => {
    if (!assetId) return setImg(null)
    const cached = images.get(assetId)
    if (cached) return setImg(cached)
    setImg(null)
    let alive = true
    void loadAssetImage(assetId)
      .then((el) => { if (alive) setImg(el) })
      .catch(() => alive && setImg(null))
    return () => {
      alive = false
    }
  }, [assetId])
  return img
}

function AssetPreview({ asset }: { asset: Asset }) {
  const poster = animationPoster(asset)
  const frame = useAssetImage(asset.kind === 'video' && !poster ? asset.id : null)
  const url = asset.kind === 'video' ? poster ?? frame?.src : asset.url
  return <>
    {url && <img src={url} alt="" className="size-full object-cover" loading="lazy" />}
    {asset.kind === 'video' && <span className="absolute bottom-0.5 right-0.5 rounded bg-ink/80 p-0.5 text-paper"><Film className="size-3" /></span>}
  </>
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 border-b border-line px-5 py-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        {action}
      </div>
      {children}
    </section>
  )
}

function Slider({ label, value, min, max, step, onChange, format }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format: (v: number) => string }) {
  return (
    <label className="flex items-center gap-3 text-[13px]">
      <span className="w-24 shrink-0 text-ink-2">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} className="flex-1" />
      <span className="w-12 text-right font-mono text-xs">{format(value)}</span>
    </label>
  )
}

function Swatch({ color, on, label, onClick }: { color: string | null; on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      onClick={onClick}
      className={cx('flex size-8 items-center justify-center rounded-full border', on ? 'border-2 border-accent' : 'border-line-2')}
      style={{ background: color ?? 'transparent' }}
    >
      {color === null && <span className="h-[2px] w-5 rotate-45 bg-bad-ink" />}
      {on && color !== null && <Check className={cx('size-4', color === '#FFFFFF' || color === '#FFD43B' ? 'text-ink' : 'text-paper')} />}
    </button>
  )
}

type DesignKey = 'thumbnail' | 'shortsThumbnail'

const portrait = (a: Asset): boolean => (a.height ?? 0) > (a.width ?? 0)

/**
 * Step 5: a YouTube thumbnail from a clip picture or a new one, with big title text the user can drag. A 16:9
 * project also gets a 9:16 one for its Shorts cut (Shorts tab); a 9:16 project's only thumbnail is the Shorts one.
 */
export function ThumbnailStep() {
  const { project, clips, characters, assets, jobs, updateEditor, upsertJob, addAsset, flush } = useProject()
  const { toast } = useApp()
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ id: string; dx: number; dy: number; mode: 'move' | 'resize'; box: TextBox; size: number; anchor?: { x: number; y: number }; corner?: { x: number; y: number } } | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [prompt, setPrompt] = useState('')
  const [charIds, setCharIds] = useState<string[]>([])
  const [ideas, setIdeas] = useState<ThumbnailIdea[] | null>(null)
  const [busy, setBusy] = useState<'ideas' | 'save' | null>(null)
  // A background job fills the design it was started from, even when the user switched tabs meanwhile.
  const [jobTarget, setJobTarget] = useState<{ id: string; key: DesignKey } | null>(null)
  const [fontsLoaded, setFontsLoaded] = useState(0)
  const [tab, setTab] = useState<ThumbnailFormat>('video')
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({})
  const [wordIndex, setWordIndex] = useState<number | null>(null)
  const [cutting, setCutting] = useState(false)
  const cuttingRef = useRef(false)
  const cutoutElapsed = useElapsed(cutting)
  const cutoutProgress = useVisualsProgress(project?.id, cutting, 'thumbnailCutout')

  const vertical = project?.aspectRatio === '9:16'
  const formatOf = (k: DesignKey): ThumbnailFormat => (vertical || k === 'shortsThumbnail' ? 'shorts' : 'video')
  const key: DesignKey = !vertical && tab === 'shorts' ? 'shortsThumbnail' : 'thumbnail'
  const activeKeyRef = useRef(key)
  activeKeyRef.current = key
  const format = formatOf(key)
  const { w: W, h: H } = THUMB_SIZES[format]

  const backgrounds = useMemo(() => project ? thumbnailBackgrounds(project.id, clips, assets, format) : [], [project?.id, clips, assets, format])
  const firstImage = backgrounds.find((a) => !!a.clipId)?.id ?? null
  // A Shorts thumbnail starts from a 9:16 picture when the project has one (a clip's 9:16 version).
  const firstPortrait =
    backgrounds.find(portrait)?.id ?? null
  const defaultFor = (k: DesignKey): ThumbnailDesign =>
    defaultThumbnailDesign(project?.title ?? '', (formatOf(k) === 'shorts' ? firstPortrait : null) ?? project?.coverAssetId ?? firstImage, formatOf(k))
  const stored = project?.editor[key]
  const design: ThumbnailDesign = useMemo(
    () => stored ? { ...stored, bgAssetId: stored.bgAssetId ?? defaultFor(key).bgAssetId } : defaultFor(key),
    [stored, key, project?.title, project?.coverAssetId, firstImage, firstPortrait]
  )
  const bg = useAssetImage(design.bgAssetId)
  const writeDesign = (k: DesignKey, next: ThumbnailDesign): void => updateEditor(k === 'thumbnail' ? { thumbnail: next } : { shortsThumbnail: next })
  const history = useThumbnailHistory(`${project?.id}:${key}`, design, (next) => writeDesign(key, next))
  const setDesign = (patch: Partial<ThumbnailDesign>, group?: string): void => history.replace({ ...history.current.current, ...patch }, group ?? (Object.values(patch).length === 1 && typeof Object.values(patch)[0] === 'number' ? Object.keys(patch)[0] : undefined))
  const setText = (id: string, patch: Partial<ThumbnailText>): void => {
    const current = history.current.current
    setDesign({ texts: current.texts.map((t) => t.id === id && !t.locked ? { ...t, ...patch } : t) }, `text:${id}:${Object.keys(patch).join(',')}`)
  }
  const photos = design.photos ?? []
  const pics = useAssetImages(photos.map((p) => p.assetId))
  const selectedPhoto = photos.find((p) => p.id === selectedId) ?? null
  // With a photo picked, no text is selected (its settings would edit the wrong thing).
  const selected = selectedPhoto || selectedId === '' ? null : (design.texts.find((t) => t.id === selectedId) ?? design.texts.find((t) => !t.hidden) ?? null)
  const activeLayer = selectedPhoto ?? selected
  const setPhoto = (id: string, patch: Partial<ThumbnailPhoto>): void =>
    setDesign({ photos: (history.current.current.photos ?? []).map((p) => p.id === id && !p.locked ? { ...p, ...patch } : p) }, `photo:${id}:${Object.keys(patch).join(',')}`)
  const patchLayer = (id: string, patch: { hidden?: boolean; locked?: boolean }): void => setDesign({
    texts: design.texts.map((t) => t.id === id ? { ...t, ...patch } : t),
    photos: photos.map((p) => p.id === id ? { ...p, ...patch } : p)
  }, `layer:${id}:${Object.keys(patch).join(',')}`)
  const duplicate = (): void => {
    if (!activeLayer) return
    const item = { ...structuredClone(activeLayer), id: crypto.randomUUID(), x: Math.min(0.9, activeLayer.x + 0.03), y: Math.min(0.9, activeLayer.y + 0.03), locked: false, hidden: false }
    setDesign({ ...(selectedPhoto ? { photos: [...photos, item as ThumbnailPhoto] } : { texts: [...design.texts, item as ThumbnailText] }), layerOrder: [...thumbnailLayers(design).map((l) => l.item.id), item.id] }, 'duplicate:' + item.id)
    setSelectedId(item.id)
  }
  const removeSelected = (): void => {
    if (!activeLayer || activeLayer.locked) return
    setDesign({ texts: design.texts.filter((t) => t.id !== activeLayer.id), photos: photos.filter((p) => p.id !== activeLayer.id), layerOrder: design.layerOrder?.filter((id) => id !== activeLayer.id) }, 'delete:' + activeLayer.id)
    setSelectedId('')
  }

  useEffect(() => { setWordIndex(null) }, [key, selectedId])
  useEffect(() => { drag.current = null; setGuides({}); history.end() }, [key])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, [contenteditable="true"], [role="dialog"]')) return
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) history.redo(); else history.undo() }
        else if (e.key.toLowerCase() === 'y') { e.preventDefault(); history.redo() }
        else if (e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate() }
      } else if (e.key === 'Delete' && activeLayer) { e.preventDefault(); removeSelected() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [design, selectedId, key])

  const fontKey = design.texts.map((t) => t.font).join(',')
  useEffect(() => {
    void loadThumbnailFonts(design).then(() => setFontsLoaded((n) => n + 1))
  }, [fontKey])

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx) {
      drawThumbnail(ctx, W, H, design, bg, pics, selectedPhoto?.id ?? selected?.id)
      drawThumbnailGuides(ctx, W, H, guides)
    }
  }, [design, bg, pics, selected?.id, selectedPhoto?.id, fontsLoaded, W, H, guides])

  // A finished background job becomes the picture right away.
  const job = jobTarget ? (jobs[jobTarget.id] ?? null) : null
  useEffect(() => {
    if (!jobTarget) return
    if (job?.status === 'done') {
      if (job.resultAssetId) writeDesign(jobTarget.key, { ...(project?.editor[jobTarget.key] ?? defaultFor(jobTarget.key)), bgAssetId: job.resultAssetId })
      toast('success', 'Gambar latar baru siap.')
      setJobTarget(null)
    } else if (job?.status === 'failed' || job?.status === 'canceled') {
      if (job.status === 'failed') toast('error', job.error ?? 'Gagal membuat gambar latar')
      setJobTarget(null)
    }
  }, [job?.status])

  if (!project) return null

  const versions = thumbnailVersions(project, Object.values(assets), format)
  const chosen = versions.find((v) => v.id === design.chosenAssetId) ?? versions[0] ?? null
  const point = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }
  }
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (e.button !== 0) return
    const ctx = e.currentTarget.getContext('2d')
    if (!ctx) return
    const p = point(e)
    const pad = W / e.currentTarget.getBoundingClientRect().width * 10
    const boxes = thumbnailBoxes(ctx, W, H, design, pics)
    const active = boxes.find((b) => b.id === activeLayer?.id)
    if (active && activeLayer && !activeLayer.locked) {
      const handles = resizeHandles(active)
      const index = handles.findIndex((h) => Math.abs(p.x - h.x) <= pad && Math.abs(p.y - h.y) <= pad)
      if (index !== -1) {
        history.begin()
        drag.current = { id: active.id, dx: 0, dy: 0, mode: 'resize', box: active, size: activeLayer.size, anchor: handles[3 - index], corner: handles[index] }
        e.currentTarget.setPointerCapture(e.pointerId)
        return
      }
    }
    const inside = (b: { x0: number; y0: number; x1: number; y1: number }): boolean =>
      p.x >= b.x0 - pad && p.x <= b.x1 + pad && p.y >= b.y0 - pad && p.y <= b.y1 + pad
    const hit = boxes.reverse().find((b) => inside(b) && !thumbnailLayers(design).find((l) => l.item.id === b.id)?.item.locked)
    if (!hit) { setSelectedId(''); return }
    const item = design.texts.find((x) => x.id === hit.id) ?? photos.find((x) => x.id === hit.id)!
    setSelectedId(hit.id)
    history.begin()
    drag.current = { id: hit.id, dx: p.x / W - (hit.x0 + hit.x1) / 2 / W, dy: p.y / H - (hit.y0 + hit.y1) / 2 / H, mode: 'move', box: hit, size: item.size }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const d = drag.current
    const ctx = e.currentTarget.getContext('2d')
    if (!d || !ctx) return
    const p = point(e)
    const current = history.current.current
    const isPhoto = (current.photos ?? []).some((photo) => photo.id === d.id)
    if (d.mode === 'resize' && d.anchor && d.corner) {
      const vx = d.corner.x - d.anchor.x
      const vy = d.corner.y - d.anchor.y
      const wanted = ((p.x - d.anchor.x) * vx + (p.y - d.anchor.y) * vy) / (vx * vx + vy * vy)
      const size = Math.max(isPhoto ? 0.05 : 0.025, Math.min(isPhoto ? 0.95 : 0.32, d.size * wanted))
      const scale = size / d.size
      const patch = { size, x: (d.anchor.x + vx * scale / 2) / W, y: (d.anchor.y + vy * scale / 2) / H }
      if (isPhoto) setPhoto(d.id, patch)
      else setText(d.id, patch)
      return
    }
    // Store the position the drawing will use (the block stays inside the frame), so dragging back has no dead zone.
    const boxes = thumbnailBoxes(ctx, W, H, current, pics)
    const box = boxes.find((b) => b.id === d.id)
    const hw = box ? (box.x1 - box.x0) / 2 / W + 0.01 : 0.02
    const hh = box ? (box.y1 - box.y0) / 2 / H + 0.01 : 0.02
    const keep = (v: number, half: number): number => (half >= 0.5 ? 0.5 : Math.min(1 - half, Math.max(half, v)))
    const snap = (value: number, half: number, axis: 'x' | 'y'): { value: number; line?: number } => {
      if (e.altKey) return { value }
      const targets = [0.05, 0.5, 0.95, ...boxes.filter((b) => b.id !== d.id).flatMap((b) => axis === 'x' ? [b.x0 / W, (b.x0 + b.x1) / 2 / W, b.x1 / W] : [b.y0 / H, (b.y0 + b.y1) / 2 / H, b.y1 / H])]
      let delta = 0.009
      let best = { value } as { value: number; line?: number }
      for (const target of targets) for (const offset of [0, -half + 0.01, half - 0.01]) {
        const distance = Math.abs(target - (value + offset))
        if (distance < delta) { delta = distance; best = { value: target - offset, line: target } }
      }
      return best
    }
    const sx = snap(p.x / W - d.dx, hw, 'x')
    const sy = snap(p.y / H - d.dy, hh, 'y')
    const at = { x: keep(sx.value, hw), y: keep(sy.value, hh) }
    setGuides({ x: at.x === sx.value ? sx.line : undefined, y: at.y === sy.value ? sy.line : undefined })
    if (isPhoto) setPhoto(d.id, at)
    else setText(d.id, at)
  }
  const finishDrag = (): void => { drag.current = null; history.end(); setGuides({}) }

  const askIdeas = async (): Promise<void> => {
    setBusy('ideas')
    try {
      await flush()
      setIdeas(await window.api.story.thumbnailIdeas(project.id))
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(null)
    }
  }

  const applyIdea = (idea: ThumbnailIdea): void => {
    const first = design.texts.find((t) => !t.locked) ?? newThumbnailText('', format === 'shorts' ? 0.2 : 0.3, format)
    const next = { ...first, text: twoLines(idea.text), wordColors: {} }
    setDesign({ texts: design.texts.some((t) => t.id === first.id) ? design.texts.map((t) => t.id === first.id ? next : t) : [...design.texts, next] })
    setSelectedId(first.id)
    setPrompt(idea.prompt)
    setCharIds(characters.filter((c) => idea.characters.some((n) => n.trim().toLowerCase() === c.name.trim().toLowerCase())).map((c) => c.id))
    toast('success', 'Teks dan prompt dari ide sudah dipasang. Klik Buat gambar untuk latarnya, atau pakai gambar klip.')
  }

  const generate = async (): Promise<void> => {
    try {
      await flush()
      const j = await window.api.generate.thumbnail(project.id, prompt, charIds, format === 'shorts' ? '9:16' : '16:9')
      upsertJob(j)
      setJobTarget({ id: j.id, key })
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const importBg = async (): Promise<void> => {
    try {
      const a = await window.api.assets.importThumbnailBackground(project.id)
      if (a) setDesign({ bgAssetId: a.id })
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const save = async (): Promise<void> => {
    setBusy('save')
    try {
      await loadThumbnailFonts(design)
      // A newly selected video can still be decoding when Save is clicked.
      const background = design.bgAssetId ? await loadAssetImage(design.bgAssetId) : null
      // Every photo is drawn into the saved file, also one whose picture had not finished loading on screen.
      await Promise.all(photos.map((p) => loadAssetImage(p.assetId).catch(() => null)))
      const loaded: PhotoImages = Object.fromEntries(photos.map((p) => [p.assetId, images.get(p.assetId)]))
      const a = await window.api.assets.saveThumbnail(project.id, renderThumbnail(design, background, loaded, format), design, format)
      writeDesign(key, { ...history.current.current, chosenAssetId: a.id })
      toast(
        'success',
        key === 'shortsThumbnail'
          ? 'Thumbnail Shorts tersimpan. Klik Unduh untuk memakainya, atau ekspor dengan paket upload (ikut tersimpan sebagai -shorts-thumbnail).'
          : 'Thumbnail tersimpan. Versi ini ikut disimpan di samping video saat ekspor.'
      )
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(null)
    }
  }

  const openVersion = (v: Asset): void => {
    const d = v.meta.design as ThumbnailDesign | undefined
    setDesign({ ...(d ?? design), chosenAssetId: v.id })
    setSelectedId(null)
  }

  const download = async (v: Asset): Promise<void> => {
    try {
      const name = project.title.replace(/[\\/:*?"<>|]+/g, '').trim() || 'thumbnail'
      const saved = await window.api.assets.saveAs(v.id, `${name}-${format === 'shorts' ? 'shorts-' : ''}thumbnail.jpg`)
      if (saved) toast('success', 'Thumbnail tersimpan di komputer.')
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const addPhoto = (assetId: string): void => {
    const p = newThumbnailPhoto(assetId, format)
    // A second photo goes to the other side (below, in a Shorts frame), so it does not land on top of the first.
    const placed = photos.length % 2 === 1 ? { ...p, ...(format === 'shorts' ? { y: 0.74 } : { x: 0.24 }) } : p
    setDesign({ photos: [...photos, placed] })
    setSelectedId(placed.id)
  }

  const importPhoto = async (): Promise<void> => {
    try {
      const a = await window.api.assets.importThumbnailBackground(project.id)
      if (a) addPhoto(a.id)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const addText = (): void => {
    const t = newThumbnailText('Teks baru', format === 'shorts' ? 0.34 : 0.62, format)
    setDesign({ texts: [...design.texts, { ...t, size: format === 'shorts' ? 0.045 : 0.1, font: selected?.font ?? t.font }] })
    setSelectedId(t.id)
  }

  // Replaces the texts, keeping their words: the current title (or the project title) is split into the new lines.
  const applyViral = (): void => {
    const words = design.texts.map((t) => t.text).find((s) => s.trim() && !/^\p{Extended_Pictographic}/u.test(s.trim())) ?? project.title
    const texts = viralThumbnailTexts(words, format)
    setDesign({ texts })
    setSelectedId(texts[0].id)
  }

  const removeBackground = async (photo?: ThumbnailPhoto): Promise<void> => {
    const assetId = photo?.assetId ?? design.bgAssetId
    if (!assetId || photo?.locked || cuttingRef.current) return
    const targetKey = key
    const projectId = project.id
    cuttingRef.current = true
    setCutting(true)
    try {
      const asset = await window.api.assets.removeBackground(assetId)
      if (useProject.getState().project?.id !== projectId) return
      addAsset(asset)
      const latest = useProject.getState().project!.editor[targetKey] ?? design
      if (photo) {
        const stillThere = latest.photos?.find((p) => p.id === photo.id && p.assetId === assetId && !p.locked)
        if (!stillThere) { toast('success', 'Objek tanpa latar tersimpan di daftar gambar.'); return }
      }
      const result: ThumbnailPhoto = photo
        ? { ...latest.photos!.find((p) => p.id === photo.id)!, assetId: asset.id, shape: 'cutout', border: null }
        : { ...newThumbnailPhoto(asset.id, formatOf(targetKey)), shape: 'cutout', border: null }
      const next = { ...latest, photos: photo ? latest.photos!.map((p) => p.id === photo.id ? result : p) : [...(latest.photos ?? []), result] }
      // The request belongs to the format it started in, even if the user changed tabs while it ran.
      if (targetKey === activeKeyRef.current) { history.replace(next); setSelectedId(result.id) }
      else { history.remember(`${projectId}:${targetKey}`, latest); writeDesign(targetKey, next) }
      toast('success', 'Objek tanpa latar siap. Gambar aslinya tetap tersimpan.')
    } catch (error) {
      toast('error', errorText(error))
    } finally {
      cuttingRef.current = false
      setCutting(false)
    }
  }

  const moveLayer = (id: string, direction: -1 | 1): void => {
    const order = thumbnailLayers(design).map((l) => l.item.id)
    const i = order.indexOf(id)
    if (i < 0 || i + direction < 0 || i + direction >= order.length) return
    ;[order[i], order[i + direction]] = [order[i + direction], order[i]]
    setDesign({ layerOrder: order }, `reorder:${id}`)
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_420px]">
      <div className="scroll-thin flex min-h-0 flex-col gap-4 overflow-y-auto px-8 py-6">
        <div className="flex items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <p className="text-[13px] font-semibold text-accent">Langkah 5 dari 5</p>
            <h1 className="font-display text-3xl font-bold">Thumbnail</h1>
            <p className="text-sm text-ink-2">
              Geser teks dan foto langsung di gambar. Ukuran akhir {W}×{H}, di bawah batas 2 MB YouTube.
              {format === 'shorts' && ' Taruh judul di bagian atas: bagian bawah Shorts tertutup judul video dan tombol.'}
            </p>
          </div>
          <Button variant="primary" size="lg" icon={<Save className="size-[18px]" />} loading={busy === 'save'} onClick={() => void save()}>
            {key === 'shortsThumbnail' ? 'Simpan thumbnail Shorts' : 'Simpan thumbnail'}
          </Button>
        </div>
        {!vertical && (
          <Segmented
            value={tab}
            onChange={(v) => {
              setTab(v)
              setSelectedId(null)
            }}
            options={[
              { id: 'video', label: 'Video 16:9' },
              { id: 'shorts', label: 'Shorts 9:16' }
            ]}
            className="self-start"
          />
        )}
        <div className="flex flex-wrap items-center gap-2" aria-label="Alat thumbnail">
          <IconButton label="Urungkan (Ctrl+Z)" disabled={!history.canUndo} onClick={history.undo}><Undo2 className="size-4" /></IconButton>
          <IconButton label="Ulangi (Ctrl+Shift+Z)" disabled={!history.canRedo} onClick={history.redo}><Redo2 className="size-4" /></IconButton>
          <Button size="sm" icon={<Copy className="size-4" />} disabled={!activeLayer} onClick={duplicate}>Duplikat</Button>
          <Button size="sm" icon={<Trash2 className="size-4" />} disabled={!activeLayer || activeLayer.locked} onClick={removeSelected}>Hapus</Button>
          <span className="text-xs text-muted">Tarik sudut untuk mengubah ukuran · Alt untuk geser bebas</span>
        </div>
        <canvas
          key={format}
          ref={canvas}
          width={W}
          height={H}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onLostPointerCapture={finishDrag}
          aria-label="Pratinjau thumbnail"
          className={cx(
            'touch-none cursor-move rounded-xl border-[1.5px] border-ink bg-ink',
            format === 'shorts' ? 'aspect-[9/16] h-[min(72vh,760px)] w-auto shrink-0 self-center' : 'aspect-video w-full'
          )}
        />
        {/* YouTube often shows thumbnails small; this checks the title still reads at that size. */}
        <div className="flex items-start gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted">{format === 'shorts' ? 'Ukuran kecil (rak Shorts)' : 'Ukuran kecil (daftar rekomendasi)'}</span>
            <MiniPreview design={design} bg={bg} pics={pics} fontsLoaded={fontsLoaded} format={format} />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">Versi tersimpan</span>
              {chosen && (
                <Button size="sm" icon={<Download className="size-4" />} onClick={() => void download(chosen)}>
                  Unduh
                </Button>
              )}
            </div>
            {versions.length === 0 ? (
              <p className="text-[13px] text-muted">Belum ada. Klik Simpan thumbnail; versi yang dipilih ikut tersimpan di samping video saat ekspor.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {versions.map((v, i) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => openVersion(v)}
                    title={v.id === chosen?.id ? 'Dipakai saat ekspor' : 'Buka versi ini'}
                    className={cx(
                      'relative overflow-hidden rounded-lg',
                      format === 'shorts' ? 'w-[72px]' : 'w-[132px]',
                      v.id === chosen?.id ? 'border-2 border-accent' : 'border border-line-2 opacity-85 hover:opacity-100'
                    )}
                  >
                    <img src={v.url} alt="" className={cx('w-full object-cover', format === 'shorts' ? 'aspect-[9/16]' : 'aspect-video')} />
                    <span className="absolute left-1 top-1 rounded bg-ink/80 px-1.5 text-[11px] font-semibold text-paper">v{versions.length - i}</span>
                    {v.id === chosen?.id && <span className="absolute bottom-1 right-1 rounded bg-accent px-1.5 text-[11px] font-semibold text-paper">Dipakai</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <aside className="scroll-thin min-h-0 overflow-y-auto border-l border-line bg-surface">
        <Section title="Layer">
          <p className="text-xs text-muted">Layer paling atas tampil di depan. Kunci untuk melindungi posisi dan isinya.</p>
          {thumbnailLayers(design).slice().reverse().map((layer, i, list) => (
            <div key={layer.item.id} className={cx('flex min-w-0 items-center gap-1 rounded-lg border p-1.5', activeLayer?.id === layer.item.id ? 'border-accent bg-accent-soft' : 'border-line-2')}>
              <button type="button" aria-label={`Pilih layer ${layer.kind === 'text' ? layer.item.text : 'foto'}`} onClick={() => setSelectedId(layer.item.id)} className="min-w-0 flex-1 truncate px-1 text-left text-[13px]">
                {layer.kind === 'text' ? layer.item.text.replace(/\n/g, ' ') || 'Teks kosong' : `Foto ${photos.findIndex((p) => p.id === layer.item.id) + 1}`}
              </button>
              <IconButton size={28} label={layer.item.hidden ? 'Tampilkan layer' : 'Sembunyikan layer'} onClick={() => patchLayer(layer.item.id, { hidden: !layer.item.hidden })}>{layer.item.hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}</IconButton>
              <IconButton size={28} label={layer.item.locked ? 'Buka kunci layer' : 'Kunci layer'} onClick={() => patchLayer(layer.item.id, { locked: !layer.item.locked })}>{layer.item.locked ? <Lock className="size-3.5" /> : <Unlock className="size-3.5" />}</IconButton>
              <IconButton size={28} label="Majukan layer" disabled={i === 0 || layer.item.locked} onClick={() => moveLayer(layer.item.id, 1)}><ArrowUp className="size-3.5" /></IconButton>
              <IconButton size={28} label="Mundurkan layer" disabled={i === list.length - 1 || layer.item.locked} onClick={() => moveLayer(layer.item.id, -1)}><ArrowDown className="size-3.5" /></IconButton>
            </div>
          ))}
        </Section>
        <Section
          title="Ide dari AI"
          action={
            <Button size="sm" icon={<Lightbulb className="size-4" />} loading={busy === 'ideas'} onClick={() => void askIdeas()}>
              {ideas ? 'Ide lain' : 'Minta 3 ide'}
            </Button>
          }
        >
          {!ideas && <p className="text-[13px] text-muted">AI membaca naskah lalu mengusulkan teks judul dan gambar latar. Kamu tetap bisa mengubah semuanya.</p>}
          {ideas?.map((idea, i) => (
            <div key={i} className="flex flex-col gap-1.5 rounded-xl border border-line-2 p-3">
              <span className="font-display text-base font-bold uppercase leading-tight">{idea.text}</span>
              {idea.why && <span className="text-[13px] text-ink-2">{idea.why}</span>}
              <span className="line-clamp-2 text-xs text-muted">{idea.prompt}</span>
              <Button size="sm" className="self-start" onClick={() => applyIdea(idea)}>
                Pakai ide ini
              </Button>
            </div>
          ))}
        </Section>

        <Section title="Gambar latar">
          <p className="text-xs text-muted">Pilih visual storyboard atau gambar baru. Ikon video memakai frame pertama klip.</p>
          {backgrounds.length > 0 && (
            <div className="scroll-thin flex gap-2 overflow-x-auto pb-1">
              {backgrounds.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  aria-label={a.kind === 'video' ? 'Pakai frame video ini' : 'Pakai gambar ini'}
                  title={a.kind === 'video' ? 'Pakai frame pertama video' : 'Pakai gambar ini'}
                  aria-pressed={a.id === design.bgAssetId}
                  onClick={() => setDesign({ bgAssetId: a.id })}
                  className={cx('relative h-[54px] w-[96px] shrink-0 overflow-hidden rounded-md', a.id === design.bgAssetId ? 'border-2 border-accent' : 'border border-line-2')}
                >
                  <AssetPreview asset={a} />
                </button>
              ))}
            </div>
          )}
          <AutoTextarea
            minRows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Atau buat gambar baru: Daeng terkejut melihat besi raksasa berkarat di dasar laut, close-up, cahaya dramatis"
            aria-label="Prompt gambar latar"
            className={cx(inputCls, 'py-2.5 text-[13px] leading-relaxed')}
          />
          {characters.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {characters.map((c) => {
                const on = charIds.includes(c.id)
                const sheet = c.sheetAssetId ? assets[c.sheetAssetId] : null
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setCharIds(on ? charIds.filter((x) => x !== c.id) : [...charIds, c.id])}
                    className={cx(
                      'inline-flex h-8 items-center gap-1.5 rounded-full border py-0 pl-1 pr-2.5 text-[13px] font-medium',
                      on ? 'border-ink bg-ink text-paper' : 'border-line-2 bg-surface hover:border-ink-2'
                    )}
                  >
                    <CharacterAvatar name={c.name} sheetUrl={sheet?.url} size={24} />
                    {c.name}
                  </button>
                )
              })}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="accent" icon={<Sparkles className="size-4" />} loading={isRunning(job)} disabled={!prompt.trim()} onClick={() => void generate()}>
              Buat gambar
            </Button>
            <Button size="sm" icon={<Upload className="size-4" />} onClick={() => void importBg()}>
              Impor gambar
            </Button>
          </div>
          {job && isRunning(job) && (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-sun-ink">
                {job.message ?? 'Menunggu antrean'} {Math.round(job.progress * 100)}%
              </span>
              <Progress value={job.progress} />
            </div>
          )}
          <Slider label="Perbesar" value={design.zoom} min={1} max={2.5} step={0.05} onChange={(v) => setDesign({ zoom: v })} format={(v) => `${v.toFixed(2)}×`} />
          <Slider label="Geser kiri–kanan" value={design.focusX} min={0} max={1} step={0.01} onChange={(v) => setDesign({ focusX: v })} format={(v) => `${Math.round(v * 100)}%`} />
          <Slider label="Geser atas–bawah" value={design.focusY} min={0} max={1} step={0.01} onChange={(v) => setDesign({ focusY: v })} format={(v) => `${Math.round(v * 100)}%`} />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium">Gradasi gelap</span>
            <Switch label="Gradasi gelap" on={design.shadeEnabled ?? design.shade > 0} onChange={(v) => setDesign({ shadeEnabled: v, ...(v && !design.shade ? { shade: 0.25 } : {}) })} />
          </div>
          {(design.shadeEnabled ?? design.shade > 0) && <>
            <Select label="Arah gradasi" value={design.shadeDirection ?? (format === 'shorts' ? 'top' : 'left')} onChange={(v) => setDesign({ shadeDirection: v })} options={[
              { value: 'left', label: 'Dari kiri' }, { value: 'right', label: 'Dari kanan' }, { value: 'top', label: 'Dari atas' }, { value: 'bottom', label: 'Dari bawah' }
            ]} />
            <Slider label="Intensitas" value={design.shade} min={0} max={1} step={0.05} onChange={(v) => setDesign({ shade: v })} format={(v) => `${Math.round(v * 100)}%`} />
          </>}
          <Button size="sm" icon={<Scissors className="size-4" />} disabled={!design.bgAssetId || cutting} onClick={() => void removeBackground()}>Ambil objek tanpa latar</Button>
          <p className="text-xs text-muted">Diproses di komputer kamu. Penggunaan pertama mengunduh model sekitar 4,6 MB.</p>
          {cutting && <div role="status" className="flex flex-col gap-1 text-xs text-ink-2">
            <span>{(cutoutProgress?.done ?? 0) < 30 ? 'Menyiapkan model' : 'Memisahkan objek'} · {cutoutElapsed ?? '0:00'}</span>
            <Progress value={(cutoutProgress?.done ?? 0) / 100} />
          </div>}
        </Section>

        <Section
          title="Teks"
          action={
            <div className="flex gap-1.5">
              <Button size="sm" icon={<Zap className="size-4" />} disabled={design.texts.some((t) => t.locked)} onClick={applyViral} title="Judul miring putih-kuning dengan emoji dan bayangan tebal">
                Gaya viral
              </Button>
              <Button size="sm" icon={<Plus className="size-4" />} onClick={addText}>
                Tambah teks
              </Button>
            </div>
          }
        >
          {design.texts.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {design.texts.map((t, i) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={t.id === selected?.id}
                  onClick={() => setSelectedId(t.id)}
                  className={cx('max-w-[180px] truncate rounded-full border px-3 py-1 text-[13px]', t.id === selected?.id ? 'border-ink bg-ink text-paper' : 'border-line-2')}
                >
                  {t.text.split('\n')[0] || `Teks ${i + 1}`}
                </button>
              ))}
            </div>
          )}
          {selected ? (
            <fieldset disabled={selected.locked} className="flex min-w-0 flex-col gap-2.5 disabled:opacity-60">
              {selected.locked && <p className="text-xs text-muted">Layer terkunci. Buka kuncinya di panel Layer untuk mengedit.</p>}
              <AutoTextarea
                minRows={2}
                value={selected.text}
                onChange={(e) => { setText(selected.id, { text: e.target.value, wordColors: {} }); setWordIndex(null) }}
                placeholder="Teks judul. Tekan Enter untuk baris baru."
                aria-label="Teks thumbnail"
                className={cx(inputCls, 'py-2.5 text-[15px] font-semibold')}
              />
              <Select
                label="Font"
                value={getCaptionFont(selected.font).id}
                onChange={(v) => setText(selected.id, { font: v })}
                options={CAPTION_FONTS.map((f) => ({
                  value: f.id,
                  label: f.name,
                  group: f.group,
                  labelStyle: { fontFamily: `'${f.family}', sans-serif`, fontSize: 17, fontWeight: f.id === 'poppins' ? 800 : 400 }
                }))}
              />
              <Slider label="Ukuran" value={selected.size} min={0.05} max={0.32} step={0.005} onChange={(v) => setText(selected.id, { size: v })} format={(v) => `${Math.round(v * 100)}`} />
              <div className="flex items-center gap-2">
                <span className="w-24 shrink-0 text-[13px] text-ink-2">Warna</span>
                {TEXT_COLORS.map((c) => (
                  <Swatch key={c} color={c} on={selected.color === c} label={`Warna ${c}`} onClick={() => setText(selected.id, { color: c })} />
                ))}
              </div>
              <div className="flex items-center gap-2">
                <span className="w-24 shrink-0 text-[13px] text-ink-2">Garis tepi</span>
                {OUTLINES.map((o) => (
                  <Swatch key={o.label} color={o.value} on={selected.outline === o.value} label={o.label} onClick={() => setText(selected.id, { outline: o.value })} />
                ))}
              </div>
              <div className="flex flex-col gap-2 rounded-lg border border-line-2 p-2.5">
                <span className="text-[13px] font-medium">Warna per kata</span>
                <p className="text-xs text-muted">Pilih kata, lalu pilih warnanya. Mengubah teks mengatur ulang warna per kata.</p>
                <div className="flex flex-wrap gap-1">
                  {(selected.text.match(/\S+/g) ?? []).map((word, i) => <button key={i} type="button" aria-pressed={wordIndex === i} onClick={() => setWordIndex(i)} className={cx('rounded-md border px-2 py-1 text-xs', wordIndex === i ? 'border-accent bg-accent-soft' : 'border-line-2')}>
                    <span style={{ color: selected.wordColors?.[i] && selected.wordColors[i] !== '#FFFFFF' ? selected.wordColors[i] : undefined }}>{word}</span>
                  </button>)}
                </div>
                {wordIndex !== null && <div className="flex flex-wrap items-center gap-1.5">
                  {TEXT_COLORS.map((color) => <Swatch key={color} color={color} on={selected.wordColors?.[wordIndex] === color} label={`Warna kata ${color}`} onClick={() => setText(selected.id, { wordColors: { ...selected.wordColors, [wordIndex]: color } })} />)}
                  <button type="button" className="text-xs underline" onClick={() => {
                    const colors = { ...selected.wordColors }; delete colors[wordIndex]
                    setText(selected.id, { wordColors: colors })
                  }}>Warna utama</button>
                </div>}
              </div>
              <Slider
                label="Kemiringan"
                value={selected.tilt ?? 0}
                min={-15}
                max={15}
                step={1}
                onChange={(v) => setText(selected.id, { tilt: v })}
                format={(v) => `${v}°`}
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-ink-2">HURUF BESAR SEMUA</span>
                <Switch on={selected.uppercase} onChange={(v) => setText(selected.id, { uppercase: v })} label="Huruf besar semua" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-ink-2">Huruf condong (italic)</span>
                <Switch on={!!selected.slant} onChange={(v) => setText(selected.id, { slant: v })} label="Huruf condong" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-ink-2">Bayangan tebal</span>
                <Switch on={!!selected.shadow} onChange={(v) => setText(selected.id, { shadow: v })} label="Bayangan tebal" />
              </div>
              <Button
                size="sm"
                variant="danger"
                className="self-start"
                icon={<Trash2 className="size-4" />}
                onClick={() => {
                  setDesign({ texts: design.texts.filter((t) => t.id !== selected.id) })
                  setSelectedId(null)
                }}
              >
                Hapus teks ini
              </Button>
            </fieldset>
          ) : (
            <p className="text-[13px] text-muted">
              {selectedPhoto ? 'Foto sedang dipilih. Klik teks di thumbnail untuk mengeditnya.' : 'Belum ada teks. Klik Tambah teks.'}
            </p>
          )}
        </Section>
        <Section
          title="Foto kecil"
          action={
            <Button size="sm" icon={<Upload className="size-4" />} onClick={() => void importPhoto()}>
              Impor foto
            </Button>
          }
        >
          <p className="text-[13px] text-muted">Klik gambar di bawah untuk menambahkannya sebagai foto kecil, lalu geser langsung di thumbnail.</p>
          {backgrounds.length > 0 && (
            <div className="scroll-thin flex gap-2 overflow-x-auto pb-1">
              {backgrounds.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  aria-label="Tambah sebagai foto kecil"
                  title="Tambah sebagai foto kecil"
                  onClick={() => addPhoto(a.id)}
                  className="relative h-[54px] w-[96px] shrink-0 overflow-hidden rounded-md border border-line-2 hover:border-ink-2"
                >
                  <AssetPreview asset={a} />
                  <span className="absolute right-1 top-1 rounded bg-ink/80 p-0.5 text-paper">
                    <ImagePlus className="size-3" />
                  </span>
                </button>
              ))}
            </div>
          )}
          {photos.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {photos.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={p.id === selectedPhoto?.id}
                  onClick={() => setSelectedId(p.id)}
                  className={cx('rounded-full border px-3 py-1 text-[13px]', p.id === selectedPhoto?.id ? 'border-ink bg-ink text-paper' : 'border-line-2')}
                >
                  Foto {i + 1}
                </button>
              ))}
            </div>
          )}
          {selectedPhoto && (
            <fieldset disabled={selectedPhoto.locked} className="flex min-w-0 flex-col gap-2.5 disabled:opacity-60">
              {selectedPhoto.locked && <p className="text-xs text-muted">Layer terkunci. Buka kuncinya di panel Layer untuk mengedit.</p>}
              <Button size="sm" icon={<Scissors className="size-4" />} disabled={cutting} onClick={() => void removeBackground(selectedPhoto)}>Hapus latar foto</Button>
              <Slider
                label="Ukuran"
                value={selectedPhoto.size}
                min={0.05}
                max={0.95}
                step={0.01}
                onChange={(v) => setPhoto(selectedPhoto.id, { size: v })}
                format={(v) => `${Math.round(v * 100)}%`}
              />
              <div className="flex items-center gap-2">
                <span className="w-24 shrink-0 text-[13px] text-ink-2">Bentuk</span>
                <Segmented
                  size="sm"
                  value={selectedPhoto.shape}
                  onChange={(v) => setPhoto(selectedPhoto.id, { shape: v })}
                  options={[
                    { id: 'circle', label: 'Bulat' },
                    { id: 'rounded', label: 'Kotak' },
                    { id: 'cutout', label: 'Transparan' }
                  ]}
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="w-24 shrink-0 text-[13px] text-ink-2">Bingkai</span>
                {PHOTO_BORDERS.map((b) => (
                  <Swatch key={b.label} color={b.value} on={selectedPhoto.border === b.value} label={b.label} onClick={() => setPhoto(selectedPhoto.id, { border: b.value })} />
                ))}
              </div>
              <Button
                size="sm"
                variant="danger"
                className="self-start"
                icon={<Trash2 className="size-4" />}
                onClick={() => {
                  setDesign({ photos: photos.filter((p) => p.id !== selectedPhoto.id) })
                  setSelectedId(null)
                }}
              >
                Hapus foto ini
              </Button>
            </fieldset>
          )}
        </Section>
        <p className="px-5 py-4 text-xs leading-relaxed text-muted">
          Tips: 2–5 kata besar, wajah dengan emosi jelas, dan kontras tinggi paling banyak diklik. Hindari mengulang judul video persis.
        </p>
      </aside>
    </div>
  )
}

/** The same drawing at the size YouTube shows on its home page (or its Shorts shelf), to check the title still reads. */
function MiniPreview({
  design,
  bg,
  pics,
  fontsLoaded,
  format
}: {
  design: ThumbnailDesign
  bg: HTMLImageElement | null
  pics: PhotoImages
  fontsLoaded: number
  format: ThumbnailFormat
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { w, h } = THUMB_SIZES[format]
  // Drawn at twice the shown size so it stays sharp on high-density screens.
  const [cw, ch] = format === 'shorts' ? [162, 288] : [336, 189]
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.scale(cw / w, ch / h)
    drawThumbnail(ctx, w, h, design, bg, pics)
  }, [design, bg, pics, fontsLoaded, format])
  return (
    <canvas
      key={format}
      ref={ref}
      width={cw}
      height={ch}
      className={cx('rounded-md border border-line-2', format === 'shorts' ? 'h-[144px] w-[81px]' : 'h-[94px] w-[168px]')}
      aria-label="Pratinjau kecil"
    />
  )
}
