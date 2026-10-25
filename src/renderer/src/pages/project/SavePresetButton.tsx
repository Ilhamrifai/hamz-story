import { useState } from 'react'
import { BookmarkPlus } from 'lucide-react'
import { Button, Modal, inputCls } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'

/** Saves this project's look, voice and recurring characters as a channel preset for new projects. */
export function SavePresetButton() {
  const project = useProject((s) => s.project)
  const characters = useProject((s) => s.characters)
  const flush = useProject((s) => s.flush)
  const { toast } = useApp()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  if (!project) return null

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      await flush()
      const p = await window.api.presets.save(project.id, name)
      toast('success', `Preset "${p.name}" tersimpan. Pilih di Beranda saat membuat proyek baru.`)
      setOpen(false)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button
        size="lg"
        icon={<BookmarkPlus className="size-[18px]" />}
        onClick={() => {
          setName('')
          setOpen(true)
        }}
      >
        Simpan preset
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Simpan sebagai preset channel" subtitle="Dipakai lagi untuk video baru, supaya tampilan dan suara channel-mu konsisten." width={520}>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Nama preset</span>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !busy && void save()}
            placeholder="Misalnya: Sejarah Makassar · Daeng"
            className={inputCls + ' h-11'}
          />
        </label>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-[13px] text-ink-2">
          <li>Gaya visual, format, durasi, dan bahasa</li>
          <li>Suara narator dan model gambar/video</li>
          <li>Tampilan caption dan volume musik/suara</li>
          <li>
            {characters.length
              ? `Pemeran tetap beserta lembar karakternya: ${characters.map((c) => c.name).join(', ')}`
              : 'Belum ada pemeran tetap di proyek ini'}
          </li>
        </ul>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setOpen(false)}>Batal</Button>
          <Button variant="primary" loading={busy} onClick={() => void save()}>
            Simpan preset
          </Button>
        </div>
      </Modal>
    </>
  )
}
