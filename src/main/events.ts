import { BrowserWindow } from 'electron'
import { EVENTS } from '@shared/api'
import type { Asset, CharacterPatchEvent, ClipPatchEvent, Job, TaskProgress, UpscalerStatus, WhisperStatus } from '@shared/types'
import { isIsolatedRenderer } from './isolatedRenderer'

function send(channel: string, payload: unknown): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed() && !isIsolatedRenderer(w.webContents)) w.webContents.send(channel, payload)
  }
}

export const emit = {
  job: (job: Job): void => send(EVENTS.job, job),
  clip: (e: ClipPatchEvent): void => send(EVENTS.clip, e),
  character: (e: CharacterPatchEvent): void => send(EVENTS.character, e),
  asset: (asset: Asset): void => send(EVENTS.asset, asset),
  whisper: (status: WhisperStatus): void => send(EVENTS.whisper, status),
  upscaler: (status: UpscalerStatus): void => send(EVENTS.upscaler, status),
  progress: (p: TaskProgress): void => send(EVENTS.progress, p)
}
