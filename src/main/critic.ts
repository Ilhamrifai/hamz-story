import { existsSync, readFileSync } from 'node:fs'
import { readCartoonPlan, type CartoonPlan } from '@shared/cartoon'
import { CRITIC_RUBRICS, critiqueSchema, criticRules, findPops, findStills, readCritique, type Critique, type CritiqueKind } from '@shared/critic'
import { animationCues, explainerStyle } from '@shared/explainer'
import { MOTION_PROFILE_FPS } from '@shared/motionSound'
import { emit } from './events'
import { assetAbsPath } from './paths'
import { getAsset, getProject, updateAssetMeta } from './repo'
import { activeLlm, generateJson } from './services/llm'
import type { VisionImage } from './services/vision'
import { frameAt, motionEnergy } from './videoSounds'

const MAX_EVEN_FRAMES = 24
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
    const step = Math.max(0.5, duration / MAX_EVEN_FRAMES)
    const times: number[] = []
    for (let t = 0.1; t < duration; t += step) times.push(t)
    for (const p of pops.slice(0, MAX_POP_FRAMES)) for (const t of [p - 1 / 30, p + 1 / 30]) if (t > 0 && t < duration) times.push(t)
    const images: VisionImage[] = []
    for (const t of times.sort((a, b) => a - b)) images.push(await frameAt(path, t, signal))
    const project = getProject(asset.projectId)
    const narration = typeof animation.narration === 'string' ? animation.narration : ''
    const llm = activeLlm()
    const answer = await generateJson<unknown>({
      name: 'video_critique', signal, images, schema: critiqueSchema(kind), system: criticRules(kind),
      prompt: JSON.stringify({
        durationSeconds: Math.round(duration * 10) / 10,
        frame: project.aspectRatio === '9:16' ? 'vertical 9:16 phone video' : 'horizontal 16:9 video',
        narrationTiming: 'approximate, spread evenly over the video',
        narrationCues: animationCues(narration, duration * 1000).cues.map((c) => ({ from: Math.round(c.start * 10) / 10, to: Math.round(c.end * 10) / 10, text: c.text })),
        ...(plan ? { plannedShots: cartoonIntent(plan) } : { style: animation.editorial ? 'editorial kinetic typography' : explainerStyle(project.editor?.explainer?.style).label }),
        measuredSuspects: suspects,
        criteria: CRITIC_RUBRICS[kind].map((c) => c.id)
      })
    })
    const critique = readCritique(answer, kind, duration, llm.model, suspects)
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
