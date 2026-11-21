import { useEffect, useState } from 'react'
import { Play, AudioLines } from 'lucide-react'
import { VOICE_FOCUS_STRENGTHS, clipperSettings, voiceFocusAsset, voiceFocusKey, type ClipperMoment, type VoiceFocusStrength } from '@shared/clipper'
import type { Asset } from '@shared/types'
import { Button, Segmented } from '../../../components/ui'
import { errorText } from '../../../lib/format'
import { useElapsed } from '../../../lib/progress'
import { useApp } from '../../../store/app'
import { isRunning, useProject } from '../../../store/project'
import { JobProgress, Section } from './ClipperPanels'

/** Kept mounted across tabs so a completed request can select its result even after the user moves to another tab. */
export function ClipperVoiceFocus({ visible, source, moment, onMoment, onListen }: {
  visible: boolean; source: Asset; moment: ClipperMoment | null
  onMoment: (id: string, patch: Partial<ClipperMoment>) => void
  onListen: () => void
}) {
  const { jobs, assets, flush, upsertJob } = useProject()
  const { toast } = useApp()
  const [starting, setStarting] = useState(false)
  const [request, setRequest] = useState<{ id: string; momentId: string; key: string } | null>(null)
  const focusJobs = Object.values(jobs).filter((j) => j.projectId === source.projectId && j.provider === 'voice-focus' && j.shotId === moment?.id).sort((a, b) => b.createdAt - a.createdAt)
  const running = focusJobs.find(isRunning)
  const elapsed = useElapsed(starting || !!running)
  const strength = moment?.voiceFocus?.strength ?? 'medium'
  const result = moment ? voiceFocusAsset(Object.values(assets), source.localPath, moment) : null
  const pending = request ? jobs[request.id] : null
  useEffect(() => {
    if (!request || !pending || isRunning(pending)) return
    if (pending.status === 'done') {
      const state = useProject.getState()
      if (state.project?.id !== source.projectId) { setRequest(null); return }
      const current = clipperSettings(state.project.editor)?.moments.find((m) => m.id === request.momentId)
      const produced = pending.resultAssetId ? assets[pending.resultAssetId] : null
      if (!produced) return
      if (current && voiceFocusKey(source.localPath, current, current.voiceFocus?.strength ?? 'medium') === request.key && produced.meta.clipperVoiceFocusKey === request.key) {
        onMoment(current.id, { voiceFocus: { strength: current.voiceFocus?.strength ?? 'medium', enabled: true } })
        toast('success', 'Fokus suara siap. Hasil dipakai di pratinjau dan ekspor.')
      }
    }
    setRequest(null)
  }, [pending, request, assets, source.projectId, source.localPath, onMoment, toast])

  const process = async (): Promise<void> => {
    if (!moment || starting || running) return
    setStarting(true)
    try {
      onMoment(moment.id, { voiceFocus: { strength, enabled: moment.voiceFocus?.enabled ?? false } })
      await flush()
      const job = await window.api.clipper.focusVoice(source.projectId, moment.id, strength)
      const fresh = await window.api.projects.get(source.projectId)
      if (useProject.getState().project?.id !== source.projectId) return
      for (const asset of fresh.assets) if (asset.meta.clipperVoiceFocusKey) useProject.getState().addAsset(asset)
      const known = useProject.getState().jobs[job.id]
      if (!known || isRunning(known)) upsertJob(fresh.jobs.find((j) => j.id === job.id) ?? job)
      setRequest({ id: job.id, momentId: moment.id, key: voiceFocusKey(source.localPath, moment, strength) })
    } catch (error) { toast('error', errorText(error)) } finally { setStarting(false) }
  }
  if (!visible) return null
  return <Section title="Fokus suara streamer">
    <p className="text-xs text-muted">Redam bising dan efek game dengan AI lokal. Dialog karakter game masih bisa ikut terdengar. Audio kamu tetap di komputer; model 300 KB diunduh sekali saja.</p>
    {!moment ? <p className="text-[13px] text-ink-2">Pilih satu klip dulu.</p> : <>
      <Segmented value={strength} onChange={(strength: VoiceFocusStrength) => onMoment(moment.id, { voiceFocus: { strength, enabled: false } })} options={VOICE_FOCUS_STRENGTHS.map((s) => ({ ...s, disabled: starting || !!running }))} size="sm" className="self-start" />
      <p className="text-xs text-muted">Mulai dari Sedang. Kuat bisa membuat suara terdengar kurang alami.</p>
      <Button size="sm" variant="accent" className="self-start" icon={<AudioLines className="size-4" />} loading={starting || !!running} disabled={starting || !!running || source.meta.hasAudio === false} onClick={() => void process()}>
        {starting || running ? `Memproses suara · ${elapsed ?? ''}` : 'Proses klip ini'}
      </Button>
      {running && <JobProgress job={running} fallback="Memfokuskan suara" />}
      {!running && focusJobs[0]?.status === 'failed' && <p role="alert" className="text-xs text-bad-ink">{focusJobs[0].error}</p>}
      <Segmented value={result && moment.voiceFocus?.enabled ? 'result' : 'original'} onChange={(choice) => onMoment(moment.id, { voiceFocus: { strength, enabled: choice === 'result' } })} options={[{ id: 'original', label: 'Asli', disabled: starting || !!running }, { id: 'result', label: 'Hasil', disabled: !result || starting || !!running }]} size="sm" className="self-start" />
      <Button size="sm" className="self-start" icon={<Play className="size-4" />} onClick={onListen}>Dengarkan pilihan ini</Button>
      <p className="text-xs text-muted">{result ? (moment.voiceFocus?.enabled ? 'Hasil aktif untuk pratinjau dan ekspor klip ini.' : 'Audio asli aktif untuk pratinjau dan ekspor. Pilih Hasil untuk memakai suara yang sudah diproses.') : 'Hasil belum tersedia untuk potongan dan kekuatan ini. Proses klip ini dulu.'}</p>
    </>}
  </Section>
}
