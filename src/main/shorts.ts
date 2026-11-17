import { randomUUID } from 'node:crypto'
import { copyFileSync, cpSync, existsSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { stripVoiceTags } from '@shared/speech'
import { soundEffectsForRanges } from '@shared/audioMix'
import type { Asset, EditorSettings, ShortsPlan } from '@shared/types'
import { getDb } from './db'
import { assetAbsPath } from './paths'
import { getBundle, getProject } from './repo'
import { generateJson } from './services/llm'

/**
 * Shorts/Reels from a long video: a few scenes become a new 9:16 project with their voice, captions, characters and
 * music, so the cut can be finished like any project (and promotes the full video).
 */

// YouTube Shorts and Reels allow up to three minutes, but under a minute is what they push.
const SHORT_TARGET_MS = 58_000
const SHORT_MAX_MS = 180_000

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

const SHORTS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    scenes: { type: 'array', items: { type: 'integer' }, description: 'Scene numbers in story order, usually 3 to 6 neighbouring scenes.' },
    title: { type: 'string', description: 'A short title for the Shorts, in the video language, at most 60 characters.' },
    reason: { type: 'string', description: 'One sentence in the video language: why these scenes work on their own.' }
  },
  required: ['scenes', 'title', 'reason']
}

/** The AI picks neighbouring scenes that stand alone (a hook up front, a payoff at the end) within about a minute. */
export async function suggestShorts(projectId: string): Promise<ShortsPlan> {
  const { project, clips } = getBundle(projectId)
  if (!clips.length) throw new Error('Proyek belum punya adegan.')
  const lang = project.language === 'id' ? 'Indonesian' : project.language
  const system = [
    'You cut a YouTube Shorts / Instagram Reels clip out of a longer faceless video.',
    `Pick neighbouring scenes that make sense without the rest: the first line must hook, the last must pay off. Total at most ${Math.round(SHORT_TARGET_MS / 1000)} seconds.`,
    `Write "title" and "reason" in ${lang}.`
  ].join(' ')
  const prompt = `Video: ${project.title}\n\nScenes (number, length, title, narration):\n${clips
    .map((c, i) => `${i + 1}. [${Math.round(c.durationMs / 1000)} s] ${c.title}: ${stripVoiceTags(c.narration).slice(0, 160)}`)
    .join('\n')}`
  const r = await generateJson<Record<string, unknown>>({ system, prompt, schema: SHORTS_SCHEMA, name: 'shorts' })
  const numbers = (Array.isArray(r.scenes) ? r.scenes : []).map((n) => Math.round(Number(n))).filter((n) => n >= 1 && n <= clips.length)
  const picked = [...new Set(numbers)].sort((a, b) => a - b).map((n) => clips[n - 1])
  // Keep the AI's pick inside the target length by dropping scenes from the end.
  const out: typeof picked = []
  let total = 0
  for (const c of picked) {
    if (out.length && total + c.durationMs > SHORT_TARGET_MS) break
    out.push(c)
    total += c.durationMs
  }
  if (!out.length) throw new Error('Model tidak memilih adegan. Coba lagi atau pilih adegannya sendiri.')
  return { clipIds: out.map((c) => c.id), title: str(r.title) || `${project.title} (Shorts)`, reason: str(r.reason) }
}

const CAPTION_KEYS: (keyof EditorSettings)[] = [
  'captionStyle',
  'captionPosition',
  'captionPlace',
  'captionSize',
  'captionScale',
  'captionFont',
  'captionColor',
  'captionHighlight',
  'captionBg',
  'musicVolumeDb',
  'musicFadeInMs',
  'musicFadeOutMs',
  'duckMusic',
  'duckAmbience',
  'voiceVolumeDb',
  'voiceFx',
  'voiceStyle',
  'voicePace',
  'punchVoice',
  // The reference voice direction travels with voiceStyle, which may point at it.
  'audioReference',
  'followLine'
]

/**
 * A new 9:16 project from the chosen scenes. A clip's newest 9:16 picture (made with "Buat versi 9:16") becomes its
 * picture; clips without one keep theirs, cropped to the middle until a vertical one is made. Only the files the
 * new project uses are copied. Returns the new project's id.
 */
export function createShorts(projectId: string, clipIds: string[], title: string): string {
  const src = getBundle(projectId)
  const clips = src.clips.filter((c) => clipIds.includes(c.id))
  if (!clips.length) throw new Error('Pilih minimal satu adegan.')
  const total = clips.reduce((n, c) => n + c.durationMs, 0)
  if (total > SHORT_MAX_MS) throw new Error('Shorts maksimal 3 menit. Kurangi adegannya.')
  const db = getDb()
  const newId = randomUUID()
  const now = Date.now()
  const byId = new Map(src.assets.map((a) => [a.id, a]))
  const copied = new Map<string, string>()
  const charIds = new Map(src.characters.map((c) => [c.id, randomUUID()]))

  const insertAsset = db.prepare(
    `INSERT INTO assets (id, project_id, clip_id, character_id, kind, provider, model, prompt, remote_id, remote_url, local_path,
       duration_ms, width, height, meta_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
  /** Copies one asset (row and file) into the new project, once. */
  const copy = (a: Asset | undefined, clipId: string | null, characterId: string | null): string | null => {
    if (!a) return null
    if (copied.has(a.id)) return copied.get(a.id)!
    const id = randomUUID()
    insertAsset.run(id, newId, clipId, characterId, a.kind, a.provider, a.model, a.prompt, a.remoteId, a.remoteUrl, a.localPath, a.durationMs, a.width, a.height, JSON.stringify(a.meta), a.createdAt)
    const from = assetAbsPath(src.project.id, a.localPath)
    const to = assetAbsPath(newId, a.localPath)
    if (existsSync(from) && !existsSync(to)) {
      mkdirSync(dirname(to), { recursive: true })
      copyFileSync(from, to)
    }
    // Analysis evidence is stored beside the source, including frames without their own asset row.
    if ((a.meta.affiliateReference === true || a.meta.explainerReference === true) && /^references\/[\w-]+\/source\.mp4$/.test(a.localPath) && existsSync(dirname(from))) {
      cpSync(dirname(from), dirname(to), { recursive: true })
    }
    copied.set(a.id, id)
    return id
  }

  const editor: Partial<EditorSettings> = Object.fromEntries(CAPTION_KEYS.filter((k) => src.project.editor[k] !== undefined).map((k) => [k, src.project.editor[k]]))
  if (src.project.editor.explainer) editor.explainer = src.project.editor.explainer
  db.transaction(() => {
    db.prepare(
      `INSERT INTO projects (id, title, synopsis, duration_sec, language, aspect_ratio, style_id, tts_provider, tts_voice,
         image_model, video_model, video_resolution, clip_sec, status, step, cover_asset_id, editor_json, created_at, updated_at)
       SELECT @newId, @title, synopsis, @duration, language, '9:16', style_id, tts_provider, tts_voice,
         image_model, video_model, video_resolution, clip_sec, 'storyboard', 3, NULL, '{}', @now, @now FROM projects WHERE id = @id`
    ).run({ newId, id: projectId, title: title.trim() || `${src.project.title} (Shorts)`, duration: Math.round(total / 1000), now })

    for (const c of src.characters) {
      const id = charIds.get(c.id)!
      db.prepare('INSERT INTO characters (id, project_id, name, description, sheet_asset_id, sort) VALUES (?, ?, ?, ?, NULL, ?)').run(id, newId, c.name, c.description, c.sort)
      const sheet = copy(byId.get(c.sheetAssetId ?? ''), null, id)
      if (sheet) db.prepare('UPDATE characters SET sheet_asset_id = ? WHERE id = ?').run(sheet, id)
    }

    let cover: string | null = null
    clips.forEach((c, i) => {
      const clipId = randomUUID()
      const vertical = src.assets
        .filter((a) => a.clipId === c.id && a.kind === 'image' && a.meta.aspect === '9:16' && !a.meta.hiddenFromVersions)
        .sort((a, b) => b.createdAt - a.createdAt)[0]
      // Every picture of the clip comes along, so the other versions stay one click away.
      for (const a of src.assets.filter((x) => x.clipId === c.id && x.kind === 'image')) copy(a, clipId, null)
      const image = copied.get((vertical ?? byId.get(c.imageAssetId ?? ''))?.id ?? '') ?? null
      const video = copy(byId.get(c.videoAssetId ?? ''), clipId, null)
      for (const s of c.shots) copy(byId.get(s.videoAssetId ?? ''), clipId, null)
      const audio = copy(byId.get(c.audioAssetId ?? ''), clipId, null)
      cover ??= image
      db.prepare(
        `INSERT INTO clips (id, project_id, sort, title, story, visual_prompt, visual_source, narration, duration_ms, character_ids,
           motion_type, camera_preset, motion_strength, video_prompt, transition, image_asset_id, video_asset_id, audio_asset_id,
           video_camera, video_strength, transition_ms, voice_gain_db, media_in_ms, voice_in_ms, voice_out_ms, voice_start_ms, shots_json, camera_focus)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        clipId,
        newId,
        i,
        c.title,
        c.story,
        c.visualPrompt,
        c.visualSource,
        c.narration,
        c.durationMs,
        JSON.stringify(c.characterIds.map((x) => charIds.get(x)).filter(Boolean)),
        c.motionType,
        c.cameraPreset,
        c.motionStrength,
        c.videoPrompt,
        c.transition,
        image,
        video,
        audio,
        c.videoCamera,
        c.videoStrength,
        c.transitionMs,
        c.voiceGainDb,
        c.mediaInMs,
        c.voiceInMs,
        c.voiceOutMs,
        c.voiceStartMs,
        JSON.stringify(
          c.shots.map((s) => ({
            ...s,
            imageAssetId: s.imageAssetId ? (copied.get(s.imageAssetId) ?? null) : null,
            videoAssetId: s.videoAssetId ? (copied.get(s.videoAssetId) ?? null) : null
          }))
        ),
        // The vertical frame (or its 9:16 picture) shows another part of the image, so a picked point would miss.
        null
      )
    })

    const music = copy(byId.get(src.project.editor.musicAssetId ?? ''), null, null)
    let sourceStart = 0
    const ranges = src.clips.flatMap((c) => {
      const fromMs = sourceStart
      sourceStart += c.durationMs
      return clipIds.includes(c.id) ? [{ fromMs, toMs: sourceStart }] : []
    })
    editor.soundEffects = soundEffectsForRanges(src.project.editor.soundEffects ?? [], Object.fromEntries(byId), ranges).flatMap((e) => {
      const assetId = copy(byId.get(e.assetId), null, null)
      return assetId ? [{ ...e, id: randomUUID(), assetId }] : []
    })
    if (src.project.editor.explainer) editor.explainer = {
      ...src.project.editor.explainer,
      referenceVideoAssetId: copy(byId.get(src.project.editor.explainer.referenceVideoAssetId ?? ''), null, null) ?? undefined
    }
    if (src.project.editor.affiliate) editor.affiliate = {
      ...src.project.editor.affiliate,
      referenceVideoAssetId: copy(byId.get(src.project.editor.affiliate.referenceVideoAssetId ?? ''), null, null) ?? undefined,
      productAssetIds: src.project.editor.affiliate.productAssetIds?.flatMap((id) => {
        const copiedId = copy(byId.get(id), null, null)
        return copiedId ? [copiedId] : []
      })
    }
    db.prepare('UPDATE projects SET cover_asset_id = ?, editor_json = ? WHERE id = ?').run(
      cover,
      JSON.stringify({ ...editor, musicAssetId: music, overlays: [] }),
      newId
    )
  })()
  getProject(newId)
  return newId
}
