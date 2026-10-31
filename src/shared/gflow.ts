/** Google Flow models and durations shared by Settings, the storyboard and both local backends. */

export const GFLOW_MODELS: { id: string; label: string; note: string }[] = [
  { id: 'veo-fast', label: 'Veo Fast', note: 'Veo 3.1 Fast: cepat dan hemat kredit, cocok untuk banyak klip.' },
  { id: 'veo-lite', label: 'Veo Lite', note: 'Veo 3.1 Lite: paling hemat kredit, kualitas sedikit di bawah Fast.' },
  { id: 'veo-quality', label: 'Veo Quality', note: 'Veo 3.1 Quality: paling bagus, kreditnya paling banyak.' },
  { id: 'omni-flash', label: 'Omni Flash', note: 'Omni 1.1 Flash: butuh langganan Google AI berbayar.' }
]

export function gflowModel(id: string | undefined): { id: string; label: string; note: string } {
  return GFLOW_MODELS.find((m) => m.id === id) ?? GFLOW_MODELS[0]
}

/** Variable durations supported by the legacy CLI; the browser UI fixes Veo at 8 seconds. */
export const GFLOW_DURATIONS = [4, 6, 8] as const

/** The shortest Flow length that covers `seconds`, or the longest when none does (the clip end then cuts it). */
export function gflowDuration(seconds: number, model?: string, backend: 'flow-skill' | 'gflow-cli' = 'flow-skill'): number {
  if (model === 'veo-lite' || (backend === 'flow-skill' && model !== 'omni-flash')) return 8
  const durations = model === 'omni-flash' ? [4, 6, 8, 10] : GFLOW_DURATIONS
  return durations.find((d) => d >= seconds - 0.05) ?? durations[durations.length - 1]
}

export const FLOW_SKILL_MODELS: Record<string, string> = {
  'veo-fast': 'Veo 3.1 - Fast',
  'veo-lite': 'Veo 3.1 - Lite',
  'veo-quality': 'Veo 3.1 - Quality',
  'omni-flash': 'Omni 1.1 Flash'
}

export const FLOW_SKILL_IMAGE_MODELS: Record<string, string> = {
  'nano-banana-2': 'Nano Banana 2.1',
  'nano-banana-pro': 'Nano Banana Pro',
  'nano-banana-lite': 'Nano Banana 2 Lite'
}
