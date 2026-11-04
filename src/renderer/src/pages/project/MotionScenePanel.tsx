import { useEffect, useRef, useState } from 'react'
import { drawMotionScene, MOTION_PROPERTIES, readMotionScene, type MotionDraft, type MotionLayer, type MotionProperty } from '@shared/motionScene'
import { Button, Field, inputCls } from '../../components/ui'
import { Select } from '../../components/Select'
import { errorText } from '../../lib/format'
import { useElapsed } from '../../lib/progress'
import { useProject } from '../../store/project'
import { flushShots } from './ClipShots'

const PROPERTY_LABELS: Record<MotionProperty, string> = { x: 'Posisi X', y: 'Posisi Y', scaleX: 'Skala X', scaleY: 'Skala Y', rotation: 'Rotasi', opacity: 'Opasitas', reveal: 'Jalur terlihat' }

export function MotionScenePanel({ clipId, shotId, source, direction, disabled, onDraft }: {
  clipId: string; shotId: string | null; source: string; direction: string; disabled: boolean; onDraft: (draft: MotionDraft | null) => void
}) {
  const [draft, setDraft] = useState<MotionDraft | null>(null)
  const [planning, setPlanning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState('')
  const [selected, setSelected] = useState('')
  const [property, setProperty] = useState<MotionProperty>('x')
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const version = useRef(0)
  const dirty = useRef(false)
  const elapsed = useElapsed(planning)
  const scene = draft?.scene
  const layer = scene?.layers.find((l) => l.id === selected) ?? scene?.layers[0]
  const locked = disabled || planning || !!draft?.stale

  useEffect(() => {
    const token = ++version.current
    dirty.current = false; setPlanning(false); setPlaying(false); setDraft(null); onDraft(null); setSaved(''); setError(null)
    void window.api.clips.animationDraft(clipId, shotId).then((value) => {
      if (version.current !== token) return
      setDraft(value); onDraft(value?.stale ? null : value)
      setSelected(value?.scene.layers[0]?.id ?? ''); setTime(0)
    }).catch((e) => { if (version.current === token) setError(errorText(e)) })
    return () => { version.current++ }
  }, [clipId, shotId, source])

  useEffect(() => {
    if (!draft || draft.stale || !dirty.current) return
    const token = version.current
    setSaved('Menyimpan perubahan…')
    const timer = setTimeout(() => {
      void window.api.clips.saveAnimationDraft(clipId, draft, shotId).then(() => {
        if (version.current === token) setSaved('Perubahan tersimpan')
      }).catch((e) => { if (version.current === token) setError(errorText(e)) })
    }, 500)
    return () => clearTimeout(timer)
  }, [draft, clipId, shotId])

  useEffect(() => {
    if (!scene || !canvas.current) return
    const ctx = canvas.current.getContext('2d')
    if (ctx) { ctx.clearRect(0, 0, canvas.current.width, canvas.current.height); drawMotionScene(ctx, scene, time, canvas.current.width, canvas.current.height) }
  }, [scene, time])

  useEffect(() => {
    if (!playing || !scene) return
    const start = performance.now(), from = time
    let frame = 0
    const tick = (): void => {
      const next = from + (performance.now() - start) / 1000
      setTime(Math.min(scene.duration, next))
      if (next >= scene.duration) setPlaying(false)
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, scene])

  const plan = async (): Promise<void> => {
    if (planning || disabled) return
    const token = ++version.current
    setPlanning(true); setError(null); setPlaying(false); onDraft(null)
    try {
      await useProject.getState().flush()
      if (useProject.getState().saveState === 'error' || !await flushShots(clipId)) throw new Error('Simpan perubahan klip dulu, lalu susun rencana lagi.')
      const value = await window.api.story.animationPlan(clipId, direction, shotId)
      if (token !== version.current) return
      dirty.current = false; setDraft(value); onDraft(value); setSelected(value.scene.layers[0].id); setTime(0); setSaved('Rencana tersimpan')
    } catch (e) { if (token === version.current) { setError(errorText(e)); onDraft(draft?.stale ? null : draft) } }
    finally { if (token === version.current) setPlanning(false) }
  }
  const edit = (change: (next: MotionDraft) => void): void => {
    if (!draft || locked) return
    try {
      const next = structuredClone(draft)
      change(next); next.scene = readMotionScene(next.scene)
      dirty.current = true; setDraft(next); onDraft(next); setError(null)
    } catch (e) { setError(errorText(e)) }
  }
  const patchLayer = (change: (next: MotionLayer) => void): void => edit((next) => {
    const target = next.scene.layers.find((l) => l.id === layer?.id)
    if (target) change(target)
  })
  const numeric = (label: string, value: number, update: (n: number) => void, min = -6000, max = 6000, step = 1) =>
    <Field label={label}><input aria-label={label} type="number" className={inputCls} value={Math.round(value * 1000) / 1000} min={min} max={max} step={step} disabled={locked} onChange={(e) => { if (e.target.value !== '') update(Number(e.target.value)) }} /></Field>

  return <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-line p-3" aria-label="Layer dan keyframe animasi">
    <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold">Layer dan keyframe</span><Button size="sm" disabled={disabled} loading={planning} onClick={() => void plan()}>{planning ? `Menyusun layer · ${elapsed || '0:00'}` : draft ? 'Susun ulang dengan AI' : 'Susun rencana layer'}</Button></div>
    <p className="text-xs text-muted">AI menyiapkan ilustrasi vektor terpisah, gerak kamera dan jalur. Tinjau atau ubah rencananya sebelum render. Penyusunan memakai kuota AI; pratinjau berjalan lokal tanpa suara.</p>
    {draft?.stale && <p role="alert" className="text-xs text-sun-ink">Naskah, gaya, durasi, atau visual berubah. Susun ulang rencana agar cocok dengan klip terbaru.</p>}
    {scene && <>
      <div className="flex justify-center rounded-lg bg-sand p-2"><canvas ref={canvas} width={scene.width > scene.height ? 640 : 360} height={scene.width > scene.height ? 360 : 640} aria-label="Pratinjau layer animasi" className="max-h-64 max-w-full object-contain" /></div>
      <div className="flex items-center gap-2"><Button size="sm" onClick={() => { if (time >= scene.duration) setTime(0); setPlaying(!playing) }}>{playing ? 'Jeda' : 'Putar'}</Button><input aria-label="Waktu pratinjau animasi" type="range" min={0} max={scene.duration} step={0.033333} value={time} className="min-w-0 flex-1" onChange={(e) => { setPlaying(false); setTime(Number(e.target.value)) }} /><span className="text-xs tabular-nums">{time.toFixed(1)} / {scene.duration.toFixed(1)} dtk</span></div>
      <Select label="Layer yang diedit" value={layer?.id ?? ''} onChange={setSelected} options={scene.layers.map((l) => ({ value: l.id, label: l.name || l.id }))} />
      {layer && <fieldset disabled={locked} className="flex min-w-0 flex-col gap-3">
        <div className="grid grid-cols-2 gap-2"><Field label="Nama layer"><input aria-label="Nama layer" className={inputCls} maxLength={100} value={layer.name} onChange={(e) => patchLayer((l) => { l.name = e.target.value })} /></Field><Field label="Induk layer"><Select label="Induk layer" value={layer.parentId ?? ''} onChange={(id) => patchLayer((l) => { l.parentId = id || null })} options={[{ value: '', label: 'Tanpa induk' }, ...scene.layers.filter((l) => l.id !== layer.id).map((l) => ({ value: l.id, label: l.name || l.id }))]} /></Field></div>
        <div className="grid grid-cols-3 gap-2">{(['x', 'y', 'scaleX', 'scaleY', 'rotation', 'opacity', 'reveal'] as const).map((p) => <div key={p}>{numeric(PROPERTY_LABELS[p], layer.transform[p], (n) => patchLayer((l) => { l.transform[p] = n }), p === 'opacity' || p === 'reveal' ? 0 : p.startsWith('scale') ? 0.01 : -6000, p === 'opacity' || p === 'reveal' ? 1 : p.startsWith('scale') ? 8 : 6000, p.startsWith('scale') || p === 'opacity' || p === 'reveal' ? 0.05 : 1)}</div>)}
          {numeric('Pivot X', layer.transform.anchorX, (n) => patchLayer((l) => { l.transform.anchorX = n }))}
          {numeric('Pivot Y', layer.transform.anchorY, (n) => patchLayer((l) => { l.transform.anchorY = n }))}
        </div>
        <p className="text-[11px] text-muted">Posisi memakai koordinat desain {scene.width} × {Math.round(scene.height)}. Skala 1 = ukuran awal. Nilai dasar berlaku bila properti belum punya keyframe.</p>
        {layer.shape.kind === 'text' && <Field label="Teks label"><input aria-label="Teks label" className={inputCls} maxLength={240} value={layer.shape.text} onChange={(e) => patchLayer((l) => { l.shape.text = e.target.value })} /></Field>}
        <div className="flex items-end gap-2"><Field label="Properti keyframe"><Select label="Properti keyframe" value={property} onChange={(p) => setProperty(p as MotionProperty)} options={MOTION_PROPERTIES.map((p) => ({ value: p, label: PROPERTY_LABELS[p] }))} /></Field><Button size="sm" disabled={locked} onClick={() => patchLayer((l) => {
          let track = l.tracks.find((tr) => tr.property === property)
          if (!track) { track = { property, keys: [] }; l.tracks.push(track) }
          const at = Math.round(time * 1000) / 1000
          if (!track.keys.some((k) => Math.abs(k.time - at) < 0.001)) track.keys.push({ time: at, value: l.transform[property], easing: 'smooth' })
          track.keys.sort((a, b) => a.time - b.time)
        })}>Tambah keyframe di {time.toFixed(1)} dtk</Button></div>
        {layer.tracks.find((tr) => tr.property === property)?.keys.map((key, i) => <div key={`${property}-${i}`} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
          {numeric(`Waktu keyframe ${i + 1}`, key.time, (n) => patchLayer((l) => { l.tracks.find((tr) => tr.property === property)!.keys[i].time = n }), 0, scene.duration, 0.1)}
          {numeric(`Nilai keyframe ${i + 1}`, key.value, (n) => patchLayer((l) => { l.tracks.find((tr) => tr.property === property)!.keys[i].value = n }), -6000, 6000, 0.05)}
          <Field label="Kurva"><Select label="Kurva keyframe" value={key.easing} onChange={(e) => patchLayer((l) => { l.tracks.find((tr) => tr.property === property)!.keys[i].easing = e as 'linear' | 'smooth' | 'hold' })} options={[{ value: 'smooth', label: 'Halus' }, { value: 'linear', label: 'Linear' }, { value: 'hold', label: 'Tahan' }]} /></Field>
          <Button size="sm" onClick={() => patchLayer((l) => { const tr = l.tracks.find((v) => v.property === property)!; tr.keys.splice(i, 1); l.tracks = l.tracks.filter((v) => v.keys.length) })}>Hapus</Button>
        </div>)}
        {layer.shape.kind === 'path' && <p className="text-xs text-muted">Animasi pertumbuhan: pilih Jalur terlihat, lalu beri nilai 0 di awal dan 1 di akhir. Cabang memakai layer dan waktu mulai sendiri.</p>}
        <details><summary className="cursor-pointer text-xs font-semibold">Geometri, mask dan susunan</summary><div className="mt-2 grid grid-cols-2 gap-2">
          {numeric('Lebar layer', layer.shape.width, (n) => patchLayer((l) => { l.shape.width = n }), 0)}
          {numeric('Tinggi layer', layer.shape.height, (n) => patchLayer((l) => { l.shape.height = n }), 0)}
          {numeric('Ukuran teks', layer.shape.fontSize, (n) => patchLayer((l) => { l.shape.fontSize = n }), 12, 180)}
          <Field label="Warna isi"><input aria-label="Warna isi" className={inputCls} defaultValue={layer.shape.fill} key={`fill-${layer.id}`} onBlur={(e) => patchLayer((l) => { l.shape.fill = e.target.value })} /></Field>
          <Button size="sm" onClick={() => patchLayer((l) => { l.mask = l.mask ? null : { x: 0, y: 0, width: scene.width, height: scene.height * 0.78 } })}>{layer.mask ? 'Lepas mask penampang' : 'Tambah mask penampang'}</Button>
          {layer.mask && (['x', 'y', 'width', 'height'] as const).map((p) => <div key={p}>{numeric(`Mask ${p}`, layer.mask![p], (n) => patchLayer((l) => { l.mask![p] = n }), p === 'width' || p === 'height' ? 0 : -6000)}</div>)}
          {layer.shape.kind === 'path' && <Field label="Titik jalur (JSON)"><textarea aria-label="Titik jalur" key={`points-${layer.id}`} className={inputCls} rows={3} defaultValue={JSON.stringify(layer.shape.points)} onBlur={(e) => { try { const points = JSON.parse(e.target.value); patchLayer((l) => { l.shape.points = points }) } catch { setError('Titik jalur harus berupa JSON [{"x":0,"y":0},…].') } }} /></Field>}
          <Button size="sm" onClick={() => edit((next) => { const index = next.scene.layers.findIndex((l) => l.id === layer.id); if (index > 0) { const [item] = next.scene.layers.splice(index, 1); next.scene.layers.splice(index - 1, 0, item) } })}>Geser ke belakang</Button>
          <Button size="sm" onClick={() => edit((next) => { const index = next.scene.layers.findIndex((l) => l.id === layer.id); if (index < next.scene.layers.length - 1) { const [item] = next.scene.layers.splice(index, 1); next.scene.layers.splice(index + 1, 0, item) } })}>Geser ke depan</Button>
        </div></details>
      </fieldset>}
      <span className="text-[11px] text-muted">{saved}</span>
    </>}
    {error && <p role="alert" className="text-xs text-bad-ink">{error}</p>}
  </section>
}
