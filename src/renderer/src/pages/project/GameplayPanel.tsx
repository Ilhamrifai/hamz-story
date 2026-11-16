import { useState } from 'react'
import { Gamepad2 } from 'lucide-react'
import { GAMEPLAY_DEFAULT_VOLUME_DB, gameplayBackground } from '@shared/gameplay'
import { Button } from '../../components/ui'
import { errorText, mmss } from '../../lib/format'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'

/**
 * The gameplay recording behind a Roblox Story: pick it, choose where it starts, how loud the game sounds under the
 * narrator and which part of a wide recording a vertical video shows. Used in the Storyboard and the editor's Latar tab.
 */
export function GameplayPanel({ compact = false }: { compact?: boolean }) {
  const { project, assets, updateEditor, flush } = useProject()
  const { toast } = useApp()
  const [busy, setBusy] = useState(false)
  if (!project?.editor.gameplay) return null
  const bg = gameplayBackground(project.editor)
  const asset = bg ? assets[bg.assetId] : undefined
  const durationMs = asset?.durationMs ?? 0
  const set = (patch: Partial<NonNullable<typeof bg>>): void => {
    if (bg) updateEditor({ gameplay: { ...project.editor.gameplay, background: { ...bg, ...patch } } })
  }
  const pick = async (): Promise<void> => {
    setBusy(true)
    try {
      await flush()
      const a = await window.api.gameplay.pick(project.id)
      if (a) {
        useProject.getState().addAsset(a)
        updateEditor({ gameplay: { ...project.editor.gameplay, background: { assetId: a.id, inMs: 0, volumeDb: bg?.volumeDb ?? GAMEPLAY_DEFAULT_VOLUME_DB, focusX: 0.5 } } })
        toast('success', 'Rekaman gameplay terpasang sebagai latar seluruh video.')
      }
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }
  // A recording wider than the frame shows only part of its width; the slider picks which part.
  const frameRatio = project.aspectRatio === '9:16' ? 9 / 16 : 16 / 9
  const wider = !!asset?.width && !!asset.height && asset.width / asset.height > frameRatio + 0.01
  const muted = bg ? bg.volumeDb <= -60 : false

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center gap-2">
        <Gamepad2 className="size-[18px] text-accent" />
        <span className="text-sm font-semibold">Video latar gameplay</span>
      </div>
      {!asset ? (
        <p className="text-[13px] leading-relaxed text-ink-2">
          Pilih rekaman gameplay-mu (MP4, MKV dari OBS, MOV, WebM). Rekaman diputar di belakang seluruh video dan berlanjut dari klip ke klip; kalau lebih pendek dari narasinya, rekaman diulang. Format yang tidak bisa diputar langsung diubah ke MP4 sekali saat dipilih.
        </p>
      ) : (
        <>
          <p className="text-[13px] text-ink-2">
            <span className="font-semibold text-ink">{asset.prompt?.replace(/^Gameplay: /, '')}</span> · {mmss(durationMs)}
            {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ''}
            {asset.meta.hasAudio === false ? ' · tanpa suara' : ''}
          </p>
          <label className="flex flex-col gap-1 text-[13px]">
            <span className="flex justify-between"><span className="font-semibold">Mulai dari</span><span className="font-mono text-ink-2">{mmss(bg!.inMs)}</span></span>
            <input type="range" min={0} max={Math.max(0, durationMs - 1000)} step={1000} value={bg!.inMs} onChange={(e) => set({ inMs: Number(e.target.value) })} aria-label="Mulai dari detik ke" />
          </label>
          {asset.meta.hasAudio !== false && (
            <label className="flex flex-col gap-1 text-[13px]">
              <span className="flex justify-between"><span className="font-semibold">Suara game</span><span className="font-mono text-ink-2">{muted ? 'mati' : `${bg!.volumeDb} dB`}</span></span>
              <input type="range" min={-60} max={0} step={1} value={bg!.volumeDb} onChange={(e) => set({ volumeDb: Number(e.target.value) })} aria-label="Volume suara game" />
              <span className="text-xs text-muted">Geser paling kiri untuk mematikan. Suara game ikut turun saat narator bicara (Musik › Kecilkan saat narasi).</span>
            </label>
          )}
          {wider && (
            <label className="flex flex-col gap-1 text-[13px]">
              <span className="font-semibold">Bagian yang tampil</span>
              <input type="range" min={0} max={1} step={0.01} value={bg!.focusX} onChange={(e) => set({ focusX: Number(e.target.value) })} aria-label="Posisi potongan gameplay" />
              <span className="flex justify-between text-xs text-muted"><span>kiri</span><span>tengah</span><span>kanan</span></span>
            </label>
          )}
        </>
      )}
      <Button size="sm" variant={asset ? 'ghost' : 'accent'} className="self-start" icon={<Gamepad2 className="size-4" />} loading={busy} onClick={() => void pick()}>
        {busy ? 'Menyalin rekaman… (rekaman MKV butuh beberapa menit)' : asset ? 'Ganti rekaman' : 'Pilih rekaman gameplay'}
      </Button>
      {!compact && <p className="text-xs leading-relaxed text-muted">Klip yang punya gambar atau video sendiri tetap menampilkannya; klip lain menampilkan gameplay.</p>}
    </div>
  )
}
