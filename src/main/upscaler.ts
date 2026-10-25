import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { shell } from 'electron'
import type { Asset, UpscalerStatus } from '@shared/types'
import ffmpegStatic from 'ffmpeg-static'
import { emit } from './events'
import { assetAbsPath, binPath, dataDir, projectDir } from './paths'

/**
 * AI upscaling for 2K/4K exports with Real-ESRGAN (realesrgan-ncnn-vulkan, BSD-3-Clause / MIT), downloaded once
 * into the app's data folder. It runs on any Vulkan GPU (Intel, AMD, Nvidia). Clip pictures from GPT Image are
 * about 1672×941, so above 1080p a plain resize looks soft; Real-ESRGAN redraws the detail instead.
 */

const PACKAGE = {
  url: 'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip',
  bytes: 45_474_481,
  sha256: 'abc02804e17982a3be33675e4d471e91ea374e65b70167abc09e31acb412802d'
}

function toolDir(): string {
  const dir = join(dataDir(), 'tools', 'realesrgan')
  mkdirSync(dir, { recursive: true })
  return dir
}

const exePath = (): string => join(toolDir(), 'realesrgan-ncnn-vulkan.exe')
const zipPath = (): string => join(toolDir(), 'package.zip')
const installed = (): boolean =>
  existsSync(exePath()) && existsSync(join(toolDir(), 'models', 'realesr-animevideov3-x2.bin')) && existsSync(join(toolDir(), 'models', 'realesrgan-x4plus.bin'))

let download: { ctrl: AbortController; received: number; phase: 'downloading' | 'verifying' | 'installing' } | null = null
let lastError: string | null = null

export function upscalerStatus(): UpscalerStatus {
  if (download) return { state: download.phase, received: download.received, total: PACKAGE.bytes, error: null }
  const ready = installed()
  const part = `${zipPath()}.part`
  return { state: ready ? 'ready' : 'missing', received: ready ? PACKAGE.bytes : existsSync(part) ? statSync(part).size : 0, total: PACKAGE.bytes, error: ready ? null : lastError }
}

export const upscalerReady = (): boolean => !download && installed()

function sha256(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256')
    createReadStream(file)
      .on('data', (c) => h.update(c))
      .on('end', () => resolve(h.digest('hex')))
      .on('error', reject)
  })
}

function run(file: string, args: string[], signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = execFile(file, args, { windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, _out, stderr) => {
      if (signal?.aborted) return reject(new Error('Dibatalkan'))
      if (err) return reject(new Error(String(stderr).trim().split('\n').slice(-2).join(' ') || err.message))
      resolve(String(stderr))
    })
    signal?.addEventListener('abort', () => p.kill('SIGKILL'), { once: true })
  })
}

/** Downloads the package (resuming a partial file), checks its SHA-256 and unpacks it with Windows' own tar. */
export async function downloadUpscaler(): Promise<void> {
  if (download || installed()) return
  const part = `${zipPath()}.part`
  const ctrl = new AbortController()
  download = { ctrl, received: existsSync(part) ? statSync(part).size : 0, phase: 'downloading' }
  lastError = null
  let lastEmit = 0
  const report = (force = false): void => {
    if (force || Date.now() - lastEmit > 250) {
      lastEmit = Date.now()
      emit.upscaler(upscalerStatus())
    }
  }
  report(true)
  try {
    if (download.received < PACKAGE.bytes) {
      const have = download.received
      const res = await fetch(PACKAGE.url, { headers: have ? { Range: `bytes=${have}-` } : {}, signal: ctrl.signal })
      if (!res.ok || !res.body) throw new Error(`Unduhan gagal (HTTP ${res.status})`)
      const resumed = res.status === 206
      if (!resumed) download.received = 0
      const out = createWriteStream(part, { flags: resumed ? 'a' : 'w' })
      try {
        for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
          if (!out.write(chunk)) await once(out, 'drain')
          download.received += chunk.length
          report()
        }
      } finally {
        out.end()
        await once(out, 'close')
      }
    }
    download.phase = 'verifying'
    report(true)
    if ((await sha256(part)) !== PACKAGE.sha256) {
      rmSync(part, { force: true })
      throw new Error('File unduhan rusak atau tidak lengkap. Coba unduh lagi.')
    }
    renameSync(part, zipPath())
    download.phase = 'installing'
    report(true)
    // Windows 10+ ships bsdtar, which reads zip files; the full path avoids another tar earlier on PATH.
    const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    await run(tar, ['-xf', zipPath(), '-C', toolDir()], ctrl.signal)
    rmSync(zipPath(), { force: true })
    if (!installed()) throw new Error('Paket Real-ESRGAN tidak lengkap setelah diekstrak.')
  } catch (e) {
    lastError = ctrl.signal.aborted ? null : ((e as Error).message ?? String(e))
    if (!ctrl.signal.aborted) throw e
  } finally {
    download = null
    emit.upscaler(upscalerStatus())
  }
}

export function cancelUpscalerDownload(): void {
  download?.ctrl.abort()
}

export function removeUpscaler(): void {
  cancelUpscalerDownload()
  rmSync(toolDir(), { recursive: true, force: true })
  lastError = null
  emit.upscaler(upscalerStatus())
}

export function openUpscalerFolder(): void {
  void shell.openPath(toolDir())
}

/**
 * A sharper copy of `image` big enough to cover `target`, or null when the image already is (or the tool
 * fails, so the export goes on with the original). Illustrations use the light anime/video model at the
 * smallest scale that is enough; realistic styles use the general x4 model. Results are cached in the project.
 */
export async function upscaleImage(image: Asset, target: { w: number; h: number }, realistic: boolean, signal: AbortSignal): Promise<{ path: string; w: number; h: number } | null> {
  if (!upscalerReady() || !image.width || !image.height) return null
  const need = Math.max(target.w / image.width, target.h / image.height)
  if (need <= 1.05) return null
  const scale = realistic ? 4 : ([2, 3, 4] as const).find((s) => s >= need) ?? 4
  try {
    return { path: await upscaleBy(image, scale, realistic, signal), w: image.width * scale, h: image.height * scale }
  } catch (e) {
    if (signal.aborted) throw e
    console.warn('[upscale]', (e as Error).message)
    return null
  }
}

const done = (file: string): boolean => existsSync(file) && statSync(file).size > 0

/**
 * `image` made `scale` times bigger by Real-ESRGAN, cached in the project's upscaled folder. Illustrations use the
 * anime/video model, which has 2×, 3× and 4× variants; the realistic model only does 4×, so smaller scales are its
 * 4× result resized down (still far sharper than enlarging the original).
 */
export async function upscaleBy(image: Asset, scale: 2 | 3 | 4, realistic: boolean, signal?: AbortSignal): Promise<string> {
  if (!upscalerReady()) throw new Error('Pasang dulu Real-ESRGAN di Pengaturan › Layanan AI › Pertajam gambar.')
  const dir = join(projectDir(image.projectId), 'upscaled')
  mkdirSync(dir, { recursive: true })
  const model = realistic ? 'realesrgan-x4plus' : 'realesr-animevideov3'
  const native = realistic ? 4 : scale
  const raw = join(dir, `${image.id}-${model}-x${native}.png`)
  if (!done(raw)) {
    try {
      await run(exePath(), ['-i', assetAbsPath(image.projectId, image.localPath), '-o', raw, '-n', model, '-s', String(native), '-m', join(toolDir(), 'models')], signal)
    } catch (e) {
      rmSync(raw, { force: true })
      throw e
    }
    if (!done(raw)) throw new Error('Real-ESRGAN tidak menghasilkan gambar. Coba perbarui driver GPU.')
  }
  if (native === scale || !image.width || !image.height) return raw
  const out = join(dir, `${image.id}-${model}-x${scale}.png`)
  if (!done(out)) {
    if (!ffmpegStatic) throw new Error('FFmpeg tidak ditemukan di aplikasi')
    await run(binPath(ffmpegStatic), ['-y', '-i', raw, '-vf', `scale=${image.width * scale}:${image.height * scale}:flags=lanczos`, out], signal)
  }
  return out
}
