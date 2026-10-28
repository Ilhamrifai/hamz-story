import { useMemo, useState } from 'react'
import { ChevronDown, FolderOutput, Hand, Upload } from 'lucide-react'
import { flowTargets, guessTargets, targetKey, type FlowTarget, type FlowVideoFile } from '@shared/flowKit'
import type { ProjectBundle } from '@shared/types'
import { Select } from '../../components/Select'
import { Button, Menu, Modal } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'

/** "No picture": the row's video is left out. */
const SKIP = ''

/**
 * Storyboard menu for videos made outside the app (Google Flow in the browser, or any video AI): every picture and
 * its prompt out to a folder, then the finished videos back in, matched to their pictures in a dialog.
 */
export function FlowKitMenu() {
  const { project, clips, flush, load } = useProject()
  const { toast } = useApp()
  const [files, setFiles] = useState<FlowVideoFile[] | null>(null)
  if (!project) return null

  const exportKit = async (): Promise<void> => {
    try {
      await flush()
      const kit = await window.api.flowKit.exportKit(project.id)
      if (!kit) return
      if (!kit.count) {
        toast('error', 'Belum ada gambar klip yang bisa disiapkan. Buat atau impor gambarnya dulu.')
        return
      }
      toast(
        'success',
        `${kit.count} gambar dan prompt videonya siap di folder yang baru dibuka.${kit.missing ? ` ${kit.missing} gambar dilewati karena belum ada.` : ''} Baca CARA PAKAI.txt di sana.`
      )
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const pick = async (): Promise<void> => {
    try {
      await flush()
      const picked = await window.api.flowKit.pickVideos()
      if (picked.length) setFiles(picked)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  return (
    <>
      <Menu
        items={[
          { label: 'Siapkan untuk Flow', icon: <FolderOutput className="size-4" />, run: () => void exportKit() },
          { label: 'Impor video sekaligus', icon: <Upload className="size-4" />, run: () => void pick() }
        ]}
        trigger={(open) => (
          <Button
            icon={<Hand className="size-[17px]" />}
            title="Buat video di Google Flow (atau AI video lain) sendiri: siapkan gambar dan prompt semua klip, lalu impor videonya sekaligus."
            disabled={!clips.length}
            onClick={open}
          >
            Video manual
            <ChevronDown className="ml-1 size-3.5" />
          </Button>
        )}
      />
      {files && (
        <FlowImportDialog
          files={files}
          onClose={() => setFiles(null)}
          onDone={(bundle) => {
            load(bundle)
            setFiles(null)
          }}
        />
      )}
    </>
  )
}

function FlowImportDialog({ files, onClose, onDone }: { files: FlowVideoFile[]; onClose: () => void; onDone: (bundle: ProjectBundle) => void }) {
  const { project, clips, assets } = useProject()
  const { toast } = useApp()
  const targets = useMemo(() => flowTargets(clips), [clips])
  const [choice, setChoice] = useState<string[]>(() => guessTargets(files, targets).map((k) => k ?? SKIP))
  const [busy, setBusy] = useState(false)
  if (!project) return null

  const byKey = new Map(targets.map((t) => [targetKey(t), t]))
  const options = [
    { value: SKIP, label: 'Lewati video ini' },
    ...targets.map((t) => ({ value: targetKey(t), label: t.label, hint: t.hasVideo ? 'sudah ada video' : t.hasImage ? undefined : 'belum ada gambar' }))
  ]
  const imageOf = (t: FlowTarget | undefined): string | null => {
    if (!t) return null
    const clip = clips.find((c) => c.id === t.clipId)
    const id = t.shotId ? clip?.shots.find((s) => s.id === t.shotId)?.imageAssetId : clip?.imageAssetId
    return id ? (assets[id]?.url ?? null) : null
  }
  const chosen = choice.filter((k) => k !== SKIP).length
  const replacing = choice.filter((k) => k !== SKIP && byKey.get(k)?.hasVideo).length

  // One picture takes one video: choosing a picture another row had clears that row.
  const set = (row: number, key: string): void => setChoice((c) => c.map((k, i) => (i === row ? key : key !== SKIP && k === key ? SKIP : k)))

  const attach = async (): Promise<void> => {
    setBusy(true)
    try {
      const items = files
        .map((f, i) => ({ f, t: byKey.get(choice[i]) }))
        .filter((x): x is { f: FlowVideoFile; t: FlowTarget } => !!x.t)
        .map(({ f, t }) => ({ path: f.path, clipId: t.clipId, shotId: t.shotId }))
      const r = await window.api.flowKit.importVideos(project.id, items)
      onDone(r.bundle)
      if (r.failed) toast('error', `${r.imported} video terpasang, ${r.failed} gagal. ${r.error ?? ''}`.trim())
      else toast('success', `${r.imported} video terpasang. Klipnya sekarang memutar video itu.`)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title="Impor video sekaligus"
      subtitle="Periksa pasangan tiap video. Nama yang memuat klip-03 langsung dipasangkan; sisanya ditebak dari urutan unduhan."
      width={720}
    >
      <div className="scroll-thin flex max-h-[52vh] flex-col gap-2 overflow-y-auto pr-1">
        {files.map((f, i) => {
          const url = imageOf(byKey.get(choice[i]))
          return (
            <div key={f.path} className="flex items-center gap-3 rounded-xl border border-line-2 p-2">
              {url ? <img src={url} alt="" className="aspect-video w-[72px] shrink-0 rounded-md object-cover" /> : <span className="aspect-video w-[72px] shrink-0 rounded-md bg-sand" />}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[13px] font-semibold" title={f.path}>
                  {f.name}
                </span>
                <span className="text-xs text-muted">
                  {new Date(f.modifiedMs).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </span>
              </span>
              <Select label={`Pasang ${f.name} ke`} value={choice[i]} options={options} onChange={(v) => set(i, v)} className="w-[230px]" align="right" />
            </div>
          )
        })}
      </div>
      {replacing > 0 && <p className="text-[13px] text-ink-2">{replacing} gambar sudah punya video. Videonya diganti; video lama tetap tersimpan sebagai versi.</p>}
      <div className="flex justify-end gap-2">
        <Button disabled={busy} onClick={onClose}>
          Batal
        </Button>
        <Button variant="primary" icon={<Upload className="size-4" />} loading={busy} disabled={!chosen} onClick={() => void attach()}>
          {busy ? 'Memasang video' : `Pasang ${chosen} video`}
        </Button>
      </div>
    </Modal>
  )
}
