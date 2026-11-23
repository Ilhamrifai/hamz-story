import { useState } from 'react'
import { CheckCircle2, ExternalLink, RotateCcw, Search, ShieldCheck, Zap } from 'lucide-react'
import type { Clip, FactCheck, FactClaim, HookIdea } from '@shared/types'
import { factClaimRevision, researchScriptRevision } from '@shared/research'
import { Badge, Button, Modal, cx, inputCls } from '../../components/ui'
import { clipNumber, errorText, relativeTime } from '../../lib/format'
import { useElapsed } from '../../lib/progress'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'

/**
 * Three alternative first lines for scene 1. Most viewers leave in the first seconds, so the opening is worth
 * choosing on purpose; the line it replaces can be put back.
 */
export function HookPicker({ narration, onPick }: { narration: string; onPick: (text: string) => void }) {
  const project = useProject((s) => s.project)
  const flush = useProject((s) => s.flush)
  const { toast } = useApp()
  const [ideas, setIdeas] = useState<HookIdea[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [previous, setPrevious] = useState<string | null>(null)
  const elapsed = useElapsed(busy)
  if (!project) return null

  const ask = async (): Promise<void> => {
    setBusy(true)
    try {
      await flush()
      setIdeas(await window.api.story.hooks(project.id))
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-dashed border-line-2 bg-paper px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Zap className="size-4 text-accent" />
        <span className="text-[13px] font-semibold">Pembuka 5 detik</span>
        <span className="text-xs text-muted">Kalimat pertama menentukan penonton bertahan atau pergi.</span>
        <span className="flex-1" />
        {previous !== null && (
          <button
            type="button"
            onClick={() => {
              onPick(previous)
              setPrevious(null)
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 hover:text-ink"
          >
            <RotateCcw className="size-3.5" />
            Kembalikan yang lama
          </button>
        )}
        <Button size="sm" loading={busy} onClick={() => void ask()}>
          {busy ? `Menulis pilihan${elapsed ? ` · ${elapsed}` : ''}` : ideas ? 'Pilihan lain' : 'Minta 3 pilihan'}
        </Button>
      </div>
      {ideas?.map((idea, i) => (
        <div key={i} className="flex items-start gap-3 rounded-lg border border-line bg-surface px-3 py-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="self-start rounded-full bg-sun-soft px-2 py-0.5 text-[11px] font-semibold text-sun-ink">{idea.kind}</span>
            <span className="text-[14px] leading-relaxed">{idea.text}</span>
            {idea.why && <span className="text-xs text-muted">{idea.why}</span>}
          </div>
          <Button
            size="sm"
            disabled={idea.text.trim() === narration.trim()}
            onClick={() => {
              if (previous === null) setPrevious(narration)
              onPick(idea.text)
            }}
          >
            {idea.text.trim() === narration.trim() ? 'Dipakai' : 'Pakai'}
          </Button>
        </div>
      ))}
    </div>
  )
}

const VERDICT: Record<FactClaim['verdict'], { label: string; tone: 'ok' | 'warn' | 'bad' }> = {
  likely: { label: 'Kemungkinan benar', tone: 'ok' },
  check: { label: 'Perlu dicek', tone: 'warn' },
  doubtful: { label: 'Meragukan', tone: 'bad' }
}

/** Claims still worth a look: anything not judged likely that the user has not ticked. */
export const openClaims = (fc: FactCheck | undefined, clips: Clip[]): number => (fc?.claims ?? [])
  .filter((c) => c.verdict !== 'likely' && (!c.done || c.verifiedRevision !== factClaimRevision(c, clips))).length

/**
 * The script's checkable facts. The AI marks and explains them and suggests a search, but gives no links (it
 * invents them); sources the user fills in are what goes into the upload kit.
 */
export function FactCheckDialog({ open, onClose, onGoTo }: { open: boolean; onClose: () => void; onGoTo: (clipIndex: number) => void }) {
  const project = useProject((s) => s.project)
  const clips = useProject((s) => s.clips)
  const updateEditor = useProject((s) => s.updateEditor)
  const flush = useProject((s) => s.flush)
  const { toast } = useApp()
  const [busy, setBusy] = useState(false)
  const [onlyOpen, setOnlyOpen] = useState(false)
  const elapsed = useElapsed(busy)
  if (!project) return null
  const fc = project.editor.factCheck
  const isConfirmed = (c: FactClaim): boolean => c.done && c.verifiedRevision === factClaimRevision(c, clips)
  const claims = (fc?.claims ?? []).filter((c) => !onlyOpen || (c.verdict !== 'likely' && !isConfirmed(c)))

  const run = async (): Promise<void> => {
    setBusy(true)
    try {
      await flush()
      const initial = useProject.getState(), revision = researchScriptRevision(initial.clips)
      const researchBefore = JSON.stringify(initial.project?.editor.research)
      const result = await window.api.story.factCheck(project.id)
      const current = useProject.getState()
      if (current.project?.id !== project.id || current.project.synopsis !== initial.project?.synopsis
        || researchScriptRevision(current.clips) !== revision || JSON.stringify(current.project.editor.research) !== researchBefore) {
        toast('info', 'Naskah atau sumber berubah selama pemeriksaan. Jalankan Periksa ulang untuk teks terbaru.')
        return
      }
      const { research, ...factCheck } = result
      updateEditor({ factCheck, ...(research ? { research } : {}) })
      await flush()
      toast('success', result.claims.length ? `${result.claims.length} klaim ditemukan.` : 'Tidak ada klaim fakta yang perlu dicek di naskah ini.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const patch = (id: string, p: Partial<FactClaim>): void => {
    if (fc) updateEditor({ factCheck: { ...fc, claims: fc.claims.map((c) => {
      if (c.id !== id) return c
      const next = { ...c, ...p }
      if (p.source !== undefined && p.source !== c.source) next.done = false
      next.verifiedRevision = next.done ? factClaimRevision(next, clips) : undefined
      return next
    }) } })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Cek fakta"
      subtitle={fc ? `Diperiksa ${relativeTime(fc.checkedAt)} · ${openClaims(fc, clips)} belum dicek` : 'AI menandai tahun, nama, angka, dan peristiwa yang sebaiknya kamu pastikan.'}
      width={760}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<ShieldCheck className="size-4" />} loading={busy} onClick={() => void run()}>
          {busy ? `Memeriksa naskah${elapsed ? ` · ${elapsed}` : ''}` : fc ? 'Periksa ulang' : 'Periksa naskah'}
        </Button>
        {fc && fc.claims.length > 0 && (
          <Button variant={onlyOpen ? 'ink' : 'secondary'} onClick={() => setOnlyOpen(!onlyOpen)}>
            {onlyOpen ? 'Tampilkan semua' : 'Hanya yang belum dicek'}
          </Button>
        )}
      </div>
      <p className="text-[13px] leading-relaxed text-muted">
        AI bisa salah dan sering mengarang link, jadi ia hanya memberi kata kunci pencarian. Klik <b className="text-ink-2">Cari</b>, pastikan faktanya, lalu
        tempel link atau nama sumbernya, lalu tandai sudah dicek. Sumber manual ikut ekspor setelah kamu konfirmasi untuk teks adegan saat ini.
        Pemeriksaan ini juga mencocokkan kutipan riset dengan narasi; setelah mengedit narasi, jalankan Periksa ulang.
      </p>
      <div className="scroll-thin flex max-h-[52vh] flex-col gap-2 overflow-y-auto pr-1">
        {fc && claims.length === 0 && <p className="py-4 text-center text-sm text-muted">{onlyOpen ? 'Semua klaim sudah dicek.' : 'Tidak ada klaim fakta di naskah ini.'}</p>}
        {claims.map((c) => (
          <div key={c.id} className={cx('flex flex-col gap-1.5 rounded-xl border px-3.5 py-3', isConfirmed(c) ? 'border-ok-ink/30 bg-ok-soft/40' : 'border-line-2 bg-surface')}>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose()
                  onGoTo(c.scene - 1)
                }}
                className="rounded-md bg-ink px-[7px] py-0.5 font-mono text-xs text-paper hover:bg-ink-2"
                title="Ke adegan ini"
              >
                {clipNumber(c.scene - 1)}
              </button>
              <Badge tone={VERDICT[c.verdict].tone}>{VERDICT[c.verdict].label}</Badge>
              <span className="flex-1" />
              <button
                type="button"
                onClick={() => void window.api.app.openExternal(`https://www.google.com/search?q=${encodeURIComponent(c.query)}`)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent-dark hover:underline"
                title={c.query}
              >
                <Search className="size-3.5" />
                Cari
                <ExternalLink className="size-3" />
              </button>
              <button
                type="button"
                aria-pressed={isConfirmed(c)}
                onClick={() => patch(c.id, { done: !isConfirmed(c) })}
                className={cx(
                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold',
                  isConfirmed(c) ? 'border-ok-ink bg-ok-soft text-ok-ink' : 'border-line-2 text-ink-2 hover:border-ink-2'
                )}
              >
                <CheckCircle2 className="size-3.5" />
                {isConfirmed(c) ? 'Sudah dicek' : 'Tandai sudah dicek'}
              </button>
            </div>
            <span className="text-[14px] font-semibold leading-snug">{c.claim}</span>
            {c.note && <span className="text-[13px] leading-relaxed text-ink-2">{c.note}</span>}
            <input
              value={c.source}
              onChange={(e) => patch(c.id, { source: e.target.value })}
              placeholder="Sumber yang kamu pakai: link, atau judul buku/artikel"
              aria-label="Sumber"
              className={cx(inputCls, 'h-9 text-[13px]')}
            />
          </div>
        ))}
      </div>
    </Modal>
  )
}
