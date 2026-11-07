import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import type { MotionSoundKind } from '@shared/motionSound'
import { SOUND_LIBRARY, isSynthKind, soundLibraryGuide, type SoundLibraryEntry } from '@shared/soundLibrary'
import type { Asset } from '@shared/types'
import { emit } from './events'
import { assetAbsPath, binPath, dataDir } from './paths'
import { getBundle, getProject, insertAsset } from './repo'
import { probeDurationMs } from './services/audio'

const AUDIO_EXTENSIONS = new Set(['.wav', '.mp3', '.ogg', '.m4a', '.aac', '.flac', '.opus'])
const MAX_FILE_BYTES = 50 * 1024 * 1024
/** Long ambience would otherwise run across several scenes from one short event. */
const MAX_SOUND_SEC = 8
const LEADING_SILENCE_DB = -50
/** The same peak as the synthesized sounds, so the kinds' mix levels hold for any downloaded file. */
const TARGET_PEAK_DB = -2
const SILENT_FILE_DB = -60

export interface LibraryFile { name: string; path: string; key: string }

export const soundLibraryDir = (): string => join(dataDir(), 'sound-library')

export function ensureSoundLibrary(): string {
  const dir = soundLibraryDir()
  for (const entry of SOUND_LIBRARY) mkdirSync(join(dir, entry.folder), { recursive: true })
  writeFileSync(join(dir, 'DAFTAR-EFEK.md'), soundLibraryGuide(), 'utf8')
  return dir
}

export function libraryFiles(entry: SoundLibraryEntry): LibraryFile[] {
  const folder = join(soundLibraryDir(), entry.folder)
  if (!existsSync(folder)) return []
  return readdirSync(folder, { withFileTypes: true }).flatMap((item) => {
    if (!item.isFile() || !AUDIO_EXTENSIONS.has(extname(item.name).toLowerCase())) return []
    const path = join(folder, item.name)
    const stat = statSync(path)
    if (stat.size > MAX_FILE_BYTES) return []
    // A replaced file with the same name counts as new, and an unchanged one is not processed again.
    return [{ name: item.name, path, key: createHash('sha256').update(`${entry.id}/${item.name}:${stat.size}:${stat.mtimeMs}`).digest('hex').slice(0, 20) }]
  }).sort((a, b) => a.name.localeCompare(b.name))
}

/** Kinds the synth cannot make whose folder has files; the only ones a model may be offered beyond the built-in list. */
export function installedExtraKinds(): MotionSoundKind[] {
  return SOUND_LIBRARY.flatMap((entry) => (libraryFiles(entry).length ? entry.kinds.filter((kind) => !isSynthKind(kind)) : []))
}

export function soundLibraryStatus(): { dir: string; entries: (SoundLibraryEntry & { files: string[] })[] } {
  const dir = ensureSoundLibrary()
  return { dir, entries: SOUND_LIBRARY.map((entry) => ({ ...entry, files: libraryFiles(entry).map((f) => f.name) })) }
}

function ffmpeg(args: string[]): Promise<string> {
  if (!ffmpegStatic) return Promise.reject(new Error('FFmpeg tidak ditemukan di aplikasi.'))
  return new Promise((resolve, reject) => {
    execFile(binPath(ffmpegStatic!), ['-nostdin', '-hide_banner', ...args], { windowsHide: true, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 }, (error, _stdout, stderr) => {
      if (error) reject(new Error('File bunyi tidak bisa dibaca.'))
      else resolve(String(stderr))
    })
  })
}

/**
 * A cue lands on the frame only if the sound starts at once, and downloaded files often open with silence. Also evens out the
 * level and the format. Null for a file with nothing audible, so it never takes a turn as a silent variant.
 */
async function processed(file: LibraryFile): Promise<{ path: string; durationMs: number } | null> {
  const final = join(soundLibraryDir(), '.cache', `${file.key}.wav`)
  if (!existsSync(final)) {
    mkdirSync(dirname(final), { recursive: true })
    const trimmed = `${final}.trim.wav`
    const part = `${final}.part.wav`
    try {
      await ffmpeg(['-y', '-i', file.path, '-vn', '-af', `silenceremove=start_periods=1:start_threshold=${LEADING_SILENCE_DB}dB,atrim=0:${MAX_SOUND_SEC},afade=t=out:st=${MAX_SOUND_SEC - 0.3}:d=0.3`, '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', trimmed])
      const match = /max_volume: (-?[\d.]+) dB/.exec(await ffmpeg(['-i', trimmed, '-af', 'volumedetect', '-f', 'null', '-']))
      if (!match || Number(match[1]) < SILENT_FILE_DB) return null
      await ffmpeg(['-y', '-i', trimmed, '-af', `volume=${(TARGET_PEAK_DB - Number(match[1])).toFixed(2)}dB`, '-c:a', 'pcm_s16le', part])
      renameSync(part, final)
    } finally {
      rmSync(trimmed, { force: true })
      rmSync(part, { force: true })
    }
  }
  const durationMs = await probeDurationMs(final)
  return durationMs ? { path: final, durationMs } : null
}

/** Each project keeps its own copy, so a moved project still plays and exports after the library changes. */
export async function copyLibrarySound(projectId: string, file: LibraryFile): Promise<{ rel: string; durationMs: number } | null> {
  const sound = await processed(file).catch((e) => {
    console.warn('[sound library]', file.name, (e as Error).message)
    return null
  })
  if (!sound) return null
  const rel = `sound-effects/lib-${file.key}.wav`
  const abs = assetAbsPath(projectId, rel)
  mkdirSync(dirname(abs), { recursive: true })
  if (!existsSync(abs)) copyFileSync(sound.path, abs)
  return { rel, durationMs: sound.durationMs }
}

/** A file chosen by hand in the editor, placed like any imported effect. */
export async function useLibrarySound(projectId: string, entryId: string, name: string): Promise<Asset> {
  getProject(projectId)
  const entry = SOUND_LIBRARY.find((e) => e.id === entryId)
  // Matched against the folder's listing, so a crafted name cannot reach outside it.
  const file = entry && libraryFiles(entry).find((f) => f.name === name)
  if (!file) throw new Error('File bunyi ini sudah tidak ada di folder perpustakaan.')
  const copied = await copyLibrarySound(projectId, file)
  if (!copied) throw new Error('File bunyi ini tidak bisa dibaca atau isinya hening.')
  const existing = getBundle(projectId).assets.find((a) => a.localPath === copied.rel && a.meta.soundEffect && !a.meta.motionSound)
  if (existing) return existing
  const asset = insertAsset({ projectId, kind: 'audio', provider: 'local', prompt: `${entry.label}: ${file.name}`, localPath: copied.rel, durationMs: copied.durationMs, meta: { soundEffect: true, soundKind: entry.kinds[0] } })
  emit.asset(asset)
  return asset
}
