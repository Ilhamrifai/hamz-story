import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { nativeImage } from 'electron'
import type { InferenceSession } from 'onnxruntime-node'
import type { Asset } from '@shared/types'
import { emit } from './events'
import { assetAbsPath, dataDir } from './paths'
import { getAsset, insertAsset } from './repo'
import { assetDataUrl } from './thumbnail'

// U²-NetP, Apache-2.0. The rembg release also publishes MD5 8e83ca70e441ab06c318d82300c84806.
const MODEL = {
  url: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx',
  sha256: '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8',
  bytes: 4_574_861
}
let modelPromise: Promise<string> | null = null
let sessionPromise: Promise<InferenceSession> | null = null
const pending = new Map<string, Promise<Asset>>()
let queue = Promise.resolve()

async function modelPath(report: (p: number) => void): Promise<string> {
  if (modelPromise) return modelPromise
  modelPromise = (async () => {
    const out = join(dataDir(), 'models', 'u2netp.onnx')
    const valid = (bytes: Buffer): boolean => bytes.length === MODEL.bytes && createHash('sha256').update(bytes).digest('hex') === MODEL.sha256
    if (existsSync(out) && valid(readFileSync(out))) return out
    report(1)
    const response = await fetch(MODEL.url, { signal: AbortSignal.timeout(120_000) })
    if (!response.ok || !response.body) throw new Error('Model hapus latar belum bisa diunduh. Periksa koneksi lalu coba lagi.')
    const chunks: Buffer[] = []
    let received = 0
    for await (const chunk of response.body) {
      received += chunk.length
      if (received > MODEL.bytes) throw new Error('Ukuran model hapus latar tidak sesuai.')
      chunks.push(Buffer.from(chunk))
      report(Math.round(received / MODEL.bytes * 25))
    }
    const bytes = Buffer.concat(chunks)
    if (!valid(bytes)) throw new Error('Model hapus latar tidak utuh. Coba unduh ulang.')
    mkdirSync(dirname(out), { recursive: true })
    const part = `${out}.${randomUUID()}.part`
    try {
      writeFileSync(part, bytes)
      renameSync(part, out)
    } finally {
      rmSync(part, { force: true })
    }
    return out
  })()
  try { return await modelPromise } catch (error) { modelPromise = null; throw error }
}

async function session(file: string): Promise<InferenceSession> {
  if (!sessionPromise) sessionPromise = (async () => {
    const ort = await import('onnxruntime-node')
    if (process.platform === 'win32') {
      try {
        return await ort.InferenceSession.create(file, {
          executionProviders: ['dml', 'cpu'], executionMode: 'sequential', enableMemPattern: false,
          intraOpNumThreads: 2, interOpNumThreads: 1, logSeverityLevel: 3
        })
      } catch { /* Drivers without DirectML still have the CPU provider. */ }
    }
    return ort.InferenceSession.create(file, { executionProviders: ['cpu'], intraOpNumThreads: 2, interOpNumThreads: 1, logSeverityLevel: 3 })
  })()
  try { return await sessionPromise } catch (error) { sessionPromise = null; throw error }
}

/** Preserve the source asset and its alpha; every result is a separate transparent PNG. */
async function cutout(assetId: string): Promise<Asset> {
  const source = getAsset(assetId)
  if (!source || !['image', 'thumbnail', 'overlay', 'video'].includes(source.kind)) throw new Error('Pilih gambar yang ingin dihapus latarnya.')
  const report = (done: number): void => emit.progress({ projectId: source.projectId, task: 'thumbnailCutout', done, total: 100 })
  const image = source.kind === 'video' ? nativeImage.createFromDataURL(await assetDataUrl(assetId)) : nativeImage.createFromPath(assetAbsPath(source.projectId, source.localPath))
  if (image.isEmpty()) throw new Error('Gambar tidak bisa dibaca.')
  const { width, height } = image.getSize()
  if (width * height > 25_000_000) throw new Error('Gambar terlalu besar. Pakai gambar maksimal 25 megapiksel.')
  const model = await modelPath(report)
  report(30)
  const ort = await import('onnxruntime-node')
  const small = image.resize({ width: 320, height: 320, quality: 'best' }).toBitmap()
  const input = new Float32Array(3 * 320 * 320)
  const mean = [0.485, 0.456, 0.406]
  const std = [0.229, 0.224, 0.225]
  let maximum = 1
  for (let p = 0; p < 320 * 320; p++) for (let c = 0; c < 3; c++) {
    maximum = Math.max(maximum, Math.min(255, small[p * 4 + 2 - c] * 255 / Math.max(1, small[p * 4 + 3])))
  }
  for (let p = 0; p < 320 * 320; p++) for (let c = 0; c < 3; c++) {
    const rgb = Math.min(255, small[p * 4 + 2 - c] * 255 / Math.max(1, small[p * 4 + 3]))
    input[c * 320 * 320 + p] = (rgb / maximum - mean[c]) / std[c]
  }
  report(45)
  let engine = await session(model)
  const tensor = new ort.Tensor('float32', input, [1, 3, 320, 320])
  let output: Record<string, import('onnxruntime-node').Tensor>
  try {
    output = await engine.run({ [engine.inputNames[0]]: tensor })
  } catch {
    await engine.release()
    sessionPromise = ort.InferenceSession.create(model, { executionProviders: ['cpu'], intraOpNumThreads: 2, interOpNumThreads: 1 })
    engine = await sessionPromise
    output = await engine.run({ [engine.inputNames[0]]: tensor })
  }
  const mask = output[engine.outputNames[0]].data as Float32Array
  let lo = Infinity
  let hi = -Infinity
  for (const v of mask) { lo = Math.min(lo, v); hi = Math.max(hi, v) }
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi - lo < 0.00001) throw new Error('Objek belum terdeteksi. Coba gambar dengan objek yang lebih jelas.')
  report(85)
  const bitmap = Buffer.alloc(320 * 320 * 4)
  for (let p = 0; p < 320 * 320; p++) {
    const alpha = Math.round(Math.max(0, Math.min(1, (mask[p] - lo) / (hi - lo))) * 255)
    bitmap.fill(alpha, p * 4, p * 4 + 3)
    bitmap[p * 4 + 3] = 255
  }
  const largeMask = nativeImage.createFromBitmap(bitmap, { width: 320, height: 320 })
    .resize({ width, height, quality: 'best' }).toBitmap()
  const original = image.toBitmap()
  for (let p = 0; p < width * height; p++) {
    const alpha = largeMask[p * 4] / 255
    // Electron bitmaps are premultiplied BGRA; scale RGB with alpha to avoid dark fringes.
    for (let c = 0; c < 4; c++) original[p * 4 + c] = Math.round(original[p * 4 + c] * alpha)
  }
  const rel = `images/${randomUUID()}-cutout.png`
  const file = assetAbsPath(source.projectId, rel)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, nativeImage.createFromBitmap(original, { width, height }).toPNG())
  const asset = insertAsset({ projectId: source.projectId, kind: 'image', provider: 'local', localPath: rel, width, height,
    prompt: `Tanpa latar · ${source.prompt ?? 'gambar'}`, meta: { cutoutSourceId: source.id, cutoutModel: 'u2netp-v1' } })
  emit.asset(asset)
  report(100)
  return asset
}

export function removeThumbnailBackground(assetId: string): Promise<Asset> {
  const existing = pending.get(assetId)
  if (existing) return existing
  // DirectML does not allow overlapping Run calls on the same session.
  const task = queue.then(() => cutout(assetId)).finally(() => pending.delete(assetId))
  queue = task.then(() => {}, () => {})
  pending.set(assetId, task)
  return task
}
