import { readCartoonPlan } from '@shared/cartoon'
import type { CartoonRenderer } from './engine'
import { makeExportEngine } from './smooth'

// Entry point of the hidden export window. It has no preload and no IPC: the main process drives it with
// executeJavaScript and takes back one JPEG per frame.
let engine: CartoonRenderer | null = null

declare global {
  interface Window {
    __cartoon: {
      load(plan: unknown, duration: number, width: number, height: number): boolean
      frame(t: number): string
    }
  }
}

window.__cartoon = {
  load(plan, duration, width, height) {
    engine?.dispose()
    // Validated again here: this window must not trust that its caller checked the plan.
    engine = makeExportEngine(readCartoonPlan(plan, duration), width, height)
    return true
  },
  frame(t) {
    if (!engine) throw new Error('not loaded')
    engine.renderAt(t)
    return engine.output.toDataURL('image/jpeg', 0.95)
  }
}
