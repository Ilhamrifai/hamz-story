import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { shell } from 'electron'
import type { Asset, UpscalerStatus } from '@shared/types'
import ffmpegStatic from 'ffmpeg-static'
import { emit } from './events'
import { assetAbsPath, binPath, dataDir, projectDir } from './paths'

/**
 * AI upscaling for 2K/4K exports with Real-ESRGAN (realesrgan-ncnn-vulkan, BSD-3-Clause / MIT), downloaded once
 * into the app's data folder. The macOS build includes native Apple Silicon and Intel binaries. Clip pictures from GPT Image are
 * about 1672×941, so above 1080p a plain resize looks soft; Real-ESRGAN redraws the detail instead.
 */

const WINDOWS_PACKAGE = {
  url: 'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip',
  bytes: 45_474_481,
  sha256: 'abc02804e17982a3be33675e4d471e91ea374e65b70167abc09e31acb412802d'
}
const MACOS_PACKAGE = {
  url: 'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-macos.zip',
  bytes: 51_817_124,
  sha256: 'e0ad05580abfeb25f8d8fb55aaf7bedf552c375b5b4d9bd3c8d59764d2cc333a'
}
const PACKAGE = process.platform === 'darwin' && ['arm64', 'x64'].includes(process.arch) ? MACOS_PACKAGE
  : process.platform === 'win32' && process.arch === 'x64' ? WINDOWS_PACKAGE : null
const PLATFORM_LABEL = process.platform === 'darwin' ? `macOS · ${process.arch === 'arm64' ? 'Apple Silicon' : 'Intel'}` : 'Windows · Intel, AMD, atau NVIDIA'
const MODEL_FILES = ['realesr-animevideov3-x2', 'realesr-animevideov3-x3', 'realesr-animevideov3-x4', 'realesrgan-x4plus']
  .flatMap((model) => [`${model}.bin`, `${model}.param`])

function toolDir(): string {
  const dir = join(dataDir(), 'tools', 'realesrgan')
  mkdirSync(dir, { recursive: true })
  return dir
}

const exeName = process.platform === 'darwin' ? 'realesrgan-ncnn-vulkan' : 'realesrgan-ncnn-vulkan.exe'
const exePath = (): string => join(toolDir(), exeName)
const zipPath = (): string => join(toolDir(), process.platform === 'darwin' ? 'package-macos.zip' : 'package.zip')
const complete = (dir: string): boolean =>
  existsSync(join(dir, exeName)) && statSync(join(dir, exeName)).size > 0
    && MODEL_FILES.every((file) => existsSync(join(dir, 'models', file)) && statSync(join(dir, 'models', file)).size > 0)
const installed = (): boolean =>
  !!PACKAGE && complete(toolDir())

let download: { ctrl: AbortController; received: number; phase: 'downloading' | 'verifying' | 'installing' } | null = null
let lastError: string | null = null

export function upscalerStatus(): UpscalerStatus {
  const info = { total: PACKAGE?.bytes ?? 0, platformLabel: PACKAGE ? PLATFORM_LABEL : 'Sistem belum didukung' }
  if (!PACKAGE) return { ...info, state: 'unsupported', received: 0, error: 'Real-ESRGAN tersedia untuk macOS Intel/Apple Silicon dan Windows x64.' }
  if (download) return { ...info, state: download.phase, received: download.received, error: null }
  const ready = installed()
  const part = `${zipPath()}.part`
  return { ...info, state: ready ? 'ready' : 'missing', received: ready ? PACKAGE.bytes : existsSync(part) ? statSync(part).size : 0, error: ready ? null : lastError }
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
    if (signal?.aborted) return reject(new Error('Dibatalkan'))
    const p = execFile(file, args, { windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, _out, stderr) => {
      signal?.removeEventListener('abort', onAbort)
      if (signal?.aborted) return reject(new Error('Dibatalkan'))
      if (err) return reject(new Error(String(stderr).trim().split('\n').slice(-2).join(' ') || err.message))
      resolve(String(stderr))
    })
    const onAbort = (): void => { p.kill('SIGKILL') }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/** The pinned platform package is verified before extraction; partial installs never count as ready. */
export async function downloadUpscaler(): Promise<void> {
  if (!PACKAGE) throw new Error(upscalerStatus().error!)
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
  let staging: string | null = null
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
    if (ctrl.signal.aborted) throw new Error('Dibatalkan')
    renameSync(part, zipPath())
    download.phase = 'installing'
    report(true)
    // Windows 10+ ships bsdtar, which reads zip files; the full path avoids another tar earlier on PATH.
    const tar = process.platform === 'darwin' ? '/usr/bin/tar' : join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    staging = mkdtempSync(join(toolDir(), 'install-'))
    await run(tar, ['-xf', zipPath(), '-C', staging], ctrl.signal)
    if (!complete(staging)) throw new Error('Paket Real-ESRGAN tidak lengkap setelah diekstrak. Coba unduh lagi.')
    if (process.platform === 'darwin') chmodSync(join(staging, exeName), 0o755)
    rmSync(join(toolDir(), 'models'), { recursive: true, force: true })
    renameSync(join(staging, 'models'), join(toolDir(), 'models'))
    rmSync(exePath(), { force: true })
    renameSync(join(staging, exeName), exePath())
    rmSync(zipPath(), { force: true })
    if (!installed()) throw new Error('Paket Real-ESRGAN tidak lengkap setelah diekstrak.')
  } catch (e) {
    lastError = ctrl.signal.aborted ? null : ((e as Error).message ?? String(e))
    if (!ctrl.signal.aborted) throw e
  } finally {
    if (staging) rmSync(staging, { recursive: true, force: true })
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
let upscaleQueue: Promise<unknown> = Promise.resolve()

export function upscaleBy(image: Asset, scale: 2 | 3 | 4, realistic: boolean, signal?: AbortSignal): Promise<string> {
  // Export and manual downloads share one GPU queue, including repeated requests for the same cached image.
  const next = upscaleQueue.then(() => renderUpscale(image, scale, realistic, signal))
  upscaleQueue = next.catch(() => {})
  return next
}

async function renderUpscale(image: Asset, scale: 2 | 3 | 4, realistic: boolean, signal?: AbortSignal): Promise<string> {
  if (signal?.aborted) throw new Error('Dibatalkan')
  if (!upscalerReady()) throw new Error('Pasang dulu Real-ESRGAN di Pengaturan › Layanan AI › Pertajam gambar.')
  const dir = join(projectDir(image.projectId), 'upscaled')
  mkdirSync(dir, { recursive: true })
  const model = realistic ? 'realesrgan-x4plus' : 'realesr-animevideov3'
  const native = realistic ? 4 : scale
  const raw = join(dir, `${image.id}-${model}-x${native}.png`)
  if (!done(raw)) {
    const pending = join(dir, `${image.id}-${model}-x${native}.part.png`)
    try {
      // Small tiles and one inference worker keep shared GPU memory bounded on an 8 GB Mac.
      const limits = process.platform === 'darwin' ? ['-t', '128', '-j', '1:1:1'] : []
      await run(exePath(), ['-i', assetAbsPath(image.projectId, image.localPath), '-o', pending, '-n', model, '-s', String(native), '-m', join(toolDir(), 'models'), ...limits], signal)
      if (!done(pending)) throw new Error('Real-ESRGAN tidak menghasilkan gambar. Coba lagi atau pasang ulang di Pengaturan.')
      renameSync(pending, raw)
    } finally {
      rmSync(pending, { force: true })
    }
  }
  if (native === scale || !image.width || !image.height) return raw
  const out = join(dir, `${image.id}-${model}-x${scale}.png`)
  if (!done(out)) {
    if (!ffmpegStatic) throw new Error('FFmpeg tidak ditemukan di aplikasi')
    const pending = join(dir, `${image.id}-${model}-x${scale}.resize.part.png`)
    try {
      await run(binPath(ffmpegStatic), ['-y', '-i', raw, '-vf', `scale=${image.width * scale}:${image.height * scale}:flags=lanczos`, pending], signal)
      if (!done(pending)) throw new Error('Gambar hasil pertajam belum selesai. Coba lagi.')
      renameSync(pending, out)
    } finally {
      rmSync(pending, { force: true })
    }
  }
  return out
}
