import { EDITORIAL_MAX_SECONDS } from '@shared/editorial'
import { EXPLAINER_STYLES, explainerPlan, explainerSettings } from '@shared/explainer'
import { Button, Switch, cx } from '../../components/ui'
import { useProject } from '../../store/project'
import { VideoReferencePanel } from './VideoReferencePanel'

export function ExplainerOptions({ disabled, onReferenceBusy }: { disabled: boolean; onReferenceBusy?: (busy: boolean) => void }) {
  const { project, updateEditor, updateProject } = useProject()
  if (!project || project.editor.affiliate) return null
  const options = explainerSettings(project.editor.explainer)
  const plan = explainerPlan(project.durationSec, options)
  const editorial = options?.style === 'editorial'
  const apply = (durationSec: number): void => {
    updateEditor({ explainer: options ?? { style: 'cutout', scenes: 3 } })
    updateProject({ durationSec, clipSec: null })
  }
  return <fieldset disabled={disabled} aria-label="Rencana penjelasan objek" className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
    <div className="flex items-center gap-3"><Switch on={!!options} onChange={(on) => {
      updateEditor({ explainer: on ? { style: 'cutout', scenes: 3 } : undefined })
      if (on) updateProject({ durationSec: Math.max(60, project.durationSec), clipSec: null })
    }} label="Penjelasan objek · motion graphics" /><span className="text-sm font-semibold">Penjelasan objek · motion graphics</span></div>
    <p className="text-xs leading-relaxed text-ink-2">Jelaskan satu objek dengan diagram, detail, teks dan bentuk bergerak. AI menyusun adegan mengikuti alur, lalu kamu memilih animasi tiap klip di Storyboard.</p>
    {options && <>
      <div className="flex flex-wrap gap-2">{[{ seconds: 60, label: '1 menit · rekomendasi' }, { seconds: 90, label: '1,5 menit · lebih lengkap' }, { seconds: 120, label: '2 menit · mendalam' }].filter((p) => !editorial || p.seconds <= EDITORIAL_MAX_SECONDS).map((p) =>
        <Button key={p.seconds} size="sm" aria-pressed={project.durationSec === p.seconds && project.clipSec === null} variant={project.durationSec === p.seconds && project.clipSec === null ? 'ink' : 'secondary'} onClick={() => apply(p.seconds)}>{p.label}</Button>
      )}</div>
      <span className="text-xs font-semibold">Jumlah adegan utama</span>
      <div className="flex flex-wrap gap-2" aria-label="Jumlah adegan penjelasan">{([{ value: 2, label: '2 adegan' }, { value: 3, label: '3 adegan · rekomendasi' }, { value: 'auto', label: 'Otomatis mengikuti alur' }] as const).map((p) => <Button key={p.value} size="sm" aria-pressed={(options.scenes ?? 'auto') === p.value} variant={(options.scenes ?? 'auto') === p.value ? 'ink' : 'secondary'} onClick={() => updateEditor({ explainer: { ...options, scenes: p.value } })}>{p.label}</Button>)}</div>
      <p className="text-[13px] leading-relaxed text-ink-2"><strong>{plan.fixed ? `${plan.scenes} adegan utama` : `Sekitar ${plan.scenes} adegan utama`}</strong>, rata-rata {plan.secondsPerScene} detik. {editorial ? 'Hook 3 detik → 2–3 poin inti → penutup yang menancap, maksimal 140 kata.' : plan.scenes === 3 ? 'Pembuka → proses di dalam objek → hasil atau perbandingan.' : 'Objek dan kondisi awal → perkembangan proses dan hasil.'} Tiap adegan berisi beberapa gerak mengikuti narasi; pergantian gerak tidak menambah klip.</p>
      {plan.exceedsLimit && <p role="alert" className="text-xs text-bad-ink">Maksimal 60 detik per adegan. Pilih Otomatis atau kurangi durasi total sebelum menyusun naskah.</p>}
      <span className="text-xs font-semibold">Gaya footage animasi</span>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5" aria-label="Gaya motion graphics">{EXPLAINER_STYLES.map((s) => <button key={s.id} type="button" aria-label={`Gaya ${s.label}`} aria-pressed={options.style === s.id} onClick={() => {
        updateEditor({ explainer: { ...options, style: s.id } })
        if (s.id === 'editorial' && project.durationSec > EDITORIAL_MAX_SECONDS) updateProject({ durationSec: EDITORIAL_MAX_SECONDS })
      }} className={cx('min-w-0 rounded-xl border p-2 text-left', options.style === s.id ? 'border-accent bg-sun-soft' : 'border-line hover:border-ink-2')}>
        <div aria-hidden="true" className={cx('relative flex aspect-square items-center justify-center overflow-hidden rounded-lg', s.id === 'diagram' ? 'bg-[#10243c]' : s.id === 'minimal' ? 'bg-[#e9edff]' : s.id === 'editorial' ? 'bg-[#f6f5f0]' : 'bg-[#f3eddf]')}>
          {s.id === 'cutout' && <svg viewBox="0 0 120 120" className="absolute inset-0 z-10 size-full"><path fill="#a4d9ea" d="M0 0h120v120H0z" /><path fill="#8b6547" d="M0 62h120v58H0z" /><path stroke="#2e4933" strokeWidth="4" d="M60 63V35" /><ellipse cx="60" cy="30" rx="23" ry="20" fill="#80af51" stroke="#2e4933" strokeWidth="2" /><path d="M60 62L58 81 45 98M58 81L75 103M58 72L78 83M47 96L32 103M75 103L83 113" fill="none" stroke="#f1dfae" strokeWidth="2" /><ellipse cx="28" cy="81" rx="11" ry="6" fill="#b1aaa0" stroke="#514a42" /><ellipse cx="89" cy="94" rx="14" ry="8" fill="#b1aaa0" stroke="#514a42" /><path d="M0 62h120" stroke="#648845" strokeWidth="5" /></svg>}
          {s.id === 'editorial' ? <div className="flex w-4/5 flex-col items-start gap-1.5"><div className="h-5 w-full bg-[#111]" /><div className="h-5 w-3/5 bg-[#ffd400]" /><div className="h-5 w-4/5 bg-[#111]" /><div className="mt-1 h-1 w-1/2 bg-[#6b6b6b]" /></div> : s.id === 'notebook' ? <div className="flex w-3/4 flex-col gap-2"><div className="h-1.5 w-2/3 bg-[#c65e2f]" />{[0, 1, 2].map((n) => <div key={n} className="flex h-5 items-center gap-1.5 rounded border border-[#393630] bg-white/60 px-1.5"><div className="size-2 rounded-sm bg-[#368577]" /><div className="h-1 w-2/3 bg-[#393630]" /></div>)}</div> : s.id === 'diagram' ? <div className="flex items-center gap-1.5"><div className="size-5 rounded-full border-2 border-[#71ddd0]" /><div className="h-0.5 w-5 bg-[#71ddd0]" /><div className="size-7 rounded border-2 border-[#f5b77b]" /></div> : <div className="flex flex-col items-center gap-2"><div className="h-3 w-16 rounded bg-[#334bc7]" /><div className="size-9 rounded-full border-[5px] border-[#334bc7]" /><div className="h-1 w-12 bg-[#252d50]" /></div>}
        </div>
        <span className="mt-2 block text-xs font-semibold">{s.label}</span><span className="mt-1 block text-[11px] leading-relaxed text-muted">{s.note}</span>
      </button>)}</div>
      <p className="text-xs leading-relaxed text-muted">Di Storyboard: pilih klip → Video kreatif → Animasi kode → Rekomendasi AI. Pilih Claude di Pengaturan › Penyusun cerita jika ingin memakainya. Render animasi lokal; penulisan AI memakai kuota penyedia. Durasi akhir mengikuti narasi.</p>
      <VideoReferencePanel disabled={disabled} onBusyChange={onReferenceBusy} />
    </>}
  </fieldset>
}
