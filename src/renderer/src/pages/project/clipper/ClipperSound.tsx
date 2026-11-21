import { useEffect, useState } from 'react'
import { Music, Play, Plus, Sparkles, Trash2, Volume2, X, ZoomIn } from 'lucide-react'
import { CLIPPER_SOUNDS, clipperSoundKey, soundDb, type ClipperLayout, type ClipperMoment, type ClipperSettings, type ClipperSoundCue, type ClipperSoundKind, type ClipperZoomSpan } from '@shared/clipper'
import { clipperSoundGroup, type ClipperSoundCatalog, type ClipperLibrarySound } from '@shared/clipperSoundLibrary'
import { ClipperSoundLibrary, projectSoundOptions } from './ClipperSoundLibrary'
import { useApp } from '../../../store/app'
import { errorText } from '../../../lib/format'
import { MUSIC_MOODS, type MusicMood } from '@shared/musicMoods'
import type { Asset } from '@shared/types'
import { Select } from '../../../components/Select'
import { Button } from '../../../components/ui'
import { useElapsed } from '../../../lib/progress'
import { Section, clock } from './ClipperPanels'
import { audition } from './sound'

const tenth = (v: number): number => Math.round(v * 10) / 10
const seconds = (v: number): string => `${v.toFixed(1).replace('.', ',')} dtk`

function Level({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1 text-[13px]">
      <span className="flex justify-between">
        <span className="font-semibold">{label}</span>
        <span className="font-mono text-ink-2">{value > 0 ? '+' : ''}{value} dB</span>
      </span>
      <input type="range" min={min} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
    </label>
  )
}

const stepCls = 'h-7 min-w-8 rounded-lg border border-line-2 bg-surface px-1 font-mono text-xs hover:border-ink-2'

/**
 * Sound effects and background music of the selected clip: the AI's suggestions (which sound, on which word, and
 * why), each effect movable and replaceable by hand, and the music with where it enters after the hook.
 */
export function SoundTab({
  projectId, onSoundAsset, onChooseSound, settings, moment, moments, t, lengthSec, soundAssets, music, musicDb, mood, busy, progress, onMoment, onSettings, onSuggest, onPickMusic, onSynthMusic, onRemoveMusic, onMusicDb, onMood, onSeek
}: {
  projectId: string
  onSoundAsset: (asset: Asset) => void
  onChooseSound: (cueId: string, key: string) => Promise<void>
  settings: ClipperSettings
  moment: ClipperMoment | null
  moments: ClipperMoment[]
  /** Clip second the preview is at, and the clip's length. */
  t: number
  lengthSec: number
  /** The project's sound effect files by kind. */
  soundAssets: Record<string, Asset | undefined>
  music: Asset | undefined
  musicDb: number
  /** The music mood to offer: the AI's last suggestion, or the user's pick. */
  mood: MusicMood
  busy: 'sounds' | 'music' | null
  progress: string | null
  onMoment: (patch: Partial<ClipperMoment>) => void
  onSettings: (patch: Partial<ClipperSettings>) => void
  onSuggest: (momentIds: string[]) => void
  onPickMusic: () => void
  onSynthMusic: (mood: MusicMood) => void
  onRemoveMusic: () => void
  onMusicDb: (db: number) => void
  onMood: (mood: MusicMood) => void
  onSeek: (sec: number) => void
}) {
  const { toast } = useApp()
  const [catalog, setCatalog] = useState<ClipperSoundCatalog | null>(null)
  const [working, setWorking] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const locked = busy !== null || working || !catalog
  useEffect(() => {
    let alive = true
    void window.api.clipperSoundLibrary.status().then((result) => { if (alive) { setCatalog(result); setLoadError(false) } }, (e) => { if (alive) { setLoadError(true); toast('error', errorText(e)) } })
    return () => { alive = false }
  }, [toast])
  const work = async (action: () => Promise<void>): Promise<void> => {
    if (working) return
    setWorking(true)
    try { await action() } catch (e) { toast('error', errorText(e)) } finally { setWorking(false) }
  }
  const importFiles = (mode: 'files' | 'folder'): void => { void work(async () => {
    const result = await window.api.clipperSoundLibrary.import(mode)
    if (result) { setCatalog(result.catalog); toast('success', `${result.added} efek diimpor, ${result.skipped} dilewati (duplikat/tidak didukung/batas perpustakaan).`) }
  }) }
  const listen = (key: string): void => { void work(async () => {
    const asset = await window.api.clipperSoundLibrary.use(projectId, key)
    onSoundAsset(asset)
    const file = catalog?.files.find((f) => f.key === key)
    audition(asset.url, soundDb(file?.kind ?? 'pop', settings.sfxDb))
  }) }
  const save = (file: ClipperLibrarySound): void => { void work(async () => { setCatalog(await window.api.clipperSoundLibrary.update(file.key, file.group, file.hint)) }) }
  const files = projectSoundOptions(soundAssets, catalog)
  const ready = catalog?.files.filter((f) => f.group !== 'perlu-ditinjau').length ?? 0
  const elapsed = useElapsed(busy !== null || working)
  const [guide, setGuide] = useState(false)
  const sounds = moment?.sounds ?? []
  const setSounds = (next: ClipperSoundCue[]): void => onMoment({ sounds: [...next].sort((a, b) => a.at - b.at) })
  const patch = (id: string, change: Partial<ClipperSoundCue>): void => setSounds(sounds.map((c) => (c.id === id ? { ...c, ...change } : c)))
  const without = moments.filter((m) => !m.sounds?.length)
  const label = (kind: ClipperSoundKind): string => CLIPPER_SOUNDS.find((s) => s.id === kind)?.label ?? kind

  return (
    <>
      <ClipperSoundLibrary catalog={catalog} disabled={locked} onImport={importFiles} onSave={save} onListen={listen} onOpen={() => { void work(async () => { await window.api.clipperSoundLibrary.open() }) }} />
      {loadError && <Button size="sm" onClick={() => { void work(async () => { setCatalog(await window.api.clipperSoundLibrary.status()); setLoadError(false) }) }}>Muat ulang perpustakaan</Button>}
      {working && <p role="status" className="text-xs text-muted">Menyiapkan efek suara · {elapsed ?? ''}</p>}
      <Section title="Efek suara">
        {!moment ? (
          <p className="text-[13px] text-ink-2">Pilih satu momen dulu. Efek suara dipasang per klip, di kata yang tepat.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="accent" loading={busy === 'sounds'} disabled={locked || (!!catalog?.files.length && !ready)} icon={<Sparkles className="size-4" />} onClick={() => onSuggest([moment.id])}>
                {busy === 'sounds' ? `${progress ?? 'Memilih efek suara'} · ${elapsed ?? ''}` : sounds.length ? 'Minta saran AI lagi' : 'Saran efek suara dari AI'}
              </Button>
              {without.length > 1 && !locked && (!catalog?.files.length || ready > 0) && <Button size="sm" onClick={() => onSuggest(without.map((m) => m.id))}>Semua klip yang belum ({without.length})</Button>}
            </div>
            <p className="text-xs text-muted">{ready ? `AI memilih dari ${ready} file efek aslimu, lalu menentukan kata dan alasan pemasangannya. Boleh tanpa efek kalau tidak cocok.` : catalog?.files.length ? 'Semua efek masih perlu ditinjau. Atur kategori dan kegunaan dulu agar AI dapat memilih file asli.' : 'Belum ada file asli. Saran AI memakai bunyi bawaan sampai kamu mengimpor efek sendiri.'} Saran memakai kuota model AI teks yang dipilih di Pengaturan; impor dan dengarkan diproses lokal.</p>
            {sounds.length > 0 && (
              <ul className="flex flex-col gap-2">
                {sounds.map((c) => (
                  <li key={c.id} className="flex flex-col gap-1.5 rounded-xl border border-line bg-paper px-2.5 py-2">
                    <div className="flex items-center gap-1.5">
                      <button type="button" title="Lompat ke sini di pratinjau" className="w-[52px] shrink-0 text-left font-mono text-xs font-semibold text-accent-dark hover:underline" onClick={() => onSeek(Math.max(0, c.at - 0.8))}>
                        {clock(c.at * 1000)}
                      </button>
                      <div className="min-w-0 flex-1">
                        <Select<string> label="Jenis bunyi" size="sm" disabled={locked} value={clipperSoundKey(c)} onChange={(key) => { void work(() => onChooseSound(c.id, key)) }} options={[
                          ...files.map((f) => ({ value: f.key, label: f.name, group: clipperSoundGroup(f.group).label, note: f.hint })),
                          ...CLIPPER_SOUNDS.map((s) => ({ value: s.id, label: s.label, note: s.use, group: 'Bunyi bawaan / hening' }))
                        ]} menuWidth={330} />
                      </div>
                      {c.kind !== 'silence' && (
                        <button type="button" aria-label={`Dengarkan ${soundAssets[clipperSoundKey(c)]?.prompt ?? label(c.kind)}`} title="Dengarkan bunyinya" className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line-2 bg-surface hover:border-ink-2" onClick={() => audition(soundAssets[clipperSoundKey(c)]?.url, soundDb(c.kind, settings.sfxDb))}>
                          <Play className="size-3.5" />
                        </button>
                      )}
                      <button type="button" aria-label="Hapus efek ini" title="Hapus" className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-bad-soft hover:text-bad-ink" onClick={() => setSounds(sounds.filter((x) => x.id !== c.id))}>
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-ink-2">
                      <span className="shrink-0">Geser</span>
                      {[-0.5, -0.1, 0.1, 0.5].map((d) => (
                        <button key={d} type="button" aria-label={`Geser ${d > 0 ? 'maju' : 'mundur'} ${Math.abs(d)} detik`} className={stepCls} onClick={() => patch(c.id, { at: Math.min(lengthSec - 0.05, Math.max(0, tenth(c.at + d))) })}>
                          {d > 0 ? '+' : '−'}{String(Math.abs(d)).replace('.', ',')}
                        </button>
                      ))}
                    </div>
                    {c.why && <p className="text-xs leading-relaxed text-muted">{c.why}</p>}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setSounds([...sounds, { id: crypto.randomUUID(), kind: 'pop', at: tenth(Math.min(lengthSec - 0.05, Math.max(0, t))), why: '' }])}>
                Tambah efek di posisi ini
              </Button>
              {sounds.length > 0 && <Button size="sm" variant="ghost" icon={<X className="size-4" />} onClick={() => setSounds([])}>Hapus semua</Button>}
            </div>
            {sounds.some((c) => c.kind !== 'silence') && <Level label="Volume efek suara" value={settings.sfxDb} min={-18} max={12} onChange={(sfxDb) => onSettings({ sfxDb })} />}
          </>
        )}
      </Section>

      <Section title="Musik latar">
        {music ? (
          <>
            <div className="flex items-center gap-2 text-[13px]">
              <Music className="size-4 shrink-0 text-accent" />
              <span className="min-w-0 flex-1 truncate font-semibold">{music.prompt ?? 'Musik'}</span>
              <Button size="sm" variant="ghost" icon={<X className="size-4" />} onClick={onRemoveMusic}>Lepas</Button>
            </div>
            <Level label="Volume musik" value={musicDb} min={-40} max={-6} onChange={onMusicDb} />
            {moment && (
              <label className="flex flex-col gap-1 text-[13px]">
                <span className="flex justify-between">
                  <span className="font-semibold">Musik masuk di</span>
                  <span className="font-mono text-ink-2">{(moment.musicStart ?? 0) > 0 ? seconds(moment.musicStart!) : 'awal klip'}</span>
                </span>
                <input type="range" min={0} max={Math.min(10, tenth(lengthSec / 2))} step={0.1} value={moment.musicStart ?? 0} onChange={(e) => onMoment({ musicStart: Number(e.target.value) })} aria-label="Musik masuk di detik ke" />
                <span className="text-xs text-muted">Biarkan kalimat pembuka terdengar bersih, lalu musik masuk pelan saat ceritanya mulai. Saran AI mengisinya otomatis.</span>
              </label>
            )}
            <p className="text-xs text-muted">Musik ini dipakai semua klip proyek. Untuk klip obrolan, pilih musik tanpa vokal supaya ucapannya mudah diikuti.</p>
          </>
        ) : (
          <p className="text-[13px] text-ink-2">Belum ada musik. Buat musik gratis dari aplikasi (tanpa lisensi, tanpa unduhan), atau pilih file musikmu sendiri.</p>
        )}
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <Select label="Suasana musik" size="sm" value={mood} onChange={onMood} options={MUSIC_MOODS.map((m) => ({ value: m.id, label: m.label, note: m.hint }))} menuWidth={300} />
          </div>
          <Button size="sm" variant={music ? 'secondary' : 'accent'} loading={busy === 'music'} disabled={busy !== null} icon={<Music className="size-4" />} onClick={() => onSynthMusic(mood)}>
            {music ? 'Ganti' : 'Buat musik'}
          </Button>
        </div>
        <Button size="sm" className="self-start" disabled={busy !== null} onClick={onPickMusic}>{music ? 'Ganti dengan file sendiri' : 'Pilih file musik sendiri'}</Button>
      </Section>

      <Section title="Panduan memilih suara" action={<button type="button" className="text-xs font-semibold text-accent-dark hover:underline" onClick={() => setGuide(!guide)}>{guide ? 'Tutup' : 'Buka'}</button>}>
        {guide ? (
          <ul className="flex flex-col gap-1.5 text-[13px] leading-relaxed text-ink-2">
            {CLIPPER_SOUNDS.map((s) => (
              <li key={s.id} className="flex items-start gap-2">
                <Volume2 className="mt-1 size-3.5 shrink-0 text-muted" />
                <span><strong className="text-ink">{s.label}</strong>: {s.use}.</span>
              </li>
            ))}
            <li className="text-xs text-muted">Potongan biasa antarkalimat cukup dibiarkan tanpa efek. File bunyi di perpustakaan bunyimu (Pengaturan) otomatis dipakai menggantikan bunyi bawaan.</li>
          </ul>
        ) : (
          <p className="text-xs text-muted">Kapan dentuman, pop, riser, whoosh, atau hening paling cocok.</p>
        )}
      </Section>
    </>
  )
}

/**
 * Zooms of the selected clip: stretches where the picture jumps closer, or where the small screen of a
 * picture-in-picture clip grows, the way a reaction is underlined in short videos.
 */
export function ZoomSection({
  layout, settings, moment, t, lengthSec, busy, progress, onMoment, onSettings, onSuggest, onSeek
}: {
  layout: ClipperLayout
  settings: ClipperSettings
  moment: ClipperMoment | null
  t: number
  lengthSec: number
  busy: boolean
  progress: string | null
  onMoment: (patch: Partial<ClipperMoment>) => void
  onSettings: (patch: Partial<ClipperSettings>) => void
  onSuggest: () => void
  onSeek: (sec: number) => void
}) {
  const elapsed = useElapsed(busy)
  const zooms = moment?.zooms ?? []
  const pip = layout.kind === 'pip'
  const setZooms = (next: ClipperZoomSpan[]): void => onMoment({ zooms: [...next].sort((a, b) => a.at - b.at) })
  const patch = (id: string, change: Partial<ClipperZoomSpan>): void => setZooms(zooms.map((z) => (z.id === id ? { ...z, ...change } : z)))
  const amount = pip ? settings.zoom.pip : settings.zoom.punch
  return (
    <Section title="Zoom">
      {layout.kind === 'fit' ? (
        <p className="text-[13px] text-ink-2">Zoom otomatis tidak berlaku untuk bentuk Utuh dan Rectangle. Ukuran gambarnya tetap bisa kamu atur di tab Layar. Untuk zoom otomatis, pilih Satu layar, Dua layar, atau Kotak kecil.</p>
      ) : !moment ? (
        <p className="text-[13px] text-ink-2">Pilih satu momen dulu. Zoom dipasang per klip.</p>
      ) : (
        <>
          <p className="text-xs text-muted">
            {pip ? 'Selama zoom, kotak kecilnya membesar dari pojoknya lalu kembali kecil, cocok untuk menonjolkan reaksi.' : 'Selama zoom, gambar melompat lebih dekat lalu kembali, untuk menekankan punchline atau kalimat kunci.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="accent" loading={busy} icon={<Sparkles className="size-4" />} onClick={onSuggest}>
              {busy ? `${progress ?? 'Memilih momen zoom'} · ${elapsed ?? ''}` : zooms.length ? 'Minta saran AI lagi' : 'Saran zoom dari AI'}
            </Button>
            <Button size="sm" icon={<ZoomIn className="size-4" />} onClick={() => setZooms([...zooms, { id: crypto.randomUUID(), at: tenth(Math.min(lengthSec - 0.5, Math.max(0, t))), len: Math.min(2, tenth(lengthSec - Math.max(0, t))) }])}>
              Zoom di posisi ini
            </Button>
          </div>
          {zooms.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {zooms.map((z) => (
                <li key={z.id} className="flex items-center gap-1.5 rounded-xl border border-line bg-paper px-2.5 py-1.5 text-xs">
                  <button type="button" title="Lompat ke sini di pratinjau" className="w-[52px] shrink-0 text-left font-mono font-semibold text-accent-dark hover:underline" onClick={() => onSeek(Math.max(0, z.at - 0.8))}>
                    {clock(z.at * 1000)}
                  </button>
                  <span className="w-[52px] shrink-0 font-mono text-ink-2">{seconds(z.len)}</span>
                  <button type="button" aria-label="Zoom lebih pendek" className={stepCls} onClick={() => patch(z.id, { len: Math.max(0.5, tenth(z.len - 0.5)) })}>−0,5</button>
                  <button type="button" aria-label="Zoom lebih panjang" className={stepCls} onClick={() => patch(z.id, { len: Math.min(10, tenth(z.len + 0.5)) })}>+0,5</button>
                  <span className="flex-1" />
                  <button type="button" aria-label="Hapus zoom ini" title="Hapus" className="flex size-7 items-center justify-center rounded-lg text-muted hover:bg-bad-soft hover:text-bad-ink" onClick={() => setZooms(zooms.filter((x) => x.id !== z.id))}>
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className="flex flex-col gap-1 text-[13px]">
            <span className="flex justify-between">
              <span className="font-semibold">{pip ? 'Besar kotak saat zoom' : 'Seberapa dekat'}</span>
              <span className="font-mono text-ink-2">{amount.toFixed(2).replace('.', ',')}×</span>
            </span>
            <input
              type="range" min={pip ? 1.2 : 1.1} max={pip ? 4 : 2.5} step={0.05} value={amount} aria-label={pip ? 'Besar kotak saat zoom' : 'Seberapa dekat zoomnya'}
              onChange={(e) => onSettings({ zoom: pip ? { ...settings.zoom, pip: Number(e.target.value) } : { ...settings.zoom, punch: Number(e.target.value) } })}
            />
          </label>
        </>
      )}
    </Section>
  )
}
