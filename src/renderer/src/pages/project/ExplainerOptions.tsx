import type { ReactNode } from 'react'
import { EDITORIAL_MAX_SECONDS } from '@shared/editorial'
import { EXPLAINER_STYLES, explainerPlan, explainerSettings } from '@shared/explainer'
import { Button, Switch, cx } from '../../components/ui'
import { useProject } from '../../store/project'
import { VideoReferencePanel } from './VideoReferencePanel'

/** Small pictures of the looks that came from the make-short catalogue; the original five keep their own markup below. */
const STYLE_SWATCHES: Record<string, ReactNode> = {
  blueprint: <svg viewBox="0 0 120 120" className="size-full"><path fill="#1d4f8c" d="M0 0h120v120H0z" /><path stroke="#ffffff" strokeOpacity=".15" d="M0 30h120M0 60h120M0 90h120M30 0v120M60 0v120M90 0v120" /><circle cx="60" cy="58" r="24" fill="none" stroke="#fff" strokeWidth="3" /><circle cx="60" cy="58" r="7" fill="none" stroke="#fff" strokeWidth="2" /><path d="M28 98h64M28 94v8M92 94v8" stroke="#fff" strokeWidth="2" /><path d="M60 22v-8" stroke="#e85b4a" strokeWidth="3" /></svg>,
  pixel: <svg viewBox="0 0 120 120" className="size-full" shapeRendering="crispEdges"><path fill="#2b2f5c" d="M0 0h120v120H0z" /><path fill="#3e8e4f" d="M0 90h120v30H0z" /><path fill="#f2c14e" d="M48 42h24v24H48z" /><path fill="#1b1b1b" d="M54 48h6v6h-6zM66 48h-6v6h6z" /><path fill="#e2504c" d="M18 18h12v12H18zM36 18h12v12H36z" /><path fill="#ffffff" d="M84 18h6v6h-6zM96 18h6v6h-6zM90 24h6v6h-6z" /></svg>,
  terminal: <svg viewBox="0 0 120 120" className="size-full"><path fill="#14100a" d="M0 0h120v120H0z" /><g fill="#ffb23e" fontFamily="monospace" fontSize="11"><text x="12" y="30">&gt; RUN</text><text x="12" y="48">[####----]</text><text x="12" y="66">ERR 0</text><text x="12" y="84">&gt; _</text></g><path stroke="#ffb23e" strokeOpacity=".08" d="M0 10h120M0 20h120M0 40h120M0 50h120M0 70h120M0 80h120M0 100h120M0 110h120" /></svg>,
  woodcut: <svg viewBox="0 0 120 120" className="size-full"><path fill="#efe4c8" d="M0 0h120v120H0z" /><path fill="#2f3e6b" d="M17 73l23-35 20 25 18-17 25 27z" /><path d="M14 70l23-35 20 25 18-17 25 27z" fill="none" stroke="#1a1612" strokeWidth="5" strokeLinejoin="round" /><circle cx="90" cy="30" r="10" fill="#d0503c" stroke="#1a1612" strokeWidth="4" /><path d="M20 92q20-6 40 0t40 0M20 104q20-6 40 0t40 0" fill="none" stroke="#1a1612" strokeWidth="3" /></svg>,
  watercolor: <svg viewBox="0 0 120 120" className="size-full"><path fill="#fbf8f1" d="M0 0h120v120H0z" /><ellipse cx="60" cy="88" rx="52" ry="18" fill="#8fb98a" fillOpacity=".55" /><ellipse cx="44" cy="46" rx="26" ry="22" fill="#7aa9d6" fillOpacity=".45" /><ellipse cx="72" cy="40" rx="22" ry="18" fill="#7aa9d6" fillOpacity=".35" /><circle cx="86" cy="70" r="11" fill="#e8925f" fillOpacity=".55" /></svg>,
  glass: <svg viewBox="0 0 120 120" className="size-full"><path fill="#3f4246" d="M0 0h120v120H0z" /><path d="M20 108V48a40 40 0 0180 0v60z" fill="#1d2a4f" /><g stroke="#151515" strokeWidth="4"><path d="M24 104V50a36 36 0 0136-36v90z" fill="#2f6fc0" /><path d="M60 14a36 36 0 0136 36v54H60z" fill="#c0392b" /><path d="M24 70h72M60 14v90" fill="none" /><circle cx="60" cy="56" r="12" fill="#f2c14e" /></g></svg>,
  journalism: <svg viewBox="0 0 120 120" className="size-full"><path fill="#0d0d0f" d="M0 0h120v120H0z" /><rect x="14" y="30" width="56" height="40" fill="#3a3f4a" stroke="#e8e8e8" strokeWidth="2" /><path d="M20 62l14-14 10 8 10-12 12 18" fill="none" stroke="#9aa3b5" strokeWidth="2" /><rect x="16" y="64" width="22" height="7" fill="#e8e8e8" /><circle cx="90" cy="54" r="14" fill="none" stroke="#e63946" strokeWidth="2.5" /><path d="M70 54h6" stroke="#e8e8e8" strokeDasharray="3 2" strokeWidth="1.5" /><rect x="14" y="84" width="50" height="10" fill="#f4d35e" opacity=".85" /><path d="M16 89h46" stroke="#0d0d0f" strokeWidth="4" /><path d="M14 20h34" stroke="#9aa3b5" strokeWidth="2" /></svg>,
  catalog: <svg viewBox="0 0 120 120" className="size-full"><path fill="#ffffff" d="M0 0h120v120H0z" /><path stroke="#000" strokeOpacity=".07" d="M0 30h120M0 60h120M0 90h120M30 0v120M60 0v120M90 0v120" /><circle cx="60" cy="58" r="30" fill="none" stroke="#e63946" strokeWidth="2" strokeDasharray="5 4" /><rect x="44" y="42" width="32" height="32" rx="8" fill="#2a9d8f" /><circle cx="60" cy="58" r="8" fill="#f4d35e" /><path d="M14 102q8-8 16 0t16 0" fill="none" stroke="#222" strokeWidth="2.5" strokeLinecap="round" /><path d="M74 100h32" stroke="#111" strokeWidth="6" /><path d="M14 16h28" stroke="#888" strokeWidth="2" /></svg>,
  stage: <svg viewBox="0 0 120 120" className="size-full"><path fill="#8fd3f4" d="M0 0h120v120H0z" /><path fill="#7cc47f" d="M0 84h120v36H0z" /><circle cx="96" cy="24" r="10" fill="#ffd166" /><rect x="14" y="52" width="26" height="32" fill="#f4a261" stroke="#264653" strokeWidth="2.5" /><path d="M10 54l17-14 17 14z" fill="#e76f51" stroke="#264653" strokeWidth="2.5" strokeLinejoin="round" /><g stroke="#264653" strokeWidth="3" strokeLinecap="round"><circle cx="74" cy="56" r="6" fill="#ffe8d6" /><path d="M74 62v14M74 76l-6 9M74 76l7 8M74 66l-8 5M74 66l9-6" fill="none" /></g><path d="M50 44q4-6 8 0" fill="none" stroke="#fff" strokeWidth="2" /></svg>,
  flat: <svg viewBox="0 0 120 120" className="size-full"><path fill="#fcefd9" d="M0 0h120v120H0z" /><path fill="#f6b8a6" d="M0 86h120v34H0z" /><rect x="34" y="40" width="52" height="46" rx="10" fill="#9fd6c4" stroke="#3a2e3f" strokeWidth="4" /><circle cx="52" cy="58" r="4" fill="#3a2e3f" /><circle cx="68" cy="58" r="4" fill="#3a2e3f" /><path d="M52 70q8 6 16 0" fill="none" stroke="#3a2e3f" strokeWidth="3" strokeLinecap="round" /></svg>
}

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
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5" aria-label="Gaya motion graphics">{EXPLAINER_STYLES.filter((s) => s.id !== 'hikmah').map((s) => <button key={s.id} type="button" aria-label={`Gaya ${s.label}`} aria-pressed={options.style === s.id} onClick={() => {
        updateEditor({ explainer: { ...options, style: s.id } })
        if (s.id === 'editorial' && project.durationSec > EDITORIAL_MAX_SECONDS) updateProject({ durationSec: EDITORIAL_MAX_SECONDS })
      }} className={cx('min-w-0 rounded-xl border p-2 text-left', options.style === s.id ? 'border-accent bg-sun-soft' : 'border-line hover:border-ink-2')}>
        {STYLE_SWATCHES[s.id] ? <div aria-hidden="true" className="relative aspect-square overflow-hidden rounded-lg">{STYLE_SWATCHES[s.id]}</div> : <>
          <div aria-hidden="true" className={cx('relative flex aspect-square items-center justify-center overflow-hidden rounded-lg', s.id === 'diagram' ? 'bg-[#10243c]' : s.id === 'minimal' ? 'bg-[#e9edff]' : s.id === 'editorial' ? 'bg-[#f6f5f0]' : 'bg-[#f3eddf]')}>
            {s.id === 'cutout' && <svg viewBox="0 0 120 120" className="absolute inset-0 z-10 size-full"><path fill="#a4d9ea" d="M0 0h120v120H0z" /><path fill="#8b6547" d="M0 62h120v58H0z" /><path stroke="#2e4933" strokeWidth="4" d="M60 63V35" /><ellipse cx="60" cy="30" rx="23" ry="20" fill="#80af51" stroke="#2e4933" strokeWidth="2" /><path d="M60 62L58 81 45 98M58 81L75 103M58 72L78 83M47 96L32 103M75 103L83 113" fill="none" stroke="#f1dfae" strokeWidth="2" /><ellipse cx="28" cy="81" rx="11" ry="6" fill="#b1aaa0" stroke="#514a42" /><ellipse cx="89" cy="94" rx="14" ry="8" fill="#b1aaa0" stroke="#514a42" /><path d="M0 62h120" stroke="#648845" strokeWidth="5" /></svg>}
            {s.id === 'editorial' ? <div className="flex w-4/5 flex-col items-start gap-1.5"><div className="h-5 w-full bg-[#111]" /><div className="h-5 w-3/5 bg-[#ffd400]" /><div className="h-5 w-4/5 bg-[#111]" /><div className="mt-1 h-1 w-1/2 bg-[#6b6b6b]" /></div> : s.id === 'notebook' ? <div className="flex w-3/4 flex-col gap-2"><div className="h-1.5 w-2/3 bg-[#c65e2f]" />{[0, 1, 2].map((n) => <div key={n} className="flex h-5 items-center gap-1.5 rounded border border-[#393630] bg-white/60 px-1.5"><div className="size-2 rounded-sm bg-[#368577]" /><div className="h-1 w-2/3 bg-[#393630]" /></div>)}</div> : s.id === 'diagram' ? <div className="flex items-center gap-1.5"><div className="size-5 rounded-full border-2 border-[#71ddd0]" /><div className="h-0.5 w-5 bg-[#71ddd0]" /><div className="size-7 rounded border-2 border-[#f5b77b]" /></div> : <div className="flex flex-col items-center gap-2"><div className="h-3 w-16 rounded bg-[#334bc7]" /><div className="size-9 rounded-full border-[5px] border-[#334bc7]" /><div className="h-1 w-12 bg-[#252d50]" /></div>}
          </div>
          </>}
        <span className="mt-2 block text-xs font-semibold">{s.label}</span><span className="mt-1 block text-[11px] leading-relaxed text-muted">{s.note}</span>
      </button>)}</div>
      <p className="text-xs leading-relaxed text-muted">Di Storyboard: pilih klip → Video kreatif → Animasi kode → Rekomendasi AI. Pilih Claude di Pengaturan › Penyusun cerita jika ingin memakainya. Render animasi lokal; penulisan AI memakai kuota penyedia. Durasi akhir mengikuti narasi.</p>
      <VideoReferencePanel disabled={disabled} onBusyChange={onReferenceBusy} />
    </>}
  </fieldset>
}
