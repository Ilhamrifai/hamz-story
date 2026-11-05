import { affiliateContext } from './affiliate'
import type { Asset, Project } from './types'

export const REFERENCE_MAX_SECONDS = 90
export const REFERENCE_MAX_SHOTS = 12
export function referenceLimits(project: Project): { seconds: number; shots: number } {
  return project.editor.explainer && !project.editor.affiliate ? { seconds: 180, shots: 24 } : { seconds: REFERENCE_MAX_SECONDS, shots: REFERENCE_MAX_SHOTS }
}

export interface ReferenceShot {
  id: string
  startMs: number
  endMs: number
  frames: { atMs: number; path: string }[]
  title: string
  description: string
  imagePrompt: string
  videoPrompt: string
  narration: string
  uncertainty: string
}

export interface VideoReferenceAnalysis {
  id: string
  version: 1
  createdAt: number
  revision: string
  provider: string
  model: string
  shots: ReferenceShot[]
  editVersion?: number
  selectedShotIds?: string[]
}

export type ReferenceShotEdit = Pick<ReferenceShot, 'id' | 'title' | 'imagePrompt' | 'videoPrompt' | 'narration'>
export interface ReferenceGuideEdit { analysisId: string; editVersion: number; shots: ReferenceShotEdit[]; selectedShotIds: string[] }

export function selectedReferenceShots(analysis: VideoReferenceAnalysis): ReferenceShot[] {
  return analysis.shots.filter((s) => !analysis.selectedShotIds || analysis.selectedShotIds.includes(s.id))
}

/** Spread a bounded visual sample across the chosen guide instead of always sending its opening shots. */
export function referenceFrameSamples(analysis: VideoReferenceAnalysis): { shot: ReferenceShot; frames: ReferenceShot['frames'] }[] {
  const shots = selectedReferenceShots(analysis)
  if (!shots.length) return []
  const indices = [...new Set([0, Math.floor((shots.length - 1) / 2), shots.length - 1])].filter((i) => i >= 0)
  return indices.map((i) => {
    const shot = shots[i], frames = shot.frames
    return { shot, frames: frames.length ? [...new Set([0, Math.floor((frames.length - 1) / 2), frames.length - 1])].filter((j) => j >= 0).map((j) => frames[j]) : [] }
  })
}

/** Media IDs are project-local; semantic context stays stable when the project is duplicated. */
export function referenceBriefRevision(project: Project): string {
  return JSON.stringify([affiliateContext(project.editor.affiliate), project.synopsis, project.language, project.aspectRatio,
    ...(project.editor.explainer && !project.editor.affiliate ? [project.editor.explainer.style] : [])])
}

export function explainerReferenceContext(project: Project, asset: Asset | null | undefined): string {
  if (!project.editor?.explainer || project.editor.affiliate || asset?.projectId !== project.id) return ''
  const analysis = asset?.meta.referenceAnalysis as VideoReferenceAnalysis | undefined
  if (analysis?.version !== 1 || analysis.revision !== referenceBriefRevision(project) || !Array.isArray(analysis.shots)) return ''
  const shots = selectedReferenceShots(analysis).map((s) => ({ id: s.id, title: s.title, observed: s.description,
    opening: s.imagePrompt, motion: s.videoPrompt, uncertainty: s.uncertainty }))
  const guide = { sourceId: asset.id, analysisId: analysis.id, editVersion: analysis.editVersion ?? 0, shots }
  // Preserve valid JSON and every selected shot's identity when long guides need shorter descriptions.
  const fields = ['title', 'observed', 'opening', 'motion', 'uncertainty'] as const
  while (JSON.stringify(guide).length > 12000) {
    const longest = shots.flatMap((shot) => fields.map((field) => ({ shot, field }))).sort((a, b) => b.shot[b.field].length - a.shot[a.field].length)[0]
    if (!longest || longest.shot[longest.field].length <= 32) break
    longest.shot[longest.field] = longest.shot[longest.field].slice(0, Math.floor(longest.shot[longest.field].length / 2))
  }
  return JSON.stringify(guide)
}

export function referenceTime(ms: number): string {
  return `${(ms / 1000).toLocaleString('id-ID', { maximumFractionDigits: 3 })} dtk`
}

/** Keep sub-second shots; uncertain cuts are reviewable evidence, never silently merged into a longer beat. */
export function referenceRanges(durationMs: number, candidatesMs: number[], limits = { seconds: REFERENCE_MAX_SECONDS, shots: REFERENCE_MAX_SHOTS }): { startMs: number; endMs: number }[] {
  if (!Number.isFinite(durationMs) || durationMs < 200 || durationMs > limits.seconds * 1000) throw new Error(`Pakai video referensi berdurasi 0,2–${limits.seconds} detik.`)
  const cuts = [...new Set(candidatesMs.filter(Number.isFinite).map(Math.round).filter((n) => n > 0 && n < Math.round(durationMs)))].sort((a, b) => a - b)
  const points = [0, ...cuts, Math.round(durationMs)]
  if (points.length - 1 > limits.shots) throw new Error(`Terdeteksi lebih dari ${limits.shots} adegan. Potong video referensi menjadi bagian lebih pendek, lalu unggah lagi.`)
  return points.slice(0, -1).map((startMs, i) => ({ startMs, endMs: points[i + 1] }))
}
