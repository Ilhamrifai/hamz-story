import { useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { MOMENT_KINDS, toggleMomentKind, type MomentSearchOptions } from '@shared/clipperSearch'
import { Popover } from '../../../components/Popover'
import { Button, Switch, cx } from '../../../components/ui'

export function ClipperMomentKinds({ value, disabled, onChange }: { value: MomentSearchOptions; disabled: boolean; onChange: (value: MomentSearchOptions) => void }) {
  const anchor = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const labels = MOMENT_KINDS.filter((k) => value.kinds.includes(k.id)).map((k) => k.label).join(', ')
  return (
    <>
      <button ref={anchor} type="button" aria-label="Jenis momen" aria-expanded={open && !disabled} disabled={disabled} onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-left disabled:opacity-50">
        <span className="min-w-0 flex-1"><span className="block text-xs font-semibold">Jenis momen</span><span className="block truncate text-xs text-muted" title={labels}>{labels}</span></span>
        <ChevronDown className="size-4 shrink-0 text-muted" />
      </button>
      <Popover anchor={anchor} open={open && !disabled} onClose={(reason) => { setOpen(false); if (reason === 'escape') anchor.current?.focus() }} width={352} maxHeight={570} label="Pilih jenis momen">
        <div className="scroll-thin flex min-h-0 flex-col gap-2 overflow-y-auto p-3">
          <p className="text-xs text-muted">Boleh pilih beberapa jenis. Otomatis mencari yang terbaik dari semua kategori.</p>
          <div className="flex flex-col gap-1" role="group" aria-label="Kategori momen">
            {MOMENT_KINDS.map((kind) => {
              const selected = value.kinds.includes(kind.id)
              return <button key={kind.id} type="button" aria-label={kind.label} aria-pressed={selected} onClick={() => onChange(toggleMomentKind(value, kind.id))} className={cx('flex gap-2 rounded-lg px-2.5 py-2 text-left', selected ? 'bg-sun-soft' : 'hover:bg-sand')}>
                <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold">{kind.label}</span><span className="block text-xs leading-relaxed text-muted">{kind.hint}</span></span>
                {selected && <Check className="mt-0.5 size-4 shrink-0 text-accent" />}
              </button>
            })}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-line pt-2"><span className="text-xs font-semibold">Cek gambar video</span><Switch on={value.visual} onChange={(visual) => onChange({ ...value, visual })} label="Cek gambar video" /></div>
          <p className="text-xs leading-relaxed text-muted">Selalu membaca ulang seluruh transkrip sumber. Cek gambar menambahkan sampel video untuk memeriksa kejadian; butuh model vision dan memakai token tambahan. Sampel bisa melewatkan kejadian singkat.</p>
          <p className="text-xs leading-relaxed text-muted">Cari lagi memakai kuota model penyusun cerita di Pengaturan → Kunci API dan model. Transkripsi Whisper lokal tidak memakai kuota LLM.</p>
          <Button size="sm" onClick={() => { setOpen(false); anchor.current?.focus() }}>Selesai</Button>
        </div>
      </Popover>
    </>
  )
}
