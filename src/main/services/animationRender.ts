import { BrowserWindow, nativeImage, session } from 'electron'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { dirname } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import { binPath } from '../paths'
import { isolateRenderer } from '../isolatedRenderer'
import { MOTION_RENDER_MAX_CHARS } from '@shared/motionScene'
import { chooseVideoEncoder, cpuVideoEncoder, segmentVideoEncoder, type VideoEncoder } from '../videoEncoder'

export interface AnimationRender {
  code: string
  width: number
  height: number
  durationMs: number
  output: string
  signal: AbortSignal
  progress: (fraction: number, message: string) => void
  /** Font files for this render only; passed as bytes because the sandbox blocks every URL. */
  fonts?: { family: string; weight: string; data: string }[]
  /** 60 doubles the frames (and the render time); the code draws from the time alone, so the motion itself stays the same. */
  fps?: 30 | 60
}

/** Generated code that throws while drawing; the message is Chromium's (no code), so it can be shown and sent back to the model. */
export class AnimationCodeError extends Error {
  constructor(readonly at: number, readonly detail: string) {
    super(`Kode animasi error di detik ${at.toFixed(1).replace('.', ',')}: ${detail}`)
  }
}

/** Seconds the code is test-drawn at before encoding, so a crash late in a long section costs seconds, not a whole render. */
export function checkTimes(duration: number, fps: number): number[] {
  const last = Math.max(0, Math.round((duration - 1 / fps) * 1000) / 1000)
  const times = Array.from({ length: Math.floor(last / 0.5) + 1 }, (_, i) => i * 0.5)
  return times.at(-1) === last ? times : [...times, last]
}

/**
 * Canvas throws on a negative radius, a gradient stop outside 0..1 and non-finite gradient coordinates, which generated
 * code hits easily (an eased radius dipping below zero for one frame). Clamping them draws what the code meant instead of
 * failing a paid render, so the shims run before the generated body is compiled.
 */
const CANVAS_SHIMS = `const fin=(v)=>Number.isFinite(v)?v:0,pos=(v)=>Number.isFinite(v)&&v>0?v:0;
const wrap=(proto,name,fix)=>{const f=proto&&proto[name];if(typeof f==='function')Object.defineProperty(proto,name,{value:function(...a){return f.apply(this,fix(a))},writable:true,configurable:true})};
for(const proto of [CanvasRenderingContext2D.prototype,typeof Path2D==='function'?Path2D.prototype:null]){
wrap(proto,'arc',(a)=>{a[2]=pos(a[2]);return a});wrap(proto,'ellipse',(a)=>{a[2]=pos(a[2]);a[3]=pos(a[3]);return a});wrap(proto,'arcTo',(a)=>{a[4]=pos(a[4]);return a});
wrap(proto,'roundRect',(a)=>{const r=a[4];if(typeof r==='number')a[4]=pos(r);else if(Array.isArray(r))a[4]=r.slice(0,4).map((v)=>typeof v==='number'?pos(v):v);return a})}
const C=CanvasRenderingContext2D.prototype;wrap(C,'createRadialGradient',(a)=>a.map((v,i)=>i===2||i===5?pos(v):fin(v)));wrap(C,'createLinearGradient',(a)=>a.map(fin));wrap(C,'createConicGradient',(a)=>a.map(fin));
const stop=CanvasGradient.prototype.addColorStop;Object.defineProperty(CanvasGradient.prototype,'addColorStop',{value:function(o,c){try{stop.call(this,Math.min(1,Math.max(0,fin(o))),c)}catch(e){}},writable:true,configurable:true});`

/**
 * JavaScript runs only in an offline sandbox; the driver controls time and encodes the actual canvas pixels.
 *
 * The test draw (__animationCheck) uses a canvas 16 times smaller per side while the code still gets the real width
 * and height. It only looks for exceptions, which do not depend on the pixels. Drawn at full size, a long section
 * queued dozens of frames on the GPU without waiting for them; the first real frame then had to wait for the whole
 * queue and hit its 8 second limit ("terlalu lama menggambar satu frame") on rich scenes of 25 seconds and more.
 */
export function animationHtml(code: string, width: number, height: number, duration: number): string {
  const quoted = JSON.stringify(code).replace(/</g, '\\u003c')
  const checkWidth = Math.max(16, Math.round(width / 16)), checkHeight = Math.max(16, Math.round(height / 16))
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; connect-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'"><style>html,body{margin:0;overflow:hidden;background:#101827}canvas{display:block}</style><canvas width="${width}" height="${height}"></canvas><script>
  (()=>{
    'use strict';
    const canvas=document.querySelector('canvas'), context=canvas.getContext('2d');
    const encode=canvas.toDataURL.bind(canvas);
    ${CANVAS_SHIMS}
    const draw=new Function('ctx','t','w','h','duration','"use strict";\\n'+${quoted});
    const failure=(e)=>String(e&&e.name||'Error')+': '+String(e&&e.message||e).slice(0,240);
    const paint=(time,cw,ch)=>{canvas.width=cw;canvas.height=ch;context.fillStyle='#101827';context.fillRect(0,0,${width},${height});draw(context,time,${width},${height},${duration})};
    Object.defineProperty(window,'__animationFrame',{value:(time)=>{
      try{paint(time,${width},${height})}catch(e){return 'ERR:'+failure(e)}
      return encode('image/png');
    },writable:false,configurable:false});
    Object.defineProperty(window,'__animationCheck',{value:(times)=>{
      for(const time of times){try{paint(time,${checkWidth},${checkHeight})}catch(e){return {at:time,error:failure(e)}}}
      return null;
    },writable:false,configurable:false});
  })();</script>`
}

export async function renderAnimation(options: AnimationRender): Promise<{ durationMs: number; encoder: string; poster: string }> {
  const { code, width, height, output, signal, progress } = options
  if (!code.trim() || code.length > MOTION_RENDER_MAX_CHARS || !Number.isInteger(width) || !Number.isInteger(height) ||
    width < 16 || height < 16 || width > 1920 || height > 1920 || width % 2 || height % 2 ||
    !Number.isFinite(options.durationMs) || options.durationMs < 300 || options.durationMs > 60_000)
    throw new Error('Kode, ukuran, atau durasi animasi tidak valid (maksimal 60 detik per bagian).')
  signal.throwIfAborted()
  if (!ffmpegStatic) throw new Error('FFmpeg tidak ditemukan di aplikasi.')
  const ffmpeg = binPath(ffmpegStatic)
  const fps = options.fps === 60 ? 60 : 30
  const frames = Math.ceil(options.durationMs / 1000 * fps)
  const durationMs = frames / fps * 1000
  const documentUrl = `data:text/html;charset=utf-8,${encodeURIComponent(animationHtml(code, width, height, durationMs / 1000))}`
  const privateSession = session.fromPartition(`animation-${randomUUID()}`, { cache: false })
  privateSession.setPermissionRequestHandler((_wc, _permission, reply) => reply(false))
  privateSession.setPermissionCheckHandler(() => false)
  privateSession.on('will-download', (event) => event.preventDefault())
  let initialDocument = true
  privateSession.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, reply) => {
    const allowed = initialDocument && details.resourceType === 'mainFrame' && details.url === documentUrl
    if (allowed) initialDocument = false
    reply({ cancel: !allowed })
  })
  const win = new BrowserWindow({ show: false, width: 640, height: 480, webPreferences: {
    session: privateSession, sandbox: true, contextIsolation: true, nodeIntegration: false,
    webSecurity: true, webviewTag: false, backgroundThrottling: false, devTools: false
  } })
  const contents = win.webContents
  isolateRenderer(contents)
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (event) => event.preventDefault())
  contents.on('will-redirect', (event) => event.preventDefault())
  contents.on('will-attach-webview', (event) => event.preventDefault())
  const destroy = (): void => { if (!win.isDestroyed()) win.destroy() }
  signal.addEventListener('abort', destroy, { once: true })
  // A hung generated draw function must not hold the export queue forever.
  const bounded = async <T>(task: Promise<T>, timeout = 8000): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let abort: (() => void) | undefined
    try {
      signal.throwIfAborted()
      return await Promise.race([task, new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => { destroy(); reject(new Error('Kode animasi terlalu lama menggambar satu frame. Coba arahan yang lebih sederhana.')) }, timeout)
        abort = () => reject(new Error('Pembuatan animasi dibatalkan.'))
        signal.addEventListener('abort', abort, { once: true })
      })])
    } finally { clearTimeout(timer); if (abort) signal.removeEventListener('abort', abort) }
  }
  // A hang guard, not a speed limit: one 1080x1920 frame of a rich scene takes about a third of a second on a laptop
  // without a dedicated GPU, so ten minutes flat cut off sections past 50 seconds (and half that at 60 fps) at the very end.
  const deadline = Date.now() + Math.max(10 * 60_000, frames * 1000)
  let poster = ''
  const encode = async (encoder: VideoEncoder): Promise<void> => {
    signal.throwIfAborted()
    const child = spawn(ffmpeg, [
      '-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-vcodec', 'png', '-framerate', String(fps), '-i', 'pipe:0',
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
      for (let frame = 0; frame < frames; frame++) {
        signal.throwIfAborted()
        if (Date.now() > deadline) throw new Error('Render animasi melewati batas waktu. Coba bagian yang lebih pendek.')
        if (closed) throw new Error('Encoder animasi berhenti sebelum selesai.')
        const png = await bounded(contents.executeJavaScript(`window.__animationFrame(${frame / fps})`)) as unknown
        if (typeof png === 'string' && png.startsWith('ERR:')) throw new AnimationCodeError(frame / fps, png.slice(4))
        if (typeof png !== 'string' || !png.startsWith('data:image/png;base64,') || png.length > 25_000_000)
          throw new Error('Kode animasi tidak menghasilkan frame PNG yang valid.')
        const bytes = Buffer.from(png.slice(22), 'base64')
        if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw new Error('Frame animasi tidak valid.')
        if (frame === 0) {
          const image = nativeImage.createFromBuffer(bytes)
          const scale = 640 / Math.max(width, height)
          poster = image.resize({ width: Math.round(width * scale), height: Math.round(height * scale) }).toDataURL()
          if (poster.length >= 600_000) poster = image.resize({ width: Math.round(width * scale / 2), height: Math.round(height * scale / 2) }).toDataURL()
        }
        await bounded(new Promise<void>((resolve, reject) => child.stdin.write(bytes, (error) => error ? reject(error) : resolve())), 20_000)
        if (frame % 6 === 0) progress(frame / frames, `Merender animasi ${frame + 1}/${frames} frame · ${encoder.label}`)
      }
      child.stdin.end()
      if (!await bounded(completion, 30_000)) throw new Error(`FFmpeg gagal menyimpan animasi${/disk full|no space/i.test(details) ? ': ruang penyimpanan tidak cukup' : ''}.`)
    } finally {
      signal.removeEventListener('abort', stop)
      if (!closed) { stop(); await completion }
    }
  }
  try {
    progress(0, 'Menyiapkan kanvas animasi')
    await bounded(contents.loadURL(documentUrl))
    if (options.fonts?.length) await bounded(contents.executeJavaScript(`Promise.all(${JSON.stringify(options.fonts)}.map(async (f)=>{const face=new FontFace(f.family,Uint8Array.from(atob(f.data),(c)=>c.charCodeAt(0)),{weight:f.weight});await face.load();document.fonts.add(face)})).then(()=>true)`), 20_000)
    // Check compilation before testing encoders or creating a partial video.
    await bounded(contents.executeJavaScript('typeof window.__animationFrame === "function"').then((ready) => { if (!ready) throw new Error('Kode animasi gagal disiapkan.') }))
    progress(0, 'Memeriksa kode animasi')
    const problem = await bounded(contents.executeJavaScript(`window.__animationCheck(${JSON.stringify(checkTimes(durationMs / 1000, fps))})`), 120_000) as { at?: unknown; error?: unknown } | null
    if (problem) throw new AnimationCodeError(typeof problem.at === 'number' ? problem.at : 0, String(problem.error ?? 'Error').slice(0, 260))
    // The clip is encoded again on export, so it keeps the higher intermediate quality; at the final level dark painted
    // gradients broke into visible blotches before export even started.
    let encoder = await chooseVideoEncoder(ffmpeg, dirname(output), signal, { w: width, h: height }, fps, true, 'segment')
    try { await encode(encoder) }
    catch (error) {
      if (signal.aborted || win.isDestroyed() || encoder.codec === 'libx264') throw error
      // A real driver can reject image-pipe encoding after the capability probe; reuse the same generated code.
      encoder = segmentVideoEncoder(cpuVideoEncoder(Math.min(width, height)))
      progress(0, 'Encoder GPU gagal; merender animasi dengan CPU')
      await encode(encoder)
    }
    signal.throwIfAborted()
    progress(1, 'Animasi selesai dirender')
    return { durationMs, encoder: encoder.label, poster }
  } catch (error) {
    rmSync(output, { force: true })
    if (signal.aborted) throw new Error('Pembuatan animasi dibatalkan.')
    if (error instanceof AnimationCodeError) throw error
    // Do not expose generated code or Chromium's evaluation stack through job errors.
    throw new Error(error instanceof Error && /animasi|Encoder|FFmpeg/.test(error.message) ? error.message.slice(0, 300) : 'Kode animasi gagal dirender. Coba arahan lain atau buat ulang.')
  } finally {
    signal.removeEventListener('abort', destroy)
    destroy()
    privateSession.webRequest.onBeforeRequest(null)
    await privateSession.clearStorageData().catch(() => {})
  }
}
