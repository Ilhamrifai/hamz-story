/** Google Flow through gflow-cli: its video models and lengths, shared by Settings, the storyboard and the main process. */

export const GFLOW_MODELS: { id: string; label: string; note: string }[] = [
  { id: 'veo-fast', label: 'Veo Fast', note: 'Veo 3.1 Fast: cepat dan hemat kredit, cocok untuk banyak klip.' },
  { id: 'veo-lite', label: 'Veo Lite', note: 'Veo 3.1 Lite: paling hemat kredit, kualitas sedikit di bawah Fast.' },
  { id: 'veo-quality', label: 'Veo Quality', note: 'Veo 3.1 Quality: paling bagus, kreditnya paling banyak.' },
  { id: 'omni-flash', label: 'Omni Flash', note: 'Omni 1.1 Flash: butuh langganan Google AI berbayar.' }
]

export function gflowModel(id: string | undefined): { id: string; label: string; note: string } {
  return GFLOW_MODELS.find((m) => m.id === id) ?? GFLOW_MODELS[0]
}

/** Veo lengths Flow offers. */
export const GFLOW_DURATIONS = [4, 6, 8] as const

/** The shortest Flow length that covers `seconds`, or the longest when none does (the clip end then cuts it). */
export function gflowDuration(seconds: number): number {
  return GFLOW_DURATIONS.find((d) => d >= seconds - 0.05) ?? GFLOW_DURATIONS[GFLOW_DURATIONS.length - 1]
}
