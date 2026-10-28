import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, Download, ImagePlus, Lightbulb, Plus, Save, Sparkles, Trash2, Upload, Zap } from 'lucide-react'
import { CAPTION_FONTS, getCaptionFont } from '@shared/captions'
import { TEXT_COLORS } from '@shared/overlays'
import { thumbnailVersions } from '@shared/thumbnails'
import type { Asset, ThumbnailDesign, ThumbnailFormat, ThumbnailIdea, ThumbnailPhoto, ThumbnailText } from '@shared/types'
import { AutoTextarea } from '../../components/AutoTextarea'
import { CharacterAvatar } from '../../components/CharacterAvatar'
import { Select } from '../../components/Select'
import { Button, Progress, Segmented, Switch, cx, inputCls } from '../../components/ui'
import { errorText } from '../../lib/format'
import {
  THUMB_SIZES,
  defaultThumbnailDesign,
  drawThumbnail,
  loadThumbnailFonts,
  newThumbnailPhoto,
  newThumbnailText,
  photoBoxes,
  renderThumbnail,
  textBoxes,
  twoLines,
  viralThumbnailTexts,
  type PhotoImages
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

function loadAssetImage(assetId: string): Promise<HTMLImageElement> {
  const cached = images.get(assetId)
  if (cached) return Promise.resolve(cached)
  return window.api.assets.dataUrl(assetId).then(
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
  )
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
    let alive = true
    void window.api.assets
      .dataUrl(assetId)
      .then((url) => {
        const el = new Image()
        el.onload = () => {
          images.set(assetId, el)
          if (alive) setImg(el)
        }
        el.src = url
      })
      .catch(() => alive && setImg(null))
    return () => {
      alive = false
    }
  }, [assetId])
  return img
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
  const { project, clips, characters, assets, jobs, updateEditor, upsertJob, flush } = useProject()
  const { toast } = useApp()
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [prompt, setPrompt] = useState('')
  const [charIds, setCharIds] = useState<string[]>([])
  const [ideas, setIdeas] = useState<ThumbnailIdea[] | null>(null)
  const [busy, setBusy] = useState<'ideas' | 'save' | null>(null)
  // A background job fills the design it was started from, even when the user switched tabs meanwhile.
  const [jobTarget, setJobTarget] = useState<{ id: string; key: DesignKey } | null>(null)
  const [fontsLoaded, setFontsLoaded] = useState(0)
  const [tab, setTab] = useState<ThumbnailFormat>('video')

  const vertical = project?.aspectRatio === '9:16'
  const formatOf = (k: DesignKey): ThumbnailFormat => (vertical || k === 'shortsThumbnail' ? 'shorts' : 'video')
  const key: DesignKey = !vertical && tab === 'shorts' ? 'shortsThumbnail' : 'thumbnail'
  const format = formatOf(key)
  const { w: W, h: H } = THUMB_SIZES[format]

  const firstImage = clips.find((c) => c.imageAssetId)?.imageAssetId ?? null
  // A Shorts thumbnail starts from a 9:16 picture when the project has one (a clip's 9:16 version).
  const firstPortrait =
    Object.values(assets).find((a) => a.kind === 'image' && a.projectId === project?.id && !a.characterId && portrait(a))?.id ?? null
  const defaultFor = (k: DesignKey): ThumbnailDesign =>
    defaultThumbnailDesign(project?.title ?? '', (formatOf(k) === 'shorts' ? firstPortrait : null) ?? project?.coverAssetId ?? firstImage, formatOf(k))
  const stored = project?.editor[key]
  const design: ThumbnailDesign = useMemo(
    () => stored ?? defaultFor(key),
    [stored, key, project?.title, project?.coverAssetId, firstImage, firstPortrait]
  )
  const bg = useAssetImage(design.bgAssetId)
  const writeDesign = (k: DesignKey, next: ThumbnailDesign): void => updateEditor(k === 'thumbnail' ? { thumbnail: next } : { shortsThumbnail: next })
  const setDesign = (patch: Partial<ThumbnailDesign>): void => writeDesign(key, { ...design, ...patch })
  const setText = (id: string, patch: Partial<ThumbnailText>): void => setDesign({ texts: design.texts.map((t) => (t.id === id ? { ...t, ...patch } : t)) })
  const photos = design.photos ?? []
  const pics = useAssetImages(photos.map((p) => p.assetId))
  const selectedPhoto = photos.find((p) => p.id === selectedId) ?? null
  // With a photo picked, no text is selected (its settings would edit the wrong thing).
  const selected = selectedPhoto ? null : (design.texts.find((t) => t.id === selectedId) ?? design.texts[0] ?? null)
  const setPhoto = (id: string, patch: Partial<ThumbnailPhoto>): void =>
    setDesign({ photos: photos.map((p) => (p.id === id ? { ...p, ...patch } : p)) })

  const fontKey = design.texts.map((t) => t.font).join(',')
  useEffect(() => {
    void loadThumbnailFonts(design).then(() => setFontsLoaded((n) => n + 1))
  }, [fontKey])

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx) drawThumbnail(ctx, W, H, design, bg, pics, selectedPhoto?.id ?? selected?.id)
  }, [design, bg, pics, selected?.id, selectedPhoto?.id, fontsLoaded, W, H])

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
  // Pictures made for the thumbnail first (newest first), then every clip picture in story order; Shorts put 9:16 ones first.
  const backgrounds: Asset[] = [
    ...Object.values(assets)
      .filter((a) => a.kind === 'image' && a.projectId === project.id && !a.clipId && !a.characterId)
      .sort((a, b) => b.createdAt - a.createdAt),
    ...clips.map((c) => (c.imageAssetId ? assets[c.imageAssetId] : undefined)).filter((a): a is Asset => !!a),
    ...(format === 'shorts'
      ? Object.values(assets).filter((a) => a.kind === 'image' && a.projectId === project.id && !a.characterId && portrait(a))
      : [])
  ]
    .filter((a, i, all) => all.findIndex((x) => x.id === a.id) === i)
    .sort((a, b) => (format === 'shorts' ? Number(portrait(b)) - Number(portrait(a)) : 0))

  const point = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }
  }
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const ctx = e.currentTarget.getContext('2d')
    if (!ctx) return
    const p = point(e)
    const pad = Math.min(W, H) * 0.02
    // The topmost item under the pointer wins: texts are drawn over photos, and later ones over earlier ones.
    const inside = (b: { x0: number; y0: number; x1: number; y1: number }): boolean =>
      p.x >= b.x0 - pad && p.x <= b.x1 + pad && p.y >= b.y0 - pad && p.y <= b.y1 + pad
    const hit = textBoxes(ctx, W, H, design).reverse().find(inside) ?? photoBoxes(W, H, design, pics).reverse().find(inside)
    if (!hit) return
    const item = design.texts.find((x) => x.id === hit.id) ?? photos.find((x) => x.id === hit.id)!
    setSelectedId(hit.id)
    drag.current = { id: hit.id, dx: p.x / W - item.x, dy: p.y / H - item.y }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const d = drag.current
    const ctx = e.currentTarget.getContext('2d')
    if (!d || !ctx) return
    const p = point(e)
    // Store the position the drawing will use (the block stays inside the frame), so dragging back has no dead zone.
    const box = [...textBoxes(ctx, W, H, design), ...photoBoxes(W, H, design, pics)].find((b) => b.id === d.id)
    const hw = box ? (box.x1 - box.x0) / 2 / W + 0.01 : 0.02
    const hh = box ? (box.y1 - box.y0) / 2 / H + 0.01 : 0.02
    const keep = (v: number, half: number): number => (half >= 0.5 ? 0.5 : Math.min(1 - half, Math.max(half, v)))
    const at = { x: keep(p.x / W - d.dx, hw), y: keep(p.y / H - d.dy, hh) }
    if (photos.some((x) => x.id === d.id)) setPhoto(d.id, at)
    else setText(d.id, at)
  }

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
    const first = design.texts[0] ?? newThumbnailText('', format === 'shorts' ? 0.2 : 0.3, format)
    setDesign({ texts: [{ ...first, text: twoLines(idea.text) }, ...design.texts.slice(1)] })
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
      // Every photo is drawn into the saved file, also one whose picture had not finished loading on screen.
      await Promise.all(photos.map((p) => loadAssetImage(p.assetId).catch(() => null)))
      const loaded: PhotoImages = Object.fromEntries(photos.map((p) => [p.assetId, images.get(p.assetId)]))
      const a = await window.api.assets.saveThumbnail(project.id, renderThumbnail(design, bg, loaded, format), design, format)
      setDesign({ chosenAssetId: a.id })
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
        <canvas
          key={format}
          ref={canvas}
          width={W}
          height={H}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          aria-label="Pratinjau thumbnail"
          className={cx(
            'cursor-move rounded-xl border-[1.5px] border-ink bg-ink',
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
          {backgrounds.length > 0 && (
            <div className="scroll-thin flex gap-2 overflow-x-auto pb-1">
              {backgrounds.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  aria-label="Pakai gambar ini"
                  aria-pressed={a.id === design.bgAssetId}
                  onClick={() => setDesign({ bgAssetId: a.id })}
                  className={cx('h-[54px] w-[96px] shrink-0 overflow-hidden rounded-md', a.id === design.bgAssetId ? 'border-2 border-accent' : 'border border-line-2')}
                >
                  <img src={a.url} alt="" className="size-full object-cover" loading="lazy" />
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
          <Slider label={format === 'shorts' ? 'Gelap sisi atas' : 'Gelap sisi kiri'} value={design.shade} min={0} max={1} step={0.05} onChange={(v) => setDesign({ shade: v })} format={(v) => `${Math.round(v * 100)}%`} />
        </Section>

        <Section
          title="Teks"
          action={
            <div className="flex gap-1.5">
              <Button size="sm" icon={<Zap className="size-4" />} onClick={applyViral} title="Judul miring putih-kuning dengan emoji dan bayangan tebal">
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
            <>
              <AutoTextarea
                minRows={2}
                value={selected.text}
                onChange={(e) => setText(selected.id, { text: e.target.value })}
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
            </>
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
                  <img src={a.url} alt="" className="size-full object-cover" loading="lazy" />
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
            <>
              <Slider
                label="Ukuran"
                value={selectedPhoto.size}
                min={0.1}
                max={0.6}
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
                    { id: 'rounded', label: 'Kotak' }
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
            </>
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
