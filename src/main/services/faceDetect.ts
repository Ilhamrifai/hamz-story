// Face detection for the Clipper's "camera follows the face": YuNet (OpenCV Zoo, MIT licence), a 230 KB model run on
// the processor with the ONNX runtime the thumbnail cut-out already ships. Chromium's own FaceDetector is not
// implemented in Electron on Windows, and a clip needs only a few looks per second, which this does in milliseconds.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { InferenceSession } from 'onnxruntime-node'
import type { FaceBox } from '@shared/clipper'
import { dataDir } from '../paths'

const MODEL = {
  url: 'https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx',
  sha256: '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4',
  bytes: 232_589
}

/** The model takes a square picture of this size; frames are fitted into its top-left corner. */
export const FACE_INPUT = 640
const STRIDES = [8, 16, 32]
/** Weaker candidates are dropped before overlapping boxes are merged; the caller applies its own, stricter bar. */
const MIN_SCORE = 0.5

let modelPromise: Promise<string> | null = null
let sessionPromise: Promise<InferenceSession> | null = null

/** The model file, downloaded once and checked against its SHA-256 every time it is loaded. */
async function modelPath(): Promise<string> {
  modelPromise ??= (async () => {
    const out = join(dataDir(), 'models', 'face-yunet.onnx')
    const valid = (bytes: Buffer): boolean => bytes.length === MODEL.bytes && createHash('sha256').update(bytes).digest('hex') === MODEL.sha256
    if (existsSync(out) && valid(readFileSync(out))) return out
    const response = await fetch(MODEL.url, { signal: AbortSignal.timeout(60_000) }).catch(() => null)
    if (!response?.ok || !response.body) throw new Error('Model pendeteksi wajah belum bisa diunduh (230 KB). Periksa koneksi internet lalu coba lagi.')
    const chunks: Buffer[] = []
    let received = 0
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      received += chunk.length
      if (received > MODEL.bytes) throw new Error('Ukuran model pendeteksi wajah tidak sesuai.')
      chunks.push(Buffer.from(chunk))
    }
    const bytes = Buffer.concat(chunks)
    if (!valid(bytes)) throw new Error('Model pendeteksi wajah tidak utuh. Coba lagi.')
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
  try {
    return await modelPromise
  } catch (error) {
    modelPromise = null
    throw error
  }
}

async function session(): Promise<InferenceSession> {
  sessionPromise ??= (async () => {
    const file = await modelPath()
    const ort = await import('onnxruntime-node')
    return ort.InferenceSession.create(file, { executionProviders: ['cpu'], intraOpNumThreads: 2, interOpNumThreads: 1, logSeverityLevel: 3 })
  })()
  try {
    return await sessionPromise
  } catch (error) {
    sessionPromise = null
    throw error
  }
}

/** Makes the model ready (downloading it on first use), so a caller can report that step on its own. */
export async function prepareFaceModel(): Promise<void> {
  await session()
}

function overlap(a: FaceBox, b: FaceBox): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  if (w <= 0 || h <= 0) return 0
  return (w * h) / (a.w * a.h + b.w * b.h - w * h)
}

/**
 * Faces in one frame. `bgr` is FACE_INPUT × FACE_INPUT pixels of 8-bit blue, green, red (as FFmpeg's bgr24 writes
 * them), with the picture in the top-left `content` pixels and anything else around it. Boxes come back as fractions
 * of that picture.
 */
export async function detectFaces(bgr: Buffer, content: { w: number; h: number }): Promise<FaceBox[]> {
  const pixels = FACE_INPUT * FACE_INPUT
  if (bgr.length !== pixels * 3) throw new Error('Frame untuk deteksi wajah berukuran salah.')
  const engine = await session()
  const ort = await import('onnxruntime-node')
  // Planar blue, green, red at 0 to 255: what the model was exported to take, with no scaling.
  const input = new Float32Array(pixels * 3)
  for (let p = 0; p < pixels; p++) {
    input[p] = bgr[p * 3]
    input[pixels + p] = bgr[p * 3 + 1]
    input[pixels * 2 + p] = bgr[p * 3 + 2]
  }
  const out = await engine.run({ [engine.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, FACE_INPUT, FACE_INPUT]) })
  const found: FaceBox[] = []
  for (const stride of STRIDES) {
    const cls = out[`cls_${stride}`]?.data as Float32Array | undefined
    const obj = out[`obj_${stride}`]?.data as Float32Array | undefined
    const box = out[`bbox_${stride}`]?.data as Float32Array | undefined
    const cols = FACE_INPUT / stride
    if (!cls || !obj || !box || cls.length !== cols * cols) throw new Error('Model pendeteksi wajah memberi keluaran yang tidak dikenal.')
    // One candidate per grid cell: the box centre is an offset from the cell, its size the exponent of the output.
    for (let k = 0; k < cols * cols; k++) {
      const score = Math.sqrt(Math.min(1, Math.max(0, cls[k])) * Math.min(1, Math.max(0, obj[k])))
      if (score < MIN_SCORE) continue
      const w = Math.exp(box[k * 4 + 2]) * stride
      const h = Math.exp(box[k * 4 + 3]) * stride
      const x = ((k % cols) + box[k * 4]) * stride - w / 2
      const y = (Math.floor(k / cols) + box[k * 4 + 1]) * stride - h / 2
      found.push({ x: x / content.w, y: y / content.h, w: w / content.w, h: h / content.h, score })
    }
  }
  // Neighbouring cells report the same face; the strongest of each overlapping group stays.
  found.sort((a, b) => b.score - a.score)
  const faces: FaceBox[] = []
  for (const f of found) if (!faces.some((k) => overlap(k, f) > 0.3)) faces.push(f)
  return faces
}
