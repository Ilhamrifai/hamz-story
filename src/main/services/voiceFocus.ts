// RNNoise's voice model also preserves laughter. Its verified weights are downloaded once; user audio stays local.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { CLIPPER_LOUDNESS, VOICE_FOCUS_DELAY_SAMPLES, VOICE_FOCUS_STRENGTHS, type VoiceFocusStrength } from '@shared/clipper'
import { runFfmpeg } from '../exporter'
import { dataDir } from '../paths'

const MODEL = {
  url: 'https://raw.githubusercontent.com/GregorR/rnnoise-models/master/leavened-quisling-2018-08-31/lq.rnnn',
  bytes: 297041,
  sha256: '1957528b752799fddf06270bc5469af7cf54c3badc358544ae2abed730943ff9'
}

async function modelPath(signal: AbortSignal): Promise<string> {
  const out = join(dataDir(), 'models', 'voice-focus-lq.rnnn')
  const valid = (bytes: Buffer): boolean => bytes.length === MODEL.bytes && createHash('sha256').update(bytes).digest('hex') === MODEL.sha256
  if (existsSync(out) && valid(readFileSync(out))) return out
  const response = await fetch(MODEL.url, { signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]) }).catch(() => null)
  if (signal.aborted) throw new Error('Dibatalkan')
  if (!response?.ok || !response.body) throw new Error('Model Fokus suara belum bisa diunduh (300 KB). Periksa internet lalu coba lagi.')
  const chunks: Buffer[] = []
  let received = 0
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    received += chunk.length
    if (received > MODEL.bytes) throw new Error('Ukuran model Fokus suara tidak sesuai. Coba lagi.')
    chunks.push(Buffer.from(chunk))
  }
  const bytes = Buffer.concat(chunks)
  if (!valid(bytes)) throw new Error('Model Fokus suara tidak utuh. Coba lagi.')
  signal.throwIfAborted()
  mkdirSync(dirname(out), { recursive: true })
  const part = `${out}.${randomUUID()}.part`
  try { writeFileSync(part, bytes); renameSync(part, out) } finally { rmSync(part, { force: true }) }
  return out
}

export async function focusVoice(input: string, output: string, startMs: number, endMs: number, strength: VoiceFocusStrength, signal: AbortSignal, progress: (fraction: number, message: string) => void): Promise<void> {
  progress(0.03, 'Menyiapkan model suara lokal (unduh 300 KB sekali saja)')
  const model = await modelPath(signal)
  const sec = (endMs - startMs) / 1000
  const samples = Math.round((endMs - startMs) * 48)
  const mix = VOICE_FOCUS_STRENGTHS.find((s) => s.id === strength)!.mix
  // Run from the model's folder so Windows drive separators never enter an FFmpeg filter expression.
  const filter = `aresample=48000,arnndn=m=voice-focus-lq.rnnn:mix=${mix},atrim=start_sample=${VOICE_FOCUS_DELAY_SAMPLES},asetpts=PTS-STARTPTS,loudnorm=I=${CLIPPER_LOUDNESS}:LRA=11:TP=-1.5,aresample=48000,apad=whole_len=${samples},atrim=end_sample=${samples},asetpts=N/SR/TB`
  try {
    await runFfmpeg(['-ss', (startMs / 1000).toFixed(3), '-t', sec.toFixed(3), '-i', input, '-vn', '-af', filter, '-ac', '2', '-c:a', 'pcm_s16le', output], dirname(model), signal, sec, (f) => progress(0.08 + f * 0.88, `Memfokuskan suara ${Math.round(f * 100)}%`))
  } catch (error) { rmSync(output, { force: true }); throw error }
  signal.throwIfAborted()
}
