import { useRef, useState } from 'react'
import type { ThumbnailDesign } from '@shared/types'

interface History {
  past: ThumbnailDesign[]
  future: ThumbnailDesign[]
  group: string | null
  time: number
}

/** Keep gestures as one edit and separate histories for each project's two thumbnail formats. */
export function useThumbnailHistory(scope: string, design: ThumbnailDesign, write: (next: ThumbnailDesign) => void) {
  const histories = useRef(new Map<string, History>())
  const current = useRef(design)
  current.current = design
  const gesture = useRef<string | null>(null)
  const [, redraw] = useState(0)
  let history = histories.current.get(scope)
  if (!history) {
    history = { past: [], future: [], group: null, time: 0 }
    histories.current.set(scope, history)
  }
  const h = history
  const apply = (next: ThumbnailDesign): void => {
    current.current = next
    write(next)
    redraw((n) => n + 1)
  }
  const replace = (next: ThumbnailDesign, group?: string): void => {
    if (JSON.stringify(current.current) === JSON.stringify(next)) return
    const token = gesture.current ?? group ?? null
    const now = Date.now()
    if (!token || h.group !== token || (!gesture.current && now - h.time > 700) || h.future.length) {
      h.past.push(structuredClone(current.current))
      if (h.past.length > 80) h.past.shift()
    }
    h.future = []
    h.group = token
    h.time = now
    apply(next)
  }
  const undo = (): void => {
    const previous = h.past.pop()
    if (!previous) return
    h.future.push(structuredClone(current.current))
    h.group = null
    apply(previous)
  }
  const redo = (): void => {
    const next = h.future.pop()
    if (!next) return
    h.past.push(structuredClone(current.current))
    h.group = null
    apply(next)
  }
  return {
    replace, undo, redo,
    canUndo: h.past.length > 0,
    canRedo: h.future.length > 0,
    current,
    remember: (target: string, previous: ThumbnailDesign): void => {
      const other = histories.current.get(target) ?? { past: [], future: [], group: null, time: 0 }
      other.past.push(structuredClone(previous))
      if (other.past.length > 80) other.past.shift()
      other.future = []
      other.group = null
      histories.current.set(target, other)
      redraw((n) => n + 1)
    },
    begin: (): void => { gesture.current = crypto.randomUUID() },
    end: (): void => { gesture.current = null; h.group = null }
  }
}
