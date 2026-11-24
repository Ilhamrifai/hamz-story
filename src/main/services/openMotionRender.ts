import { BrowserWindow, screen, session, type NativeImage } from 'electron'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import ffmpegStatic from 'ffmpeg-static'
import { openMotionExtraHides, openMotionFiguresProblem, openMotionFramingProblem, openMotionNumbersProblem, openMotionReadProblem, readOpenMotionSource, type OpenMotionExtra, type OpenMotionExtraHide, type OpenMotionModelData, type OpenMotionSample, type OpenMotionSource, type OpenMotionTextPiece } from '@shared/openMotion'
import { binPath } from '../paths'
import { isolateRenderer } from '../isolatedRenderer'
import { chooseVideoEncoder, cpuVideoEncoder, type VideoEncoder } from '../videoEncoder'

/** Software WebGL can need many seconds for one frame; a real hang still has to end. */
const FRAME_TIMEOUT_MS = 90_000
const TOTAL_TIMEOUT_MS = 90 * 60_000
/** How finely a scene is sampled to time its label texts: fine enough for a one second text, coarse enough to stay quick. */
const READ_STEP_SEC = 0.25

export interface OpenMotionRender {
  source: OpenMotionSource
  /** The project's imported 3D models, loaded before the scene is built. */
  models?: OpenMotionModelData[]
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

/** A hidden window that can reach nothing but the renderer's own files: no network, downloads, permissions or app IPC. */
function createStage(width: number, height: number): { win: BrowserWindow; contents: Electron.WebContents; open: (win: BrowserWindow) => Promise<void>; privateSession: Electron.Session; capture: () => Promise<NativeImage> } {
  const { base, open: load } = rendererBase()
  // On a display scaled to 125% or 150% a window of 1080 by 1920 points is 1350 by 2400 pixels, and every captured
  // frame came back the wrong size ("Frame OpenMotion tidak sesuai ukuran output"). The window is made smaller by the
  // display's factor and the page zoomed out by the same factor, so one CSS pixel of the scene is one captured pixel.
  const factor = screen.getPrimaryDisplay().scaleFactor || 1
  const points = { width: Math.ceil(width / factor), height: Math.ceil(height / factor) }
  const privateSession = session.fromPartition(`openmotion-${randomUUID()}`, { cache: false })
  privateSession.setPermissionRequestHandler((_wc, _permission, reply) => reply(false))
  privateSession.setPermissionCheckHandler(() => false)
  privateSession.on('will-download', (event) => event.preventDefault())
  privateSession.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, reply) => {
    reply({ cancel: !(details.url.startsWith(base) || details.url.startsWith('data:') || details.url.startsWith('blob:')) })
  })
  const win = new BrowserWindow({ show: false, ...points, useContentSize: true, frame: false, webPreferences: {
    session: privateSession, sandbox: true, contextIsolation: true, nodeIntegration: false,
    webSecurity: true, webviewTag: false, backgroundThrottling: false, devTools: false
  } })
  // Windows clamps initial bounds to the monitor; a second explicit resize preserves portrait pixels below it.
  win.setContentSize(points.width, points.height)
  const contents = win.webContents
  const open = async (target: BrowserWindow): Promise<void> => { await load(target); contents.setZoomFactor(1 / factor) }
  const capture = async (): Promise<NativeImage> => {
    const image = await contents.capturePage({ x: 0, y: 0, ...points }, { stayHidden: true, stayAwake: true })
    const size = image.getSize()
    if (size.width === width && size.height === height) return image
    // A factor such as 1.75 does not divide the output evenly; a pixel or two of rounding is resampled away, and
    // anything larger means the window was clamped and part of the picture is missing.
    if (image.isEmpty() || Math.abs(size.width - width) > 3 || Math.abs(size.height - height) > 3) throw new Error('Frame OpenMotion tidak sesuai ukuran output.')
    return image.resize({ width, height, quality: 'best' })
  }
  isolateRenderer(contents)
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (event) => event.preventDefault())
  contents.on('will-redirect', (event) => event.preventDefault())
  contents.on('will-attach-webview', (event) => event.preventDefault())
  return { win, contents, open, privateSession, capture }
}

export interface OpenMotionProbe {
  /** What is wrong, in English for the planner; empty when the scene runs, shows a picture and moves. */
  problem: string
  /** The same, in Indonesian for the user. */
  message: string
  /** Two frames of a scene that passed (JPEG, base64, at 30% and 65% of its length), for a model to look at. */
  frames?: string[]
  /** The background people the scene built, as the kit dressed them; kept for the video's other clips. */
  extras?: OpenMotionExtra[]
  /** How long one frame took to draw while the scene was sampled, in milliseconds; absent when that pass did not run. */
  frameMs?: number
  /** The problem is worth a repair round but does not make the scene a failure. */
  soft?: boolean
  /** Beats in which the guard had to hide a background person: they are kept out of those beats whole. */
  hides?: OpenMotionExtraHide[]
}

/** What a scene is told about the video's background people before it is built. */
export interface OpenMotionStage { cast?: { id: string; look: string }[]; motion?: number; limit?: number; off?: boolean; hides?: OpenMotionExtraHide[] }

/**
 * Runs a freshly written scene before anyone sees it: does it load, draw at several times without throwing, show more
 * than one flat colour, and change between two moments? A planner's source used to be saved unchecked, so a typo or
 * an empty stage only surfaced in the preview, and the user had to ask for the scene again by hand.
 */
export async function probeOpenMotion(source: OpenMotionSource, duration: number, width: number, height: number, signal: AbortSignal, models: OpenMotionModelData[] = [], cuts: number[] = [], narration = '', stage: OpenMotionStage = {}): Promise<OpenMotionProbe> {
  // A quarter-size stage is enough to see whether anything is drawn, and a software GPU answers quickly.
  const w = Math.round(width / 4), h = Math.round(height / 4)
  const { win, contents, open, privateSession, capture } = createStage(w, h)
  const destroy = (): void => { if (!win.isDestroyed()) win.destroy() }
  signal.addEventListener('abort', destroy, { once: true })
  const within = <T>(task: Promise<T>, ms = 30_000): Promise<T> => Promise.race([task, new Promise<never>((_r, reject) => setTimeout(() => reject(new Error('timed out: a frame took longer than 30 seconds')), ms))])
  let extras: OpenMotionExtra[] = []
  try {
    await within(open(win))
    // The scene is written for the full size; the stage is scaled down around it so its own pixel maths still holds.
    await within(contents.executeJavaScript(`document.body.style.zoom=${w / width};window.__openMotion.load(${JSON.stringify(source)}, ${width}, ${height}, ${duration}, ${JSON.stringify(models)}, ${JSON.stringify(stage)})`), 60_000)
    extras = await within(contents.executeJavaScript('window.__openMotion.extras()') as Promise<OpenMotionExtra[]>)
    let hides: OpenMotionExtraHide[] = []
    const done = (result: OpenMotionProbe): OpenMotionProbe => ({ ...result, extras, hides })
    const pictures: Buffer[] = []
    const frames: string[] = []
    // A head's radius is reported as a share of the frame's width; this turns it into a share of the height. It was
    // a fixed 1.8, right only for a landscape frame, and made a portrait head look three times taller than it is.
    const tall = width / height
    const cut: string[] = []
    const backs: string[] = []
    let peopled = 0
    for (const [index, share] of [0, 0.3, 0.65, 0.98, 0.3].entries()) {
      await within(contents.executeJavaScript(`window.__openMotion.frame(${duration * share})`))
      // A head that is in the picture but crosses its edge: someone standing half out of frame.
      const heads = index < 4 ? await within(contents.executeJavaScript('window.__openMotion.heads()') as Promise<{ x: number; y: number; r: number; f: number }[]>) : []
      // A head that fills much of the width belongs to a close shot, where the frame is meant to crop it.
      if (heads.some((p) => p.r < 0.45 && Math.abs(p.x) - p.r < 0.98 && p.y - p.r * tall < 0.98 && p.y + p.r * tall > -1 && (Math.abs(p.x) + p.r > 1.03 || p.y + p.r * tall > 1.03)))
        cut.push((duration * share).toFixed(1))
      // Nobody in the picture shows a face: everyone is seen in profile or from behind.
      const shown = heads.filter((p) => Math.abs(p.x) < 1 && Math.abs(p.y) < 1)
      if (shown.length) peopled++
      if (shown.length && shown.every((p) => p.f < 0.2)) backs.push((duration * share).toFixed(1))
      const image = await within(capture())
      if (index === 1 || index === 2) frames.push(image.toJPEG(80).toString('base64'))
      pictures.push(image.resize({ width: 48, height: Math.max(8, Math.round((48 * h) / w)) }).toBitmap())
    }
    const spread = (bytes: Buffer): number => {
      let low = 255, high = 0
      for (let i = 0; i < bytes.length; i += 4) { const v = (bytes[i] + bytes[i + 1] + bytes[i + 2]) / 3; if (v < low) low = v; if (v > high) high = v }
      return high - low
    }
    const differ = (a: Buffer, b: Buffer): number => { let sum = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) sum += Math.abs(a[i] - b[i]); return sum / Math.max(1, Math.min(a.length, b.length)) }
    if (pictures.slice(0, 4).filter((p) => spread(p) < 12).length >= 3)
      return done({ problem: 'the picture is one flat colour at most sampled times: nothing visible is drawn (check that the renderer canvas is appended to root, the camera looks at the scene, lights exist and objects are in view)', message: 'Gambarnya kosong (satu warna rata).' })
    if (Math.max(differ(pictures[0], pictures[1]), differ(pictures[1], pictures[2]), differ(pictures[2], pictures[3])) < 0.6)
      return done({ problem: 'nothing changes between t=0, 30%, 65% and 98% of the duration: render(t) does not animate from t', message: 'Tidak ada yang bergerak sepanjang adegan.' })
    // Near-black with no colour in it: an outline shell or an unlit mesh that has swallowed part of the picture. A
    // night sky is dark blue, so it does not count. One real scene showed a cart and a bowl as black slabs over half
    // the frame and passed every other test.
    const inked = (bytes: Buffer): number => {
      let dark = 0
      for (let i = 0; i < bytes.length; i += 4) if (Math.max(bytes[i], bytes[i + 1], bytes[i + 2]) < 44) dark++
      return dark / (bytes.length / 4)
    }
    // Washed out: every part of the picture is nearly the same brightness, as when a white bowl is drawn on a cream
    // page. The spread test above lets it through, since one dark line is enough to pass it.
    const contrast = (bytes: Buffer): number => {
      let sum = 0, squares = 0
      const count = bytes.length / 4
      for (let i = 0; i < bytes.length; i += 4) { const v = (bytes[i] + bytes[i + 1] + bytes[i + 2]) / 3; sum += v; squares += v * v }
      return Math.sqrt(Math.max(0, squares / count - (sum / count) ** 2))
    }
    const pale = [0, 0.3, 0.65, 0.98].filter((_, i) => contrast(pictures[i]) < 9)
    if (pale.length)
      return done({ problem: `the picture at ${pale.map((share) => (duration * share).toFixed(1)).join(', ')} s is washed out: the things in it are almost the same brightness as what is behind them. Give the main things a colour that stands out from the backdrop (a dark or saturated thing on a light page, or a darker page behind a pale thing)`, message: 'Gambar pucat: benda hampir sewarna dengan latarnya.' })
    const slabs = pictures.slice(0, 4).map(inked)
    if (slabs.filter((share) => share > 0.3).length >= 2)
      return done({ problem: `a flat black area covers ${Math.round(Math.max(...slabs) * 100)}% of the picture at several times: a mesh is drawn black (an outline on an open or very large shape, a material without light, or a huge dark object in front of the lens). Remove kit.outline from open, flat or large shapes and give every material a colour that the lights can show`, message: 'Sebagian besar gambar tertutup bidang hitam.' })
    // The lens has to keep moving: it is sampled every second (quickly, without capturing a picture), and a
    // second in which it neither travels, turns nor zooms is a static shot. Scenes without a 3D camera are not judged.
    const still: string[] = []
    const sliced: string[] = []
    let before: number[] | null = null, faced = 0
    for (let time = 0; time < duration - 0.05 && still.length < 6; time += 1) {
      await within(contents.executeJavaScript(`window.__openMotion.frame(${time})`))
      const lens = await within(contents.executeJavaScript('window.__openMotion.lens()') as Promise<number[] | null>)
      if (!lens) break
      // The same pass looks for a face cut in half in any shot, close ones included: a head that is in the picture
      // but off its middle and crossing an edge. A close shot of a bowl once showed half its holder's head all the
      // way through, and the four sampled moments above let large heads pass.
      const seen = (await within(contents.executeJavaScript('window.__openMotion.heads()') as Promise<{ x: number; y: number; r: number; f: number }[]>)).filter((p) => Math.abs(p.x) < 1 && Math.abs(p.y) < 1)
      if (seen.length) faced++
      if (seen.some((p) => (Math.abs(p.x) > 0.3 && Math.abs(p.x) + p.r > 1.12) || (Math.abs(p.y) > 0.3 && Math.abs(p.y) + p.r * tall > 1.12))) sliced.push(time.toFixed(1))
      if (before) {
        const moved = Math.hypot(lens[0] - before[0], lens[1] - before[1], lens[2] - before[2])
        const turned = Math.hypot(lens[3] - before[3], lens[4] - before[4], lens[5] - before[5])
        if (moved < 0.004 && turned < 0.0015 && Math.abs(lens[6] - before[6]) < 0.01) still.push(time.toFixed(1))
      }
      before = lens
    }
    if (still.length >= 2)
      return done({ problem: `the camera does not move at t = ${still.join(', ')} s (same position, direction and lens as a second earlier). Every beat needs a camera move for its whole length: call kit.shot(camera, t, start, end, type, target) for the beat that t falls in, with consecutive beats covering the whole duration`, message: 'Kamera diam di beberapa bagian.' })
    if (sliced.length >= 2 && sliced.length * 4 >= faced)
      return done({ problem: `a person's face is cut in half by the edge of the frame at t = ${sliced.join(', ')} s. For a hand or a thing held, pass that hand or thing itself (an Object3D on the person) to kit.shot with action_close_up_follow and leave distance out: it then frames the thing together with the holder's whole head. Otherwise move the lens back or aim it at the head so the face is wholly in the picture, or keep the person wholly out of it`, message: 'Wajah tokoh terpotong tepi frame.' })
    // With a camera that pans and dives, a head crosses the edge now and then; only one cut at most sampled moments is bad framing.
    if (cut.length >= 3)
      return done({ problem: `a person's head is cut by the edge of the frame at t = ${cut.join(', ')} s: move the camera back or aim it so every person in the shot has their whole head inside the picture with a little room around it, or move them fully out of frame`, message: 'Kepala tokoh terpotong tepi frame.' })
    // A close shot of a hand shows no head, so backs are counted against the moments that do show people.
    if (backs.length >= 2 && backs.length * 2 > peopled)
      return done({ problem: `every person in the picture is seen in profile or from behind at t = ${backs.join(', ')} s. A kit person faces +z until its group.rotation.y is set, and kit.shot with a point as its target looks from the +z side: turn the people toward the lens side or toward each other (do not rotate anyone by Math.PI away from the lens), and pass a person's head or hand to kit.shot so the lens stands in front of them`, message: 'Tokoh terlihat dari belakang.' })
    if (differ(pictures[1], pictures[4]) > 2.5)
      return done({ problem: 'render(t) at the same t gave a different picture the second time: state accumulates between calls instead of being computed from t (reset every transform, material and visibility from t)', message: 'Gambar di waktu yang sama berubah saat diulang.' })
    // Every label text has to stay long enough to be read. Measured last and without capturing pictures; a GPU too
    // slow to draw the whole scene in time skips the check, since a scene that runs must not be thrown away for it.
    let survey: { texts: OpenMotionTextPiece[]; samples: OpenMotionSample[] } = { texts: [], samples: [] }
    const surveyStart = Date.now()
    try { survey = await within(contents.executeJavaScript(`window.__openMotion.read(${READ_STEP_SEC})`) as Promise<typeof survey>, 90_000) } catch { /* Not measured. */ }
    const surveyMs = Date.now() - surveyStart
    // The same pass shows how each shot frames what it films: the thing in focus in the picture and large enough,
    // an insert that kept the holder's head out, no jump cut and no leap of the lens inside a beat.
    hides = openMotionExtraHides(survey.samples, cuts, duration)
    const framing = openMotionFramingProblem(survey.samples, cuts, READ_STEP_SEC)
    if (framing.problem) return done(framing)
    // Only checked against a narration: a scene run without one (a test, a hand edit) has nothing to compare with.
    const invented = narration ? openMotionNumbersProblem(survey.texts, narration) : ''
    if (invented) return done({ problem: invented, message: 'Label memuat angka yang tidak ada di narasi.' })
    const unread = openMotionReadProblem(survey.texts, READ_STEP_SEC)
    if (unread) return done({ problem: unread, message: 'Teks label tampil terlalu singkat untuk dibaca.' })
    // Background people are judged last: a scene whose story is wrong is sent back for that first.
    const figures = openMotionFiguresProblem(survey.samples, READ_STEP_SEC, extras.length, stage.limit ?? 5, stage.off ? [] : extras.map((e) => e.id))
    // A soft finding still hands over the frames: the scene is fit to be looked at and kept.
    if (figures.problem) return done({ ...figures, ...(figures.soft ? { frames } : {}) })
    return done({ problem: '', message: '', frames, ...(survey.samples.length ? { frameMs: Math.round((surveyMs / survey.samples.length) * 10) / 10 } : {}) })
  } catch (error) {
    if (signal.aborted) throw new Error('Penyusunan adegan dibatalkan.')
    const text = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 400)
    return { problem: `the code threw when it was run: ${text}`, message: `Kode adegan error: ${text.slice(0, 160)}`, extras }
  } finally {
    signal.removeEventListener('abort', destroy)
    destroy()
    privateSession.webRequest.onBeforeRequest(null)
    await privateSession.clearStorageData().catch(() => {})
  }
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
  const { win, contents, open, privateSession, capture } = createStage(width, height)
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
        const image = await bounded(capture())
        if (image.isEmpty()) throw new Error('Frame OpenMotion kosong.')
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
    await bounded(contents.executeJavaScript(`window.__openMotion.load(${JSON.stringify(source)}, ${width}, ${height}, ${duration}, ${JSON.stringify(options.models ?? [])})`))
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
