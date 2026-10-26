import { useEffect, useState } from 'react'
import type { TaskProgress } from '@shared/types'
import { mmss } from './format'

/**
 * A running clock ("1:12") while `active`, from `startedAt` (e.g. a job's creation time, so it survives leaving
 * the page) or from when it became active. A spinner alone looks frozen during a minutes-long AI request and
 * people press again, spending quota twice; a ticking clock shows it is still going.
 */
export function useElapsed(active: boolean, startedAt?: number | null): string | null {
  const [now, setNow] = useState(() => Date.now())
  const [start, setStart] = useState<number | null>(null)
  useEffect(() => {
    if (!active) return setStart(null)
    setStart(startedAt ?? Date.now())
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [active, startedAt])
  return active && start != null ? mmss(now - start) : null
}

/** How many scenes have visuals so far while "Buat visual" runs in batches; null before the first report. */
export function useVisualsProgress(projectId: string | undefined, active: boolean, task: TaskProgress['task'] = 'visuals'): TaskProgress | null {
  const [p, setP] = useState<TaskProgress | null>(null)
  useEffect(() => {
    if (!active) return setP(null)
    return window.api.on.progress((e) => {
      if (e.projectId === projectId && e.task === task) setP(e)
    })
  }, [projectId, active, task])
  return active ? p : null
}

/** "Visual 20/55 · 1:12", or "Menyusun visual · 0:08" before the first batch reports. */
export function visualsLabel(p: TaskProgress | null, elapsed: string | null): string {
  const clock = elapsed ? ` · ${elapsed}` : ''
  return p && p.total > 1 ? `Visual ${p.done}/${p.total}${clock}` : `Menyusun visual${clock}`
}
