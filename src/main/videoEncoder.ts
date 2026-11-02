import { execFile } from 'node:child_process'
import { availableParallelism } from 'node:os'

export interface VideoEncoder {
  codec: 'libx264' | 'h264_nvenc' | 'h264_qsv' | 'h264_amf'
  label: string
  args: string[]
}

// Bound workers independently of the number of inputs; decoder threads are still limited per input.
const ENCODER_THREADS = Math.min(8, Math.max(1, availableParallelism() - 2))
export const SEGMENT_THREADS = Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2)))

export function cpuVideoEncoder(resolution: number): VideoEncoder {
  return {
    codec: 'libx264',
    label: 'CPU',
    args: ['-c:v', 'libx264', '-threads', String(ENCODER_THREADS), '-preset', 'fast', '-crf', resolution === 2160 ? '20' : '19', '-pix_fmt', 'yuv420p']
  }
}

/** Segments are encoded again in the final pass, so keep their compression quality higher. */
export function segmentVideoEncoder(encoder: VideoEncoder): VideoEncoder {
  if (encoder.codec === 'libx264') return {
    codec: 'libx264', label: 'CPU',
    args: ['-c:v', 'libx264', '-threads', String(SEGMENT_THREADS), '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p']
  }
  return {
    ...encoder,
    args: encoder.args.map((arg, i, args) => {
      if (['-cq', '-global_quality', '-qp_i', '-qp_p'].includes(args[i - 1])) return '17'
      if (args[i - 1] === '-qp_b') return '19'
      return arg
    })
  }
}

/** A listed codec can still fail without its GPU or driver, so test a real session at the output size. */
export async function chooseVideoEncoder(
  ffmpeg: string,
  cwd: string,
  signal: AbortSignal,
  size: { w: number; h: number },
  fps: number,
  hardware = true,
  stage: 'final' | 'segment' = 'final'
): Promise<VideoEncoder> {
  signal.throwIfAborted()
  if (hardware) {
    const q = size.w >= 3840 || size.h >= 3840 ? '20' : '19'
    const candidates: VideoEncoder[] = [
      {
        codec: 'h264_nvenc', label: 'NVIDIA',
        args: ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', q, '-b:v', '0', '-profile:v', 'high', '-pix_fmt', 'nv12']
      },
      {
        codec: 'h264_qsv', label: 'Intel Quick Sync',
        args: ['-c:v', 'h264_qsv', '-preset', 'medium', '-global_quality', q, '-look_ahead', '0', '-profile:v', 'high', '-pix_fmt', 'nv12']
      },
      {
        codec: 'h264_amf', label: 'AMD',
        args: ['-c:v', 'h264_amf', '-usage', 'transcoding', '-quality', 'balanced', '-rc', 'cqp', '-qp_i', q, '-qp_p', q, '-qp_b', String(+q + 2), '-profile:v', 'high', '-pix_fmt', 'nv12']
      }
    ]
    for (const candidate of candidates) {
      const encoder = stage === 'segment' ? segmentVideoEncoder(candidate) : candidate
      const works = await new Promise<boolean>((resolve) => {
        execFile(ffmpeg, [
          '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=black:s=${size.w}x${size.h}:r=${fps}`,
          '-frames:v', '12', '-an', ...encoder.args, '-f', 'null', '-'
        ], { cwd, windowsHide: true, signal, timeout: 12000 }, (error) => resolve(!error))
      })
      signal.throwIfAborted()
      if (works) return encoder
    }
  }
  const cpu = cpuVideoEncoder(Math.min(size.w, size.h))
  return stage === 'segment' ? segmentVideoEncoder(cpu) : cpu
}
