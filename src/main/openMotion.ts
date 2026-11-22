import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { OPEN_MOTION_RULES, readOpenMotionSource, type OpenMotionDraft, type OpenMotionSource } from '@shared/openMotion'
import type { Clip, Project } from '@shared/types'
import { visualSourceOf } from '@shared/script'
import { animationContext } from './animation'
import { animationReference } from './animationReference'
import { emit } from './events'
import { attachToClip } from './generation'
import { runJob } from './jobs'
import { assetAbsPath } from './paths'
import { activeJobFor, clipsOf, getClip, getProject, insertAsset, insertJob, touchProject } from './repo'
import { probeDurationMs, probeSize } from './services/audio'
import { activeLlm, generateJson } from './services/llm'
import { renderOpenMotion } from './services/openMotionRender'

const busy = new Set<string>()
const pathOf = (clip: Clip): string => assetAbsPath(clip.projectId, `animations/${clip.id}.openmotion.json`)
const sourceRevision = (source: OpenMotionSource): string => createHash('sha256').update(JSON.stringify(readOpenMotionSource(source))).digest('hex')

function context(clipId: string) {
  const clip = getClip(clipId), project = getProject(clip.projectId)
  if (!project.editor.openMotion || !project.editor.explainer) throw new Error('Buka proyek OpenMotion untuk menyusun adegan ini.')
  const narration = animationContext(clip, project, null)
  const reference = animationReference(project)
  // Output media must not invalidate its own source. Voice timing and source-guide edits must invalidate it.
  const revision = createHash('sha256').update(JSON.stringify([clip.narration, narration.durationMs, narration.cues,
    project.aspectRatio, project.language, reference.context])).digest('hex')
  return { clip, project, narration, reference, revision }
}

function writeDraft(clip: Clip, draft: OpenMotionDraft): void {
  const path = pathOf(clip), temporary = `${path}.${randomUUID()}.tmp`
  mkdirSync(dirname(path), { recursive: true })
  try { writeFileSync(temporary, JSON.stringify(draft), 'utf8'); renameSync(temporary, path) }
  finally { rmSync(temporary, { force: true }) }
}

export function getOpenMotionDraft(clipId: string): OpenMotionDraft | null {
  const clip = getClip(clipId), path = pathOf(clip)
  if (!existsSync(path)) return null
  const raw = JSON.parse(readFileSync(path, 'utf8')) as OpenMotionDraft
  const source = readOpenMotionSource(raw)
  let stale = true
  try { stale = raw.revision !== context(clipId).revision } catch { /* Keep the draft reviewable while reference evidence needs repair. */ }
  return { ...raw, ...source, sourceRevision: sourceRevision(source), stale }
}

export function saveOpenMotionDraft(clipId: string, source: OpenMotionSource, expectedRevision: string, expectedSourceRevision: string): OpenMotionDraft {
  if (busy.has(clipId)) throw new Error('Tunggu penyusunan adegan selesai sebelum mengedit sumbernya.')
  const current = context(clipId)
  const before = getOpenMotionDraft(clipId)
  if (!before || before.sourceRevision !== expectedSourceRevision) throw new Error('Sumber adegan sudah berubah. Buka ulang panel sebelum menyimpan edit.')
  if (before.stale || before.revision !== expectedRevision)
    throw new Error('Narasi atau referensi berubah. Susun ulang sebelum mengedit sumbernya.')
  const draft: OpenMotionDraft = { ...readOpenMotionSource(source), revision: current.revision, sourceRevision: sourceRevision(source), direction: before.direction, duration: current.narration.durationMs / 1000,
    provider: before?.provider ?? 'local', model: before?.model ?? 'manual' }
  writeDraft(current.clip, draft)
  return draft
}

function previousDesign(project: Project, clipId: string): string {
  const ordered = clipsOf(project.id), position = ordered.findIndex((c) => c.id === clipId)
  for (const clip of ordered.slice(0, position).reverse()) {
    const path = pathOf(clip)
    if (!existsSync(path)) continue
    try { const draft = JSON.parse(readFileSync(path, 'utf8')) as OpenMotionDraft; return draft.guide.slice(0, 5000) } catch { /* The new scene can still be composed without an older draft. */ }
  }
  return ''
}

export async function planOpenMotion(clipId: string, direction: string): Promise<OpenMotionDraft> {
  if (typeof clipId !== 'string' || typeof direction !== 'string' || direction.length > 2000) throw new Error('Arahan OpenMotion tidak valid.')
  if (busy.has(clipId)) throw new Error('Adegan ini masih disusun. Tunggu sampai selesai.')
  const initial = context(clipId)
  if (!initial.reference.context) throw new Error('Unggah dan analisis video referensi di langkah Ide dulu.')
  if (!initial.clip.narration.trim()) throw new Error('Tulis narasi kamu di langkah Naskah dulu.')
  busy.add(clipId)
  const progress = (message: string): void => emit.progress({ projectId: initial.project.id, task: 'openMotionPlan', clipId, message, done: 0, total: 1 })
  try {
    progress('Membaca referensi dan menyusun adegan HTML/3D')
    const fields = ['title', 'guide', 'html', 'css', 'code']
    const writer = activeLlm()
    const answer = await generateJson<unknown>({ name: 'openmotion_scene', maxOutputTokens: 24000,
      schema: { type: 'object', additionalProperties: false, properties: Object.fromEntries(fields.map((f) => [f, { type: 'string' }])), required: fields },
      system: OPEN_MOTION_RULES, images: initial.reference.images,
      prompt: JSON.stringify({ narration: initial.narration.narration, narrationCues: initial.narration.cues, language: initial.project.language,
        width: initial.project.aspectRatio === '16:9' ? 1920 : 1080, height: initial.project.aspectRatio === '16:9' ? 1080 : 1920,
        duration: initial.narration.durationMs / 1000, motionReference: initial.reference.context, previousDesign: previousDesign(initial.project, clipId), direction }) })
    if (context(clipId).revision !== initial.revision) throw new Error('Narasi, suara, atau referensi berubah saat adegan disusun. Susun ulang untuk versi terbaru.')
    const source = readOpenMotionSource(answer)
    const draft: OpenMotionDraft = { ...source, revision: initial.revision, sourceRevision: sourceRevision(source), direction, duration: initial.narration.durationMs / 1000, ...writer }
    writeDraft(initial.clip, draft)
    progress('Adegan siap dipratinjau')
    return draft
  } finally { busy.delete(clipId) }
}

export function generateOpenMotion(clipId: string) {
  const current = context(clipId)
  const running = activeJobFor({ clipId, shotId: null }, 'video')
  if (running) throw new Error('Pembuatan video klip ini masih berjalan. Tunggu sampai selesai.')
  const draft = getOpenMotionDraft(clipId)
  if (!draft || draft.stale) throw new Error('Susun adegan terbaru dan periksa pratinjaunya sebelum membuat video.')
  const draftBytes = readFileSync(pathOf(current.clip), 'utf8')
  const job = insertJob({ projectId: current.project.id, clipId, kind: 'video', provider: 'animation' })
  emit.job(job)
  return runJob(job, 'animation', async (ctx) => {
    const width = current.project.aspectRatio === '16:9' ? 1920 : 1080, height = current.project.aspectRatio === '16:9' ? 1080 : 1920
    const fps = current.project.editor.animationFps === 60 ? 60 : 30
    const videos = assetAbsPath(current.project.id, 'videos')
    mkdirSync(videos, { recursive: true })
    const temp = mkdtempSync(join(videos, '.openmotion-')), id = randomUUID(), rel = `videos/${id}.mp4`, codePath = `videos/${id}.openmotion.json`
    let committed = false
    try {
      const output = join(temp, 'render.mp4')
      const rendered = await renderOpenMotion({ source: draft, duration: draft.duration, width, height, output, fps, signal: ctx.signal, progress: ctx.progress })
      const [size, durationMs] = await Promise.all([probeSize(output), probeDurationMs(output)])
      if (!size || size.width !== width || size.height !== height || Math.abs(durationMs - rendered.durationMs) > 100)
        throw new Error('Ukuran atau durasi hasil OpenMotion tidak sesuai permintaan. Video belum dipasang.')
      ctx.signal.throwIfAborted()
      if (context(clipId).revision !== current.revision || readFileSync(pathOf(current.clip), 'utf8') !== draftBytes)
        throw new Error('Narasi, referensi, atau sumber adegan berubah saat render. Hasil belum dipasang; render ulang versi terbaru.')
      writeFileSync(assetAbsPath(current.project.id, codePath), JSON.stringify(draft), 'utf8')
      renameSync(output, assetAbsPath(current.project.id, rel))
      const asset = insertAsset({ projectId: current.project.id, clipId, kind: 'video', provider: 'animation', model: draft.model,
        prompt: current.clip.narration, localPath: rel, durationMs, width, height,
        meta: { openMotion: true, animationPoster: rendered.poster, animation: { title: draft.title, codePath, fps, encoder: rendered.encoder,
          llmProvider: draft.provider, source: visualSourceOf(current.clip), narration: current.clip.narration, cues: current.narration.cues.cues, timing: current.narration.cues.timing } } })
      committed = true
      emit.asset(asset)
      attachToClip(current.project.id, clipId, asset)
      touchProject(current.project.id)
      return asset.id
    } finally {
      rmSync(temp, { recursive: true, force: true })
      if (!committed) { rmSync(assetAbsPath(current.project.id, rel), { force: true }); rmSync(assetAbsPath(current.project.id, codePath), { force: true }) }
    }
  })
}
