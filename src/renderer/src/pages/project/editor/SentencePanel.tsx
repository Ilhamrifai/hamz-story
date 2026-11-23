import { useEffect, useMemo, useRef, useState } from 'react'
import { ClipboardPaste, Film, ImagePlus, Laugh, Lightbulb, Plus, Search, Sparkles, Star, Wand2, X } from 'lucide-react'
import type { SentenceIdea } from '@shared/gameplay'
import { nextOverlayFx, OVERLAY_FX, overlayFxOf, storySentences, type StorySentence } from '@shared/overlays'
import type { Meme } from '@shared/api'
import type { Asset, ImageOverlay, Overlay } from '@shared/types'
import { Select } from '../../../components/Select'
import { OVERLAY_VIDEO_DB } from '@shared/motionSound'
import { Button, Switch, cx, inputCls } from '../../../components/ui'
import { errorText, timecode } from '../../../lib/format'
import { useApp } from '../../../store/app'
import { useProject } from '../../../store/project'
import { removeOverlay, updateOverlay, useOverlays, usePlayback, useTimeline } from './engine'
import { PunchlineSection, PunchToggle, PunchWords, usePunchlines } from './PunchlinePanel'

const SPANS = [1, 2, 3]
const imageSearch = (q: string): string => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}`

/** The user's meme library under one sentence: pick to pin, add files, remove. */
function MemePicker({ memes, onPick, onChange, busy }: { memes: Meme[] | null; onPick: (m: Meme) => void; onChange: (m: Meme[]) => void; busy: boolean }) {
  const { toast } = useApp()
  const [q, setQ] = useState('')
  const shown = (memes ?? []).filter((m) => !q.trim() || m.name.toLowerCase().includes(q.trim().toLowerCase()))
  const run = async (f: () => Promise<Meme[]>): Promise<void> => {
    try { onChange(await f()) } catch (e) { toast('error', errorText(e)) }
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-sand/60 p-2.5">
      <div className="flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari meme…" className={cx(inputCls, 'h-8 flex-1 text-xs')} />
        <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => void run(() => window.api.memes.add())}>Tambah</Button>
      </div>
      {memes === null ? <p className="text-xs text-muted">Memuat…</p> : !memes.length ? (
        <p className="text-xs leading-relaxed text-muted">Perpustakaan meme masih kosong. Tambahkan gambar atau video meme favoritmu sekali, lalu pakai di video mana saja. Gambar dan video yang sudah kamu pasang juga bisa disimpan ke sini dengan tombol bintang.</p>
      ) : (
        <div className="grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto">
          {shown.map((m) => (
            <div key={m.id} className="group relative">
              <button type="button" disabled={busy} title={m.name} onClick={() => onPick(m)} className="block aspect-square w-full overflow-hidden rounded-lg border border-line bg-surface hover:border-ink-2 disabled:opacity-50">
                {m.thumb ? <img src={m.thumb} alt={m.name} className="size-full object-contain" /> : <span className="flex size-full items-center justify-center p-1 text-[10px] text-muted">{m.name}</span>}
                {m.video && <Film className="absolute bottom-0.5 left-0.5 size-3.5 rounded bg-ink/80 p-0.5 text-paper" aria-label="Video" />}
              </button>
              <button type="button" aria-label={`Hapus ${m.name} dari perpustakaan`} onClick={() => void run(() => window.api.memes.remove(m.id))}
                className="absolute right-0.5 top-0.5 hidden rounded-full bg-ink/80 p-0.5 text-paper group-hover:block">
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * The narration sentence by sentence, each with the pictures pinned to it: a meme or illustration lands in the middle
 * of the frame when its sentence is spoken and follows it when the narration is recorded again (resolveOverlayCues).
 */
export function SentencePanel() {
  const { project, assets, jobs, addAsset, updateEditor, upsertJob, flush } = useProject()
  const { toast } = useApp()
  const { cueClips, total } = useTimeline()
  const overlays = useOverlays()
  const t = usePlayback((s) => s.t)
  const seek = usePlayback((s) => s.seek)
  const [busy, setBusy] = useState<string | null>(null)
  const [suggesting, setSuggesting] = useState(false)
  const [memeFor, setMemeFor] = useState<string | null>(null)
  const [memes, setMemes] = useState<Meme[] | null>(null)
  const sentences = useMemo(() => storySentences(cueClips), [cueClips])
  const activeIndex = sentences.findIndex((s, i) => t >= s.start && t < (sentences[i + 1]?.start ?? Infinity))
  const ideas = project?.editor.gameplay?.ideas ?? []
  const punch = usePunchlines()
  // A timed sentence and the script's sentence of the same clip are matched by their order in that clip; a clip whose
  // spoken words were trimmed (fewer sentences) gets no toggle rather than a wrong one.
  const ordinals = useMemo(() => {
    const seen: Record<string, number> = {}
    return sentences.map((x) => (seen[x.clipId] = (seen[x.clipId] ?? -1) + 1))
  }, [sentences])
  const timedCount = useMemo(() => {
    const n: Record<string, number> = {}
    for (const x of sentences) n[x.clipId] = (n[x.clipId] ?? 0) + 1
    return n
  }, [sentences])
  const scriptOf = (i: number) => {
    const list = punch.byClip[sentences[i].clipId]
    return list && list.length === timedCount[sentences[i].clipId] ? list[ordinals[i]] : undefined
  }

  /** Files of the overlay videos whose own sound was taken out when they were added (shared/motionSound.ts overlayVideoSounds). */
  const withSound = useMemo(() => new Set(Object.values(assets).flatMap((a) => (a.meta.overlayAudio && a.meta.ownAudioOf ? [a.meta.ownAudioOf] : []))), [assets])
  const key = (s: StorySentence): string => `${s.clipId}:${s.word}`
  const indexOf = (clipId: string, word: number): number => sentences.findIndex((s) => s.clipId === clipId && s.word === word)
  /** Pictures pinned to a word of this sentence (before the next sentence of the same clip starts). */
  const pinned = (i: number): ImageOverlay[] => {
    const s = sentences[i]
    const next = sentences[i + 1]
    const until = next && next.clipId === s.clipId ? next.word : Infinity
    return overlays.filter((o): o is ImageOverlay => o.kind === 'image' && !!o.cue && o.cue.clipId === s.clipId && o.cue.word >= s.word && o.cue.word < until)
  }
  /** Where a picture shown for `n` sentences from sentence `i` ends. */
  const endAfter = (i: number, n: number): number => {
    const last = sentences[Math.min(sentences.length - 1, i + n - 1)]
    return sentences[i + n]?.start ?? Math.min(total, last.end + 0.6)
  }
  const setIdeas = (next: SentenceIdea[]): void => {
    const g = useProject.getState().project?.editor.gameplay ?? {}
    updateEditor({ gameplay: { ...g, ideas: next } })
  }

  /** Pins a picture to sentence `i`, popping in at the middle of the frame for one sentence. */
  const pin = (asset: Asset, i: number): void => {
    if (!project) return
    const s = sentences[i]
    const vertical = project.aspectRatio === '9:16'
    const o: ImageOverlay = {
      id: crypto.randomUUID(), kind: 'image', assetId: asset.id, anchor: 5, x: 0.5, y: vertical ? 0.5 : 0.48,
      width: vertical ? 0.72 : 0.42, opacity: 1, start: s.start, end: endAfter(i, 1), cue: { clipId: s.clipId, word: s.word }, pop: true
    }
    // The stored list, not the resolved one, so other pinned pictures keep their own saved times.
    const stored = useProject.getState().project?.editor.overlays ?? []
    updateEditor({ overlays: [...stored, { ...o, fx: nextOverlayFx(stored.filter((x) => x.kind === 'image' && x.cue).length) }] })
  }

  const attach = async (i: number, how: 'file' | 'video' | 'paste' | Meme): Promise<void> => {
    if (!project) return
    const s = sentences[i]
    setBusy(`${key(s)}:${typeof how === 'string' ? how : 'meme'}`)
    try {
      const asset = how === 'file' ? await window.api.assets.pickImage(project.id) : how === 'video' ? await window.api.assets.pickOverlayVideo(project.id) : how === 'paste' ? await window.api.assets.pasteImage(project.id) : await window.api.memes.use(project.id, how.id)
      if (!asset) return
      addAsset(asset)
      pin(asset, i)
      if (typeof how !== 'string') setMemeFor(null)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(null)
    }
  }

  const suggest = async (): Promise<void> => {
    if (!project) return
    setSuggesting(true)
    try {
      await flush()
      const found = await window.api.gameplay.suggestPictures(project.id)
      // Ideas already turning into a picture stay; the rest are replaced.
      setIdeas([...ideas.filter((x) => x.jobId), ...found.filter((f) => !ideas.some((x) => x.jobId && x.clipId === f.clipId && x.word === f.word))])
      toast('success', found.length ? `${found.length} ide gambar dari AI. Cari gambarnya gratis, atau buat dengan AI.` : 'AI tidak menemukan kalimat yang butuh gambar.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setSuggesting(false)
    }
  }

  const generate = async (idea: SentenceIdea): Promise<void> => {
    if (!project) return
    try {
      const job = await window.api.generate.overlayImage(project.id, idea.prompt)
      upsertJob(job)
      setIdeas(ideas.map((x) => (x.id === idea.id ? { ...x, jobId: job.id } : x)))
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  // A finished AI picture is pinned to its sentence; a failed one gives its idea back to try again.
  const handled = useRef(new Set<string>())
  useEffect(() => {
    for (const idea of ideas) {
      const job = idea.jobId ? jobs[idea.jobId] : undefined
      if (!job || handled.current.has(job.id)) continue
      if (job.status === 'done' && job.resultAssetId && assets[job.resultAssetId]) {
        handled.current.add(job.id)
        const i = indexOf(idea.clipId, idea.word)
        if (i >= 0) pin(assets[job.resultAssetId], i)
        setIdeas((useProject.getState().project?.editor.gameplay?.ideas ?? []).filter((x) => x.id !== idea.id))
      } else if (job.status === 'failed' || job.status === 'canceled') {
        handled.current.add(job.id)
        setIdeas((useProject.getState().project?.editor.gameplay?.ideas ?? []).map((x) => (x.id === idea.id ? { ...x, jobId: undefined } : x)))
        toast('error', job.error ? `Gambar AI gagal: ${job.error}` : 'Gambar AI gagal dibuat.')
      }
    }
  })

  const openMemes = (k: string): void => {
    setMemeFor(memeFor === k ? null : k)
    if (memes === null) void window.api.memes.list().then(setMemes, (e) => toast('error', errorText(e)))
  }
  const keepMeme = async (o: ImageOverlay): Promise<void> => {
    if (!project) return
    try {
      setMemes(await window.api.memes.addAsset(project.id, o.assetId, assets[o.assetId]?.prompt ?? 'meme'))
      toast('success', 'Disimpan ke perpustakaan meme. Bisa dipakai lagi di video lain lewat tombol Meme.')
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  // Ctrl+V pastes onto the sentence under the playhead, the quickest way to drop a meme in while watching.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent): void => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (activeIndex < 0 || busy) return
      e.preventDefault()
      void attach(activeIndex, 'paste')
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  })

  if (!project) return null
  // Before any voice exists the script's sentences can already be marked as punchlines; pictures need the voice's times.
  if (!sentences.length) return (
    <div className="flex flex-col">
      <PunchlineSection />
      <p className="border-b border-line px-[18px] py-3 text-xs leading-relaxed text-muted">Tandai punchline dulu kalau mau, lalu buat suara narasi di Storyboard. Setelah ada suara, kalimat-kalimatnya muncul lengkap dengan detiknya dan bisa diberi gambar.</p>
      {Object.values(punch.byClip).flat().map((x) => (
        <div key={`${x.clipId}:${x.word}`} className="flex flex-col gap-2 border-b border-line px-[18px] py-2.5">
          <div className="flex items-start gap-2">
            <p className="min-w-0 flex-1 text-[13px] leading-relaxed text-ink">{x.text}</p>
            <PunchToggle sentence={x} punch={punch} />
          </div>
          <PunchWords sentence={x} punch={punch} />
        </div>
      ))}
    </div>
  )

  /** Changes how many sentences a picture stays for, measured from where its sentence starts now. */
  const setSpan = (o: ImageOverlay, i: number, n: number): void => {
    const raw = (project.editor.overlays ?? []).find((x): x is Overlay => x.id === o.id)
    if (!raw) return
    updateOverlay(o.id, { end: Math.round((raw.start + (endAfter(i, n) - o.start)) * 1000) / 1000 })
  }
  const spanOf = (o: ImageOverlay, i: number): number => SPANS.find((n) => Math.abs(endAfter(i, n) - (o.end ?? total)) < 0.05) ?? 0

  return (
    <div className="flex flex-col">
      <PunchlineSection />
      <div className="flex flex-col gap-2 border-b border-line px-[18px] py-3">
        <p className="text-xs leading-relaxed text-muted">
          Tambahkan gambar, meme, atau video ke kalimat mana pun. Semuanya muncul di tengah layar saat kalimatnya diucapkan, dengan efek dan bunyi pop, dan ikut bergeser kalau narasi direkam ulang. Suara video ikut terdengar di bawah narator dan bisa diatur atau dimatikan per video. Tekan <b>Ctrl+V</b> untuk menempel dari clipboard ke kalimat yang sedang diputar.
        </p>
        <Button size="sm" variant="accent" className="self-start" icon={<Sparkles className="size-4" />} loading={suggesting} onClick={() => void suggest()}>
          {ideas.length ? 'Minta saran gambar lagi' : 'Saran gambar dari AI'}
        </Button>
      </div>
      {sentences.map((s, i) => {
        const pics = pinned(i)
        const own = ideas.filter((x) => x.clipId === s.clipId && x.word === s.word)
        const k = key(s)
        return (
          <div key={k} className={cx('flex flex-col gap-2 border-b border-line px-[18px] py-3', i === activeIndex && 'bg-sun-soft/50')}>
            <div className="flex items-start gap-2">
              <button type="button" onClick={() => seek(s.start + 0.01)} className="mt-0.5 shrink-0 font-mono text-xs text-accent-dark hover:underline" title="Putar dari kalimat ini">
                {timecode(s.start)}
              </button>
              <p className="min-w-0 flex-1 text-[13px] leading-relaxed text-ink">{s.text}</p>
              <PunchToggle sentence={scriptOf(i)} punch={punch} />
            </div>
            <PunchWords sentence={scriptOf(i)} punch={punch} />
            {own.map((idea) => {
              const job = idea.jobId ? jobs[idea.jobId] : undefined
              return (
                <div key={idea.id} className="flex flex-col gap-1.5 rounded-xl border border-dashed border-accent/50 bg-surface px-2.5 py-2">
                  <p className="flex items-start gap-1.5 text-xs text-ink-2"><Lightbulb className="mt-0.5 size-3.5 shrink-0 text-accent" /><span className="flex-1">{idea.idea}</span>
                    <button type="button" aria-label="Abaikan ide" onClick={() => setIdeas(ideas.filter((x) => x.id !== idea.id))} className="text-muted hover:text-ink"><X className="size-3.5" /></button>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="ghost" icon={<Search className="size-4" />} title={`Cari “${idea.search}” lalu salin gambarnya dan tekan Tempel`} onClick={() => void window.api.app.openExternal(imageSearch(idea.search || idea.idea))}>Cari</Button>
                    <Button size="sm" variant="ghost" icon={<Wand2 className="size-4" />} loading={!!job && job.status !== 'done'} disabled={!!idea.jobId} title={idea.prompt} onClick={() => void generate(idea)}>
                      {job && job.status !== 'done' ? `Membuat… ${Math.round(job.progress * 100)}%` : 'Buat dengan AI'}
                    </Button>
                  </div>
                </div>
              )
            })}
            {pics.map((o) => {
              const isVideo = assets[o.assetId]?.kind === 'video'
              return (
              <div key={o.id} className="flex flex-col gap-1.5 rounded-xl border border-line bg-surface p-1.5 pl-2">
              <div className="flex items-center gap-2">
                {!assets[o.assetId] ? <span className="size-10 shrink-0 rounded-md bg-sand" />
                  : isVideo ? <video src={assets[o.assetId].url} muted preload="metadata" className="size-10 shrink-0 rounded-md object-cover" />
                  : <img src={assets[o.assetId].url} alt="" className="size-10 shrink-0 rounded-md object-cover" />}
                <span className="flex-1 text-xs text-ink-2">Tampil selama</span>
                <div className="flex gap-1">
                  {SPANS.map((n) => (
                    <button key={n} type="button" onClick={() => setSpan(o, i, n)}
                      className={cx('size-7 rounded-full text-xs font-semibold', spanOf(o, i) === n ? 'bg-ink text-paper' : 'bg-sand text-ink-2 hover:text-ink')}>
                      {n}
                    </button>
                  ))}
                  <span className="self-center pl-0.5 text-xs text-ink-2">kalimat</span>
                </div>
                <button type="button" aria-label="Simpan ke perpustakaan meme" title="Simpan ke perpustakaan meme" onClick={() => void keepMeme(o)} className="rounded-full p-1 text-muted hover:text-accent">
                  <Star className="size-4" />
                </button>
                <button type="button" aria-label={isVideo ? 'Hapus video' : 'Hapus gambar'} onClick={() => removeOverlay(o.id)} className="rounded-full p-1 text-muted hover:text-bad-ink">
                  <X className="size-4" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-ink-2">Efek muncul dan hilang</span>
                <Select size="sm" label="Efek muncul dan hilang" className="flex-1" value={o.fx ?? overlayFxOf(o) ?? 'none'} options={OVERLAY_FX.map((f) => ({ value: f.id, label: f.label }))} onChange={(fx) => updateOverlay(o.id, { fx })} />
              </div>
              {isVideo && withSound.has(assets[o.assetId].localPath ?? '') && (
                <div className="flex items-center gap-2 text-xs text-ink-2">
                  <Switch on={!o.muted} onChange={(v) => updateOverlay(o.id, { muted: !v })} label="Suara video" />
                  <span>Suara video</span>
                  <input type="range" min={-30} max={6} step={1} disabled={!!o.muted} value={o.volumeDb ?? OVERLAY_VIDEO_DB} onChange={(e) => updateOverlay(o.id, { volumeDb: Number(e.target.value) })} aria-label="Volume suara video" className="min-w-0 flex-1" />
                  <span className="w-11 text-right font-mono">{o.muted ? 'mati' : `${o.volumeDb ?? OVERLAY_VIDEO_DB} dB`}</span>
                </div>
              )}
              </div>
              )
            })}
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="ghost" icon={<ImagePlus className="size-4" />} loading={busy === `${k}:file`} disabled={!!busy} onClick={() => void attach(i, 'file')}>Gambar</Button>
              <Button size="sm" variant="ghost" icon={<Film className="size-4" />} loading={busy === `${k}:video`} disabled={!!busy} onClick={() => void attach(i, 'video')}>Video</Button>
              <Button size="sm" variant="ghost" icon={<ClipboardPaste className="size-4" />} loading={busy === `${k}:paste`} disabled={!!busy} onClick={() => void attach(i, 'paste')}>Tempel</Button>
              <Button size="sm" variant={memeFor === k ? 'secondary' : 'ghost'} icon={<Laugh className="size-4" />} loading={busy === `${k}:meme`} disabled={!!busy} onClick={() => openMemes(k)}>Meme</Button>
            </div>
            {memeFor === k && <MemePicker memes={memes} busy={!!busy} onChange={setMemes} onPick={(m) => void attach(i, m)} />}
          </div>
        )
      })}
    </div>
  )
}
