import { useMemo, useState } from 'react'
import { Drama, Mic, Sparkles } from 'lucide-react'
import { GEMINI_VOICES } from '@shared/models'
import { PUNCH_DEFAULT_VOICE, scriptSentences, setPunchline, type ScriptSentence } from '@shared/punchline'
import { Select } from '../../../components/Select'
import { Button, cx } from '../../../components/ui'
import { errorText } from '../../../lib/format'
import { useNarration } from '../../../lib/useNarration'
import { useApp } from '../../../store/app'
import { useProject } from '../../../store/project'

/** The script's sentences per clip, and turning one of them into a punchline or back. */
export function usePunchlines(): { byClip: Record<string, ScriptSentence[]>; toggle: (s: ScriptSentence) => void } {
  const clips = useProject((s) => s.clips)
  const updateClip = useProject((s) => s.updateClip)
  const byClip = useMemo(() => {
    const out: Record<string, ScriptSentence[]> = {}
    for (const s of scriptSentences(clips.map((c) => ({ id: c.id, narration: c.narration })))) (out[s.clipId] ??= []).push(s)
    return out
  }, [clips])
  const toggle = (s: ScriptSentence): void => {
    const clip = useProject.getState().clips.find((c) => c.id === s.clipId)
    if (clip) updateClip(clip.id, { narration: setPunchline(clip.narration, s.word, s.count, !s.punchline) })
  }
  return { byClip, toggle }
}

/** The 🎭 button on one sentence. */
export function PunchToggle({ sentence, onToggle }: { sentence: ScriptSentence | undefined; onToggle: (s: ScriptSentence) => void }) {
  if (!sentence) return null
  return (
    <button type="button" aria-pressed={sentence.punchline} onClick={() => onToggle(sentence)}
      title={sentence.punchline ? 'Kalimat ini dibacakan suara berat. Klik untuk kembali ke narator.' : 'Bacakan kalimat ini dengan suara berat dan dramatis (punchline).'}
      className={cx('inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold', sentence.punchline ? 'bg-ink text-paper' : 'bg-sand text-ink-2 hover:text-ink')}>
      <Drama className="size-3.5" />
      Berat
    </button>
  )
}

/**
 * The punchline voice of a Roblox Story: which deep voice reads the marked lines, AI picking the lines, and recording the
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
        if (clip) updateClip(clip.id, { narration: setPunchline(clip.narration, p.word, p.count, true) })
      }
      toast('success', picks.length ? `${picks.length} kalimat ditandai sebagai punchline. Rekam ulang narasi untuk mendengarnya.` : 'AI tidak menemukan kalimat yang cocok jadi punchline.')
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
        <span className="text-xs text-muted">{marked} kalimat</span>
      </div>
      <p className="text-xs leading-relaxed text-muted">
        Kalimat bertanda <b>Berat</b> dibacakan suara kedua yang dalam, lambat, dan dramatis, seperti punchline di cerita gameplay. {gemini ? 'Narator dan suara berat direkam dalam satu kali jalan, lalu punchline diberi efek nada yang makin turun di akhir, bass, dan gema ringan.' : 'Dengan ElevenLabs, punchline memakai suara narator yang sama dengan efek nada yang makin turun di akhir, bass, dan gema ringan.'}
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
