import { useEffect, useState, type ReactNode, type RefObject } from 'react'
import { AlertTriangle, ArrowUpDown, Check, ExternalLink, FolderOpen, ImagePlus, Languages, Play, RefreshCw, ScanFace, Sparkles, Trash2, Upload, X } from 'lucide-react'
import { CAPTION_FONTS, CAPTION_STYLES, CAPTION_WORD_CHOICES, captionScaleOf, captionWordsOf, getCaptionFont } from '@shared/captions'
import {
  CLIPPER_HARD_MAX_SEC,
  CLIPPER_HARD_MIN_SEC,
  CLIPPER_MAX_ZOOM,
  FIT_MAX_ZOOM,
  FIT_MIN_ZOOM,
  RECTANGLE_FIT,
  RECTANGLE_MAX_RADIUS,
  PIP_SHAPES,
  fitOf,
  fitRect,
  withLayoutKind,
  withFitStyle,
  UPLOAD_PLATFORMS,
  YOUTUBE_TITLE_MAX,
  bannerY,
  followPanel,
  hookY,
  panelFrames,
  translationKey,
  type ClipperLayout,
  type ClipperLayoutKind,
  type ClipperMoment,
  type ClipperSettings,
  type ClipperTrack,
  type ClipperUpload,
  type HookLook,
  type Size,
  type SubtitleMode
} from '@shared/clipper'
import { LANGUAGES } from '@shared/models'
import { momentCategoryLabel } from '@shared/clipperSearch'
import type { AppSettings, Asset, CaptionStyleId, Job, KeyStatus, WordTiming } from '@shared/types'
import { AutoTextarea } from '../../../components/AutoTextarea'
import { Select } from '../../../components/Select'
import { Badge, Button, Chip, Progress, Segmented, Switch, confirmDialog, cx, inputCls } from '../../../components/ui'
import { errorText } from '../../../lib/format'
import { useElapsed } from '../../../lib/progress'
import { useApp } from '../../../store/app'
import { isRunning, useProject } from '../../../store/project'
import { PANEL_COLORS, SourceMap, panelNames } from './ClipperPreview'

/** "1:23,4": a place in the source, to a tenth of a second. */
export function clock(ms: number): string {
  const s = Math.max(0, ms) / 1000
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`
}

export const seconds = (ms: number): string => `${(ms / 1000).toFixed(1).replace('.', ',')} dtk`

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 border-b border-line px-4 py-4 last:border-b-0">
      <div className="flex min-h-7 items-center gap-2">
        <h3 className="flex-1 text-[13px] font-bold uppercase tracking-wide text-ink-2">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

function Slider({ label, value, min, max, step, show, onChange }: { label: string; value: number; min: number; max: number; step: number; show: string; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1 text-[13px]">
      <span className="flex justify-between">
        <span className="font-semibold">{label}</span>
        <span className="font-mono text-ink-2">{show}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
    </label>
  )
}

const percent = (v: number): string => `${Math.round(v * 100)}%`

/** Puts a hand-placed hook or banner back where each clip's screens want it. */
function AutoPlace({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="-mt-1 self-start text-xs font-semibold text-accent-dark hover:underline" onClick={onClick}>
      Kembalikan ke posisi otomatis (mengikuti tata letak tiap klip)
    </button>
  )
}

/** A running job's message, bar and clock, with a way to stop it. */
export function JobProgress({ job, fallback }: { job: Job; fallback: string }) {
  const elapsed = useElapsed(isRunning(job), job.createdAt)
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2 text-[13px]">
        <span className="min-w-0 flex-1 truncate font-semibold">{job.status === 'queued' ? 'Menunggu giliran' : (job.message ?? fallback)}</span>
        <span className="font-mono text-ink-2">{elapsed}</span>
        <button type="button" className="font-semibold text-accent-dark hover:underline" onClick={() => void window.api.generate.cancel(job.id)}>
          Batal
        </button>
      </div>
      <Progress value={job.progress} />
    </div>
  )
}

// ---------- Klip ----------

function Nudge({ label, ms, onChange }: { label: string; ms: number; onChange: (ms: number) => void }) {
  const steps = [-1000, -100, 100, 1000]
  return (
    <div className="flex items-center gap-1.5 text-[13px]">
      <span className="w-14 font-semibold">{label}</span>
      <span className="w-16 font-mono">{clock(ms)}</span>
      {steps.map((d) => (
        <button
          key={d}
          type="button"
          aria-label={`${label} ${d > 0 ? 'maju' : 'mundur'} ${Math.abs(d) / 1000} detik`}
          onClick={() => onChange(ms + d)}
          className="h-7 min-w-9 rounded-lg border border-line-2 bg-surface px-1.5 font-mono text-xs hover:border-ink-2"
        >
          {d > 0 ? '+' : '−'}{String(Math.abs(d) / 1000).replace('.', ',')}
        </button>
      ))}
    </div>
  )
}

export function ClipTab({
  moment, words, durationMs, onChange, onRemove, onPlayFrom
}: {
  moment: ClipperMoment
  words: WordTiming[]
  durationMs: number
  onChange: (patch: Partial<ClipperMoment>) => void
  onRemove: () => void
  /** Plays from this many seconds into the clip. */
  onPlayFrom: (sec: number) => void
}) {
  const length = moment.endMs - moment.startMs
  const min = CLIPPER_HARD_MIN_SEC * 1000
  const max = CLIPPER_HARD_MAX_SEC * 1000
  const setStart = (ms: number): void => onChange({ startMs: Math.round(Math.min(moment.endMs - min, Math.max(0, moment.endMs - max, ms))) })
  const setEnd = (ms: number): void => onChange({ endMs: Math.round(Math.max(moment.startMs + min, Math.min(durationMs, moment.startMs + max, ms))) })
  return (
    <>
      <Section title="Teks hook">
        <AutoTextarea
          value={moment.hook}
          onChange={(e) => onChange({ hook: e.target.value })}
          rows={3}
          placeholder="Kalimat yang muncul di atas klip, misalnya: Dia baru SADAR kameranya masih nyala 😳"
          aria-label="Teks hook"
          className={cx(inputCls, 'py-2.5 text-sm leading-relaxed')}
        />
        <p className="text-xs text-muted">Tampil di atas video. Kata penting ditulis HURUF BESAR supaya menonjol; emoji boleh.</p>
      </Section>
      <Section title="Potongan" action={<span className="font-mono text-xs text-ink-2">{seconds(length)}</span>}>
        <Nudge label="Mulai" ms={moment.startMs} onChange={setStart} />
        <Nudge label="Selesai" ms={moment.endMs} onChange={setEnd} />
        <div className="flex gap-2">
          <Button size="sm" icon={<Play className="size-3.5" />} onClick={() => onPlayFrom(0)}>Putar dari awal</Button>
          <Button size="sm" icon={<Play className="size-3.5" />} onClick={() => onPlayFrom(Math.max(0, length / 1000 - 3))}>3 detik terakhir</Button>
        </div>
        <p className="text-xs text-muted">Geser Mulai dan Selesai sampai kalimat pertama dan terakhir terdengar utuh. Shorts, Reels, dan TikTok paling suka 15 sampai 60 detik.</p>
      </Section>
      <Section title="Yang diucapkan">
        <p className="scroll-thin max-h-40 overflow-y-auto rounded-xl bg-sand px-3 py-2.5 text-[13px] leading-relaxed text-ink-2">
          {words.length ? words.map((w) => w.text).join(' ') : 'Belum ada transkrip untuk potongan ini.'}
        </p>
      </Section>
      {moment.reason && (
        <Section title="Kenapa AI memilihnya" action={<Badge tone="info">Skor {moment.score}</Badge>}>
          {!!moment.categories?.length && <div className="flex flex-wrap gap-1">{moment.categories.map((category) => <Badge key={category} tone="info">{momentCategoryLabel(category)}</Badge>)}</div>}
          <p className="text-[13px] leading-relaxed text-ink-2">{moment.reason}</p>
        </Section>
      )}
      <Section title="Hapus">
        <Button size="sm" variant="danger" className="self-start" icon={<Trash2 className="size-4" />} onClick={onRemove}>
          Hapus momen ini
        </Button>
      </Section>
    </>
  )
}

// ---------- Tata letak ----------

/** The shapes on offer: the layout kinds, with the fitted picture once per background. */
type Shape = ClipperLayoutKind | 'fit-black' | 'rectangle'
const LAYOUT_KINDS: { id: Shape; label: string; title: string }[] = [
  { id: 'single', label: 'Satu layar', title: 'Satu potongan 9:16 dari video, misalnya wajah pembicara' },
  { id: 'split', label: 'Dua layar', title: 'Dua bagian video ditumpuk, misalnya facecam di atas dan game di bawah' },
  { id: 'pip', label: 'Kotak kecil', title: 'Satu gambar memenuhi layar dan gambar kedua jadi kotak kecil di atasnya, misalnya game penuh dengan facecam di pojok' },
  { id: 'fit', label: 'Utuh + blur', title: 'Seluruh gambar video, dengan latar salinan gambar yang diburamkan' },
  { id: 'fit-black', label: 'Utuh + hitam', title: 'Seluruh gambar video, dengan latar hitam polos' },
  { id: 'rectangle', label: 'Rectangle', title: 'Video utuh dalam persegi panjang bersudut membulat, dengan ruang untuk judul di bawahnya' }
]

export function LayoutTab({
  video, src, layout, frame, own, canOwn, settings, bannerAsset, busy, track, followAt, tracking, progress, zoom, onLayout, onOwn, onAuto, onSettings, onPickBanner, onFollow, onTrack
}: {
  /** The zoom controls, shown right under the screens they act on. */
  zoom?: ReactNode
  video: RefObject<HTMLVideoElement | null>
  src: Size
  layout: ClipperLayout
  /** The room the screens are laid out in: the frame, or what a hook bar leaves under it. */
  frame: Size
  /** The selected clip's camera path, when it is current for its cut and screens. */
  track: ClipperTrack | null
  /** Where that camera stands now. */
  followAt: { panel: number; x: number; y: number } | null
  tracking: boolean
  progress: string | null
  /** The selected clip has screens of its own. */
  own: boolean
  canOwn: boolean
  settings: ClipperSettings
  bannerAsset: Asset | undefined
  busy: boolean
  onLayout: (layout: ClipperLayout) => void
  onOwn: (own: boolean) => void
  onAuto: () => void
  onSettings: (patch: Partial<ClipperSettings>) => void
  onPickBanner: () => void
  /** Which screen follows a face (null: none). */
  onFollow: (panel: 0 | 1 | null) => void
  onTrack: () => void
}) {
  const elapsed = useElapsed(busy)
  const trackClock = useElapsed(tracking)
  const frames = layout.kind === 'fit' ? [] : panelFrames(layout, frame)
  const follow = followPanel(layout)
  const names = panelNames(layout)
  const fit = fitOf(layout)
  const whole = layout.kind === 'fit' ? fitRect(src, frame, fit) : null
  const pip = layout.kind === 'pip' ? (layout.pip ?? { x: (frames[1].x + frames[1].w / 2) / frame.w, y: (frames[1].y + frames[1].h / 2) / frame.h, w: frames[1].w / frame.w, aspect: frames[1].w / frames[1].h }) : null
  return (
    <>
      <Section title="Bentuk klip">
        <Segmented
          value={layout.kind === 'fit' ? (fit.shape === 'rectangle' ? 'rectangle' : fit.bg === 'black' ? 'fit-black' : 'fit') : layout.kind}
          onChange={(shape: Shape) => onLayout(shape === 'fit' || shape === 'fit-black' || shape === 'rectangle' ? withFitStyle(layout, shape) : withLayoutKind(layout, shape))}
          options={LAYOUT_KINDS} size="sm" className="flex-wrap self-start"
        />
        <Button size="sm" variant="accent" className="self-start" loading={busy} icon={<Sparkles className="size-4" />} onClick={onAuto}>
          {busy ? `AI melihat videonya… ${elapsed ?? ''}` : 'Atur otomatis dengan AI'}
        </Button>
        <p className="text-xs text-muted">AI melihat tiga frame lalu mencari facecam, pembicara, atau isi layar. Hasilnya titik awal; geser lagi sesukamu.</p>
        {canOwn && (
          <label className="flex items-center gap-2.5 text-[13px]">
            <Switch on={own} onChange={onOwn} label="Tata letak khusus klip ini" />
            <span>Tata letak khusus klip ini <span className="text-muted">(klip lain tidak ikut berubah)</span></span>
          </label>
        )}
      </Section>
      {whole && (
        <Section title={fit.shape === 'rectangle' ? 'Bingkai rectangle' : 'Gambar utuh'}>
          {fit.shape === 'rectangle' && <>
            <Slider label="Lengkung sudut" value={fit.radius ?? RECTANGLE_FIT.radius} min={0} max={RECTANGLE_MAX_RADIUS} step={1} show={`${fit.radius ?? RECTANGLE_FIT.radius} px`} onChange={(radius) => onLayout({ ...layout, fit: { ...fit, radius } })} />
            <div className="flex flex-col gap-1 text-[13px]">
              <span className="font-semibold">Latar bingkai</span>
              <Segmented value={fit.bg} onChange={(bg: typeof fit.bg) => onLayout({ ...layout, fit: { ...fit, bg } })} options={[{ id: 'white', label: 'Putih' }, { id: 'black', label: 'Hitam' }, { id: 'blur', label: 'Blur' }]} size="sm" className="self-start" />
            </div>
            <p className="text-xs text-muted">Persegi panjang mengikuti rasio video sumber. Atur judul lewat tab Teks untuk mengisi ruang di bawah gambar.</p>
          </>}
          <Slider label="Ukuran gambar" value={fit.zoom} min={FIT_MIN_ZOOM} max={FIT_MAX_ZOOM} step={0.01} show={`${fit.zoom.toFixed(2).replace('.', ',')}×`} onChange={(zoom) => onLayout({ ...layout, fit: { ...fit, zoom } })} />
          <Slider label="Posisi atas ke bawah" value={(whole.y + whole.h / 2) / frame.h} min={0} max={1} step={0.005} show={percent((whole.y + whole.h / 2) / frame.h)} onChange={(y) => onLayout({ ...layout, fit: { ...fit, y } })} />
          {whole.w !== frame.w && (
            <Slider label="Posisi kiri ke kanan" value={(whole.x + whole.w / 2) / frame.w} min={0} max={1} step={0.005} show={percent((whole.x + whole.w / 2) / frame.w)} onChange={(x) => onLayout({ ...layout, fit: { ...fit, x } })} />
          )}
          {(fit.x !== 0.5 || fit.y !== 0.5 || fit.zoom !== 1) && (
            <button type="button" className="-mt-1 self-start text-xs font-semibold text-accent-dark hover:underline" onClick={() => onLayout({ ...layout, fit: { ...fit, x: 0.5, y: 0.5, zoom: 1 } })}>
              Kembalikan ke tengah dengan ukuran semula
            </button>
          )}
          <p className="text-xs text-muted">Di pratinjau, seret gambarnya untuk menggeser dan gulir untuk mengubah ukurannya. {fit.bg === 'white' ? 'Ruang kosongnya putih.' : fit.bg === 'black' ? 'Ruang kosongnya hitam.' : 'Ruang kosongnya diisi salinan gambar yang diburamkan.'}</p>
        </Section>
      )}
      {layout.kind !== 'fit' && (
        <Section title="Bagian video yang tampil">
          <SourceMap video={video} src={src} layout={layout} frame={frame} at={followAt} onLayout={onLayout} />
          <p className="text-xs text-muted">Seret kotak untuk memilih bagian videonya, seret sudut kanan bawahnya untuk zoom. Di pratinjau, gambar juga bisa diseret dan digulir.</p>
          {frames.map((_, i) => (
            <Slider
              key={i}
              label={frames.length > 1 ? `Zoom ${names[i].toLowerCase()}` : 'Zoom'}
              value={layout.panels[i].zoom}
              min={1}
              max={CLIPPER_MAX_ZOOM}
              step={0.01}
              show={`${layout.panels[i].zoom.toFixed(2).replace('.', ',')}×`}
              onChange={(zoom) => onLayout({ ...layout, panels: i === 0 ? [{ ...layout.panels[0], zoom }, layout.panels[1]] : [layout.panels[0], { ...layout.panels[1], zoom }] })}
            />
          ))}
          {layout.kind === 'split' && (
            <>
              <Slider label="Tinggi layar atas" value={layout.splitAt} min={0.2} max={0.8} step={0.005} show={percent(layout.splitAt)} onChange={(splitAt) => onLayout({ ...layout, splitAt })} />
              <Button size="sm" className="self-start" icon={<ArrowUpDown className="size-4" />} onClick={() => onLayout({ ...layout, panels: [layout.panels[1], layout.panels[0]] })}>
                Tukar atas dan bawah
              </Button>
              <p className="flex flex-wrap gap-x-3 text-xs">
                {names.map((n, i) => (
                  <span key={n} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: PANEL_COLORS[i] }} />{n}</span>
                ))}
              </p>
            </>
          )}
          {pip && (
            <>
              <Slider label="Ukuran kotak kecil" value={pip.w} min={0.15} max={0.9} step={0.01} show={percent(pip.w)} onChange={(w) => onLayout({ ...layout, pip: { ...pip, w } })} />
              <div className="flex items-center gap-2 text-[13px]">
                <span className="font-semibold">Bentuk kotak</span>
                <Segmented
                  value={String(PIP_SHAPES.reduce((best, s, i) => (Math.abs(s.aspect - pip.aspect) < Math.abs(PIP_SHAPES[best].aspect - pip.aspect) ? i : best), 0))}
                  onChange={(v) => onLayout({ ...layout, pip: { ...pip, aspect: PIP_SHAPES[Number(v)].aspect } })}
                  options={PIP_SHAPES.map((s, i) => ({ id: String(i), label: s.label }))}
                  size="sm"
                />
              </div>
              <Button size="sm" className="self-start" icon={<ArrowUpDown className="size-4" />} onClick={() => onLayout({ ...layout, panels: [layout.panels[1], layout.panels[0]] })}>
                Tukar isi layar utama dan kotak
              </Button>
              <p className="text-xs text-muted">Seret kotak kecilnya di pratinjau untuk memindahkannya. Isi tiap layar dipilih lewat kotak berwarna di gambar sumber di atas.</p>
            </>
          )}
        </Section>
      )}
      {zoom}
      {layout.kind !== 'fit' && (
        <Section title="Kamera mengikuti wajah" action={<Switch on={follow !== null} onChange={(on) => onFollow(on ? 0 : null)} label="Kamera mengikuti wajah" />}>
          {follow !== null && (
            <>
              {(layout.kind === 'split' || layout.kind === 'pip') && (
                <Segmented value={String(follow)} onChange={(v) => onFollow(v === '1' ? 1 : 0)} options={names.map((label, i) => ({ id: String(i), label }))} size="sm" className="self-start" />
              )}
              {!canOwn ? (
                <p className="text-[13px] text-ink-2">Pilih satu momen dulu. Wajah dilacak per klip, sepanjang potongannya.</p>
              ) : tracking ? (
                <p className="text-[13px] font-semibold text-ink-2">{progress ?? 'Mencari wajah'} · {trackClock}</p>
              ) : track ? (
                <>
                  <p className="flex items-start gap-2 text-[13px] text-ink-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-ok-ink" strokeWidth={3} />
                    <span>
                      Wajah terlihat di {track.samples ? Math.round((track.found / track.samples) * 100) : 0}% klip ini, dan kamera {track.ramps.length ? `bergeser ${track.ramps.length} kali` : 'tidak perlu bergeser'}. Putar pratinjaunya untuk melihat.
                    </span>
                  </p>
                  {track.samples > 0 && track.found / track.samples < 0.3 && (
                    <p className="flex items-start gap-2 rounded-xl bg-sun-soft px-3 py-2 text-[13px] text-sun-ink">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                      Wajah jarang terlihat di potongan ini. Saat tidak ada wajah, layar diam di posisi terakhirnya.
                    </p>
                  )}
                  {track.cuts?.length ? (
                    <p className="text-[13px] text-ink-2">Video sumbernya berganti kamera {track.cuts.length} kali di klip ini. Layar ikut pindah tepat di frame pergantiannya.</p>
                  ) : null}
                  <Button size="sm" className="self-start" icon={<RefreshCw className="size-4" />} onClick={onTrack}>Lacak ulang</Button>
                </>
              ) : (
                <>
                  <p className="text-[13px] text-ink-2">Wajah belum dilacak untuk potongan dan tata letak yang sekarang. Sebelum itu, layar tampil di posisi yang kamu pilih.</p>
                  <Button size="sm" variant="accent" className="self-start" icon={<ScanFace className="size-4" />} onClick={onTrack}>Lacak wajah</Button>
                </>
              )}
            </>
          )}
          {follow !== null && (
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-semibold text-ink">Kilatan saat ganti kamera</p>
                <p className="text-xs text-muted">Kilatan cahaya singkat tiap video sumber pindah ke kamera lain. Berlaku untuk semua klip yang layarnya mengikuti wajah.</p>
              </div>
              <Switch on={!!settings.cutFlash} onChange={(on) => onSettings({ cutFlash: on })} label="Kilatan saat ganti kamera" />
            </div>
          )}
          <p className="text-xs text-muted">
            Aplikasi mencari wajah lima kali per detik di komputermu sendiri (tanpa AI berbayar), lalu menggeser layar saat orangnya pindah. Yang diikuti adalah wajah di dalam kotak yang kamu pilih. Pertama kali dipakai, model wajah 230 KB diunduh sekali.
          </p>
        </Section>
      )}
      <Section title="Banner dan nama channel">
        {settings.banner ? (
          <>
            <div className="flex items-center gap-2 text-[13px]">
              <span className="min-w-0 flex-1 truncate">{bannerAsset?.prompt ?? 'Banner'}</span>
              <Button size="sm" onClick={onPickBanner}>Ganti</Button>
              <Button size="sm" variant="ghost" icon={<X className="size-4" />} onClick={() => onSettings({ banner: null })}>Lepas</Button>
            </div>
            <Slider label="Posisi banner" value={bannerY(settings, layout)} min={0} max={1} step={0.005} show={settings.banner.y === null ? 'otomatis' : percent(settings.banner.y)} onChange={(y) => onSettings({ banner: { ...settings.banner!, y } })} />
            {settings.banner.y !== null && <AutoPlace onClick={() => onSettings({ banner: { ...settings.banner!, y: null } })} />}
            <Slider label="Lebar banner" value={settings.banner.width} min={0.2} max={1} step={0.01} show={percent(settings.banner.width)} onChange={(width) => onSettings({ banner: { ...settings.banner!, width } })} />
          </>
        ) : (
          <Button size="sm" className="self-start" icon={<ImagePlus className="size-4" />} onClick={onPickBanner}>Pasang banner (gambar)</Button>
        )}
        <p className="text-xs text-muted">Banner adalah gambar milikmu sendiri (PNG transparan paling rapi), misalnya strip nama channel di sambungan dua layar.</p>
        <input
          value={settings.watermark?.text ?? ''}
          onChange={(e) => onSettings({ watermark: e.target.value ? { text: e.target.value, y: settings.watermark?.y ?? 0.62 } : null })}
          placeholder="Nama channel (opsional)"
          aria-label="Nama channel"
          maxLength={40}
          className={cx(inputCls, 'h-10 text-sm')}
        />
        {settings.watermark && <Slider label="Posisi nama channel" value={settings.watermark.y} min={0.04} max={0.96} step={0.005} show={percent(settings.watermark.y)} onChange={(y) => onSettings({ watermark: { ...settings.watermark!, y } })} />}
      </Section>
    </>
  )
}

// ---------- Teks ----------

const HOOK_LOOKS: { id: HookLook; label: string; title?: string }[] = [{ id: 'light', label: 'Putih' }, { id: 'dark', label: 'Hitam' }, { id: 'yellow', label: 'Kuning' }, { id: 'bar', label: 'Pita atas', title: 'Pita putih di atas layar berisi judul, dengan gambar klip di bawahnya' }, { id: 'quote', label: 'Kutipan berita', title: 'Huruf kapital tebal rata kiri, latar putih per baris, dan ikon kutipan hijau' }]
const SUBTITLE_MODES: { id: SubtitleMode; label: string }[] = [{ id: 'original', label: 'Asli' }, { id: 'both', label: 'Asli + terjemahan' }, { id: 'translation', label: 'Terjemahan' }]
const HOOK_TIMES = [{ value: 0, label: 'Sepanjang klip' }, { value: 3, label: '3 detik pertama' }, { value: 5, label: '5 detik pertama' }, { value: 8, label: '8 detik pertama' }]

export function TextTab({
  settings, layout, moment, moments, busy, progress, onSettings, onTranslate
}: {
  settings: ClipperSettings
  /** The screens of the clip on screen, which decide where an unplaced hook sits. */
  layout: ClipperLayout
  moment: ClipperMoment | null
  moments: ClipperMoment[]
  busy: boolean
  progress: string | null
  onSettings: (patch: Partial<ClipperSettings>) => void
  onTranslate: (ids: string[]) => void
}) {
  const { project, updateEditor } = useProject()
  const elapsed = useElapsed(busy)
  if (!project) return null
  const editor = project.editor
  const { hook, subtitles } = settings
  const fresh = (m: ClipperMoment): boolean => !!m.translation && m.translation.lang === subtitles.translateTo && m.translation.key === translationKey(m, subtitles.translateTo)
  const stale = subtitles.translateTo ? moments.filter((m) => !fresh(m)) : []
  const translating = subtitles.translateTo && subtitles.mode !== 'original'
  return (
    <>
      <Section title="Teks hook" action={<Switch on={hook.show} onChange={(show) => onSettings({ hook: { ...hook, show } })} label="Tampilkan teks hook" />}>
        {hook.show && (
          <>
            <Segmented value={hook.look} onChange={(look) => onSettings({ hook: { ...hook, look } })} options={HOOK_LOOKS} size="sm" className="flex-wrap self-start" />
            {hook.look === 'quote' && <p className="text-xs text-muted">Huruf kapital dengan kotak putih per baris dan ikon kutipan hijau. Ubah isinya di tab Klip → Teks hook; tekan Enter untuk menentukan pergantian baris.</p>}
            <Slider label="Ukuran" value={hook.scale} min={0.6} max={1.6} step={0.01} show={percent(hook.scale)} onChange={(scale) => onSettings({ hook: { ...hook, scale } })} />
            {hook.look === 'bar' ? (
              <p className="text-xs text-muted">Pita putih di atas layar berisi teks hook sebagai judul, dan gambar klip disusun di ruang di bawahnya. Pitanya tampil sepanjang klip.</p>
            ) : (
              <>
                <p className="text-xs text-muted">Seret teks hook langsung di pratinjau untuk mengatur posisi kanan/kiri dan atas/bawah. Posisi ini berlaku untuk semua klip.</p>
                <Slider label="Posisi" value={hookY(settings, layout)} min={0.04} max={0.96} step={0.005} show={hook.y === null ? 'otomatis' : percent(hook.y)} onChange={(y) => onSettings({ hook: { ...hook, y } })} />
                {(hook.y !== null || hook.x !== undefined) && <AutoPlace onClick={() => onSettings({ hook: { ...hook, x: undefined, y: null } })} />}
                <Select label="Lama tampil" value={hook.sec} onChange={(sec) => onSettings({ hook: { ...hook, sec } })} options={HOOK_TIMES} size="sm" />
              </>
            )}
          </>
        )}
      </Section>
      <Section title="Subtitle" action={<Switch on={subtitles.show} onChange={(show) => onSettings({ subtitles: { ...subtitles, show } })} label="Tampilkan subtitle" />}>
        {subtitles.show && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Select label="Gaya subtitle" size="sm" value={editor.captionStyle} onChange={(captionStyle: CaptionStyleId) => updateEditor({ captionStyle })} options={CAPTION_STYLES.map((s) => ({ value: s.id, label: s.name }))} />
              <Select label="Font subtitle" size="sm" value={getCaptionFont(editor.captionFont).id} onChange={(captionFont) => updateEditor({ captionFont })} options={CAPTION_FONTS.map((f) => ({ value: f.id, label: f.name, group: f.group, labelStyle: { fontFamily: `'${f.family}'` } }))} menuWidth={240} />
            </div>
            <Slider label="Ukuran" value={captionScaleOf(editor)} min={0.5} max={1.8} step={0.01} show={percent(captionScaleOf(editor))} onChange={(captionScale) => updateEditor({ captionScale })} />
            <div className="flex items-center gap-2 text-[13px]">
              <span className="font-semibold">Kata per tampil</span>
              <Segmented value={String(captionWordsOf(editor))} onChange={(v) => updateEditor({ captionWords: Number(v) })} options={CAPTION_WORD_CHOICES.map((n) => ({ id: String(n), label: String(n) }))} size="sm" />
            </div>
            <p className="text-xs text-muted">Seret subtitle di pratinjau untuk memindahkannya. Kata yang sedang diucapkan disorot.</p>
          </>
        )}
      </Section>
      <Section title="Terjemahan">
        <Select
          label="Bahasa terjemahan"
          size="sm"
          value={subtitles.translateTo}
          onChange={(translateTo) => onSettings({ subtitles: { ...subtitles, translateTo, mode: translateTo ? (subtitles.mode === 'original' ? 'both' : subtitles.mode) : 'original' } })}
          options={[{ value: '', label: 'Tanpa terjemahan' }, ...LANGUAGES.filter((l) => l.code !== project.language).map((l) => ({ value: l.code, label: l.label }))]}
        />
        {subtitles.translateTo && (
          <>
            <Segmented value={subtitles.mode} onChange={(mode) => onSettings({ subtitles: { ...subtitles, mode } })} options={SUBTITLE_MODES} size="sm" className="self-start" />
            {translating && <Slider label="Posisi terjemahan" value={subtitles.translationY} min={0.04} max={0.96} step={0.005} show={percent(subtitles.translationY)} onChange={(translationY) => onSettings({ subtitles: { ...subtitles, translationY } })} />}
            <div className="flex flex-wrap items-center gap-2">
              {moment && (
                <Button size="sm" variant={fresh(moment) ? 'secondary' : 'accent'} loading={busy} icon={<Languages className="size-4" />} onClick={() => onTranslate([moment.id])}>
                  {fresh(moment) ? 'Terjemahkan ulang klip ini' : 'Terjemahkan klip ini'}
                </Button>
              )}
              {stale.length > 1 && <Button size="sm" loading={busy} onClick={() => onTranslate(stale.map((m) => m.id))}>Semua yang belum ({stale.length})</Button>}
            </div>
            {busy && <p className="text-xs text-ink-2">{progress ?? 'Menerjemahkan'} · {elapsed}</p>}
            {moment && !busy && (
              <p className="text-xs text-muted">
                {fresh(moment) ? 'Klip ini sudah diterjemahkan. Terjemahan mengikuti potongannya: kalau Mulai atau Selesai digeser, terjemahkan ulang.' : 'Klip ini belum punya terjemahan untuk potongan dan bahasa yang sekarang.'}
              </p>
            )}
          </>
        )}
        <p className="text-xs text-muted">Terjemahan dibuat oleh model AI yang aktif di Pengaturan, satu permintaan per klip, lalu tampil sebagai baris kedua di bawah subtitle.</p>
      </Section>
    </>
  )
}

// ---------- Terbitkan ----------

export function PublishTab({
  moment, clip, upToDate, renderJob, uploadJob, onChange, onRender
}: {
  moment: ClipperMoment
  /** The rendered file of this moment, if any. */
  clip: Asset | null
  upToDate: boolean
  renderJob: Job | null
  uploadJob: Job | null
  onChange: (patch: Partial<ClipperMoment>) => void
  onRender: () => void
}) {
  const { toast, go } = useApp()
  const project = useProject((s) => s.project)
  const [app, setApp] = useState<AppSettings | null>(null)
  const [key, setKey] = useState<KeyStatus | undefined>()
  const [platforms, setPlatforms] = useState<string[]>([])
  const [sending, setSending] = useState(false)
  useEffect(() => {
    void window.api.settings.get().then((s) => {
      setApp(s)
      setPlatforms(s.uploadPostPlatforms.filter((p) => UPLOAD_PLATFORMS.some((x) => x.id === p)))
    })
    void window.api.settings.keys().then((keys) => setKey(keys.find((k) => k.provider === 'upload-post')))
  }, [])
  if (!project) return null
  const rendering = isRunning(renderJob)
  const uploading = isRunning(uploadJob)
  const connected = !!key?.configured && key.lastOk !== false
  const uploads = Array.isArray(clip?.meta.uploads) ? (clip!.meta.uploads as ClipperUpload[]) : []
  const last = uploads[uploads.length - 1]
  const names = platforms.map((p) => UPLOAD_PLATFORMS.find((x) => x.id === p)?.label ?? p)

  const upload = async (): Promise<void> => {
    if (!clip) return
    const ok = await confirmDialog({
      title: `Unggah ke ${names.join(', ')}?`,
      body: `Klip "${moment.title || moment.hook || 'tanpa judul'}" langsung terbit di akun yang terhubung ke profil ${app?.uploadPostUser}.${upToDate ? '' : ' Catatan: klip ini berubah sejak render terakhir, jadi yang terunggah adalah versi lama.'}`,
      confirm: 'Unggah sekarang'
    })
    if (!ok) return
    setSending(true)
    try {
      await useProject.getState().flush()
      useProject.getState().upsertJob(await window.api.clipper.upload(project.id, clip.id, { platforms, title: moment.title, description: moment.description }))
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <Section title="Judul dan caption">
        <label className="flex flex-col gap-1 text-[13px]">
          <span className="flex justify-between"><span className="font-semibold">Judul (YouTube Shorts, Facebook)</span><span className={cx('font-mono', moment.title.length > YOUTUBE_TITLE_MAX ? 'text-bad-ink' : 'text-muted')}>{moment.title.length}/{YOUTUBE_TITLE_MAX}</span></span>
          <input value={moment.title} onChange={(e) => onChange({ title: e.target.value })} placeholder="Judul klip" aria-label="Judul klip" className={cx(inputCls, 'h-10 text-sm')} />
        </label>
        <label className="flex flex-col gap-1 text-[13px]">
          <span className="font-semibold">Caption (TikTok, Instagram) dan deskripsi</span>
          <AutoTextarea value={moment.description} onChange={(e) => onChange({ description: e.target.value })} rows={3} placeholder="Satu dua kalimat dan beberapa #hashtag" aria-label="Caption klip" className={cx(inputCls, 'py-2.5 text-sm leading-relaxed')} />
        </label>
      </Section>
      <Section title="Render">
        {rendering && renderJob ? (
          <JobProgress job={renderJob} fallback="Merender klip" />
        ) : clip ? (
          <>
            <video key={clip.id} src={clip.url} controls preload="metadata" className="mx-auto h-[280px] rounded-lg bg-black" />
            {!upToDate && (
              <p className="flex items-start gap-2 rounded-xl bg-sun-soft px-3 py-2 text-[13px] text-sun-ink">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                Ada perubahan sejak render ini (potongan, tata letak, atau teks). Render ulang supaya filenya ikut berubah.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={upToDate ? 'secondary' : 'accent'} icon={<RefreshCw className="size-4" />} onClick={onRender}>Render ulang</Button>
              <Button size="sm" icon={<FolderOpen className="size-4" />} onClick={() => void window.api.clipper.reveal(clip.id)}>Buka folder</Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-[13px] text-ink-2">Klip ini belum dirender. Hasilnya MP4 1080×1920 dengan subtitle dan teks hook tertanam, tanpa watermark.</p>
            <Button size="sm" variant="primary" className="self-start" onClick={onRender}>Render klip ini</Button>
          </>
        )}
        {renderJob?.status === 'failed' && !rendering && <p className="text-[13px] text-bad-ink">Render terakhir gagal: {renderJob.error}</p>}
      </Section>
      <Section title="Unggah lewat Upload-Post">
        {!connected ? (
          <>
            <p className="text-[13px] leading-relaxed text-ink-2">
              Hubungkan akun Upload-Post-mu supaya klip bisa langsung terbit ke TikTok, Instagram Reels, YouTube Shorts, dan Facebook Reels dari sini. Tanpa itu, filenya tetap ada di folder ekspor untuk diunggah sendiri.
            </p>
            <Button size="sm" className="self-start" onClick={() => go({ name: 'settings', back: { name: 'project', id: project.id } })}>Atur di Pengaturan</Button>
          </>
        ) : !app?.uploadPostUser ? (
          <>
            <p className="text-[13px] text-ink-2">Kuncinya sudah tersimpan. Pilih dulu profil Upload-Post yang dipakai untuk mengunggah.</p>
            <Button size="sm" className="self-start" onClick={() => go({ name: 'settings', back: { name: 'project', id: project.id } })}>Pilih profil di Pengaturan</Button>
          </>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              {UPLOAD_PLATFORMS.map((p) => {
                const on = platforms.includes(p.id)
                return (
                  <Chip key={p.id} on={on} className="h-8 px-3 text-[13px]" onClick={() => setPlatforms(on ? platforms.filter((x) => x !== p.id) : [...platforms, p.id])}>
                    {p.label}
                  </Chip>
                )
              })}
            </div>
            {uploading && uploadJob ? (
              <JobProgress job={uploadJob} fallback="Mengunggah" />
            ) : (
              <Button size="sm" variant="primary" className="self-start" disabled={!clip || !platforms.length || rendering} loading={sending} icon={<Upload className="size-4" />} onClick={() => void upload()}>
                Unggah klip ini
              </Button>
            )}
            {!clip && <p className="text-xs text-muted">Render klipnya dulu, baru bisa diunggah.</p>}
            <p className="text-xs text-muted">Profil: <span className="font-semibold text-ink-2">{app.uploadPostUser}</span>. Paket gratis Upload-Post 10 unggahan per bulan dan belum termasuk TikTok.</p>
            {uploadJob?.status === 'failed' && !uploading && <p className="text-[13px] text-bad-ink">Unggahan terakhir gagal: {uploadJob.error}</p>}
            {last && (
              <ul className="flex flex-col gap-1.5 rounded-xl bg-sand px-3 py-2.5 text-[13px]">
                {last.platforms.map((r) => (
                  <li key={r.id} className="flex items-start gap-2">
                    {r.ok ? <Check className="mt-0.5 size-4 shrink-0 text-ok-ink" strokeWidth={3} /> : <X className="mt-0.5 size-4 shrink-0 text-bad-ink" strokeWidth={3} />}
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{UPLOAD_PLATFORMS.find((p) => p.id === r.id)?.label ?? r.id}</span>
                      <span className="text-ink-2"> · {r.ok ? 'terkirim' : r.message}</span>
                    </span>
                    {r.url && (
                      <button type="button" aria-label="Buka postingan" title="Buka postingan" className="text-accent-dark" onClick={() => void window.api.app.openExternal(r.url!)}>
                        <ExternalLink className="size-4" />
                      </button>
                    )}
                  </li>
                ))}
                <li className="text-xs text-muted">Unggahan terakhir: {new Date(last.at).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</li>
              </ul>
            )}
          </>
        )}
      </Section>
    </>
  )
}
