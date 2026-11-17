import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import type { ChannelPreset, NewProjectInput, Project, PresetEditor } from '@shared/types'
import { assetAbsPath, dataDir } from './paths'
import { charactersOf, createProject, getAsset, getProject, insertAsset, insertCharacter, setCharacterSheet } from './repo'
import { getSettings, setSettings } from './settings'
import { probeSize } from './services/audio'

/**
 * Channel presets: a channel's look and voice saved from one project and reused for new ones, so every video
 * of the channel looks and sounds the same (and the same recurring characters keep their faces).
 */

const presetDir = (id: string): string => join(dataDir(), 'presets', id)

const EDITOR_KEYS: (keyof PresetEditor)[] = [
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

export function listPresets(): ChannelPreset[] {
  return getSettings().channelPresets ?? []
}

/** Saves the project's settings and recurring characters (with copies of their sheets) as a preset. */
export function savePreset(projectId: string, name: string): ChannelPreset {
  const p = getProject(projectId)
  const id = randomUUID()
  const dir = presetDir(id)
  mkdirSync(dir, { recursive: true })
  const characters = charactersOf(projectId).map((c, i) => {
    const sheet = getAsset(c.sheetAssetId)
    let sheetFile: string | null = null
    if (sheet) {
      const src = assetAbsPath(sheet.projectId, sheet.localPath)
      if (existsSync(src)) {
        sheetFile = `sheet-${i + 1}${extname(sheet.localPath).toLowerCase() || '.png'}`
        copyFileSync(src, join(dir, sheetFile))
      }
    }
    return { name: c.name, description: c.description, sheetFile }
  })
  const editor = Object.fromEntries(EDITOR_KEYS.filter((k) => p.editor[k] !== undefined).map((k) => [k, p.editor[k]])) as PresetEditor
  const preset: ChannelPreset = {
    id,
    name: name.trim() || p.title,
    createdAt: Date.now(),
    durationSec: p.durationSec,
    language: p.language,
    aspectRatio: p.aspectRatio,
    styleId: p.styleId,
    ttsProvider: p.ttsProvider,
    ttsVoice: p.ttsVoice,
    imageModel: p.imageModel ?? getSettings().imageModel,
    videoModel: p.videoModel ?? getSettings().videoModel,
    editor,
    characters
  }
  setSettings({ channelPresets: [...listPresets(), preset] })
  return preset
}

export function removePreset(id: string): void {
  setSettings({ channelPresets: listPresets().filter((p) => p.id !== id) })
  rmSync(presetDir(id), { recursive: true, force: true })
}

/**
 * A new project from a preset. The Home composer's own choices (idea, length, format, style, voice service) win,
 * since the user may have changed them after picking the preset; the voice, models, caption look and characters
 * come from the preset.
 */
export async function createFromPreset(input: NewProjectInput): Promise<Project> {
  const preset = listPresets().find((p) => p.id === input.presetId)
  if (!preset) return createProject(input)
  const project = createProject(
    {
      ...input,
      durationSec: input.durationSec ?? preset.durationSec,
      language: input.language ?? preset.language,
      aspectRatio: input.aspectRatio ?? preset.aspectRatio,
      styleId: input.styleId ?? preset.styleId,
      ttsProvider: input.ttsProvider ?? preset.ttsProvider
    },
    {
      // A voice belongs to its service: only carry it over when the service stayed the same.
      ttsVoice: (input.ttsProvider ?? preset.ttsProvider) === preset.ttsProvider ? preset.ttsVoice : undefined,
      imageModel: preset.imageModel,
      videoModel: preset.videoModel,
      editor: preset.editor
    }
  )
  for (const c of preset.characters) {
    const characterId = insertCharacter(project.id, c.name, c.description)
    const src = c.sheetFile ? join(presetDir(preset.id), c.sheetFile) : null
    if (!src || !existsSync(src)) continue
    const rel = `images/${randomUUID()}${extname(src).toLowerCase()}`
    const abs = assetAbsPath(project.id, rel)
    mkdirSync(dirname(abs), { recursive: true })
    copyFileSync(src, abs)
    const size = await probeSize(abs).catch(() => null)
    const sheet = insertAsset({ projectId: project.id, characterId, kind: 'image', provider: 'local', prompt: `Lembar karakter ${c.name}`, localPath: rel, width: size?.width ?? null, height: size?.height ?? null })
    setCharacterSheet(characterId, sheet.id)
  }
  return getProject(project.id)
}
