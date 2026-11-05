import { app } from 'electron'
import { cpSync, existsSync, mkdirSync, mkdtempSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'

export function dataDir(): string {
  if (process.platform === 'win32' && (app.isPackaged || !process.env.STUDIO_USER_DATA)) return 'F:\\Bang Story'
  return app.getPath('userData')
}

/** Keep Chromium's Local State in place so existing encrypted API keys still work. */
export function prepareDataFolder(): void {
  const target = dataDir()
  const profile = app.getPath('userData')
  if (target === profile) {
    mkdirSync(target, { recursive: true })
    return
  }
  if (existsSync(target)) {
    if (existsSync(join(target, 'studio.db'))) return
    throw new Error(`Folder ${target} sudah ada tetapi belum berisi database. Periksa foldernya sebelum melanjutkan.`)
  }
  // Publish the migrated folder only after every asset and SQLite sidecar has been copied.
  // The single-instance lock must be held so no other app can write the source during this copy.
  const previous = process.platform === 'win32' && existsSync('D:\\Bang Story\\studio.db') ? 'D:\\Bang Story' : profile
  const staging = mkdtempSync(join(dirname(target), 'Bang Story-migration-'))
  for (const name of ['studio.db', 'studio.db-wal', 'studio.db-shm', 'projects', 'presets', 'models', 'tools', 'tmp', 'exports', 'style-refs']) {
    const source = join(previous, name)
    if (existsSync(source)) cpSync(source, join(staging, name), { recursive: true, errorOnExist: true, force: false })
  }
  renameSync(staging, target)
}

export function dbPath(): string {
  return join(dataDir(), 'studio.db')
}

export function projectsRoot(): string {
  const dir = join(dataDir(), 'projects')
  mkdirSync(dir, { recursive: true })
  return dir
}

export function projectDir(projectId: string): string {
  const dir = join(projectsRoot(), projectId)
  mkdirSync(dir, { recursive: true })
  return dir
}

/** Absolute path of an asset stored relative to its project folder. */
export function assetAbsPath(projectId: string, localPath: string): string {
  return join(projectsRoot(), projectId, localPath)
}

export function fontsDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'fonts') : join(app.getAppPath(), 'resources', 'fonts')
}

/** URL the renderer uses for a stored asset (served by the studio:// protocol). */
export function assetUrl(projectId: string, localPath: string): string {
  const rel = `${projectId}/${localPath}`.split(/[\\/]/).map(encodeURIComponent).join('/')
  return `studio://asset/${rel}`
}

/** ffmpeg-static / ffprobe-static paths, fixed up for the unpacked asar folder in the installed app. */
export function binPath(p: string): string {
  return p.replace('app.asar', 'app.asar.unpacked')
}
