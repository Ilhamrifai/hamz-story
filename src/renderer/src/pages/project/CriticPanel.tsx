import { useState } from 'react'
import { Gavel, Wand2 } from 'lucide-react'
import type { Critique } from '@shared/critic'
import { Button, cx } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'

const sec = (n: number): string => n.toFixed(1).replace('.', ',')

/**
 * The independent critic for a finished motion video. Its score is advice, not truth: the evidence names the seconds so
 * the user can check a claim in the preview before changing anything.
 */
export function CriticPanel({ assetId, disabled, onUseFixes }: { assetId: string | null | undefined; disabled?: boolean; onUseFixes: (critique: Critique) => void }) {
  const asset = useProject((s) => (assetId ? s.assets[assetId] : undefined))
  const toast = useApp((s) => s.toast)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!asset || asset.kind !== 'video' || asset.provider !== 'animation') return null
  const critique = asset.meta.critique

  const run = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try { await window.api.assets.critique(asset.id) } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <div aria-label="Penilaian kritikus" className="rounded-xl border border-line p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">Kritikus AI</span>
        <Button size="sm" icon={<Gavel className="size-4" />} loading={busy} disabled={disabled} onClick={() => void run()}>
          {busy ? 'Menilai video…' : critique ? 'Nilai ulang' : 'Nilai video ini'}
        </Button>
      </div>
      {!critique && !busy && <p className="mt-1 text-xs leading-relaxed text-muted">Model terpisah menilai video aktif bagian ini dengan rubrik, lalu memberi tiga perbaikan lengkap dengan detiknya. Satu permintaan ke model AI aktif.</p>}
      {error && <p role="alert" className="mt-2 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad-ink">{error}</p>}
      {critique && <div className="mt-2 flex flex-col gap-2">
        <p>
          <strong className="font-mono text-base">{sec(critique.mean)}/10</strong>{' '}
          <span className={cx('rounded-full px-2 py-0.5 text-xs', critique.pass ? 'bg-ok-soft text-ok-ink' : 'bg-sun-soft text-sun-ink')}>{critique.pass ? 'Lulus' : 'Belum lulus'}</span>
          {critique.summary && <span className="ml-1 text-ink-2">{critique.summary}</span>}
        </p>
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {critique.scores.map((s) => <p key={s.id} title={s.evidence} className="flex items-baseline justify-between gap-2 rounded-lg bg-sand px-2 py-1 text-xs">
            <span className="min-w-0 truncate">{s.label}</span>
            <span className={cx('shrink-0 font-mono font-semibold', s.score < 7 && 'text-bad-ink')}>{s.score}</span>
          </p>)}
        </div>
        {critique.beats && <div className="text-xs leading-relaxed">
          <p className="text-muted">Narasi di layar: <strong className="text-ink">{critique.beats.filter((b) => b.seen).length}/{critique.beats.length}</strong> kalimat tampil saat diucapkan{critique.timing === 'estimated' ? ' (waktu kalimat masih perkiraan karena suara narasi belum ada)' : ''}.</p>
          {critique.beats.some((b) => !b.seen) && <ul className="mt-1 flex flex-col gap-0.5">
            {critique.beats.filter((b) => !b.seen).map((b, i) => <li key={i} title={b.evidence}><span className="font-mono text-muted">{sec(b.at)} dtk</span> · belum tampil: <span className="text-ink-2">{b.text}</span></li>)}
          </ul>}
        </div>}
        {critique.fixes.length > 0 && <ol className="flex list-decimal flex-col gap-1 pl-5 text-xs leading-relaxed">
          {critique.fixes.map((f, i) => <li key={i}><span className="font-mono text-muted">{sec(f.from)}–{sec(f.to)} dtk</span> · {f.problem} <span className="text-ink-2">→ {f.fix}</span></li>)}
        </ol>}
        {critique.suspects.length > 0 && <p className="text-[11px] leading-relaxed text-muted">Diukur otomatis lalu diperiksa kritikus: {critique.suspects.join('; ')}.</p>}
        <div className="flex flex-wrap items-center gap-2">
          {critique.fixes.length > 0 && <Button size="sm" variant="secondary" icon={<Wand2 className="size-4" />} disabled={disabled} onClick={() => { onUseFixes(critique); toast('info', 'Catatan kritikus masuk ke kolom arahan, di bawah arahanmu sendiri. Klik Susun ulang untuk menerapkannya.') }}>Pakai sebagai arahan</Button>}
          <span className="text-[11px] text-muted">Arahkan kursor ke nilai untuk melihat buktinya. Cek dulu detik yang disebut sebelum mengubah apa pun.</span>
        </div>
      </div>}
    </div>
  )
}
