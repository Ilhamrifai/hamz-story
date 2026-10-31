import { useEffect, useState } from 'react'
import type { AppSettings, VideoProvider } from '@shared/types'

/** Who makes AI videos (Settings › Gambar dan video), for the storyboard to name the right service and cost. */
type VideoSource = { provider: VideoProvider; gflowModel: string; gflowBackend: AppSettings['gflowBackend'] }

export function useVideoProvider(): VideoSource {
  const [v, setV] = useState<VideoSource>({ provider: 'higgsfield', gflowModel: 'veo-fast', gflowBackend: 'flow-skill' })
  useEffect(() => {
    void window.api.settings.get().then((s) => setV({ provider: s.videoProvider, gflowModel: s.gflowModel, gflowBackend: s.gflowBackend }))
  }, [])
  return v
}
