import { useEffect, useState } from 'react'
import { AudioLines, FolderOpen, RefreshCw } from 'lucide-react'
import type { SoundLibraryStatus } from '@shared/api'
import { Badge, Button } from '../components/ui'
import { errorText } from '../lib/format'
import { useApp } from '../store/app'

const GROUP_LABELS: Record<string, string> = { transisi: 'Transisi', 'teks-dan-ui': 'Teks dan tombol', benturan: 'Benturan', kartun: 'Kartun', alam: 'Alam', manusia: 'Manusia', benda: 'Benda', masak: 'Masak', peta: 'Peta dan data', kapal: 'Kapal dan laut', kendaraan: 'Kendaraan', musik: 'Musik penutup dan dentuman' }

/** One row per effect, so filling the folders one download at a time shows what is still missing. */
export function SoundLibrarySection() {
  const toast = useApp((s) => s.toast)
  const [status, setStatus] = useState<SoundLibraryStatus | null>(null)
  const reload = (): void => { void window.api.soundLibrary.status().then(setStatus).catch((e) => toast('error', errorText(e))) }
  useEffect(reload, [])
  if (!status) return null
  const filled = status.entries.filter((e) => e.files.length).length
  const groups = [...new Set(status.entries.map((e) => e.group))]

  return <>
    <div className="mt-5 flex items-start gap-3">
      <span className="mt-1 text-ink"><AudioLines className="size-5" /></span>
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-[22px] font-bold leading-tight">Perpustakaan bunyi</h2>
        <p className="text-sm text-ink-2">Taruh file bunyimu di folder jenisnya. File kamu dipakai lebih dulu, dan folder yang kosong memakai bunyi bawaan kalau ada. Daftar lengkap dan tempat mengunduhnya ada di file DAFTAR-EFEK.md.</p>
      </div>
    </div>
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 text-sm font-semibold">{filled} dari {status.entries.length} jenis efek terisi</span>
        <Button size="sm" icon={<RefreshCw className="size-4" />} onClick={reload}>Muat ulang</Button>
        <Button size="sm" variant="secondary" icon={<FolderOpen className="size-4" />} onClick={() => void window.api.soundLibrary.open().catch((e) => toast('error', errorText(e)))}>Buka folder</Button>
      </div>
      {groups.map((group) => <div key={group} className="flex flex-col gap-1">
        <span className="text-[13px] font-semibold text-ink-2">{GROUP_LABELS[group] ?? group}</span>
        {status.entries.filter((e) => e.group === group).map((e) => <div key={e.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-sand">
          <span className="min-w-0 flex-1 truncate">{e.label}<span className="text-muted"> · {e.search}</span></span>
          {e.priority === 1 && !e.files.length && <Badge tone="warn">Prioritas</Badge>}
          <span className="shrink-0 font-mono text-xs text-muted">{e.files.length ? `${e.files.length} file` : 'kosong'}</span>
        </div>)}
      </div>)}
    </div>
  </>
}
