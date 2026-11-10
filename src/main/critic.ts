import { existsSync, readFileSync } from 'node:fs'
import { readCartoonPlan, type CartoonPlan } from '@shared/cartoon'
import { checklistCues, CRITIC_RUBRICS, critiqueSchema, criticRules, findPops, findStills, readCritique, type Critique, type CritiqueKind, type NarrationCue } from '@shared/critic'
import { animationCues, explainerStyle } from '@shared/explainer'
import { MOTION_PROFILE_FPS } from '@shared/motionSound'
import type { Asset } from '@shared/types'
import { animationContext } from './animation'
import { emit } from './events'
import { assetAbsPath } from './paths'
import { getAsset, getClip, getProject, updateAssetMeta } from './repo'
import { activeLlm, generateJson } from './services/llm'
import type { VisionImage } from './services/vision'
import { frameAt, motionEnergy } from './videoSounds'

const MAX_EVEN_FRAMES = 24
/** Even frames give way to the frames taken where each narration line starts, so one request stays about this size. */
const MAX_FRAMES = 32
const MIN_EVEN_FRAMES = 12
/** A line's frame is taken this long after it starts: the checklist allows about a second for its picture to arrive. */
const BEAT_LOOK_SEC = 0.5
const MAX_POP_FRAMES = 4
const CRITIC_TIMEOUT_MS = 5 * 60 * 1000

/** What the planner intended, short enough to sit next to the frames: the critic checks the film against it. */
function cartoonIntent(plan: CartoonPlan) {
  return plan.shots.map((s) => ({
    time: `${s.start.toFixed(1)}-${s.end.toFixed(1)} s`, framing: s.framing, subject: s.subject || 'everyone', transition: s.transition,
    actors: s.actors.map((a) => ({ id: a.id, mode: a.mode, faces: a.faces.map((f) => `${f.expr}@${f.at.toFixed(1)}`) })),
    gags: [...s.fx.map((f) => `${f.kind}@${f.at.toFixed(1)}${f.target ? ` on ${f.target}` : ''}`), ...s.kicks.map((k) => `impact@${k.toFixed(1)}`)]
  }))
}

type Timed = { cues: NarrationCue[]; timing: 'words' | 'estimated' }

/**
 * The narration lines with the times the animation was made against. New videos store them; for older ones the clip's
 * current timing is used only when its narration and the video's length still match, otherwise the critic used to judge
 * sync against an even spread while the animation followed the recorded words, and marked correct timing as late.
 */
function narrationTiming(asset: Asset, narration: string, duration: number): Timed {
  const stored = asset.meta.animation as { cues?: unknown; timing?: unknown } | undefined
  if (Array.isArray(stored?.cues) && stored.cues.length) {
    const cues = (stored.cues as NarrationCue[]).filter((c) => typeof c?.start === 'number' && typeof c?.end === 'number' && typeof c?.text === 'string')
    if (cues.length) return { cues, timing: stored.timing === 'caption-words' ? 'words' : 'estimated' }
  }
  try {
    const clip = asset.clipId ? getClip(asset.clipId) : null
    if (clip && clip.narration === narration) {
      const project = getProject(asset.projectId)
      for (const shotId of asset.meta.shot ? clip.shots.map((s) => s.id) : [null]) {
        let context: ReturnType<typeof animationContext>
        try { context = animationContext(clip, project, shotId) } catch { continue }
        if (Math.abs(context.durationMs / 1000 - duration) > 0.15) continue
        return { cues: context.cues.cues, timing: context.cues.timing === 'caption-words' ? 'words' : 'estimated' }
      }
    }
  } catch { /* the clip is gone; fall back to an even spread */ }
  return { cues: animationCues(narration, duration * 1000).cues, timing: 'estimated' }
}

const running = new Map<string, Promise<Critique>>()

/** One request to the active model per call; the user asks for it, so nothing here runs on its own. */
export function critiqueVideo(assetId: string): Promise<Critique> {
  if (typeof assetId !== 'string' || !assetId) return Promise.reject(new Error('Video yang dipilih tidak valid.'))
  const existing = running.get(assetId)
  if (existing) return existing
  const task = (async (): Promise<Critique> => {
    const asset = getAsset(assetId)
    const animation = asset?.meta.animation as { codePath?: unknown; narration?: unknown; editorial?: unknown } | undefined
    if (!asset || asset.kind !== 'video' || asset.provider !== 'animation' || typeof animation?.codePath !== 'string')
      throw new Error('Kritikus menilai video Motion kartun 3D dan motion graphic buatan aplikasi ini.')
    const specPath = assetAbsPath(asset.projectId, animation.codePath)
    const spec = existsSync(specPath) ? JSON.parse(readFileSync(specPath, 'utf8')) as { plan?: unknown } : {}
    const kind: CritiqueKind = spec.plan ? 'cartoon' : 'graphic'
    const signal = AbortSignal.timeout(CRITIC_TIMEOUT_MS)
    const path = assetAbsPath(asset.projectId, asset.localPath)
    const energy = await motionEnergy(path, signal)
    const duration = asset.durationMs ? asset.durationMs / 1000 : energy.length / MOTION_PROFILE_FPS
    const plan = spec.plan ? readCartoonPlan(spec.plan, duration) : null
    const pops = findPops(energy, MOTION_PROFILE_FPS, plan ? plan.shots.map((s) => s.start) : [])
    // A held closing pose is normal in a graphic; a cartoon always has camera creep, so even a short stop is suspicious.
    const stills = findStills(energy, MOTION_PROFILE_FPS, kind === 'cartoon' ? 1 : 3)
    const suspects = [
      ...pops.map((p) => `Lompatan gambar mendadak di detik ${p.toFixed(2).replace('.', ',')}`),
      ...stills.map(([a, b]) => `Gambar diam dari detik ${a.toFixed(1).replace('.', ',')} sampai ${b.toFixed(1).replace('.', ',')}`)
    ].slice(0, 8)
    const narration = typeof animation.narration === 'string' ? animation.narration : ''
    const timed = narrationTiming(asset, narration, duration)
    const lines = checklistCues(timed.cues)
    const beatFrames = lines.map((c, i) => ({ t: Math.min(Math.max(0.05, duration - 0.05), c.start + BEAT_LOOK_SEC), line: i + 1 }))
    const evenCount = Math.max(MIN_EVEN_FRAMES, Math.min(MAX_EVEN_FRAMES, MAX_FRAMES - beatFrames.length))
    const step = Math.max(0.5, duration / evenCount)
    const shots: { t: number; line?: number }[] = [...beatFrames]
    const near = (t: number): boolean => shots.some((s) => Math.abs(s.t - t) < 0.25)
    for (let t = 0.1; t < duration; t += step) if (!near(t)) shots.push({ t })
    for (const p of pops.slice(0, MAX_POP_FRAMES)) for (const t of [p - 1 / 30, p + 1 / 30]) if (t > 0 && t < duration) shots.push({ t })
    const images: VisionImage[] = []
    for (const s of shots.sort((a, b) => a.t - b.t)) {
      const image = await frameAt(path, s.t, signal)
      images.push(s.line ? { ...image, label: `${image.label} (narration line ${s.line})` } : image)
    }
    const project = getProject(asset.projectId)
    const llm = activeLlm()
    const answer = await generateJson<unknown>({
      name: 'video_critique', signal, images, schema: critiqueSchema(kind, lines.length), system: criticRules(kind, timed.timing === 'words'),
      prompt: JSON.stringify({
        durationSeconds: Math.round(duration * 10) / 10,
        frame: project.aspectRatio === '9:16' ? 'vertical 9:16 phone video' : 'horizontal 16:9 video',
        narrationTiming: timed.timing === 'words' ? 'measured from the recorded voice' : 'estimated, spread evenly over the video',
        narrationLines: lines.map((c, i) => ({ line: i + 1, from: Math.round(c.start * 10) / 10, to: Math.round(c.end * 10) / 10, text: c.text })),
        ...(plan ? { plannedShots: cartoonIntent(plan) } : { style: animation.editorial ? 'editorial kinetic typography' : explainerStyle(project.editor?.explainer?.style).label }),
        measuredSuspects: suspects,
        criteria: CRITIC_RUBRICS[kind].map((c) => c.id)
      })
    })
    const critique = readCritique(answer, kind, duration, llm.model, suspects, lines, timed.timing)
    // The video may have been removed while the model was answering.
    const latest = getAsset(assetId)
    if (latest) {
      const meta = { ...latest.meta, critique }
      updateAssetMeta(assetId, meta)
      emit.asset({ ...latest, meta })
    }
    return critique
  })().finally(() => running.delete(assetId))
  running.set(assetId, task)
  return task
}
