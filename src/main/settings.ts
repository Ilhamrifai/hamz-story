import { DEFAULT_IMAGE_MODEL, DEFAULT_VIDEO_MODEL, getImageModel, getVideoModel } from '@shared/higgsfield'
import type { AppSettings } from '@shared/types'
import { getDb } from './db'
import { FLOW_SKILL_IMAGE_MODELS } from '@shared/gflow'

export const DEFAULT_SETTINGS: AppSettings = {
  defaultTtsProvider: 'gemini',
  defaultLanguage: 'id',
  exportFolder: null,
  llmProvider: 'gemini',
  llmModels: { gemini: 'gemini-3.8-flash', anthropic: '', openrouter: '', groq: '', custom: '', router: '' },
  customBaseUrl: '',
  geminiTtsModel: 'gemini-3.8-flash-tts',
  elevenModel: 'eleven_multilingual_v2',
  imageModel: DEFAULT_IMAGE_MODEL,
  videoModel: DEFAULT_VIDEO_MODEL,
  imageProvider: 'higgsfield',
  imageBaseUrl: '',
  imageApiModel: '',
  videoProvider: 'higgsfield',
  gflowModel: 'veo-fast',
  gflowImageModel: 'nano-banana-2',
  gflowPath: '',
  gflowBackend: 'flow-skill',
  gflowPython: '',
  gflowProfile: 'utama',
  gflowResolution: '720p',
  gflowMaxCredits: 20,
  whisperAuto: true,
  channelPresets: [],
  cartoonRosters: [],
  uploadPostUser: '',
  uploadPostPlatforms: ['tiktok', 'instagram', 'youtube']
}

export function getSettings(): AppSettings {
  const rows = getDb().prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]
  const out: AppSettings = { ...DEFAULT_SETTINGS, llmModels: { ...DEFAULT_SETTINGS.llmModels } }
  for (const r of rows) {
    if (!(r.key in out)) continue
    const value = JSON.parse(r.value)
    if (r.key === 'llmModels') out.llmModels = { ...out.llmModels, ...value }
    else (out as unknown as Record<string, unknown>)[r.key] = value
  }
  // A provider that no longer exists (e.g. from an older build) falls back to Gemini.
  if (!(out.llmProvider in DEFAULT_SETTINGS.llmModels)) out.llmProvider = 'gemini'
  // Models dropped from the Higgsfield catalog fall back to the defaults.
  out.imageModel = getImageModel(out.imageModel).id
  out.videoModel = getVideoModel(out.videoModel).id
  return out
}

export function setSettings(patch: Partial<AppSettings>): AppSettings {
  if (patch.gflowProfile !== undefined && !/^[a-zA-Z0-9_-]{1,40}$/.test(patch.gflowProfile))
    throw new Error('Nama profil Flow tidak valid.')
  if (patch.gflowMaxCredits !== undefined && (!Number.isInteger(patch.gflowMaxCredits) || patch.gflowMaxCredits < 1 || patch.gflowMaxCredits > 1000))
    throw new Error('Batas kredit Flow harus bilangan bulat dari 1 sampai 1000.')
  if (patch.gflowBackend !== undefined && !['flow-skill', 'gflow-cli'].includes(patch.gflowBackend)) throw new Error('Penghubung Flow tidak dikenal.')
  if (patch.gflowResolution !== undefined && !['360p', '720p'].includes(patch.gflowResolution)) throw new Error('Resolusi Flow tidak dikenal.')
  const current = getSettings()
  if (patch.gflowImageModel !== undefined && !Object.hasOwn(FLOW_SKILL_IMAGE_MODELS, patch.gflowImageModel)) throw new Error('Model gambar Flow tidak dikenal.')
  if ((patch.imageProvider ?? current.imageProvider) === 'gflow' && (patch.gflowBackend ?? current.gflowBackend) !== 'flow-skill')
    throw new Error('Gambar Google Flow memerlukan penghubung Google Flow Skill.')
  const stmt = getDb().prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  )
  getDb().transaction(() => {
    for (const [k, v] of Object.entries(patch)) {
      if (!(k in DEFAULT_SETTINGS)) continue
      const value = k === 'llmModels' ? { ...current.llmModels, ...(v as object) } : v
      stmt.run(k, JSON.stringify(value))
    }
  })()
  return getSettings()
}

// ---------- small key/value cache (model lists) ----------

export function readCache<T>(key: string): { value: T; updatedAt: number } | null {
  const row = getDb().prepare('SELECT value, updated_at FROM cache WHERE key = ?').get(key) as
    | { value: string; updated_at: number }
    | undefined
  return row ? { value: JSON.parse(row.value) as T, updatedAt: row.updated_at } : null
}

export function writeCache(key: string, value: unknown): number {
  const now = Date.now()
  getDb()
    .prepare('INSERT INTO cache (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .run(key, JSON.stringify(value), now)
  return now
}

export function dropCache(prefix: string): void {
  getDb().prepare('DELETE FROM cache WHERE key LIKE ?').run(`${prefix}%`)
}
