import { useState } from 'react'
import { Box, ChevronDown, CodeXml, Columns2, Film, MapIcon, Move, PersonStanding, Sparkles, Type, Waves, Workflow } from 'lucide-react'
import { allowsCartoon, allowsCodeAnimation, creativeVideoRevision, VIDEO_CREATIVE_MODES, type VideoCreativeMode } from '@shared/videoCreative'
import { Button, Menu } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useElapsed } from '../../lib/progress'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'
import { flushShots, saveShots } from './ClipShots'
import { AnimationMaker } from './AnimationMaker'
import { CartoonMaker } from './CartoonMaker'

const pending = new Set<string>()
const icons = { auto: Sparkles, footage: Film, camera: Move, character: PersonStanding, subtle: Waves, comparison: Columns2, map: MapIcon, diagram: Workflow }

export function CreativeVideoMenu({ clipId, shotId = null, disabled = false }: { clipId: string; shotId?: string | null; disabled?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [animationOpen, setAnimationOpen] = useState(false)
  const [cartoonOpen, setCartoonOpen] = useState(false)
  const [editorialOpen, setEditorialOpen] = useState(false)
  const elapsed = useElapsed(busy)
  const toast = useApp((s) => s.toast)
  const editor = useProject((s) => s.project?.editor)
  const code = allowsCodeAnimation(editor), cartoon = allowsCartoon(editor)
  const make = async (mode: VideoCreativeMode): Promise<void> => {
    const key = JSON.stringify([clipId, shotId])
    if (pending.has(key)) return
    pending.add(key)
    setBusy(true)
    try {
      const initial = useProject.getState()
      const clip = initial.clips.find((c) => c.id === clipId)
      if (!clip || !initial.project) return
      const revision = creativeVideoRevision(clip, shotId)
      const format = JSON.stringify([initial.project.styleId, initial.project.aspectRatio])
      await initial.flush()
      if (useProject.getState().saveState === 'error') throw new Error(useProject.getState().saveError ?? 'Perubahan proyek belum tersimpan.')
      if (!(await flushShots(clipId))) return
      const prompt = await window.api.story.creativeVideo(clipId, mode, shotId)
      const latest = useProject.getState()
      const current = latest.clips.find((c) => c.id === clipId)
      if (!current || latest.project?.id !== clip.projectId) return
      if ((shotId !== null && !current.shots.some((s) => s.id === shotId)) ||
        creativeVideoRevision(current, shotId) !== revision ||
        JSON.stringify([latest.project.styleId, latest.project.aspectRatio]) !== format) {
        toast('info', 'Gambar atau prompt sudah berubah saat AI bekerja. Pilih Video kreatif lagi untuk memakai perubahan terbaru.')
        return
      }
      if (shotId === null) {
        latest.updateClip(clipId, { videoPrompt: prompt })
        await latest.flush()
        if (useProject.getState().saveState === 'error') throw new Error(useProject.getState().saveError ?? 'Prompt belum tersimpan. Coba simpan proyek lagi.')
      } else {
        if (!(await saveShots(clipId, current.shots.map((s) => s.id === shotId ? { ...s, videoPrompt: prompt } : s)))) return
      }
      toast('success', 'Arahan gerak siap. Periksa prompt, lalu buat atau impor videonya.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      pending.delete(key)
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <Menu
        items={VIDEO_CREATIVE_MODES.flatMap((mode) => {
          const Icon = icons[mode.id]
          return [{ label: mode.label, icon: <Icon className="size-4" />, run: () => void make(mode.id) },
            ...(mode.id === 'footage' ? [
              ...(code ? [{ label: 'Animasi kode', icon: <CodeXml className="size-4" />, run: () => setAnimationOpen(true) }, { label: 'Motion graphic editorial', icon: <Type className="size-4" />, run: () => setEditorialOpen(true) }] : []),
              ...(cartoon ? [{ label: 'Motion kartun 3D', icon: <Box className="size-4" />, run: () => setCartoonOpen(true) }] : [])] : [])]
        })}
        trigger={(open) => (
          <Button size="sm" icon={<Sparkles className="size-4" />} loading={busy} disabled={disabled} onClick={open}>
            {busy ? `Menyusun gerak${elapsed ? ` (${elapsed})` : '...'}` : 'Video kreatif'}
            {!busy && <ChevronDown className="size-3.5" />}
          </Button>
        )}
      />
      <span className="text-xs text-muted">Footage menyusun prompt dari gambar. {editor?.openMotion ? 'Untuk OpenMotion, gunakan panel Buka rekonstruksi.' : code ? 'Animasi kode membuat MP4 dari naskah.' : 'Motion kartun 3D membuat adegan kartun dari naskah.'}</span>
      {code && <AnimationMaker key={`${clipId}:${shotId ?? 'primary'}`} clipId={clipId} shotId={shotId} open={animationOpen} onOpenChange={setAnimationOpen} hideTrigger />}
      {code && <AnimationMaker key={`editorial:${clipId}:${shotId ?? 'primary'}`} clipId={clipId} shotId={shotId} open={editorialOpen} onOpenChange={setEditorialOpen} hideTrigger editorial />}
      {cartoon && <CartoonMaker key={`cartoon:${clipId}:${shotId ?? 'primary'}`} clipId={clipId} shotId={shotId} open={cartoonOpen} onClose={() => setCartoonOpen(false)} />}
    </div>
  )
}
