// An AI look at the whole storyboard: does each clip's picture show what its narration is saying at that moment? It
// sees the real images and video frames, not only the prompts, because a prompt can be right and the picture wrong.
import { existsSync } from 'node:fs'
import { LANGUAGES } from '@shared/models'
import { stripVoiceTags } from '@shared/speech'
import { hadithById } from '@shared/hadith'
import { storyboardReviewKey } from '@shared/storyboardReview'
import type { Asset, Clip, StoryboardReview, StoryboardReviewItem } from '@shared/types'
import { assetAbsPath } from './paths'
import { getBundle } from './repo'
import { activeLlm, generateJson } from './services/llm'
import type { VisionImage } from './services/vision'
import { frameAt } from './videoSounds'

const MAX_IMAGES = 36
const VERDICTS = ['match', 'weak', 'mismatch'] as const

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    summary: { type: 'string', description: 'Two sentences on the storyboard as a whole.' },
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          scene: { type: 'integer', description: 'Scene number, starting at 1.' },
          verdict: { type: 'string', enum: [...VERDICTS] },
          issue: { type: 'string', description: 'What in the picture does not follow the narration; empty when it matches.' },
          fix: { type: 'string', description: 'One concrete change to the picture or its prompt; empty when it matches.' }
        },
        required: ['scene', 'verdict', 'issue', 'fix']
      }
    }
  },
  required: ['summary', 'scenes']
}

/** The pictures a clip shows, in order: its shots when it has them, otherwise the clip's own image or video. */
function picturesOf(clip: Clip): { imageAssetId: string | null; videoAssetId: string | null; motionType: Clip['motionType'] }[] {
  return clip.shots.length ? clip.shots : [clip]
}

async function look(asset: Asset, at: number, label: string, signal: AbortSignal): Promise<VisionImage | null> {
  const path = assetAbsPath(asset.projectId, asset.localPath)
  if (!existsSync(path)) return null
  try { return { ...(await frameAt(path, at, signal)), label } } catch { return null }
}

export async function reviewStoryboard(projectId: string): Promise<StoryboardReview> {
  const { project, clips, assets } = getBundle(projectId)
  if (!clips.length) throw new Error('Storyboard masih kosong.')
  const byId = new Map(assets.map((a) => [a.id, a]))
  const signal = AbortSignal.timeout(6 * 60_000)
  const images: VisionImage[] = []
  // Spread the picture budget over the whole video: one look per picture first, a second for long videos if room is left.
  const perPicture = clips.reduce((n, c) => n + picturesOf(c).length, 0) * 2 <= MAX_IMAGES ? 2 : 1
  const described: string[] = []
  for (const [i, clip] of clips.entries()) {
    const pictures = picturesOf(clip)
    const seen: string[] = []
    for (const [j, p] of pictures.entries()) {
      const tag = `Scene ${i + 1}${pictures.length > 1 ? ` picture ${j + 1}` : ''}`
      const video = p.motionType === 'video' && p.videoAssetId ? byId.get(p.videoAssetId) : undefined
      const image = p.imageAssetId ? byId.get(p.imageAssetId) : undefined
      if (video) {
        const sec = (video.durationMs ?? clip.durationMs) / 1000
        const times = perPicture === 2 && sec > 6 ? [sec * 0.3, sec * 0.75] : [sec * 0.5]
        for (const t of times) {
          if (images.length >= MAX_IMAGES) break
          const frame = await look(video, t, `${tag}, video frame at ${t.toFixed(1)} s`, signal)
          if (frame) images.push(frame)
        }
        const title = (video.meta.animation as { title?: string } | undefined)?.title
        seen.push(`${tag}: video${title ? ` "${title}"` : ''}`)
      } else if (image) {
        if (images.length < MAX_IMAGES) {
          const frame = await look(image, 0, `${tag}, image`, signal)
          if (frame) images.push(frame)
        }
        seen.push(`${tag}: still image with a camera move`)
      } else seen.push(`${tag}: no picture yet`)
    }
    described.push([
      `Scene ${i + 1}: ${clip.title}`,
      `Narration: ${stripVoiceTags(clip.narration) || '(none)'}`,
      `Planned visual: ${(clip.shots.length ? clip.shots.map((s) => s.prompt) : [clip.visualPrompt]).filter(Boolean).join(' | ') || '(none)'}`,
      `Pictures: ${seen.join('; ')}`
    ].join('\n'))
  }
  const language = LANGUAGES.find((l) => l.code === project.language)?.english ?? 'Indonesian'
  const hadith = hadithById(project.editor.hikmah?.hadithId)
  const system = [
    'You review the storyboard of a narrated YouTube video. For every scene, judge whether what the viewer SEES follows what the narration SAYS at that moment.',
    '"match": the picture shows the subject, action or idea being spoken. "weak": related but generic, or it shows the idea too early or too late. "mismatch": it shows something else, contradicts the words, or the scene has no picture.',
    'Judge the attached images and frames first; the planned visual is only context. Images are labelled with their scene. A scene listed without an image could not be shown to you: judge it from its planned visual and say so in "issue".',
    'Also flag continuity breaks between scenes (a character or object that changes look for no reason) and any text in a picture that is misspelled or contradicts the narration.',
    'Do not praise. Keep "issue" and "fix" short and concrete. Never ask for a whole new style.',
    ...(hadith ? [
      'This is an Islamic reminder built on one authentic hadith. Mark a scene "mismatch" when it shows a prophet, a companion, an angel, a human face, or the person the parable is about, or anything disrespectful to the religion.',
      `The parable object that should stay on screen: ${hadith.anchor}.`
    ] : []),
    `Write "summary", "issue" and "fix" in ${language}.`
  ].join('\n')
  const prompt = [`Video title: ${project.title}`, `Topic: ${project.synopsis}`, ...described].join('\n\n')
  const r = await generateJson<{ summary?: unknown; scenes?: unknown }>({ name: 'storyboard_review', system, prompt, schema: SCHEMA, signal, images: images.length ? images : undefined })
  const rows = Array.isArray(r.scenes) ? (r.scenes as Record<string, unknown>[]) : []
  const items: StoryboardReviewItem[] = clips.map((clip, i) => {
    const row = rows.find((s) => Math.round(Number(s?.scene)) === i + 1)
    const verdict = VERDICTS.includes(row?.verdict as never) ? (row!.verdict as StoryboardReviewItem['verdict']) : 'weak'
    return {
      clipId: clip.id,
      verdict: row ? verdict : 'weak',
      issue: row ? String(row.issue ?? '').trim().slice(0, 600) : 'AI tidak memberi penilaian untuk klip ini. Periksa ulang.',
      fix: row ? String(row.fix ?? '').trim().slice(0, 600) : ''
    }
  })
  return { checkedAt: Date.now(), key: storyboardReviewKey(clips), model: activeLlm().model, summary: String(r.summary ?? '').trim().slice(0, 800), items }
}
