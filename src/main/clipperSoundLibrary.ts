import { createHash } from 'node:crypto'
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, join, sep } from 'node:path'
import { CLIPPER_SOUND_GROUPS, clipperSoundGroup, clipperSoundGuide, isClipperFileKey, recommendClipperSoundGroup, type ClipperLibrarySound, type ClipperSoundCatalog, type ClipperSoundGroup, type ClipperSoundImport } from '@shared/clipperSoundLibrary'
import type { Asset } from '@shared/types'
import { soundLibraryDir, copyLibrarySound, type LibraryFile } from './soundLibrary'
import { getBundle, getProject, insertAsset } from './repo'
import { assetAbsPath } from './paths'
import { emit } from './events'

const EXTENSIONS = new Set(['.wav', '.mp3', '.ogg', '.m4a', '.aac', '.flac', '.opus'])
const MAX_BYTES = 50 * 1024 * 1024
const MAX_FILES = 500
const keys = new Map<string, { stamp: string; key: string }>()
export const clipperSoundDir = (): string => join(soundLibraryDir(), 'clipper')
type Notes = Record<string, { group?: ClipperSoundGroup; hint?: string }>
function ensureDir(): string {
  const dir = clipperSoundDir()
  for (const group of CLIPPER_SOUND_GROUPS) mkdirSync(join(dir, group.id), { recursive: true })
  writeFileSync(join(dir, 'PANDUAN-EFEK.md'), clipperSoundGuide(), 'utf8')
  return dir
}
function notes(): Notes {
  const file = join(clipperSoundDir(), 'kegunaan.json')
  if (!existsSync(file)) return {}
  try {
    const value: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid metadata')
    return value as Notes
  } catch { throw new Error('Catatan efek tidak bisa dibaca. Periksa kegunaan.json di folder efek.') }
}
function audioFiles(dir: string, depth = 0): string[] {
  if (depth > 5) return []
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    const path = join(dir, entry.name)
    if (entry.isFile() && EXTENSIONS.has(extname(entry.name).toLowerCase())) files.push(path)
    else if (entry.isDirectory()) files.push(...audioFiles(path, depth + 1))
    if (files.length > MAX_FILES) throw new Error(`Maksimal ${MAX_FILES} file efek per perpustakaan/impor. Pilih folder yang lebih kecil.`)
  }
  return files
}
function fileKey(path: string): string {
  const stat = statSync(path)
  if (!stat.isFile() || stat.size > MAX_BYTES || stat.size === 0) throw new Error('Ukuran file efek harus 1 byte sampai 50 MB.')
  const stamp = `${stat.size}:${stat.mtimeMs}`
  const old = keys.get(path)
  if (old?.stamp === stamp) return old.key
  const key = `file:${createHash('sha256').update(readFileSync(path)).digest('hex')}`
  keys.set(path, { stamp, key })
  return key
}
function listing(): { sound: ClipperLibrarySound; file: LibraryFile }[] {
  const metadata = notes(), seen = new Set<string>()
  return audioFiles(ensureDir()).flatMap((path) => {
    let key: string
    try { key = fileKey(path) } catch { return [] }
    if (seen.has(key)) return []
    seen.add(key)
    const name = basename(path).replace(/--[a-f0-9]{12}(?=\.[^.]+$)/, ''), override = metadata[key]
    const folder = CLIPPER_SOUND_GROUPS.find((g) => path.startsWith(join(clipperSoundDir(), g.id) + sep))
    const group = clipperSoundGroup(override?.group ?? folder?.id ?? recommendClipperSoundGroup(name))
    return [{ sound: { key, name, group: group.id, hint: typeof override?.hint === 'string' ? override.hint.slice(0, 400) : group.hint, kind: group.kind }, file: { path, name, key: key.slice(5) } }]
  }).sort((a, b) => a.sound.name.localeCompare(b.sound.name))
}
export function clipperSoundCatalog(): ClipperSoundCatalog {
  return { dir: ensureDir(), files: listing().map((entry) => entry.sound) }
}
/** Only copies selected originals. Folder recommendations do not alter the download folder or existing clips. */
export function importClipperSounds(paths: string[]): ClipperSoundImport {
  const dir = ensureDir(), existing = listing(), seen = new Set(existing.map((entry) => entry.sound.key))
  const candidates = paths.flatMap((path) => statSync(path).isDirectory() ? audioFiles(path) : [path])
  if (candidates.length > MAX_FILES) throw new Error(`Impor maksimal ${MAX_FILES} file sekaligus.`)
  let added = 0, skipped = 0
  for (const source of candidates) {
    if (!EXTENSIONS.has(extname(source).toLowerCase())) { skipped++; continue }
    let key: string
    try { key = fileKey(source) } catch { skipped++; continue }
    if (seen.has(key)) { skipped++; continue }
    if (seen.size >= MAX_FILES) { skipped++; continue }
    const group = recommendClipperSoundGroup(basename(source))
    const name = basename(source), ext = extname(name)
    const destination = join(dir, group, `${basename(name, ext)}--${key.slice(5, 17)}${ext}`)
    copyFileSync(source, destination, constants.COPYFILE_EXCL)
    seen.add(key); added++
  }
  return { catalog: clipperSoundCatalog(), added, skipped }
}
export function updateClipperSound(key: string, group: ClipperSoundGroup, hint: string): ClipperSoundCatalog {
  if (!isClipperFileKey(key) || !CLIPPER_SOUND_GROUPS.some((g) => g.id === group) || !listing().some((entry) => entry.sound.key === key)) throw new Error('File atau kategori efek tidak tersedia.')
  const metadata = notes()
  metadata[key] = { group, hint: String(hint).trim().slice(0, 400) }
  const file = join(clipperSoundDir(), 'kegunaan.json')
  writeFileSync(`${file}.tmp`, JSON.stringify(metadata, null, 2), 'utf8'); renameSync(`${file}.tmp`, file)
  return clipperSoundCatalog()
}
/** The stable content key survives project duplication; copied project audio survives library deletion. */
let processing: Promise<unknown> = Promise.resolve()
export function useClipperSound(projectId: string, key: string): Promise<Asset> {
  // Serialisation also protects the normalised cache when two projects choose the same new file.
  const run = processing.catch(() => undefined).then(() => copyClipperSound(projectId, key))
  processing = run
  return run
}
async function copyClipperSound(projectId: string, key: string): Promise<Asset> {
  getProject(projectId)
  if (!isClipperFileKey(key)) throw new Error('Pilihan file efek tidak valid.')
  const cached = getBundle(projectId).assets.find((a) => a.kind === 'audio' && a.meta.clipperSound === key && existsSync(assetAbsPath(projectId, a.localPath)))
  if (cached) return cached
  const found = listing().find((entry) => entry.sound.key === key)
  if (!found) throw new Error('File efek ini tidak tersedia. Impor kembali file aslinya sebelum dipakai.')
  const copied = await copyLibrarySound(projectId, found.file)
  if (!copied) throw new Error(`Efek ${found.sound.name} tidak bisa dibaca atau isinya hening. Pilih file lain.`)
  const asset = insertAsset({ projectId, kind: 'audio', provider: 'local', prompt: found.sound.name, localPath: copied.rel, durationMs: copied.durationMs, meta: { soundEffect: true, clipperSound: key, clipperSoundGroup: found.sound.group, clipperSoundKind: found.sound.kind } })
  emit.asset(asset)
  return asset
}
