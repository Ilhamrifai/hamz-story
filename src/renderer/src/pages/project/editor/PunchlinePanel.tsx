import { useMemo, useState } from 'react'
import { Drama, Mic, Sparkles } from 'lucide-react'
import { GEMINI_VOICES } from '@shared/models'
import { PUNCH_DEFAULT_VOICE, PUNCH_MAX_WORDS, PUNCH_MIN_WORDS, scriptSentences, setPunchline, type ScriptSentence } from '@shared/punchline'
import { Select } from '../../../components/Select'
import { Button, cx } from '../../../components/ui'
import { errorText } from '../../../lib/format'
import { useNarration } from '../../../lib/useNarration'
import { useApp } from '../../../store/app'
import { useProject } from '../../../store/project'

const keyOf = (s: ScriptSentence): string => `${s.clipId}:${s.word}`

export interface Punchlines {
  byClip: Record<string, ScriptSentence[]>
  /** The sentence whose word picker is open. */
  openKey: string | null
  toggleOpen: (s: ScriptSentence) => void
  /** Marks or unmarks words [from, from + count) of the sentence. */
  setWords: (s: ScriptSentence, from: number, count: number, on: boolean) => void
  /** Leaves only the sentence's last `n` words marked. */
  markTail: (s: ScriptSentence, n: number) => void
}

/** The script's sentences per clip, and marking words of one as read by the deep voice. */
export function usePunchlines(): Punchlines {
  const clips = useProject((s) => s.clips)
  const updateClip = useProject((s) => s.updateClip)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const byClip = useMemo(() => {
    const out: Record<string, ScriptSentence[]> = {}
    for (const s of scriptSentences(clips.map((c) => ({ id: c.id, narration: c.narration })))) (out[s.clipId] ??= []).push(s)
    return out
  }, [clips])
  const edit = (s: ScriptSentence, change: (narration: string) => string): void => {
    const clip = useProject.getState().clips.find((c) => c.id === s.clipId)
    if (clip) updateClip(clip.id, { narration: change(clip.narration) })
  }
  return {
    byClip,
    openKey,
    toggleOpen: (s) => setOpenKey((k) => (k === keyOf(s) ? null : keyOf(s))),
    setWords: (s, from, count, on) => edit(s, (n) => setPunchline(n, s.word + from, count, on)),
    markTail: (s, n) => {
      const k = Math.min(n, s.count)
      edit(s, (text) => setPunchline(setPunchline(text, s.word, s.count, false), s.word + s.count - k, k, true))
    }
  }
}

/** The 🎭 button on one sentence: how many of its words the deep voice reads, and opening the word picker. */
export function PunchToggle({ sentence, punch }: { sentence: ScriptSentence | undefined; punch: Punchlines }) {
  if (!sentence) return null
  const marked = sentence.marks.filter(Boolean).length
  const open = punch.openKey === keyOf(sentence)
  return (
    <button type="button" aria-pressed={marked > 0} aria-expanded={open} onClick={() => punch.toggleOpen(sentence)}
      title={marked ? `${marked} kata dibacakan suara berat. Klik untuk mengubahnya.` : 'Pilih kata yang dibacakan suara berat dan dramatis (punchline).'}
      className={cx('inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold', marked ? 'bg-ink text-paper' : 'bg-sand text-ink-2 hover:text-ink', open && 'ring-2 ring-accent/50')}>
      <Drama className="size-3.5" />
      {marked ? `Berat · ${marked} kata` : 'Berat'}
    </button>
  )
}

const chip = (on: boolean): string => cx('h-7 rounded-full px-2.5 text-[11px] font-semibold', on ? 'bg-ink text-paper' : 'bg-sand text-ink-2 hover:text-ink')

/**
 * The word picker under a sentence: the deep voice lands best on its last few words, so those are one click away, and
 * any word can be switched by hand.
 */
export function PunchWords({ sentence, punch }: { sentence: ScriptSentence | undefined; punch: Punchlines }) {
  if (!sentence || punch.openKey !== keyOf(sentence)) return null
  const marked = sentence.marks.filter(Boolean).length
  // A quick pick is "on" when exactly the last n words are marked.
  const isTail = (n: number): boolean => marked === Math.min(n, sentence.count) && sentence.marks.slice(-Math.min(n, sentence.count)).every(Boolean)
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface px-2.5 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-muted">Suara berat di</span>
        {[PUNCH_MIN_WORDS, PUNCH_MAX_WORDS].filter((n) => n < sentence.count).map((n) => (
          <button key={n} type="button" aria-pressed={isTail(n)} onClick={() => punch.markTail(sentence, n)} className={chip(isTail(n))}>{n} kata terakhir</button>
        ))}
        <button type="button" aria-pressed={sentence.punchline} onClick={() => punch.markTail(sentence, sentence.count)} className={chip(sentence.punchline)}>Semua</button>
        {marked > 0 && <button type="button" onClick={() => punch.setWords(sentence, 0, sentence.count, false)} className="h-7 px-1.5 text-[11px] font-semibold text-muted hover:text-ink">Hapus</button>}
      </div>
      <div className="flex flex-wrap gap-1">
        {sentence.words.map((w, i) => (
          <button key={i} type="button" aria-pressed={sentence.marks[i]} onClick={() => punch.setWords(sentence, i, 1, !sentence.marks[i])}
            className={cx('rounded-md px-1.5 py-1 text-[12px] leading-none', sentence.marks[i] ? 'bg-ink font-semibold text-paper' : 'bg-sand text-ink-2 hover:text-ink')}>
            {w}
          </button>
        ))}
      </div>
      <p className="text-[11px] leading-relaxed text-muted">Klik kata untuk menandai atau melepasnya. Paling kena di {PUNCH_MIN_WORDS}–{PUNCH_MAX_WORDS} kata penutup kalimat.</p>
    </div>
  )
}

/**
 * The punchline voice of a Roblox Story: which deep voice reads the marked words, AI picking them, and recording the
 * narration again once marks change (the second voice and its effect are made when the narration is recorded).
 */
export function PunchlineSection() {
  const { project, clips, updateEditor, updateClip, flush } = useProject()
  const { toast } = useApp()
  const narration = useNarration()
  const [busy, setBusy] = useState(false)
  if (!project) return null
  const gemini = project.ttsProvider === 'gemini'
  const marked = clips.reduce((n, c) => n + (c.narration.match(/<berat>/gi)?.length ?? 0), 0)

  const suggest = async (): Promise<void> => {
    setBusy(true)
    try {
      await flush()
      const picks = await window.api.gameplay.suggestPunchlines(project.id)
      for (const p of picks) {
        const clip = useProject.getState().clips.find((c) => c.id === p.clipId)
        // The AI's few words replace whatever was marked in that sentence; other sentences keep their marks.
        if (clip) updateClip(clip.id, { narration: setPunchline(setPunchline(clip.narration, p.sentenceWord, p.sentenceCount, false), p.word, p.count, true) })
      }
      toast('success', picks.length ? `${picks.length} punchline ditandai, masing-masing ${PUNCH_MIN_WORDS}–${PUNCH_MAX_WORDS} kata. Rekam ulang narasi untuk mendengarnya.` : 'AI tidak menemukan kata yang cocok jadi punchline.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2.5 border-b border-line px-[18px] py-3">
      <div className="flex items-center gap-2">
        <Drama className="size-4 text-accent" />
        <span className="text-sm font-semibold">Suara punchline</span>
        <span className="text-xs text-muted">{marked} punchline</span>
      </div>
      <p className="text-xs leading-relaxed text-muted">
        Kata bertanda <b>Berat</b> dibacakan suara kedua yang dalam, lambat, dan dramatis, seperti punchline di cerita gameplay. Paling kena di {PUNCH_MIN_WORDS}–{PUNCH_MAX_WORDS} kata penutup kalimat: klik <b>Berat</b> di kalimatnya untuk memilih kata. {gemini ? 'Narator dan suara berat direkam dalam satu kali jalan. Punchline dibacakan kata demi kata, tiap kata makin berat, dengan dentuman bass dan gema ringan.' : 'Dengan ElevenLabs, punchline memakai suara narator yang sama dengan nada yang makin turun, dentuman bass, dan gema ringan.'}
      </p>
      {gemini && (
        <Select
          label="Suara berat"
          value={project.editor.punchVoice || PUNCH_DEFAULT_VOICE}
          onChange={(v) => updateEditor({ punchVoice: v })}
          menuWidth={300}
          options={GEMINI_VOICES.map((v) => ({ value: v.id, label: v.id, note: v.tone }))}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" icon={<Sparkles className="size-4" />} loading={busy} onClick={() => void suggest()}>Tandai dengan AI</Button>
        {(narration.stale > 0 || narration.running) && narration.voiced > 0 && (
          <Button size="sm" variant="accent" icon={<Mic className="size-4" />} loading={narration.running} disabled={narration.running} onClick={() => void narration.start()}>
            {narration.running ? `${narration.message ?? 'Merekam'} · ${Math.round(narration.progress * 100)}%` : `Rekam ulang narasi (${narration.stale})`}
          </Button>
        )}
      </div>
    </div>
  )
}
