import { AFFILIATE_PRESENTATIONS, AFFILIATE_SALES_STYLES, salesStyleOf } from '@shared/affiliate'
import type { AffiliateBrief } from '@shared/types'
import { Field, Segmented, inputCls } from './ui'
import { Select } from './Select'

export function AffiliateBriefFields({ value, onChange }: { value: AffiliateBrief; onChange: (value: AffiliateBrief) => void }) {
  const patch = (change: Partial<AffiliateBrief>): void => onChange({ ...value, ...change })
  const style = salesStyleOf(value.salesStyle)
  return <div className="flex min-w-0 flex-col gap-3" aria-label="Brief video affiliate">
    <div className="grid grid-cols-2 gap-3">
      <Field label="Nama produk">
        <input aria-label="Nama produk" className={`${inputCls} h-10`} maxLength={200} value={value.productName} onChange={(e) => patch({ productName: e.target.value })} placeholder="Contoh: tumbler stainless 600 ml" />
      </Field>
      <Field label="Target pembeli (opsional)">
        <input aria-label="Target pembeli" className={`${inputCls} h-10`} maxLength={400} value={value.audience} onChange={(e) => patch({ audience: e.target.value })} placeholder="Contoh: pekerja yang sering bepergian" />
      </Field>
    </div>
    <Field label="Manfaat dan fitur produk">
      <textarea aria-label="Manfaat dan fitur produk" className={`${inputCls} h-auto resize-y py-2`} rows={2} maxLength={1500} value={value.benefits} onChange={(e) => patch({ benefits: e.target.value })} placeholder="Tulis fitur yang kamu ketahui. Contoh: kapasitas 600 ml, tutup berulir, mudah dibawa." />
    </Field>
    <div className="flex min-w-0 flex-col gap-3">
      <Field label="Tampilan video">
        <Segmented value={value.presentation} onChange={(presentation) => patch({ presentation })} options={AFFILIATE_PRESENTATIONS.map((p) => ({ ...p }))} size="sm" className="flex-wrap self-start" />
      </Field>
      <Field label="Ajakan membeli">
        <input aria-label="Ajakan membeli" className={`${inputCls} h-10`} maxLength={300} value={value.cta} onChange={(e) => patch({ cta: e.target.value })} placeholder="Contoh: lihat detail produk di tautan" />
      </Field>
    </div>
    <Field label="Gaya jualan">
      <Select label="Gaya jualan affiliate" value={style.id} onChange={(id) => { const next = salesStyleOf(id); patch({ salesStyle: next.id, salesPrompt: next.prompt }) }} options={AFFILIATE_SALES_STYLES.map((s, i) => ({ value: s.id, label: `${s.label}${i === 0 ? ' · Rekomendasi' : ''}`, note: s.note }))} />
    </Field>
    <Field label="Prompt gaya jualan (bisa kamu edit)">
      <textarea aria-label="Prompt gaya jualan" className={`${inputCls} h-auto resize-y py-2 text-sm leading-relaxed`} rows={3} maxLength={2000} value={value.salesPrompt ?? style.prompt} onChange={(e) => patch({ salesPrompt: e.target.value })} />
    </Field>
    <p className="text-xs leading-relaxed text-muted">Mengganti gaya mengisi ulang prompt. Rekomendasi memakai pola pembuka → manfaat/demo → ajakan dari panduan TikTok dan Google; hasil penjualan tetap perlu diuji. AI memakai fitur yang kamu tulis, tanpa mengarang diskon atau testimoni.</p>
  </div>
}
