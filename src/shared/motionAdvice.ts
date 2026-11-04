import type { CameraPresetId, Clip, MotionStrength, Project } from './types'
import { creativeVideoRevision } from './videoCreative'

export const PRODUCT_CAMERA_PRESETS: CameraPresetId[] = ['zoomin', 'zoomout', 'panleft', 'panright', 'static']

export interface MotionAdvice {
  recommended: 'local' | 'gflow'
  local: { reason: string; cameraPreset: CameraPresetId; motionStrength: MotionStrength }
  gflow: { reason: string; prompt: string }
}

/** Protect the selected picture and brief without invalidating advice for unrelated picture edits. */
export function motionAdviceRevision(project: Project, clip: Clip, shotId: string | null): string {
  const target = shotId === null ? clip : clip.shots.find((s) => s.id === shotId)
  return JSON.stringify([project.id, project.styleId, project.aspectRatio, project.editor.affiliate,
    creativeVideoRevision(clip, shotId), target?.cameraPreset, target?.motionStrength, target?.cameraFocus,
    target?.cropPos, target?.videoAssetId, clip.shots.map((s) => s.id)])
}
