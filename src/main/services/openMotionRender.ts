import { BrowserWindow, session } from 'electron'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import ffmpegStatic from 'ffmpeg-static'
import { readOpenMotionSource, type OpenMotionSource } from '@shared/openMotion'
import { binPath } from '../paths'
import { isolateRenderer } from '../isolatedRenderer'
import { chooseVideoEncoder, cpuVideoEncoder, type VideoEncoder } from '../videoEncoder'

/** Software WebGL can need many seconds for one frame; a real hang still has to end. */
const FRAME_TIMEOUT_MS = 90_000
const TOTAL_TIMEOUT_MS = 90 * 60_000

export interface OpenMotionRender {
  source: OpenMotionSource
  duration: number
  width: number
  height: number
  output: string
  /** 60 doubles the frames (and the render time) for smoother motion; the plan is a function of time either way. */
  fps: 30 | 60
  signal: AbortSignal
  progress: (fraction: number, message: string) => void
}

function rendererBase(): { base: string; open: (win: BrowserWindow) => Promise<void> } {
  const dev = process.env.ELECTRON_RENDERER_URL
  if (dev) return { base: dev.endsWith('/') ? dev : `${dev}/`, open: (win) => win.loadURL(`${dev}/openmotion.html`) }
  const folder = join(__dirname, '../renderer')
  return { base: `${pathToFileURL(folder).href}/`, open: (win) => win.loadFile(join(folder, 'openmotion.html')) }
}

/** The engine runs in a throwaway offline window: it needs WebGL, but nothing else from the app or the network. */
export async function renderOpenMotion(options: OpenMotionRender): Promise<{ durationMs: number; encoder: string; poster: string }> {
  const { source, duration, width, height, output, signal, progress } = options
  readOpenMotionSource(source)
  if (![width, height, duration].every(Number.isFinite) || duration < 0.3 || duration > 60 || width < 16 || height < 16 || width > 1920 || height > 1920) throw new Error('Ukuran atau durasi OpenMotion tidak valid.')
  const fps = options.fps === 60 ? 60 : 30
  signal.throwIfAborted()
  if (!ffmpegStatic) throw new Error('FFmpeg tidak ditemukan di aplikasi.')
  const ffmpeg = binPath(ffmpegStatic)
  const frames = Math.ceil(duration * fps)
  const durationMs = (frames / fps) * 1000
  const { base, open } = rendererBase()
  const privateSession = session.fromPartition(`openmotion-${randomUUID()}`, { cache: false })
  privateSession.setPermissionRequestHandler((_wc, _permission, reply) => reply(false))
  privateSession.setPermissionCheckHandler(() => false)
  privateSession.on('will-download', (event) => event.preventDefault())
  privateSession.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, reply) => {
    reply({ cancel: !(details.url.startsWith(base) || details.url.startsWith('data:') || details.url.startsWith('blob:')) })
  })
  const win = new BrowserWindow({ show: false, width, height, useContentSize: true, frame: false, webPreferences: {
    session: privateSession, sandbox: true, contextIsolation: true, nodeIntegration: false,
    webSecurity: true, webviewTag: false, backgroundThrottling: false, devTools: false
  } })
  // Windows clamps initial bounds to the monitor; a second explicit resize preserves portrait pixels below it.
  win.setContentSize(width, height)
  const contents = win.webContents
  isolateRenderer(contents)
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (event) => event.preventDefault())
  contents.on('will-redirect', (event) => event.preventDefault())
  contents.on('will-attach-webview', (event) => event.preventDefault())
  const destroy = (): void => { if (!win.isDestroyed()) win.destroy() }
  signal.addEventListener('abort', destroy, { once: true })
  const bounded = async <T>(task: Promise<T>, timeout = FRAME_TIMEOUT_MS): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let abort: (() => void) | undefined
    try {
      signal.throwIfAborted()
      return await Promise.race([task, new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => { destroy(); reject(new Error('Render OpenMotion terlalu lama untuk satu frame. Coba tutup aplikasi berat lain, lalu ulangi.')) }, timeout)
        abort = () => reject(new Error('Pembuatan motion dibatalkan.'))
        signal.addEventListener('abort', abort, { once: true })
      })])
    } finally {
      clearTimeout(timer)
      if (abort) signal.removeEventListener('abort', abort)
    }
  }
  const deadline = Date.now() + TOTAL_TIMEOUT_MS
  let poster = ''
  const encode = async (encoder: VideoEncoder): Promise<void> => {
    signal.throwIfAborted()
    const child = spawn(ffmpeg, [
      '-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0',
      '-an', ...encoder.args, '-frames:v', String(frames), '-movflags', '+faststart', output
    ], { cwd: dirname(output), windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] })
    let closed = false
    let details = ''
    const completion = new Promise<boolean>((resolve) => {
      child.once('error', () => { closed = true; resolve(false) })
      child.once('close', (status) => { closed = true; resolve(status === 0) })
    })
    child.stderr.on('data', (bytes: Buffer) => { details = (details + bytes.toString()).slice(-2000) })
    child.stdin.on('error', () => {})
    const stop = (): void => { child.kill('SIGKILL') }
    signal.addEventListener('abort', stop, { once: true })
    try {
      const started = Date.now()
      for (let frame = 0; frame < frames; frame++) {
        signal.throwIfAborted()
        if (Date.now() > deadline) throw new Error('Render OpenMotion melewati batas waktu. Coba klip yang lebih pendek.')
        if (closed) throw new Error('Encoder berhenti sebelum render selesai.')
        await bounded(contents.executeJavaScript(`window.__openMotion.frame(${frame / fps})`))
        const image = await bounded(contents.capturePage({ x: 0, y: 0, width, height }, { stayHidden: true, stayAwake: true }))
        if (image.isEmpty()) throw new Error('Frame OpenMotion kosong.')
        const size = image.getSize()
        if (size.width !== width || size.height !== height) throw new Error('Frame OpenMotion tidak sesuai ukuran output.')
        const bytes = image.toJPEG(95)
        if (frame === 0) {
          const scale = 640 / Math.max(width, height)
          poster = image.resize({ width: Math.round(width * scale), height: Math.round(height * scale) }).toDataURL()
          if (poster.length >= 600_000) poster = image.resize({ width: Math.round((width * scale) / 2), height: Math.round((height * scale) / 2) }).toDataURL()
        }
        await bounded(new Promise<void>((resolve, reject) => child.stdin.write(bytes, (error) => (error ? reject(error) : resolve()))), 20_000)
        if (frame % 6 === 0) {
          const speed = (frame + 1) / Math.max(0.001, (Date.now() - started) / 1000)
          progress(frame / frames, `Merender ${frame + 1}/${frames} frame · ${speed.toFixed(1)} frame/detik · ${encoder.label}`)
        }
      }
      child.stdin.end()
      if (!(await bounded(completion, 60_000))) throw new Error(`FFmpeg gagal menyimpan video${/disk full|no space/i.test(details) ? ': ruang penyimpanan tidak cukup' : ''}.`)
    } finally {
      signal.removeEventListener('abort', stop)
      if (!closed) { stop(); await completion }
    }
  }
  try {
    progress(0, 'Menyiapkan adegan OpenMotion')
    await bounded(open(win))
    await bounded(contents.executeJavaScript(`window.__openMotion.load(${JSON.stringify(source)}, ${width}, ${height}, ${duration})`))
    for (const time of [0, duration - 0.0001, duration / 2, 0]) await bounded(contents.executeJavaScript(`window.__openMotion.frame(${time})`))
    let encoder = await chooseVideoEncoder(ffmpeg, dirname(output), signal, { w: width, h: height }, fps)
    try { await encode(encoder) }
    catch (error) {
      if (signal.aborted || win.isDestroyed() || encoder.codec === 'libx264') throw error
      // A real driver can reject image-pipe encoding after the capability probe.
      encoder = cpuVideoEncoder(Math.min(width, height))
      progress(0, 'Encoder GPU gagal; merender dengan CPU')
      await encode(encoder)
    }
    signal.throwIfAborted()
    progress(1, 'Render selesai')
    return { durationMs, encoder: encoder.label, poster }
  } catch (error) {
    rmSync(output, { force: true })
    if (signal.aborted) throw new Error('Pembuatan motion dibatalkan.')
    const message = error instanceof Error ? error.message : ''
    if (/Render OpenMotion|Frame OpenMotion|Encoder|FFmpeg/.test(message)) throw new Error(message.slice(0, 300))
    console.warn('[openmotion]', message.slice(0, 600))
    throw new Error(`Adegan OpenMotion gagal dirender: ${message.slice(0, 240) || 'periksa kode adegan dan dukungan WebGL.'}`)
  } finally {
    signal.removeEventListener('abort', destroy)
    destroy()
    privateSession.webRequest.onBeforeRequest(null)
    await privateSession.clearStorageData().catch(() => {})
  }
}
