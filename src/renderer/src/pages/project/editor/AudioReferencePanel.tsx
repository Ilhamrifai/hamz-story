import { useEffect, useState } from 'react'
import { AudioLines, ChevronDown, Mic, Wand2 } from 'lucide-react'
import { AUDIO_APPLY_PARTS, type AudioApplyPart, type AudioReference } from '@shared/audioReference'
import { MUSIC_MOODS } from '@shared/musicMoods'
import { getVoiceFx } from '@shared/voiceFx'
import { VOICE_STYLES } from '@shared/speech'
import { Button, cx } from '../../../components/ui'
import { errorText, secLabel } from '../../../lib/format'
import { useApp } from '../../../store/app'
import { useProject } from '../../../store/project'
import { useNarration } from '../../../lib/useNarration'

const sec = (n: number): string => `${n.toFixed(1).replace('.', ',')} dtk`
const DENSITY_LABEL = { calm: 'Tenang (efek hanya di aksi yang jelas)', balanced: 'Seimbang', busy: 'Ramai (efek di hampir setiap aksi)' } as const

function Group({ title, open: initial = false, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(initial)
  return (
    <div className="rounded-xl border border-line">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-3 py-2 text-left text-[13px] font-semibold">
        {title}
        <ChevronDown className={cx('size-4 text-muted transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="flex flex-col gap-1.5 border-t border-line px-3 py-2.5 text-[13px] leading-relaxed text-ink-2">{children}</div>}
    </div>
  )
}

const Row = ({ label, value }: { label: string; value: string }) => value ? <p><span className="font-semibold text-ink">{label}:</span> {value}</p> : null

// A reference analysed before punchline voices existed has no punchVoice at all.
const hasPunchVoice = (a: AudioReference['apply']): boolean => !!a.punchVoice && a.punchVoice !== 'none'

/** What the project will get from the reference, in words, so the user knows what "Terapkan" changes. */
function applySummary(r: AudioReference): Record<AudioApplyPart, string> {
  const a = r.apply
  const style = a.voiceStyle === 'reference' ? 'gaya dari referensi' : VOICE_STYLES.find((s) => s.id === a.voiceStyle)?.label ?? 'Natural'
  return {
    voice: `${style}, ${String(a.voicePace).replace('.', ',')}×, efek ${getVoiceFx(a.voiceFx).label}${hasPunchVoice(a) ? `, punchline suara berat ${a.punchVoice}` : ''}`,
    music: a.musicStyle || 'prompt musik dari referensi',
    mix: `musik ${a.musicVolumeDb} dB, ${a.duckMusic ? 'turun saat narasi' : 'tidak diturunkan saat narasi'}`,
    sfx: DENSITY_LABEL[a.soundDensity]
  }
}

/**
 * "Referensi audio": Gemini listens to a reference video's soundtrack like a sound designer and the result maps onto
 * this project's audio settings. One request per analysis; nothing in the project changes until the user applies it.
 */
export function AudioReferencePanel({ total }: { total: number }) {
  const { project, updateEditor, flush } = useProject()
  const { toast } = useApp()
  const [busy, setBusy] = useState(false)
  const [making, setMaking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [startedAt, setStartedAt] = useState(0)
  const [now, setNow] = useState(0)
  // Listening takes half a minute or more; a ticking counter shows it is still working.
  useEffect(() => {
    if (!busy) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [busy])
  const [parts, setParts] = useState<AudioApplyPart[]>(['voice', 'music', 'mix', 'sfx'])
  // After the narrator style changes, re-recording is the next step, so its button sits right here.
  const [voiceApplied, setVoiceApplied] = useState(false)
  const narration = useNarration()
  if (!project) return null
  const ref = project.editor.audioReference

  const analyze = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    setStartedAt(Date.now())
    setNow(Date.now())
    try {
      await flush()
      const r = await window.api.audioReference.analyze(project.id)
      if (r) {
        updateEditor({ audioReference: r })
        toast('success', 'Audio referensi selesai dianalisis. Periksa hasilnya, lalu terapkan bagian yang kamu mau.')
      }
    } catch (e) {
      // Kept on the panel as well: a toast is easy to miss while waiting for a long analysis.
      setError(errorText(e))
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const apply = (): void => {
    if (!ref) return
    const a = ref.apply
    const patch: Parameters<typeof updateEditor>[0] = {}
    if (parts.includes('voice')) Object.assign(patch, { voiceStyle: a.voiceStyle === 'reference' && !a.voiceDirection ? 'natural' : a.voiceStyle, voicePace: a.voicePace, voiceFx: a.voiceFx, ...(hasPunchVoice(a) ? { punchVoice: a.punchVoice } : {}) })
    if (parts.includes('music') && (a.musicStyle || a.musicDescription))
      patch.musicPrompt = { style: a.musicStyle, exclude: a.musicExclude, title: `Seperti ${ref.source.name}`.slice(0, 80), description: a.musicDescription,
        reason: `Ditulis dari musik video referensi ${ref.source.name}: ${ref.music.summary}`.slice(0, 600), durationSec: Math.round(total / 1000) }
    if (parts.includes('mix')) Object.assign(patch, { musicVolumeDb: a.musicVolumeDb, duckMusic: a.duckMusic })
    if (parts.includes('sfx')) patch.motionSound = { ...project.editor.motionSound, density: a.soundDensity }
    updateEditor(patch)
    if (parts.includes('voice')) setVoiceApplied(true)
    toast('success', parts.includes('voice')
      ? 'Diterapkan. Gaya narator berlaku untuk suara yang dibuat sesudah ini: buat ulang narasi untuk mendengarnya.'
      : 'Diterapkan ke proyek ini.')
  }

  const makeMusic = async (): Promise<void> => {
    if (!ref) return
    setMaking(true)
    try {
      const asset = await window.api.assets.synthMusic(project.id, ref.apply.musicMood, total)
      useProject.getState().addAsset(asset)
      updateEditor({ musicAssetId: asset.id, musicStartMs: 0, musicInMs: 0, musicEndMs: null })
      toast('success', 'Musik gratis dengan suasana yang mirip sudah dipasang.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setMaking(false)
    }
  }

  const summary = ref ? applySummary(ref) : null
  const mood = ref ? MUSIC_MOODS.find((m) => m.id === ref.apply.musicMood) : null

  return (
    <div className="flex flex-col gap-3 border-b border-line px-[18px] py-4">
      <div className="flex items-center gap-2">
        <AudioLines className="size-4 text-accent" />
        <span className="text-sm font-semibold">Referensi audio</span>
      </div>
      {!ref && <p className="text-[13px] leading-relaxed text-ink-2">
        Punya video yang audionya ingin kamu tiru? Pilih video atau file audionya. Gemini mendengarkannya seperti sound designer: vokal, musik, efek suara, mixing dan ducking, sampai efek psikologisnya. Hasilnya bisa langsung diterapkan ke narator, musik, dan efek suara proyek ini. Satu permintaan ke Gemini, maksimal 3 menit pertama.
      </p>}
      {ref && summary && (
        <>
          <p className="text-[13px] text-ink-2">
            <span className="font-semibold text-ink">{ref.source.name}</span> · {secLabel(ref.source.durationMs)}
            {ref.source.analyzedSec * 1000 < ref.source.durationMs ? ` (dianalisis ${ref.source.analyzedSec} dtk pertama)` : ''}
            <span className="text-muted"> · didengarkan {ref.model}</span>
          </p>
          <p className="rounded-lg bg-sand px-3 py-2 font-mono text-xs text-ink-2">
            Terukur: {ref.measured.lufs ?? '–'} LUFS · rentang {ref.measured.lra ?? '–'} LU · puncak {ref.measured.truePeak ?? '–'} dBFS
          </p>
          <Group title="Vokal dan narasi" open>
            <p>{ref.voice.summary}</p>
            <Row label="Kejernihan" value={ref.voice.clarity} />
            <Row label="Intonasi" value={ref.voice.intonation} />
            <Row label="Tempo bicara" value={ref.voice.pacing} />
            <Row label="Jeda" value={ref.voice.pauses} />
            <Row label="Penekanan" value={ref.voice.emphasis} />
            <Row label="Pemrosesan" value={ref.voice.processing} />
          </Group>
          <Group title="Musik latar">
            <p>{ref.music.summary}</p>
            <Row label="Genre" value={ref.music.genre} />
            <Row label="Tempo" value={ref.music.bpm ? `sekitar ${ref.music.bpm} BPM` : ''} />
            <Row label="Instrumen" value={ref.music.instruments} />
            <Row label="Nuansa" value={ref.music.mood} />
            {ref.music.changes.length > 0 && <ul className="flex flex-col gap-0.5">
              {ref.music.changes.map((c, i) => <li key={i}><span className="font-mono text-muted">{sec(c.at)}</span> · {c.change}</li>)}
            </ul>}
          </Group>
          <Group title={`Efek suara dan foley (${ref.sfx.length})`}>
            {ref.sfx.length ? <ul className="flex flex-col gap-0.5">
              {ref.sfx.map((s, i) => <li key={i}><span className="font-mono text-muted">{sec(s.at)}</span> · <span className="font-semibold text-ink">{s.sound}</span>{s.purpose ? ` — ${s.purpose}` : ''}</li>)}
            </ul> : <p>Tidak terdengar efek suara yang jelas.</p>}
          </Group>
          <Group title="Mixing dan ducking">
            <p>{ref.mixing.summary}</p>
            <Row label="Level" value={ref.mixing.levels} />
            <Row label="Ducking" value={ref.mixing.ducking} />
            <Row label="Frekuensi bertabrakan" value={ref.mixing.clashes} />
          </Group>
          <Group title="Psikologi suara">
            <p>{ref.psychology}</p>
          </Group>
          <div className="flex flex-col gap-1.5 rounded-xl bg-sun-soft/50 px-3 py-2.5">
            <span className="text-[13px] font-semibold">Terapkan ke proyek ini</span>
            {AUDIO_APPLY_PARTS.map((p) => (
              <label key={p.id} className="flex items-start gap-2 text-[13px]">
                <input type="checkbox" className="mt-1" checked={parts.includes(p.id)} onChange={(e) => setParts((cur) => e.target.checked ? [...cur, p.id] : cur.filter((x) => x !== p.id))} />
                <span><span className="text-ink">{p.label}</span><br /><span className="text-xs text-muted">{summary[p.id]}</span></span>
              </label>
            ))}
            {ref.apply.voiceStyle === 'reference' && ref.apply.voiceDirection && (
              <p className="text-xs text-muted">Arahan narator: <span className="italic">{ref.apply.voiceDirection}</span></p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" variant="primary" disabled={!parts.length} onClick={apply}>Terapkan</Button>
              {(voiceApplied || narration.running) && narration.voiced > 0 && (
                <Button size="sm" variant="accent" icon={<Mic className="size-4" />} loading={narration.running} disabled={narration.running} onClick={() => void narration.start()}>
                  {narration.running ? `${narration.message ?? 'Merekam'} · ${Math.round(narration.progress * 100)}%` : 'Rekam ulang narasi'}
                </Button>
              )}
              {mood && <Button size="sm" variant="ghost" icon={<Wand2 className="size-4" />} loading={making} onClick={() => void makeMusic()}>Buat musik gratis "{mood.label}"</Button>}
            </div>
            <p className="text-xs text-muted">Gaya narator berlaku untuk Gemini TTS. Prompt musik muncul di bagian Prompt musik AI di bawah untuk ditempel di Suno.</p>
          </div>
        </>
      )}
      {busy && <p className="rounded-lg bg-sand px-3 py-2 text-xs leading-relaxed text-ink-2">Pilih filenya di jendela yang terbuka. Setelah itu suaranya diukur lalu didengarkan Gemini, biasanya 20 sampai 60 detik · {Math.max(0, Math.round((now - startedAt) / 1000))} dtk</p>}
      {error && !busy && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-xs leading-relaxed text-bad-ink">{error}</p>}
      <Button size="sm" variant={ref ? 'ghost' : 'accent'} className="self-start" icon={<AudioLines className="size-4" />} loading={busy} onClick={() => void analyze()}>
        {busy ? 'Mendengarkan audio…' : ref ? 'Analisis referensi lain' : 'Pilih video atau audio referensi'}
      </Button>
    </div>
  )
}
