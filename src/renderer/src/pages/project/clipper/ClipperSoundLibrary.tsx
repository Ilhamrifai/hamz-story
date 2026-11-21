import { useState } from 'react'
import { CLIPPER_SOUND_GROUPS, clipperSoundGroup, type ClipperLibrarySound, type ClipperSoundCatalog } from '@shared/clipperSoundLibrary'
import type { Asset } from '@shared/types'
import { Button, inputCls } from '../../../components/ui'
import { Select } from '../../../components/Select'
import { Section } from './ClipperPanels'

export function ClipperSoundLibrary({ catalog, disabled, onImport, onSave, onListen, onOpen }: {
  catalog: ClipperSoundCatalog | null; disabled: boolean
  onImport: (mode: 'files' | 'folder') => void
  onSave: (sound: ClipperLibrarySound) => void
  onListen: (key: string) => void
  onOpen: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const files = catalog?.files ?? []
  const ready = files.filter((f) => f.group !== 'perlu-ditinjau').length
  return <Section title="Perpustakaan efek asli">
    <div className="flex flex-wrap gap-2">
      <Button size="sm" disabled={disabled} onClick={() => onImport('files')}>Impor file efek</Button>
      <Button size="sm" disabled={disabled} onClick={() => onImport('folder')}>Impor folder efek</Button>
      <Button size="sm" disabled={disabled} onClick={onOpen}>Buka folder</Button>
    </div>
    <p className="text-xs text-muted">{files.length} file · {ready} siap untuk AI · {files.length - ready} perlu ditinjau. File asli disalin; duplikat dilewati.</p>
    <p className="text-xs text-muted">AI memilih dari nama, kategori, dan kegunaan file; belum mendengarkan audionya. Dengarkan lalu koreksi rekomendasi kategori. Efek memakai maksimal 8 detik awal yang terdengar, dengan volume disamakan.</p>
    {catalog && <p className="break-all text-xs text-muted">{catalog.dir}</p>}
    {!!files.length && <Button size="sm" onClick={() => setExpanded(!expanded)}>{expanded ? 'Tutup daftar efek' : 'Atur kategori dan kegunaan'}</Button>}
    {expanded && <>
      <input className={inputCls} aria-label="Cari file efek" placeholder="Cari nama atau kategori…" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="flex max-h-[440px] flex-col gap-2 overflow-y-auto" aria-label="Daftar efek asli">
        {files.filter((f) => `${f.name} ${clipperSoundGroup(f.group).label}`.toLowerCase().includes(query.toLowerCase())).map((f) => <SoundRow key={`${f.key}:${f.group}:${f.hint}`} sound={f} disabled={disabled} onSave={onSave} onListen={onListen} />)}
      </div>
    </>}
  </Section>
}

function SoundRow({ sound, disabled, onSave, onListen }: {
  sound: ClipperLibrarySound; disabled: boolean
  onSave: (sound: ClipperLibrarySound) => void; onListen: (key: string) => void
}) {
  const [draft, setDraft] = useState(sound)
  return <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-line bg-paper p-2.5">
    <span className="break-words text-xs font-semibold">{sound.name}</span>
    <Select label={`Kategori ${sound.name}`} size="sm" disabled={disabled} value={draft.group} options={CLIPPER_SOUND_GROUPS.map((g) => ({ value: g.id, label: g.label }))} onChange={(group) => setDraft({ ...draft, group, hint: draft.hint === clipperSoundGroup(draft.group).hint ? clipperSoundGroup(group).hint : draft.hint })} />
    <textarea className={inputCls} rows={2} maxLength={400} aria-label={`Kegunaan ${sound.name}`} value={draft.hint} onChange={(e) => setDraft({ ...draft, hint: e.target.value })} />
    <div className="flex gap-2">
      <Button size="sm" disabled={disabled} onClick={() => onListen(sound.key)}>Dengarkan</Button>
      <Button size="sm" disabled={disabled || (draft.group === sound.group && draft.hint === sound.hint)} onClick={() => onSave(draft)}>Simpan kegunaan</Button>
    </div>
  </div>
}

/** Include project copies even when their original library folder has since been removed. */
export function projectSoundOptions(assets: Record<string, Asset | undefined>, catalog: ClipperSoundCatalog | null): ClipperLibrarySound[] {
  const files = [...(catalog?.files ?? [])]
  for (const [key, asset] of Object.entries(assets)) {
    if (!key.startsWith('file:') || !asset || files.some((f) => f.key === key)) continue
    const group = clipperSoundGroup(asset.meta.clipperSoundGroup)
    files.push({ key, name: asset.prompt ?? 'Efek proyek', group: group.id, kind: group.kind, hint: 'Salinan tersimpan di proyek ini.' })
  }
  return files
}
