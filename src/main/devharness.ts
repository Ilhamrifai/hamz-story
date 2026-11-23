import { execFileSync } from 'node:child_process'
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { app, clipboard, ClipboardItem, type BrowserWindow } from 'electron'
import ffmpegStatic from 'ffmpeg-static'
import { estimateWordTimings } from '@shared/captions'
import { editorialCode } from '@shared/editorial'
import { HIKMAH_FONTS, hadithById, hikmahCode } from '@shared/hadith'
import { anchorPoint } from '@shared/overlays'
import { flowTargets, guessTargets, targetKey } from '@shared/flowKit'
import { generateCartoon, getCartoonDraft, saveCartoonDraft, setCartoonShotCamera } from './cartoon'
import { renderAnimation } from './services/animationRender'
import { editorialFonts, inspectEditorialVideo, renderFonts } from './services/editorialRender'
import { startExport } from './exporter'
import { importFlowVideos, rememberPicked, writeFlowKit } from './flowKit'
import { addStyleRefs } from './styleRefs'
import { importClipMedia } from './generation'
import { importGameplay, importOverlayVideo } from './gameplay'
import { clipperSource, importClipperFile } from './clipper'
import { analyzeAudioReference } from './audioReference'
import { bakePunchline } from './narration'
import { scriptSentences, setPunchline } from '@shared/punchline'
import { upscaleBy } from './upscaler'
import { assetAbsPath, binPath } from './paths'
import { probeDurationMs } from './services/audio'
import { activeJobFor, createProject, getBundle, getJob, insertAsset, patchClip, patchEditor, replaceStory, saveSnapshot, touchProject } from './repo'
import { recordCheck, setSecret } from './secrets'
import type { ApiProvider, ExportOptions } from '@shared/types'

/**
 * Real speech for the demo clips (Windows' built-in English voice) with estimated caption timings, so
 * Whisper caption syncing can be tested without a TTS key.
 */
async function addDemoSpeech(projectId: string): Promise<void> {
  const lines = [
    'In the year thirteen thirty six, the sun set over the capital of Majapahit.',
    'Before Queen Tribhuwana, Gajah Mada was named the prime minister.',
    'He swore he would not rest until the whole archipelago was united.',
    'The ministers laughed at him, but history proved him right.'
  ]
  const b = getBundle(projectId)
  for (const [i, c] of b.clips.entries()) {
    const text = lines[i % lines.length]
    const rel = `audio/speech-${i}.wav`
    const abs = assetAbsPath(projectId, rel)
    mkdirSync(dirname(abs), { recursive: true })
    const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${abs.replace(/'/g, "''")}'); $s.Speak('${text}'); $s.Dispose()`
    // stdin must be closed, or PowerShell waits on it and blocks the main process.
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    const ms = await probeDurationMs(abs)
    const asset = insertAsset({
      projectId,
      clipId: c.id,
      kind: 'audio',
      provider: 'demo',
      prompt: text,
      localPath: rel,
      durationMs: ms,
      meta: { words: estimateWordTimings(text, ms / 1000), estimatedTimings: true }
    })
    patchClip(c.id, { audioAssetId: asset.id, durationMs: ms + 400 })
  }
  const fresh = getBundle(projectId)
  saveSnapshot({ project: fresh.project, characters: fresh.characters, clips: fresh.clips.map((c, i) => ({ ...c, narration: lines[i % lines.length] })) })
}

/** A flat test logo and a two-line caption, to check overlay placement in the preview and in the export. */
async function addDemoOverlays(projectId: string): Promise<void> {
  const rel = 'overlays/demo-logo.png'
  const abs = assetAbsPath(projectId, rel)
  mkdirSync(dirname(abs), { recursive: true })
  execFileSync(binPath(ffmpegStatic!), ['-y', '-f', 'lavfi', '-i', 'color=c=0xE4572E:s=360x120', '-frames:v', '1', abs], { windowsHide: true })
  const logo = insertAsset({ projectId, kind: 'overlay', provider: 'demo', prompt: 'logo-demo.png', localPath: rel, width: 360, height: 120 })
  // A two-second moving test video with a tone, shown for longer than it lasts and brought in like the Video button
  // does: to check that an overlay video loops and slides, and that its own sound is heard on every loop.
  const source = assetAbsPath(projectId, 'overlays/demo-video-source.mp4')
  execFileSync(binPath(ffmpegStatic!), ['-y', '-f', 'lavfi', '-i', 'testsrc=s=320x320:r=30:d=2', '-f', 'lavfi', '-i', 'sine=frequency=880:duration=2', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', source], { windowsHide: true })
  const video = await importOverlayVideo(projectId, source, 'video-demo.mp4')
  const b = getBundle(projectId)
  saveSnapshot({
    project: {
      ...b.project,
      editor: {
        ...b.project.editor,
        overlays: [
          { id: 'ov-logo', kind: 'image', assetId: logo.id, anchor: 9, ...anchorPoint(9, 16 / 9), width: 0.16, opacity: 0.85, start: 0, end: null },
          { id: 'ov-slide', kind: 'image', assetId: logo.id, anchor: 5, x: 0.5, y: 0.75, width: 0.3, opacity: 1, start: 1, end: 3, fx: 'left' },
          { id: 'ov-video', kind: 'image', assetId: video.id, anchor: 5, x: 0.25, y: 0.5, width: 0.25, opacity: 1, start: 3.5, end: 7, fx: 'drop' },
          {
            id: 'ov-text',
            kind: 'text',
            text: 'Bang Story\nby Bang Tutorial',
            anchor: 5,
            x: 0.5,
            y: 0.42,
            size: 0.065,
            color: '#FFFFFF',
            style: 'box',
            bold: true,
            start: 0.5,
            end: 12
          }
        ]
      }
    },
    characters: b.characters,
    clips: b.clips
  })
}

/** Moving test videos on every clip (the first with a strong zoom on top), to test camera over AI video. */
function addDemoVideos(projectId: string): void {
  const ff = binPath(ffmpegStatic!)
  for (const [i, c] of getBundle(projectId).clips.entries()) {
    const rel = `videos/demo-${i}.mp4`
    const abs = assetAbsPath(projectId, rel)
    mkdirSync(dirname(abs), { recursive: true })
    execFileSync(ff, ['-y', '-f', 'lavfi', '-i', `testsrc2=s=1280x720:r=24:d=6`, '-vf', `hue=h=${i * 50}`, '-pix_fmt', 'yuv420p', abs], { windowsHide: true })
    const v = insertAsset({ projectId, clipId: c.id, kind: 'video', provider: 'demo', localPath: rel, durationMs: 6000, width: 1280, height: 720 })
    patchClip(c.id, { videoAssetId: v.id, motionType: 'video', ...(i === 0 ? { videoCamera: 'zoomin', videoStrength: 'kuat' } : {}) })
  }
}

/** A Motion kartun 3D project with one long clip, so every kind of shot fits. */
/** A built-in hadith with its text repeated: layout testing only, never shown to a user. */
function longer<T extends { arabic: string; translation: string }>(hadith: T | undefined, times = 1): T | undefined {
  return hadith && times > 1 ? { ...hadith, arabic: Array(times).fill(hadith.arabic).join(' '), translation: Array(times).fill(hadith.translation).join(' ') } : hadith
}

function seedCartoon(narration = 'Tujuh puluh empat tentara merobohkan jembatan besi hanya dengan berjalan.', durationMs = 8000, synopsis = 'Demo: tentara merobohkan jembatan', title = 'Jembatan', story = 'Tentara berbaris'): string {
  const p = createProject({ synopsis, durationSec: 60, language: 'id', cartoon: true })
  replaceStory(p.id, 'Demo kartun', [], [{ title, story, narration, visualPrompt: '', durationMs, motionType: 'camera', cameraPreset: 'kenburns', motionStrength: 'sedang', videoPrompt: '', transition: 'fade', characterNames: [] }])
  return p.id
}

/** Builds a small project from synthetic media so storyboard, editor and export can be tested without API keys. */
function seedDemo(): string {
  const ff = binPath(ffmpegStatic!)
  const p = createProject({ synopsis: 'Demo: Gajah Mada dan Sumpah Palapa', durationSec: 30, styleId: 'stickman', language: 'id' })
  const lines = [
    { t: 'Senja di Majapahit', n: 'Tahun 1336. Senja turun di ibu kota Majapahit, dan istana bersiap untuk upacara penting.', cam: 'zoomin' },
    { t: 'Gajah Mada maju', n: 'Di tengah balairung, patih yang baru dilantik melangkah maju. Namanya Gajah Mada.', cam: 'panright' },
    { t: 'Sumpah Palapa', n: 'Aku tidak akan menikmati palapa, sebelum Nusantara bersatu.', cam: 'kenburns' },
    { t: 'Para menteri tertawa', n: 'Seisi ruangan tertawa, tapi sejarah membuktikan dia benar.', cam: 'shake' }
  ] as const
  replaceStory(
    p.id,
    'Demo Sumpah Palapa',
    [{ name: 'Gajah Mada', description: 'stickman patih with golden warrior headdress and red sash' }],
    lines.map((l) => ({
      title: l.t,
      story: l.t,
      narration: l.n,
      visualPrompt: l.t,
      durationMs: 5000,
      motionType: 'camera',
      cameraPreset: l.cam,
      motionStrength: 'sedang',
      videoPrompt: '',
      transition: 'fade',
      characterNames: ['Gajah Mada']
    }))
  )
  const b = getBundle(p.id)
  b.clips.forEach((clip, i) => {
    const img = `images/demo-${i}.png`
    const wav = `audio/demo-${i}.wav`
    mkdirSync(dirname(assetAbsPath(p.id, img)), { recursive: true })
    mkdirSync(dirname(assetAbsPath(p.id, wav)), { recursive: true })
    execFileSync(ff, ['-y', '-f', 'lavfi', '-i', 'testsrc2=s=1920x1080', '-vf', `hue=h=${i * 70}`, '-frames:v', '1', assetAbsPath(p.id, img)], { windowsHide: true })
    const sec = 3.2 + i * 0.4
    execFileSync(ff, ['-y', '-f', 'lavfi', '-i', `sine=frequency=${220 + i * 60}:duration=${sec}`, '-ar', '24000', '-ac', '1', assetAbsPath(p.id, wav)], {
      windowsHide: true
    })
    const image = insertAsset({ projectId: p.id, clipId: clip.id, kind: 'image', provider: 'demo', localPath: img, width: 1920, height: 1080 })
    const audio = insertAsset({
      projectId: p.id,
      clipId: clip.id,
      kind: 'audio',
      provider: 'demo',
      prompt: clip.narration,
      localPath: wav,
      durationMs: Math.round(sec * 1000),
      meta: { words: estimateWordTimings(clip.narration, sec), estimatedTimings: true }
    })
    patchClip(clip.id, { imageAssetId: image.id, audioAssetId: audio.id, durationMs: Math.round(sec * 1000) + 400 })
    if (i === 0) touchProject(p.id, { coverAssetId: image.id })
  })
  const music = 'music/demo.wav'
  mkdirSync(dirname(assetAbsPath(p.id, music)), { recursive: true })
  execFileSync(ff, ['-y', '-f', 'lavfi', '-i', 'sine=frequency=110:duration=30', '-ar', '44100', assetAbsPath(p.id, music)], { windowsHide: true })
  const m = insertAsset({ projectId: p.id, kind: 'music', provider: 'demo', prompt: 'demo-musik.wav', localPath: music, durationMs: 30000 })
  const fresh = getBundle(p.id)
  saveSnapshot({
    project: { ...fresh.project, step: 4, status: 'editing', editor: { ...fresh.project.editor, musicAssetId: m.id } },
    characters: fresh.characters,
    clips: fresh.clips
  })
  return p.id
}

/**
 * For harness runs: keep painting and timers going while the test window sits behind other windows, so
 * screenshots show the current state. Must run before the app is ready.
 */
export function prepareHarness(): void {
  if (app.isPackaged || !process.env.STUDIO_CAPTURE_PLAN) return
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
  app.commandLine.appendSwitch('disable-background-timer-throttling')
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
}

/**
 * Development-only test harness. Set STUDIO_CAPTURE_PLAN to a JSON file of steps
 * ([{ "js": "...", "wait": 800, "shot": "C:/tmp/home.png" }, ...], optionally with "quit": true
 * on the last step) to drive the UI and capture screenshots. STUDIO_LOG collects renderer console output.
 * Never active in a packaged build.
 */
export function attachDevHarness(win: BrowserWindow): void {
  if (app.isPackaged) return
  const log = process.env.STUDIO_LOG
  if (log) {
    win.webContents.on('console-message', (e) => {
      appendFileSync(log, `[${e.level}] ${e.message}\n`)
    })
    win.webContents.on('render-process-gone', (_e, d) => appendFileSync(log, `[gone] ${d.reason}\n`))
  }
  const planPath = process.env.STUDIO_CAPTURE_PLAN
  if (!planPath) return
  let plan: {
    width?: number
    height?: number
    durationMs?: number
    /** For main "seedCartoon": the demo clip's narration and length, and optionally the story around it (a real-model test plans from these). */
    narration?: string
    synopsis?: string
    title?: string
    story?: string
    main?: 'editorialRender' | 'hikmahRender' | 'cartoon' | 'cartoonAuto' | 'seedCartoon' | 'seed' | 'export' | 'key' | 'overlays' | 'speech' | 'videos' | 'import' | 'upscale' | 'flowExport' | 'flowImport' | 'styleRefs' | 'editor' | 'gameplay' | 'clipboard' | 'audioReference' | 'punchBake' | 'clipper'
    /** For main "clipper": the language spoken in the source video (default: the app's). */
    language?: string
    /** For main "editor": settings written into the demo project's editor, e.g. a saved analysis to show without calling a model. */
    patch?: Record<string, unknown>
    /** For main "punchBake": [first word, count] to mark instead of a whole sentence. */
    words?: [number, number]
    /**
     * For main "flowImport": video files the user would pick, matched to pictures as the import dialog guesses.
     * For main "styleRefs": example pictures for style `styleId`.
     */
    files?: string[]
    styleId?: string
    exportTo?: string
    /** For main "export": the output resolution (default 1080). */
    resolution?: ExportOptions['resolution']
    hardwareEncoding?: boolean
    /** For main "export": sharpen pictures with Real-ESRGAN (when installed). */
    upscale?: boolean
    /** For main "export": mix options (default on); a level check turns loudnorm off, since it moves levels. */
    normalizeAudio?: boolean
    duckMusic?: boolean
    duckAmbience?: boolean
    /** For main "import": a file the user would pick in the import dialog, for clip `clip` (0-based) of the demo. */
    file?: string
    /** Hadith id for hikmahRender. */
    hadith?: string
    /** For hikmahRender: the hadith text repeated this many times, to test the card with a very long hadith. */
    repeat?: number
    /** For editorialRender and hikmahRender: 60 renders at the smoother rate (default 30). */
    fps?: 30 | 60
    kind?: 'image' | 'video'
    /** For main "import": the clip's further picture (ClipShot id) the file becomes. */
    shotId?: string
    /** For main "upscale": Real-ESRGAN on clip `clip`'s picture (the download's 2×/4×). */
    scale?: 2 | 4
    realistic?: boolean
    clip?: number
    /** For main "export": an existing project instead of the seeded demo. */
    projectId?: string
    /** For main "key": store a fake key for this provider and mark its last check as passed or failed. */
    provider?: ApiProvider
    ok?: boolean
    js?: string
    /** Real mouse input: press on the element (or its edge handle), move by dx pixels, release. */
    drag?: { selector: string; at?: 'left' | 'right' | 'center'; dx: number; dy?: number; fy?: number; pointJs?: string }
    /** Real mouse click on an element, or at a point inside it (fraction of its width). */
    click?: { selector: string; fx?: number; pointJs?: string }
    /** A real key press, e.g. "s" or "Delete". */
    key?: string
    wait?: number
    shot?: string
    quit?: boolean
  }[]
  try {
    plan = JSON.parse(readFileSync(planPath, 'utf8').replace(/^﻿/, ''))
  } catch (e) {
    console.error('[harness] plan tidak valid:', (e as Error).message)
    return
  }
  let demoId: string | null = null
  win.webContents.once('did-finish-load', async () => {
    const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
    await sleep(2000)
    for (const step of plan) {
      try {
        if (step.main === 'seed') demoId = seedDemo()
        if (step.main === 'editorialRender' && step.file && step.exportTo) {
          const rendered = await renderAnimation({ code: editorialCode(readFileSync(step.file, 'utf8')), width: step.width ?? 1920, height: step.height ?? 1080, durationMs: step.durationMs ?? 8000, output: step.exportTo, fps: step.fps, signal: new AbortController().signal, progress: () => {}, fonts: editorialFonts() })
          const checked = await inspectEditorialVideo(step.exportTo, Math.round(rendered.durationMs / 1000 * (step.fps ?? 30)), new AbortController().signal, step.fps)
          if (log) appendFileSync(log, `[harness] editorial ${rendered.durationMs}ms ${rendered.encoder} frames=${checked.frames} notes=${JSON.stringify(checked.notes)}\n`)
        }
        if (step.main === 'hikmahRender' && step.file && step.exportTo) {
          const rendered = await renderAnimation({ code: hikmahCode(readFileSync(step.file, 'utf8'), longer(hadithById(step.hadith), step.repeat)), width: step.width ?? 1080, height: step.height ?? 1920, durationMs: step.durationMs ?? 8000, output: step.exportTo, fps: step.fps, signal: new AbortController().signal, progress: () => {}, fonts: renderFonts(HIKMAH_FONTS) })
          const checked = await inspectEditorialVideo(step.exportTo, Math.round(rendered.durationMs / 1000 * (step.fps ?? 30)), new AbortController().signal, step.fps)
          if (log) appendFileSync(log, `[harness] hikmah ${rendered.durationMs}ms ${rendered.encoder} frames=${checked.frames} notes=${JSON.stringify(checked.notes)}\n`)
        }
        if (step.main === 'seedCartoon') {
          demoId = seedCartoon(step.narration, step.durationMs, step.synopsis, step.title, step.story)
          if (log) appendFileSync(log, `[harness] cartoon project ${demoId}\n`)
        }
        // The shot list's "Otomatis" on every shot: logs what the narration picked, so the rule table is checked end to end.
        if (step.main === 'cartoonAuto' && demoId && step.file) {
          const clipId = getBundle(demoId).clips[step.clip ?? 0].id
          saveCartoonDraft(clipId, JSON.parse(readFileSync(step.file, 'utf8')))
          const count = getCartoonDraft(clipId)?.plan.shots.length ?? 0
          let draft = getCartoonDraft(clipId)
          for (let i = 0; i < count; i++) draft = setCartoonShotCamera(clipId, null, i, 'auto')
          if (log) appendFileSync(log, `[harness] cartoonAuto timing=${draft?.timing} ${JSON.stringify(draft?.plan.shots.map((s) => [s.start.toFixed(2), s.framing, s.move, s.view, s.reason]))}\n`)
        }
        if (step.main === 'cartoon' && demoId && step.file) {
          const clipId = getBundle(demoId).clips[step.clip ?? 0].id
          saveCartoonDraft(clipId, JSON.parse(readFileSync(step.file, 'utf8')))
          const started = Date.now()
          generateCartoon(clipId)
          for (let n = 0; n < 7200 && activeJobFor({ clipId, shotId: null }, 'video'); n++) await new Promise((r) => setTimeout(r, 1000))
          const done = getBundle(demoId).jobs.filter((j) => j.clipId === clipId).at(-1)
          const asset = getBundle(demoId).assets.find((a) => a.id === getBundle(demoId!).clips[step.clip ?? 0].videoAssetId)
          if (log) appendFileSync(log, `[harness] cartoon ${done?.status ?? '?'} ${Date.now() - started}ms ${done?.error ?? ''} ${asset ? assetAbsPath(demoId, asset.localPath!) : ''}\n`)
        }
        if (step.main === 'overlays' && demoId) await addDemoOverlays(demoId)
        if (step.main === 'editor' && demoId && step.patch) patchEditor(demoId, step.patch)
        // Referensi audio without the file dialog; logs the result or the error (a key-less test folder stops at Gemini).
        if (step.main === 'audioReference' && demoId && step.file) {
          const started = Date.now()
          try {
            const r = await analyzeAudioReference(demoId, step.file)
            if (log) appendFileSync(log, `[harness] audioReference ok ${Date.now() - started}ms model=${r.model} ${JSON.stringify(r.apply)}\n`)
          } catch (e) {
            if (log) appendFileSync(log, `[harness] audioReference error ${Date.now() - started}ms ${(e as Error).message}\n`)
          }
        }
        // Puts a PNG on the system clipboard, as copying a picture in a browser does, to test pasting it.
        if (step.main === 'clipboard' && step.file) await clipboard.write([new ClipboardItem({ 'image/png': new Blob([readFileSync(step.file)], { type: 'image/png' }) })])
        // Roblox Story without the file dialog: the demo becomes a gameplay project whose clips show only the recording.
        if (step.main === 'gameplay' && demoId && step.file) {
          patchEditor(demoId, { gameplay: {} })
          for (const c of getBundle(demoId).clips) patchClip(c.id, { imageAssetId: null, videoAssetId: null, motionType: 'camera', shots: [] })
          const asset = await importGameplay(demoId, step.file)
          patchEditor(demoId, { gameplay: { background: { assetId: asset.id, inMs: step.durationMs ?? 0, volumeDb: -12, focusX: 0.5 } } })
          if (log) appendFileSync(log, `[harness] gameplay ${asset.localPath} ${asset.durationMs}ms ${asset.width}x${asset.height} audio=${asset.meta.hasAudio}\n`)
        }
        // A Clipper project from a video file, without the file dialog: copies it in and transcribes it, as the picker does.
        if (step.main === 'clipper' && step.file) {
          const project = createProject({ clipper: true, language: step.language })
          demoId = project.id
          const started = Date.now()
          const job = importClipperFile(project.id, step.file)
          for (let n = 0; n < 7200 && ['queued', 'running'].includes(getJob(job.id)?.status ?? ''); n++) await sleep(1000)
          const done = getJob(job.id)
          const source = clipperSource(project.id)
          if (log) appendFileSync(log, `[harness] clipper ${project.id} ${done?.status ?? '?'} ${Date.now() - started}ms ${done?.error ?? ''} ${source ? `${source.width}x${source.height} ${source.durationMs}ms transcript=${JSON.stringify(source.meta.transcript ?? null)}` : 'tanpa sumber'}
`)
        }
        if (step.main === 'videos' && demoId) addDemoVideos(demoId)
        // The Storyboard's "Video manual" without its folder and file dialogs.
        if (step.main === 'flowExport' && demoId && step.exportTo) {
          const kit = writeFlowKit(demoId, step.exportTo)
          if (log) appendFileSync(log, `[harness] flow kit: ${kit.folder} · ${kit.count} gambar · ${kit.missing} dilewati\n`)
        }
        if (step.main === 'flowImport' && demoId && step.files) {
          const files = rememberPicked(step.files)
          const targets = flowTargets(getBundle(demoId).clips)
          const keys = guessTargets(files, targets)
          const items = files.flatMap((f, i) => {
            const t = targets.find((x) => targetKey(x) === keys[i])
            return t ? [{ path: f.path, clipId: t.clipId, shotId: t.shotId }] : []
          })
          const r = await importFlowVideos(demoId, items)
          if (log) appendFileSync(log, `[harness] flow import: ${r.imported} terpasang · ${r.failed} gagal${r.error ? ` · ${r.error}` : ''}\n`)
        }
        // The style picker's "Tambah contoh" without its file dialog.
        if (step.main === 'styleRefs' && step.styleId && step.files) {
          const refs = addStyleRefs(step.styleId, step.files)
          if (log) appendFileSync(log, `[harness] style refs ${step.styleId}: ${refs.length}\n`)
        }
        if (step.main === 'speech' && demoId) await addDemoSpeech(demoId)
        // The punchline effect on a demo voice: marks sentence 2 of clip 1 and bakes it, writing the result to exportTo.
        if (step.main === 'punchBake' && demoId && step.exportTo) {
          const b = getBundle(demoId)
          const clip = b.clips[step.clip ?? 0]
          const audio = b.assets.find((a) => a.id === clip.audioAssetId)
          if (audio) {
            const sentence = scriptSentences([{ id: clip.id, narration: clip.narration }])[1] ?? scriptSentences([{ id: clip.id, narration: clip.narration }])[0]
            const [from, count] = step.words ?? [sentence.word, sentence.count]
            const marked = { ...clip, narration: setPunchline(clip.narration, from, count, true) }
            const seg = { clip: marked, file: assetAbsPath(demoId, audio.localPath), durationMs: audio.durationMs ?? 0, words: audio.meta.words ?? [], estimated: true }
            const before = { ms: seg.durationMs, last: seg.words.at(-1)?.end }
            mkdirSync(dirname(step.exportTo), { recursive: true })
            await bakePunchline(seg, dirname(step.exportTo), new AbortController().signal)
            copyFileSync(seg.file, step.exportTo)
            if (log) appendFileSync(log, `[harness] punchBake narration=${JSON.stringify(marked.narration)} words=${seg.words.length} before=${JSON.stringify(before)} after=${JSON.stringify({ ms: seg.durationMs, last: seg.words.at(-1)?.end })} punch=${JSON.stringify(seg.words.map((w) => [w.text, +w.start.toFixed(2), +w.end.toFixed(2)]))}\n`)
          }
        }
        if (step.main === 'import' && demoId && step.file)
          await importClipMedia(getBundle(demoId).clips[step.clip ?? 0].id, step.kind ?? 'image', step.file, step.shotId)
        if (step.main === 'upscale' && demoId) {
          const b = getBundle(demoId)
          const image = b.assets.find((a) => a.id === b.clips[step.clip ?? 0].imageAssetId)!
          const out = await upscaleBy(image, step.scale ?? 2, !!step.realistic)
          if (log) appendFileSync(log, `[harness] upscale x${step.scale ?? 2}${step.realistic ? ' realistis' : ''}: ${out}\n`)
        }
        if (step.main === 'key' && step.provider) {
          setSecret(step.provider, 'dev-harness-fake-key')
          recordCheck(step.provider, step.ok !== false, step.ok === false ? 'Kunci ditolak (uji)' : 'Terhubung (uji)')
        }
        if (step.main === 'export' && (step.projectId ?? demoId)) {
          startExport((step.projectId ?? demoId)!, {
            fileName: 'demo-export',
            resolution: step.resolution ?? 1080,
            fps: 30,
            hardwareEncoding: step.hardwareEncoding,
            burnCaptions: true,
            writeSrt: true,
            uploadKit: true,
            upscale: step.upscale ?? false,
            normalizeAudio: step.normalizeAudio ?? true,
            duckMusic: step.duckMusic ?? true,
            duckAmbience: step.duckAmbience,
            folder: step.exportTo ?? app.getPath('temp')
          })
        }
        if (step.js) await win.webContents.executeJavaScript(step.js, true)
        if (step.drag || step.click) {
          const target = step.drag ?? step.click!
          const rect = (await win.webContents.executeJavaScript(
            `(() => { const el = document.querySelector(${JSON.stringify(target.selector)}); if (!el) return null; el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } })()`,
            true
          )) as { x: number; y: number; w: number; h: number } | null
          if (!rect) throw new Error(`element tidak ada: ${target.selector}`)
          const at = step.drag?.at ?? 'center'
          const fx = step.click?.fx ?? (at === 'left' ? 0 : at === 'right' ? 1 : 0.5)
          let x0 = Math.round(rect.x + Math.min(rect.w - 2, Math.max(2, rect.w * fx + (at === 'left' ? 3 : at === 'right' ? -3 : 0))))
          let y0 = Math.round(rect.y + rect.h * (step.drag?.fy ?? 0.5))
          const pointJs = step.click?.pointJs ?? step.drag?.pointJs
          if (pointJs) {
            const pt = (await win.webContents.executeJavaScript(pointJs, true)) as { x: number; y: number }
            x0 = Math.round(pt.x)
            y0 = Math.round(pt.y)
          }
          let pressed = false
          const send = (type: 'mouseDown' | 'mouseUp' | 'mouseMove', x: number, y: number): void => {
            win.webContents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1,
              modifiers: type === 'mouseDown' || (type === 'mouseMove' && pressed) ? ['leftbuttondown'] : [] })
            if (type === 'mouseDown') pressed = true
            if (type === 'mouseUp') pressed = false
          }
          send('mouseMove', x0, y0)
          send('mouseDown', x0, y0)
          if (step.drag) {
            const steps = 12
            for (let i = 1; i <= steps; i++) {
              await sleep(16)
              send('mouseMove', x0 + Math.round((step.drag.dx * i) / steps), y0 + Math.round(((step.drag.dy ?? 0) * i) / steps))
            }
          }
          await sleep(30)
          send('mouseUp', x0 + (step.drag?.dx ?? 0), y0 + (step.drag?.dy ?? 0))
        }
        if (step.key) {
          win.webContents.sendInputEvent({ type: 'keyDown', keyCode: step.key })
          win.webContents.sendInputEvent({ type: 'char', keyCode: step.key })
          win.webContents.sendInputEvent({ type: 'keyUp', keyCode: step.key })
        }
      } catch (e) {
        if (log) appendFileSync(log, `[harness] step failed: ${(e as Error).message}\n`)
      }
      await sleep(step.wait ?? 800)
      if (step.shot) {
        try {
          const img = await win.webContents.capturePage()
          writeFileSync(step.shot, img.toPNG())
        } catch (e) {
          if (log) appendFileSync(log, `[harness] screenshot failed: ${(e as Error).message}\n`)
        }
      }
      if (step.quit) app.quit()
    }
  })
}
