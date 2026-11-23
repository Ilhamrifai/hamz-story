import { copyFileSync, existsSync, mkdirSync, openSync, readSync, closeSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { OPEN_MOTION_MAX_MODELS, OPEN_MOTION_MODEL_BYTES, openMotionModelName, type OpenMotionModel, type OpenMotionModelData } from '@shared/openMotion'
import { assetAbsPath } from './paths'
import { getProject } from './repo'

/**
 * 3D models the user brings to an OpenMotion project (.glb made in Blender or downloaded): kept as files in the
 * project's own folder and handed to the scene by name, so a scene can show a real model instead of one assembled
 * from primitives. A model is only data for the renderer's loader; nothing in it runs in the app.
 */
const folderOf = (projectId: string): string => assetAbsPath(projectId, 'openmotion-models')

function openMotionProject(projectId: string): void {
  if (!getProject(projectId).editor.openMotion) throw new Error('Model 3D tersedia di proyek OpenMotion.')
}

export function listOpenMotionModels(projectId: string): OpenMotionModel[] {
  openMotionProject(projectId)
  const folder = folderOf(projectId)
  if (!existsSync(folder)) return []
  return readdirSync(folder).filter((file) => /^[a-z][a-z0-9_]{0,30}\.glb$/.test(file)).sort()
    .map((file) => ({ name: file.slice(0, -4), bytes: statSync(join(folder, file)).size }))
}

/** The path comes only from the native picker in ipc.ts. A binary glTF starts with the four bytes "glTF". */
export function importOpenMotionModel(projectId: string, path: string): OpenMotionModel[] {
  openMotionProject(projectId)
  const stat = statSync(path)
  if (extname(path).toLowerCase() !== '.glb' || !stat.isFile() || stat.size < 20 || stat.size > OPEN_MOTION_MODEL_BYTES)
    throw new Error(`Pilih file model .glb sampai ${Math.round(OPEN_MOTION_MODEL_BYTES / 1024 / 1024)} MB.`)
  const head = Buffer.alloc(4), file = openSync(path, 'r')
  try { readSync(file, head, 0, 4, 0) } finally { closeSync(file) }
  if (head.toString('latin1') !== 'glTF') throw new Error('File ini bukan model .glb yang valid. Ekspor ulang dari Blender sebagai glTF Binary (.glb).')
  const known = listOpenMotionModels(projectId)
  let name = openMotionModelName(basename(path, extname(path)))
  // Two files that reduce to the same name get a number, so neither replaces the other without the user knowing.
  for (let n = 2; known.some((m) => m.name === name); n++) name = `${openMotionModelName(basename(path, extname(path))).slice(0, 28)}${n}`
  if (known.length >= OPEN_MOTION_MAX_MODELS) throw new Error(`Maksimal ${OPEN_MOTION_MAX_MODELS} model per proyek. Hapus satu dulu.`)
  mkdirSync(folderOf(projectId), { recursive: true })
  copyFileSync(path, join(folderOf(projectId), `${name}.glb`))
  return listOpenMotionModels(projectId)
}

export function removeOpenMotionModel(projectId: string, name: string): OpenMotionModel[] {
  if (!listOpenMotionModels(projectId).some((m) => m.name === name)) throw new Error('Model itu sudah tidak ada.')
  rmSync(join(folderOf(projectId), `${name}.glb`), { force: true })
  return listOpenMotionModels(projectId)
}

/** The models' bytes for the renderer's loader (preview, test run and render all load the same files). */
export function openMotionModelData(projectId: string): OpenMotionModelData[] {
  return listOpenMotionModels(projectId).map(({ name }) => ({ name, data: readFileSync(join(folderOf(projectId), `${name}.glb`)).toString('base64') }))
}
