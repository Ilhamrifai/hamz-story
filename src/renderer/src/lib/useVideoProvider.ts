import { useEffect, useState } from 'react'
import type { VideoProvider } from '@shared/types'

/** Who makes AI videos (Settings › Gambar dan video), for the storyboard to name the right service and cost. */
export function useVideoProvider(): { provider: VideoProvider; gflowModel: string } {
  const [v, setV] = useState<{ provider: VideoProvider; gflowModel: string }>({ provider: 'higgsfield', gflowModel: 'veo-fast' })
  useEffect(() => {
    void window.api.settings.get().then((s) => setV({ provider: s.videoProvider, gflowModel: s.gflowModel }))
  }, [])
  return v
}
