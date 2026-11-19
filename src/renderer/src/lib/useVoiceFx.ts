import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { getVoiceFx, type VoiceFxId } from '@shared/voiceFx'
import { errorText } from './format'

/** Whether the effect files are being made, for the inspector to say so (the editor drives the work). */
export const useVoiceFxState = create<{ preparing: boolean; error: string | null }>(() => ({ preparing: false, error: null }))

/**
 * The preview's voice URLs with the project's narrator effect: the main process renders each voice once (cached)
 * and the preview plays those files, the same ones the export mixes. Empty while natural or still rendering, so
 * the preview keeps playing the plain voices meanwhile.
 */
export function useVoiceFxUrls(projectId: string | undefined, fx: VoiceFxId | undefined, voiceIds: string[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const key = [...voiceIds].sort().join(',')
  useEffect(() => {
    if (!projectId || !getVoiceFx(fx).filter) {
      setUrls({})
      useVoiceFxState.setState({ preparing: false, error: null })
      return
    }
    let alive = true
    useVoiceFxState.setState({ preparing: true, error: null })
    window.api.voiceFx
      .prepare(projectId, fx)
      .then((u) => {
        if (!alive) return
        setUrls(u)
        useVoiceFxState.setState({ preparing: false })
      })
      .catch((e) => alive && useVoiceFxState.setState({ preparing: false, error: errorText(e) }))
    return () => {
      alive = false
    }
  }, [projectId, fx, key])
  return urls
}
