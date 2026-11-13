import { useEffect, useState } from 'react'
import { HADITHS, HIKMAH_APPROACHES, hadithById, hikmahApproach, type Hadith } from '@shared/hadith'
import { Select } from '../../components/Select'
import { Switch } from '../../components/ui'
import { useProject } from '../../store/project'
import { HikmahLookPicker } from './HikmahLookPicker'

const AUTO = 'auto'

/**
 * The hadith and how its story is told. "Otomatis" lets the writer pick the approach that fits the hadith and differs
 * from recent videos, which is what keeps a channel of many hadith videos from sounding like one template.
 */
export function HikmahOptions({ disabled }: { disabled?: boolean }) {
  const settings = useProject((s) => s.project?.editor.hikmah)
  const updateEditor = useProject((s) => s.updateEditor)
  const [library, setLibrary] = useState<Hadith[]>([])
  useEffect(() => { void window.api.hadiths.list().then(setLibrary, () => setLibrary([])) }, [])
  if (!settings) return null
  // The project's own copy stays pickable even after it was removed from the list.
  const imported = [...library, ...(settings.hadith && !library.some((h) => h.id === settings.hadith!.id) ? [settings.hadith] : [])]
  const set = (patch: Partial<typeof settings>): void => updateEditor({ hikmah: { ...settings, ...patch } })
  const chosen = hikmahApproach(settings.chosen?.approach)

  return (
    <div className="flex flex-col gap-3">
      <Select
        label="Hadis"
        value={settings.hadithId}
        disabled={disabled}
        // A new hadith means the old check and the old approach no longer describe the script.
        onChange={(hadithId) => set({ hadithId, hadith: hadithById(hadithId) ? undefined : imported.find((h) => h.id === hadithId), verified: undefined, chosen: undefined })}
        menuWidth={420}
        options={[...HADITHS, ...imported].map((h) => ({ value: h.id, label: h.title, note: `${h.theme} · ${h.source}` }))}
      />
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-semibold text-ink">Gaya narasi</span>
        <Select
          label="Gaya narasi"
          value={settings.approach ?? AUTO}
          disabled={disabled}
          onChange={(v) => set({ approach: v === AUTO ? undefined : v })}
          menuWidth={420}
          options={[
            { value: AUTO, label: 'Otomatis sesuai hadis', note: 'AI memilih gaya yang paling pas dengan isi hadis dan berbeda dari video sebelumnya' },
            ...HIKMAH_APPROACHES.map((a) => ({ value: a.id, label: a.label, note: a.hint }))
          ]}
        />
        {chosen && (
          <span className="text-xs text-muted">
            Naskah terakhir memakai gaya <b className="text-ink-2">{chosen.label}</b>
            {settings.chosen?.reason ? `: ${settings.chosen.reason}` : '.'}
          </span>
        )}
      </div>
      <HikmahLookPicker value={settings.look} disabled={disabled} onChange={(look) => set({ look })} />
      <label className="flex items-start gap-3">
        <Switch on={settings.modern !== false} disabled={disabled} onChange={(v) => set({ modern: v })} label="Contoh kehidupan modern" />
        <span className="flex flex-col">
          <span className="text-[13px] font-semibold text-ink">Contoh kehidupan modern kalau relevan</span>
          <span className="text-xs">Paling banyak satu contoh dan hanya kalau memang nyambung dengan hadisnya. Matikan supaya cerita tetap di perumpamaannya saja.</span>
        </span>
      </label>
      <label className="flex items-start gap-3">
        <Switch on={settings.fresh !== false} disabled={disabled} onChange={(v) => set({ fresh: v })} label="Hindari pola video sebelumnya" />
        <span className="flex flex-col">
          <span className="text-[13px] font-semibold text-ink">Hindari pola video sebelumnya</span>
          <span className="text-xs">AI membaca pembuka, penutup, dan topik dari 8 video Hikmah terakhirmu, lalu tidak mengulanginya.</span>
        </span>
      </label>
    </div>
  )
}
