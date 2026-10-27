/**
 * Explainer layouts for "visual kreatif": pictures that carry a few words (a comparison, a labelled map, a
 * diagram). The visual plan writes the chosen layout and the words into the scene's visual prompt as
 * "Layout:" and "Text:" lines, so the user can read and edit them like the other lines and the image prompt
 * (generation.ts clipPrompt) can tell a picture that should show words from one that must not.
 */

export type VisualLayout = 'scene' | 'comparison' | 'map' | 'diagram'

export const VISUAL_LAYOUTS: { id: VisualLayout; label: string; when: string; composition: string }[] = [
  {
    id: 'scene',
    label: 'Adegan biasa',
    when: 'a story moment, a person doing something, a place or a mood',
    composition: ''
  },
  {
    id: 'comparison',
    label: 'Perbandingan',
    when: 'the narration compares or contrasts two things (before/after, normal vs extreme, myth vs fact, two places, two eras)',
    composition:
      'Side-by-side comparison: two large framed picture panels standing left and right like exhibition boards, each panel showing one side of the comparison, with a white label sign on top of each panel. A recurring character or a narrator figure may stand between them pointing at both.'
  },
  {
    id: 'map',
    label: 'Peta',
    when: 'the narration names where something is, how far it reached, a route, a border or a region of the real world',
    composition:
      'Explainer map: a clean, recognizable map of the real region with the relevant area clearly highlighted (shading, outline or arrows), plus one rounded white callout box with the label. A recurring character or a narrator figure may stand at the side pointing at the highlighted area.'
  },
  {
    id: 'diagram',
    label: 'Diagram',
    when: 'the narration explains a process, a cause and its effect, steps, a timeline, sizes or numbers',
    composition:
      'Explainer diagram: a simple infographic with two to four clear parts connected by bold arrows or placed along a line, each part with a short label. A recurring character or a narrator figure may present it.'
  }
]

export function layoutOf(id: string): (typeof VISUAL_LAYOUTS)[number] | undefined {
  return VISUAL_LAYOUTS.find((l) => l.id === id)
}

/** The words a picture should show, from its "Text:" line (quoted labels); empty for a picture without text. */
export function textLabels(visualPrompt: string): string[] {
  const line = visualPrompt.match(/^\s*text\s*:(.*)$/im)?.[1] ?? ''
  const quoted = [...line.matchAll(/"([^"]+)"/g)].map((m) => m[1].trim()).filter(Boolean)
  return quoted.length ? quoted : line.split(/[;|]/).map((s) => s.trim()).filter(Boolean)
}

/** The "Text:" line for a picture's labels. */
export function textLine(labels: string[]): string {
  return `Text: ${labels.map((l) => `"${l.replace(/"/g, "'")}"`).join('; ')}`
}

/**
 * What the image model is told about the words: written exactly, large and clean, nothing else written, and
 * away from the bottom of the frame where the captions go.
 */
export function labelRule(labels: string[]): string {
  return (
    `Readable text: show exactly these words and no other writing, each spelled exactly as given (keep accents and capitals): ${labels.map((l) => `"${l}"`).join(', ')}. ` +
    'Large, bold, clean sans-serif lettering on plain label signs or callout boxes, high contrast, easy to read on a phone. ' +
    'Keep the bottom fifth of the frame free of text, the subtitles go there.'
  )
}
