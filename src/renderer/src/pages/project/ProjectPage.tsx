import { useEffect, useState } from 'react'
import { Download, Smartphone } from 'lucide-react'
import { needsVisual } from '@shared/script'
import { hasAnimationVisual } from '@shared/animation'
import type { Step } from '@shared/types'
import { Button, IconButton, Spinner } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'
import { EditorStep } from './EditorStep'
import { ExportDialog } from './ExportDialog'
import { IdeaStep } from './IdeaStep'
import { ProjectHeader } from './ProjectHeader'
import { ScriptStep } from './ScriptStep'
import { ShortsDialog } from './ShortsDialog'
import { StoryboardStep } from './StoryboardStep'
import { ThumbnailStep } from './ThumbnailStep'
import { ClipperPage } from './clipper/ClipperPage'

export function ProjectPage({ id }: { id: string }) {
  const { load, unload, loaded, project, clips, assets } = useProject()
  const { toast, go } = useApp()
  const [exportOpen, setExportOpen] = useState(false)
  const [shortsOpen, setShortsOpen] = useState(false)

  useEffect(() => {
    let alive = true
    window.api.projects
      .get(id)
      .then((b) => alive && load(b))
      .catch((e) => {
        toast('error', errorText(e))
        go({ name: 'home' })
      })
    return () => {
      alive = false
      // Going straight to another project (e.g. a new Shorts) may load it before this save ends; leave it loaded.
      void useProject
        .getState()
        .flush()
        .then(() => {
          if (useProject.getState().project?.id === id) unload()
        })
    }
  }, [id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void useProject.getState().save()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!loaded || !project)
    return (
      <div className="flex h-full items-center justify-center gap-2 text-ink-2">
        <Spinner />
        Membuka proyek…
      </div>
    )

  // A Clipper project is one workspace around its source video, not the five steps of a written story.
  if (project.editor.clipper) return <ClipperPage />

  const done: Step[] = []
  if (clips.length) done.push(1)
  if (clips.length && !clips.some((c) => needsVisual(c) && !hasAnimationVisual(c, assets))) done.push(2)
  if (clips.length && clips.every((c) => c.imageAssetId || hasAnimationVisual(c, assets))) done.push(3)
  if (project.status === 'exported') done.push(4)

  return (
    <div className="flex h-full flex-col">
      <ProjectHeader
        doneSteps={done}
        right={
          project.step >= 4 ? (
            <div className="flex items-center gap-2">
              {/* An icon keeps the header from crowding the step bar on narrower windows. */}
              {project.aspectRatio === '16:9' && (
                <IconButton label="Buat Shorts / Reels dari video ini" size={44} onClick={() => setShortsOpen(true)}>
                  <Smartphone className="size-[18px]" />
                </IconButton>
              )}
              <Button variant="primary" icon={<Download className="size-[18px]" />} onClick={() => setExportOpen(true)}>
                Ekspor video
              </Button>
            </div>
          ) : undefined
        }
      />
      <div className="min-h-0 flex-1">
        {project.step === 1 && <IdeaStep />}
        {project.step === 2 && <ScriptStep />}
        {project.step === 3 && <StoryboardStep />}
        {project.step === 4 && <EditorStep />}
        {project.step === 5 && <ThumbnailStep />}
      </div>
      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
      <ShortsDialog open={shortsOpen} onClose={() => setShortsOpen(false)} />
    </div>
  )
}
