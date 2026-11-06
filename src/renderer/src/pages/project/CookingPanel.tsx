import { useState } from 'react'
import { CookingPot, Map as MapIcon, Sparkles } from 'lucide-react'
import { Button, confirmDialog } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'

/** Segments must be made in order, since each starts from the last frame of the one before it. Masak Anime and Peta geografi share it. */
export function CookingPanel() {
  const { project, clips, flush } = useProject()
  const toast = useApp((s) => s.toast)
  const [busy, setBusy] = useState(false)
  if (!project) return null
  const missing = clips.filter((c) => !c.videoAssetId).length
  const geo = !!project.editor.geo

  const start = async (): Promise<void> => {
    const ok = await confirmDialog({
      title: `Buat ${missing} video berurutan?`,
      body: 'Setiap video memakai kredit layanan video yang kamu pilih. Video dibuat satu per satu, dan proses berhenti kalau ada yang gagal supaya kredit tidak terbuang.',
      confirm: 'Buat video'
    })
    if (!ok) return
    setBusy(true)
    try {
      await flush()
      const run = await window.api.generate.cookingVideos(project.id)
      if (run.error) toast('error', `${run.made} video selesai, lalu berhenti: ${run.error}`)
      else toast('success', `${run.made} video selesai.`)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div aria-label={geo ? 'Panel peta geografi' : 'Panel masak anime'} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-sun-soft px-4 py-3 text-sm">
      {geo ? <MapIcon className="size-[18px] shrink-0" /> : <CookingPot className="size-[18px] shrink-0" />}
      <span className="min-w-0 flex-1 leading-relaxed">
        <strong>{geo ? 'Peta geografi.' : 'Masak Anime.'}</strong>{' '}
        {missing
          ? `${missing} video belum dibuat. Klip pertama dibuat dari gambar baru, lalu frame terakhir tiap video jadi frame awal video berikutnya. ${geo ? 'Buat suara narasinya juga lewat tombol di atas.' : 'Tidak perlu suara narasi.'}`
          : geo ? 'Semua video sudah dibuat. Buat suara narasinya kalau belum, lalu rapikan di Editor.' : 'Semua video sudah dibuat. Kamu bisa merapikannya di Editor.'}
      </span>
      <Button size="sm" variant="accent" loading={busy} disabled={!missing} icon={<Sparkles className="size-4" />} onClick={() => void start()}>
        {busy ? 'Membuat video' : `Buat semua (${missing})`}
      </Button>
    </div>
  )
}
