import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { readCartoonPlan } from '@shared/cartoon'
import { readMotionScene } from '@shared/motionScene'
import { MOTION_SOUND_LABELS, TRANSITION_SOUND_KINDS, cartoonSoundCues, motionSceneSoundCues, type MotionSoundCue, type MotionSoundKind, type SynthSoundKind } from '@shared/motionSound'
import { isSynthKind, libraryEntryFor } from '@shared/soundLibrary'
import { emit } from './events'
import { assetAbsPath } from './paths'
import { getBundle, insertAsset, updateAssetMeta } from './repo'
import { motionSoundWav } from './services/motionSynth'
import { copyLibrarySound, libraryFiles } from './soundLibrary'

function writeBuiltIn(projectId: string, kind: SynthSoundKind): void {
  const rel = `sound-effects/motion-${kind}.wav`
  const abs = assetAbsPath(projectId, rel)
  const { wav, durationMs } = motionSoundWav(kind)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, wav)
  emit.asset(insertAsset({ projectId, kind: 'audio', provider: 'local', prompt: MOTION_SOUND_LABELS[kind], localPath: rel, durationMs, meta: { soundEffect: true, motionSound: kind } }))
}

async function fillBank(projectId: string, kinds: MotionSoundKind[]): Promise<void> {
  const assets = getBundle(projectId).assets.filter((a) => a.kind === 'audio' && a.meta.motionSound)
  for (const kind of kinds) {
    const own = assets.filter((a) => a.meta.motionSound === kind)
    const entry = libraryEntryFor(kind)
    const files = entry ? libraryFiles(entry) : []
    let usable = 0
    for (const file of files) {
      const existing = own.find((a) => a.meta.motionSoundSource === file.key)
      if (existing) {
        usable++
        if (existing.meta.motionSoundRetired) {
          const meta = { ...existing.meta, motionSoundRetired: false }
          updateAssetMeta(existing.id, meta)
          emit.asset({ ...existing, meta })
        }
        continue
      }
      const copied = await copyLibrarySound(projectId, file)
      if (!copied) continue
      usable++
      emit.asset(insertAsset({ projectId, kind: 'audio', provider: 'local', prompt: `${MOTION_SOUND_LABELS[kind]}: ${file.name}`, localPath: copied.rel, durationMs: copied.durationMs, meta: { soundEffect: true, motionSound: kind, motionSoundSource: file.key } }))
    }
    const keys = new Set(files.map((f) => f.key))
    for (const a of own) {
      if (!a.meta.motionSoundSource || keys.has(a.meta.motionSoundSource) || a.meta.motionSoundRetired) continue
      const meta = { ...a.meta, motionSoundRetired: true }
      updateAssetMeta(a.id, meta)
      emit.asset({ ...a, meta })
    }
    if (!usable && isSynthKind(kind) && !own.some((a) => !a.meta.motionSoundSource)) writeBuiltIn(projectId, kind as SynthSoundKind)
  }
}

const banks = new Map<string, Promise<void>>()

/**
 * Each project keeps its own copies, so a copied or moved project plays and exports without the app's help. One at a time per
 * project, because opening the editor and exporting can both ask at once and neither should add the same file twice.
 */
export function ensureMotionSoundBank(projectId: string, kinds: Iterable<MotionSoundKind>): Promise<void> {
  const list = [...new Set(kinds)]
  const run = (banks.get(projectId) ?? Promise.resolve()).catch(() => undefined).then(() => fillBank(projectId, list))
  banks.set(projectId, run)
  return run
}

/** Plans are saved beside each render, so a video rendered before sounds existed can still get them. */
function cuesFromSpecification(path: string): MotionSoundCue[] {
  if (!existsSync(path)) return []
  try {
    const { plan, scene } = JSON.parse(readFileSync(path, 'utf8')) as { plan?: { duration?: number }; scene?: unknown }
    if (plan) return cartoonSoundCues(readCartoonPlan(plan, plan.duration ?? 0))
    return scene ? motionSceneSoundCues(readMotionScene(scene)) : []
  } catch {
    return []
  }
}

/**
 * Brings a project up to date: older renders get their cues, and every sound a video on it asks for gets a file. A short
 * project or a duplicate arrives here with cues copied from its source but not always with the files.
 */
export async function prepareMotionSounds(projectId: string): Promise<void> {
  const kinds = new Set<MotionSoundKind>()
  const bundle = getBundle(projectId)
  // Prepare even for quiet joints: picking or auditioning a slide must work without reopening the editor.
  if (bundle.clips.length) for (const kind of TRANSITION_SOUND_KINDS) kinds.add(kind)
  // Pictures that pop into a Roblox Story play a pop as they appear (allSoundEffects).
  if ((bundle.project.editor.overlays ?? []).some((o) => o.kind === 'image' && o.pop)) kinds.add('pop')
  for (const asset of bundle.assets) {
    if (asset.kind !== 'video') continue
    let cues = asset.meta.motionSounds
    // An empty list is checked again: cut-out renders were once stored that way, before their scenes could be scored.
    // An OpenMotion scene has no plan to read; storing an empty list here would mark it as already looked at.
    if (asset.provider === 'animation' && !asset.meta.openMotion && !cues?.length) {
      const animation = asset.meta.animation as { codePath?: unknown } | undefined
      const found = typeof animation?.codePath === 'string' ? cuesFromSpecification(assetAbsPath(projectId, animation.codePath)) : []
      if (!cues || found.length) {
        const meta = { ...asset.meta, motionSounds: found }
        updateAssetMeta(asset.id, meta)
        emit.asset({ ...asset, meta })
      }
      cues = found
    }
    for (const cue of cues ?? []) kinds.add(cue.kind)
  }
  await ensureMotionSoundBank(projectId, kinds)
}
