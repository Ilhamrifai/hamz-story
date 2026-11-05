import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { readCartoonPlan } from '@shared/cartoon'
import { MOTION_SOUND_LABELS, cartoonSoundCues, type MotionSoundKind } from '@shared/motionSound'
import { emit } from './events'
import { assetAbsPath } from './paths'
import { getBundle, insertAsset, updateAssetMeta } from './repo'
import { motionSoundWav } from './services/motionSynth'

/** Each project keeps its own copies, so a copied or moved project plays and exports without the app's help. */
export function ensureMotionSoundBank(projectId: string, kinds: Iterable<MotionSoundKind>): void {
  const have = new Set(getBundle(projectId).assets.map((a) => a.meta.motionSound))
  for (const kind of new Set(kinds)) {
    if (have.has(kind)) continue
    const rel = `sound-effects/motion-${kind}.wav`
    const abs = assetAbsPath(projectId, rel)
    const { wav, durationMs } = motionSoundWav(kind)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, wav)
    emit.asset(insertAsset({ projectId, kind: 'audio', provider: 'local', prompt: MOTION_SOUND_LABELS[kind], localPath: rel, durationMs, meta: { soundEffect: true, motionSound: kind } }))
  }
}

/** Plans are saved beside each render, so a video rendered before sounds existed can still get them. */
function cuesFromSpecification(path: string): ReturnType<typeof cartoonSoundCues> {
  if (!existsSync(path)) return []
  try {
    const plan = (JSON.parse(readFileSync(path, 'utf8')) as { plan?: { duration?: number } }).plan
    return plan ? cartoonSoundCues(readCartoonPlan(plan, plan.duration ?? 0)) : []
  } catch {
    return []
  }
}

/**
 * Brings a project up to date: older renders get their cues, and every sound a video on it asks for gets a file. A short
 * project or a duplicate arrives here with cues copied from its source but not always with the files.
 */
export function prepareMotionSounds(projectId: string): void {
  const kinds = new Set<MotionSoundKind>()
  for (const asset of getBundle(projectId).assets) {
    if (asset.kind !== 'video' || asset.provider !== 'animation') continue
    let cues = asset.meta.motionSounds
    if (!cues) {
      const animation = asset.meta.animation as { codePath?: unknown } | undefined
      cues = typeof animation?.codePath === 'string' ? cuesFromSpecification(assetAbsPath(projectId, animation.codePath)) : []
      // An empty list is stored too, so a code animation is not re-read on every open.
      const meta = { ...asset.meta, motionSounds: cues }
      updateAssetMeta(asset.id, meta)
      emit.asset({ ...asset, meta })
    }
    for (const cue of cues) kinds.add(cue.kind)
  }
  ensureMotionSoundBank(projectId, kinds)
}
