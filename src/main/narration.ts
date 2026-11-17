import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import { WHISPER_TIMING, captionNeedsSync, estimateWordTimings } from '@shared/captions'
import { narrationChange, retextWords } from '@shared/narrationSync'
import { estimateNarrationMs, minVoicedClipMs } from '@shared/script'
import { spokenWords, stripVoiceTags, voicePaceOf, voiceStyleOf } from '@shared/speech'
import { duoTurns, hasPunchline, punchlineFlags, punchlineSpans, PUNCH_DEFAULT_VOICE, PUNCH_FILTER, PUNCH_SAMPLE_RATE, stretchWords, tapeSlow } from '@shared/punchline'
import type { Clip, Job, Project, WordTiming } from '@shared/types'
import { emit } from './events'
import { runJob, type TaskCtx } from './jobs'
import { assetAbsPath, binPath, dataDir } from './paths'
import {
  activeProjectJob,
  clipsOf,
  getAsset,
  getClip,
  getProject,
  insertAsset,
  insertJob,
  patchClip,
  touchProject,
  updateAssetMeta,
  updateAssetPrompt
} from './repo'
import { getSettings } from './settings'
import { chooseCuts, cutsFromWords } from './cuts'
import { probeDurationMs, speedUp } from './services/audio'
import * as eleven from './services/elevenlabs'
import * as gemini from './services/gemini'
import { timeScript, whisperReady } from './whisper'

/**
 * Voices many scenes in one continuous take and cuts it per scene. A single take keeps the voice, pace and
 * intonation consistent, which separate requests per scene do not. Long scripts are voiced in parts of a
 * few minutes each.
 */

const GEMINI_PART_SEC = 240
const ELEVEN_PART_CHARS = 2400

export interface Segment {
  clip: Clip
  file: string
  durationMs: number
  words: WordTiming[]
  estimated: boolean
  timedBy?: string
}

function ffmpeg(args: string[], signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = execFile(binPath(ffmpegStatic!), ['-hide_banner', '-nostats', ...args], { windowsHide: true, maxBuffer: 32 * 1024 * 1024 }, (err, _out, stderr) => {
      if (signal.aborted) return reject(new Error('Dibatalkan'))
      if (err) return reject(new Error(`FFmpeg gagal: ${String(stderr).split('\n').slice(-4).join(' ').trim()}`))
      resolve(String(stderr))
    })
    signal.addEventListener('abort', () => p.kill('SIGKILL'), { once: true })
  })
}

async function detectSilences(file: string, signal: AbortSignal): Promise<{ start: number; end: number }[]> {
  const log = await ffmpeg(['-i', file, '-af', 'silencedetect=noise=-38dB:d=0.25', '-f', 'null', '-'], signal)
  const out: { start: number; end: number }[] = []
  let start: number | null = null
  for (const line of log.split('\n')) {
    const s = /silence_start:\s*(-?[\d.]+)/.exec(line)
    if (s) start = Math.max(0, Number(s[1]))
    const e = /silence_end:\s*([\d.]+)/.exec(line)
    if (e && start != null) {
      out.push({ start, end: Number(e[1]) })
      start = null
    }
  }
  return out
}

/** Groups scenes into takes that fit one request, keeping the script order. */
function parts(clips: Clip[], provider: Project['ttsProvider']): Clip[][] {
  const out: Clip[][] = []
  let cur: Clip[] = []
  let size = 0
  for (const c of clips) {
    const s = provider === 'elevenlabs' ? c.narration.length : estimateNarrationMs(c.narration, 60) / 1000
    const limit = provider === 'elevenlabs' ? ELEVEN_PART_CHARS : GEMINI_PART_SEC
    if (cur.length && size + s > limit) {
      out.push(cur)
      cur = []
      size = 0
    }
    cur.push(c)
    size += s
  }
  if (cur.length) out.push(cur)
  return out
}

async function cut(src: string, start: number, end: number, dst: string, signal: AbortSignal): Promise<void> {
  await ffmpeg(['-y', '-i', src, '-ss', start.toFixed(3), '-to', end.toFixed(3), '-c:a', 'pcm_s16le', '-ac', '1', dst], signal)
}

/** Word timings for a take from the local Whisper model, or null when it is off, missing or fails. */
async function whisperTimes(take: string, words: string[], p: Project, total: number, tmp: string, ctx: TaskCtx, note: () => void): Promise<WordTiming[] | null> {
  if (!getSettings().whisperAuto || !whisperReady() || !words.length) return null
  note()
  try {
    return await timeScript(take, words, p.language, total, tmp, ctx.signal)
  } catch (e) {
    if (ctx.signal.aborted) throw e
    console.warn('[whisper]', (e as Error).message)
    return null
  }
}

/** The take sped up to the project's voice pace (a new WAV), or the take itself at 1×. */
async function paced(take: string, pace: number, tmp: string, signal: AbortSignal): Promise<string> {
  if (pace === 1) return take
  const out = join(tmp, `paced-${randomUUID()}.wav`)
  await speedUp(take, pace, out, signal)
  return out
}

/** The deep second voice for punchlines; never the narrator's own voice, or the line would not stand out. */
function punchVoiceFor(p: Project, voice: string): string {
  const chosen = p.editor.punchVoice || PUNCH_DEFAULT_VOICE
  return chosen === voice ? (voice === 'Gacrux' ? 'Algenib' : 'Gacrux') : chosen
}

/**
 * The take in one request: two voices when the script marks punchlines, else the narrator alone. A TTS model without the
 * two-speaker mode still gets the take in one voice; the baked punchline effect then sets those lines apart on its own.
 */
async function speakTake(p: Project, voice: string, text: string, signal: AbortSignal): Promise<Buffer> {
  const style = voiceStyleOf(p.editor).style
  if (!hasPunchline(text)) return gemini.speak(text, voice, p.language, signal, style)
  try {
    return await gemini.speakDuo(duoTurns(text), voice, punchVoiceFor(p, voice), p.language, signal, style)
  } catch (e) {
    if (signal.aborted || !/multi|speaker|INVALID_ARGUMENT|not supported|unsupported/i.test((e as Error).message)) throw e
    console.warn('[narration] two-speaker voice refused, one voice instead:', (e as Error).message.slice(0, 200))
    return gemini.speak(text, voice, p.language, signal, style)
  }
}

/**
 * Slows the punchline words of one scene like a record winding down, then adds bass and an echo that rings out after
 * the line (PUNCH_FILTER), in the file itself, so the preview and the export play the same sound. The words after each
 * punchline move later by the time it gained.
 */
export async function bakePunchline(s: Segment, tmp: string, signal: AbortSignal): Promise<void> {
  const flags = punchlineFlags(s.clip.narration)
  if (!flags.some(Boolean)) return
  // The words must be the script's own words, one for one, or the marks would land on the wrong ones.
  if (s.words.length !== flags.length) {
    console.warn('[narration] punchline skipped: word count differs', s.words.length, flags.length)
    return
  }
  const dur = s.durationMs / 1000
  const spans = punchlineSpans(s.words, flags, dur)
  if (!spans.length) return
  // Each line is slowed in JS (shared tapeSlow) so its pitch glides down smoothly; ffmpeg then adds the bass and echo.
  const slowed: string[] = []
  for (const span of spans) {
    const raw = join(tmp, `punch-${randomUUID()}.f32`)
    await ffmpeg(['-y', '-ss', span.start.toFixed(4), '-t', (span.end - span.start).toFixed(4), '-i', s.file, '-ac', '1', '-ar', String(PUNCH_SAMPLE_RATE), '-f', 'f32le', raw], signal)
    const bytes = readFileSync(raw)
    const line = tapeSlow(new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)))
    writeFileSync(raw, Buffer.from(line.buffer, line.byteOffset, line.byteLength))
    slowed.push(raw)
  }
  const fmt = `aformat=sample_fmts=fltp:sample_rates=${PUNCH_SAMPLE_RATE}:channel_layouts=mono`
  const cuts = [0, ...spans.flatMap((x) => [x.start, x.end]), dur]
  const narrator = cuts.slice(0, -1).map((from, i) => ({ from, to: cuts[i + 1] })).filter((_, i) => i % 2 === 0)
  const order: string[] = []
  const graph: string[] = [`[0:a]aresample=${PUNCH_SAMPLE_RATE},${fmt},asplit=${narrator.length}${narrator.map((_, i) => `[a${i}]`).join('')}`]
  narrator.forEach((x, i) => {
    graph.push(`[a${i}]atrim=start=${x.from.toFixed(4)}:end=${Math.max(x.from, x.to).toFixed(4)},asetpts=PTS-STARTPTS[n${i}]`)
    order.push(`[n${i}]`)
    if (i < spans.length) {
      graph.push(`[${i + 1}:a]${fmt},${PUNCH_FILTER}[l${i}]`)
      order.push(`[l${i}]`)
    }
  })
  graph.push(`${order.join('')}concat=n=${order.length}:v=0:a=1[out]`)
  const out = join(tmp, `punch-${randomUUID()}.wav`)
  const inputs = slowed.flatMap((f) => ['-f', 'f32le', '-ar', String(PUNCH_SAMPLE_RATE), '-ac', '1', '-i', f])
  await ffmpeg(['-y', '-i', s.file, ...inputs, '-filter_complex', graph.join(';'), '-map', '[out]', '-ac', '1', '-c:a', 'pcm_s16le', out], signal)
  for (const f of slowed) rmSync(f, { force: true })
  s.file = out
  s.words = stretchWords(s.words, spans)
  s.durationMs = await probeDurationMs(out)
}

async function geminiTake(p: Project, voice: string, group: Clip[], tmp: string, ctx: TaskCtx, note: () => void): Promise<Segment[]> {
  // A long pause between scenes gives the cutter a clear gap to find. Fast-cut pieces are parts of one sentence, so a
  // pause there would break it up; their cuts come from the word timings instead.
  const joint = p.clipSec ? ' ' : '\n<long pause>\n'
  const text = group.map((c) => c.narration.trim()).join(joint)
  const wav = await speakTake(p, voice, text, ctx.signal)
  const raw = join(tmp, `take-${randomUUID()}.wav`)
  writeFileSync(raw, wav)
  // Sped up before silences and Whisper run, so the cuts and caption timings are measured on what is played.
  const take = await paced(raw, voicePaceOf(p.editor), tmp, ctx.signal)
  const total = (await probeDurationMs(take)) / 1000
  const silences = await detectSilences(take, ctx.signal)

  // With Whisper, every script word gets its real time, and scene ends come from the words themselves.
  const perScene = group.map((c) => spokenWords(c.narration))
  const timed = await whisperTimes(take, perScene.flat(), p, total, tmp, ctx, note)
  const ranges: WordTiming[][] = []
  let gaps: { end: number; start: number }[] | null = null
  if (timed) {
    let at = 0
    for (const w of perScene) {
      ranges.push(timed.slice(at, at + w.length))
      at += w.length
    }
    gaps = []
    for (let k = 0; k < group.length - 1; k++) {
      const end = ranges[k][ranges[k].length - 1]?.end
      const start = ranges[k + 1][0]?.start
      if (end == null || start == null) {
        gaps = null
        break
      }
      gaps.push({ end, start })
    }
  }
  const cuts = gaps ? cutsFromWords(gaps, silences) : chooseCuts(total, group.map((c) => stripVoiceTags(c.narration).length), silences)
  const bounds = [0, ...cuts, total]
  const out: Segment[] = []
  for (let k = 0; k < group.length; k++) {
    const start = bounds[k]
    const end = bounds[k + 1]
    const len = end - start
    const file = join(tmp, `seg-${randomUUID()}.wav`)
    await cut(take, start, end, file, ctx.signal)
    let words: WordTiming[]
    if (timed) {
      words = ranges[k].map((w) => ({ ...w, start: Math.min(len, Math.max(0, w.start - start)), end: Math.min(len, Math.max(0, w.end - start)) }))
    } else {
      // Spread the words over the spoken part only, not the pauses around it.
      const lead = silences.find((s) => s.start <= start + 0.01 && s.end > start)?.end ?? start
      const tail = silences.find((s) => s.start < end && s.end >= end - 0.01)?.start ?? end
      words = estimateWordTimings(stripVoiceTags(group[k].narration), Math.max(0.3, tail - lead)).map((w) => ({
        ...w,
        start: w.start + (lead - start),
        end: w.end + (lead - start)
      }))
    }
    out.push({ clip: group[k], file, durationMs: Math.round(len * 1000), words, estimated: !timed, timedBy: timed ? WHISPER_TIMING : undefined })
  }
  return out
}

async function elevenTake(
  p: Project,
  voice: string,
  group: Clip[],
  context: { previous?: string; next?: string },
  tmp: string,
  ctx: TaskCtx
): Promise<Segment[]> {
  const r = await eleven.speak(group.map((c) => c.narration.trim()).join(p.clipSec ? ' ' : '\n\n'), voice, p.language, ctx.signal, context)
  const raw = join(tmp, `take-${randomUUID()}.mp3`)
  writeFileSync(raw, r.audio)
  const pace = voicePaceOf(p.editor)
  const take = await paced(raw, pace, tmp, ctx.signal)
  // ElevenLabs timed the words at normal speed; a faster take moves every word earlier by the same factor.
  const timed = pace === 1 ? r.words : r.words.map((w) => ({ ...w, start: w.start / pace, end: w.end / pace }))
  const total = (await probeDurationMs(take)) / 1000
  // The alignment gives every spoken word; count them off per scene to find where each one starts and ends.
  const counts = group.map((c) => spokenWords(c.narration).length)
  const expected = counts.reduce((a, b) => a + b, 0)
  const scale = expected ? timed.length / expected : 1
  const ranges: { first: WordTiming | undefined; last: WordTiming | undefined; words: WordTiming[] }[] = []
  let at = 0
  for (const n of counts) {
    const from = Math.round(at * scale)
    at += n
    const to = Math.max(from, Math.round(at * scale))
    const words = timed.slice(from, to)
    ranges.push({ first: words[0], last: words[words.length - 1], words })
  }
  const bounds = [0]
  for (let k = 0; k < group.length - 1; k++) {
    const a = ranges[k].last?.end
    const b = ranges[k + 1].first?.start
    bounds.push(a != null && b != null ? (a + b) / 2 : (total * (k + 1)) / group.length)
  }
  bounds.push(total)
  const out: Segment[] = []
  for (let k = 0; k < group.length; k++) {
    const start = bounds[k]
    const end = Math.max(start + 0.3, bounds[k + 1])
    const file = join(tmp, `seg-${randomUUID()}.wav`)
    await cut(take, start, end, file, ctx.signal)
    const words = ranges[k].words.map((w) => ({ ...w, start: Math.max(0, w.start - start), end: Math.max(0, w.end - start) }))
    out.push({ clip: group[k], file, durationMs: Math.round((end - start) * 1000), words, estimated: false })
  }
  return out
}

function store(p: Project, s: Segment, voice: string, takeId: string, bytes: Buffer): void {
  const rel = `audio/${randomUUID()}.wav`
  const abs = assetAbsPath(p.id, rel)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, bytes)
  const asset = insertAsset({
    projectId: p.id,
    clipId: s.clip.id,
    kind: 'audio',
    provider: p.ttsProvider,
    model: p.ttsProvider === 'gemini' ? getSettings().geminiTtsModel : getSettings().elevenModel,
    prompt: s.clip.narration,
    localPath: rel,
    durationMs: s.durationMs,
    meta: { words: s.words, estimatedTimings: s.estimated, voice, take: takeId, ...(s.timedBy ? { timedBy: s.timedBy } : {}) }
  })
  emit.asset(asset)
  // Each piece already carries half of the pause on either side, so the pieces play back as the one take.
  const durationMs = Math.max(minVoicedClipMs(p.clipSec, p.editor), s.durationMs)
  // A new take starts untrimmed at the clip's start.
  const patch = { audioAssetId: asset.id, durationMs, voiceInMs: 0, voiceOutMs: null, voiceStartMs: 0 }
  patchClip(s.clip.id, patch)
  emit.clip({ clipId: s.clip.id, patch })
}

/** Voices the scenes that need it ("missing") or every scene ("all") as one continuous take. */
export function generateNarration(projectId: string, mode: 'missing' | 'all'): Job {
  const running = activeProjectJob(projectId, 'narration')
  if (running) return running
  const project = getProject(projectId)
  const targets = clipsOf(projectId).filter((c) => c.narration.trim() && (mode === 'all' || !c.audioAssetId))
  if (!targets.length) throw new Error('Tidak ada naskah narasi yang perlu disuarakan.')
  const job = insertJob({ projectId, kind: 'narration', provider: project.ttsProvider, payload: { mode, clipIds: targets.map((c) => c.id) } })
  emit.job(job)
  return runJob(job, 'tts', async (ctx) => {
    const p = getProject(projectId)
    const voice = p.ttsVoice || (p.ttsProvider === 'gemini' ? 'Charon' : '')
    if (p.ttsProvider === 'elevenlabs' && !voice) throw new Error('Pilih suara ElevenLabs dulu di langkah Ide cerita.')
    const clips = targets.map((c) => getClip(c.id)).filter((c) => c.narration.trim())
    const groups = parts(clips, p.ttsProvider)
    const tmp = join(dataDir(), 'tmp', `narration-${ctx.jobId}`)
    mkdirSync(tmp, { recursive: true })
    const takeId = randomUUID()
    try {
      let done = 0
      for (let g = 0; g < groups.length; g++) {
        const group = groups[g]
        // The whole take comes back in one answer, so the bar cannot move while waiting; say who it waits for.
        const from = p.ttsProvider === 'elevenlabs' ? 'ElevenLabs' : 'Google'
        ctx.progress(0.05 + 0.85 * (done / clips.length), `Menunggu suara dari ${from}${groups.length > 1 ? ` (bagian ${g + 1}/${groups.length})` : ''}`)
        const segments =
          p.ttsProvider === 'elevenlabs'
            ? await elevenTake(
                p,
                voice,
                group,
                { previous: groups[g - 1]?.map((c) => c.narration).join('\n\n'), next: groups[g + 1]?.map((c) => c.narration).join('\n\n') },
                tmp,
                ctx
              )
            : await geminiTake(p, voice, group, tmp, ctx, () =>
                ctx.progress(0.05 + 0.85 * ((done + group.length * 0.6) / clips.length), 'Menyinkronkan caption dengan Whisper')
              )
        ctx.progress(0.05 + 0.85 * ((done + group.length * 0.9) / clips.length), 'Memotong suara per adegan')
        if (segments.some((s) => hasPunchline(s.clip.narration))) ctx.progress(0.05 + 0.85 * ((done + group.length * 0.95) / clips.length), 'Memberi efek suara berat pada punchline')
        for (const s of segments) await bakePunchline(s, tmp, ctx.signal)
        for (const s of segments) store(p, s, voice, takeId, readFileSync(s.file))
        done += group.length
      }
      touchProject(projectId)
      return { message: `${clips.length} adegan disuarakan dalam satu rekaman` }
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
}

/**
 * Brings voiced scenes in line with a script edited afterwards, where that needs no new recording: when only
 * punctuation, capitals or vocal tags changed (narrationChange 'text'), the voice keeps its audio and timings,
 * remembers the new text as what it says, and its captions show the new spelling. Scenes whose words changed are
 * only counted, because their voice says something else and must be recorded again.
 */
export function syncNarrationText(projectId: string): { synced: number; record: number } {
  let synced = 0
  let record = 0
  for (const clip of clipsOf(projectId)) {
    const voice = getAsset(clip.audioAssetId)
    if (!voice || !clip.narration.trim()) continue
    const change = narrationChange(voice.prompt ?? '', clip.narration)
    if (change === 'words') record++
    if (change !== 'text') continue
    const words = retextWords(voice.meta.words ?? [], clip.narration)
    if (words) updateAssetMeta(voice.id, { ...voice.meta, words })
    updateAssetPrompt(voice.id, clip.narration.trim())
    const fresh = getAsset(voice.id)
    if (fresh) emit.asset(fresh)
    synced++
  }
  if (synced) touchProject(projectId)
  return { synced, record }
}

/**
 * Re-times caption words with the local Whisper model on each scene's audio: scenes whose timings are
 * estimates or came from an older Whisper method, or every Gemini-voiced scene with "all".
 */
export function syncCaptions(projectId: string, mode: 'stale' | 'all' = 'stale'): Job {
  const running = activeProjectJob(projectId, 'align')
  if (running) return running
  if (!whisperReady()) throw new Error('Model Whisper belum diunduh. Unduh dulu di Pengaturan, bagian Caption akurat.')
  const targets = clipsOf(projectId).filter((c) => {
    const a = getAsset(c.audioAssetId)
    return !!a && (mode === 'all' ? a.provider !== 'elevenlabs' : captionNeedsSync(a))
  })
  if (!targets.length) throw new Error('Semua caption sudah memakai waktu dari suara aslinya.')
  const job = insertJob({ projectId, kind: 'align', provider: 'whisper' })
  emit.job(job)
  return runJob(job, 'whisper', async (ctx) => {
    const project = getProject(projectId)
    const tmp = join(dataDir(), 'tmp', `align-${ctx.jobId}`)
    try {
      for (let i = 0; i < targets.length; i++) {
        ctx.progress(0.03 + 0.95 * (i / targets.length), `Menyinkronkan klip ${i + 1} dari ${targets.length}`)
        const asset = getAsset(getClip(targets[i].id).audioAssetId)
        if (!asset) continue
        const words = spokenWords(asset.prompt ?? targets[i].narration)
        if (!words.length) continue
        const seconds = (asset.durationMs ?? targets[i].durationMs) / 1000
        const timed = await timeScript(assetAbsPath(projectId, asset.localPath), words, project.language, seconds, tmp, ctx.signal)
        updateAssetMeta(asset.id, { ...asset.meta, words: timed, estimatedTimings: false, timedBy: WHISPER_TIMING })
        emit.asset(getAsset(asset.id)!)
      }
      return { message: `${targets.length} klip disinkronkan` }
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
}
