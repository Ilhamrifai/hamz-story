/**
 * Explainer layouts for "visual kreatif": pictures that carry a few words (a comparison, a labelled map, a
 * diagram). The visual plan writes the chosen layout and the words into the scene's visual prompt as
 * "Layout:" and "Text:" lines, so the user can read and edit them like the other lines and the image prompt
 * (generation.ts clipPrompt) can tell a picture that should show words from one that must not.
 */

export type VisualLayout =
  | 'scene'
  | 'comparison'
  | 'map'
  | 'diagram'
  | 'scale'
  | 'timeline'
  | 'bigNumber'
  | 'cutaway'
  | 'iceberg'
  | 'exploded'
  | 'ranking'
  | 'evidenceBoard'

/**
 * `hint` is the menu note in the Storyboard. Every composition stays within one picture and at most three short
 * labels (labelRule), because image models misspell or invent words as soon as a layout needs more writing.
 */
export const VISUAL_LAYOUTS: { id: VisualLayout; label: string; hint: string; when: string; composition: string }[] = [
  {
    id: 'scene',
    label: 'Adegan biasa',
    hint: 'Gambar cerita tanpa teks.',
    when: 'a story moment, a person doing something, a place or a mood',
    composition: ''
  },
  {
    id: 'comparison',
    label: 'Perbandingan',
    hint: 'Dua panel kiri dan kanan.',
    when: 'the narration compares or contrasts two things (before/after, normal vs extreme, myth vs fact, two places, two eras)',
    composition:
      'Side-by-side comparison: two large framed picture panels standing left and right like exhibition boards, each panel showing one side of the comparison, with a white label sign on top of each panel. A recurring character or a narrator figure may stand between them pointing at both.'
  },
  {
    id: 'map',
    label: 'Peta',
    hint: 'Wilayah nyata yang disorot.',
    when: 'the narration names where something is, how far it reached, a route, a border or a region of the real world',
    composition:
      'Explainer map: a clean, recognizable map of the real region with the relevant area clearly highlighted (shading, outline or arrows), plus one rounded white callout box with the label. A recurring character or a narrator figure may stand at the side pointing at the highlighted area.'
  },
  {
    id: 'diagram',
    label: 'Diagram',
    hint: 'Proses atau sebab-akibat dengan panah.',
    when: 'the narration explains a process, a cause and its effect, steps, a timeline, sizes or numbers',
    composition:
      'Explainer diagram: a simple infographic with two to four clear parts connected by bold arrows or placed along a line, each part with a short label. A recurring character or a narrator figure may present it.'
  },
  {
    id: 'scale',
    label: 'Skala ukuran',
    hint: 'Benda dijajarkan dengan pembanding yang dikenal.',
    when: 'the narration stresses how big, tall, long, deep or tiny something is, so a size is easier to feel than to hear',
    composition:
      'Scale lineup: the subject stands on one flat ground line beside two familiar reference objects (for example a standing adult, a school bus or a ten-storey building), all drawn to true relative size from the same eye level, with a thin measuring bar beside the subject. Plenty of empty sky so the size difference reads at a glance.'
  },
  {
    id: 'timeline',
    label: 'Garis waktu',
    hint: '2 sampai 3 titik waktu berurutan.',
    when: 'the narration moves through dates, eras or stages in order, or says how long ago or how long something took',
    composition:
      'Timeline: one bold horizontal path running left to right across the middle of the frame, with two or three milestone markers along it, each marker holding a small clear picture of that moment and a short label tag above it. Earlier moments on the left, later on the right.'
  },
  {
    id: 'bigNumber',
    label: 'Angka besar',
    hint: 'Satu angka mencolok sebagai pusat gambar.',
    when: 'one striking number carries the scene (a count, a distance, a price, a percentage, a year)',
    composition:
      'Big number: the number from the label written huge and bold as the hero of the frame, slightly three-dimensional, with one picture of what it measures beside or behind it, and at most one small caption tag. Nothing else competes with the number.'
  },
  {
    id: 'cutaway',
    label: 'Penampang',
    hint: 'Irisan yang membuka bagian dalam.',
    when: 'the narration is about what is hidden inside or underneath something (layers of the earth, the inside of a body, a building, a volcano, a machine)',
    composition:
      'Cutaway cross-section: the subject sliced open with one clean cut so its inside layers or chambers are visible side by side with its intact outside, each important layer in a distinct color with a thin leader line to a short label. Viewed straight on, like a textbook illustration.'
  },
  {
    id: 'iceberg',
    label: 'Gunung es',
    hint: 'Yang terlihat di atas, yang tersembunyi di bawah.',
    when: 'the narration contrasts what most people know with a much bigger hidden part, or goes from common knowledge to deep obscure facts',
    composition:
      'Iceberg chart: a large iceberg floating in calm sea, a small bright tip above the waterline and a far bigger, darker mass below it, with label tags placed on the tip and in the deep part. A clear waterline splits the frame, light sky above, deep blue water below.'
  },
  {
    id: 'exploded',
    label: 'Urai bagian',
    hint: 'Bagian benda melayang terpisah dengan label.',
    when: 'the narration explains what something is made of or how its parts fit together (a device, a tool, a cell, a dish, a building)',
    composition:
      'Exploded view: the object pulled apart along one axis, its main parts floating in order with even gaps between them as if just separated, thin dashed guide lines showing where each part fits, and short label tags on the most important parts. Plain soft background, three-quarter view.'
  },
  {
    id: 'ranking',
    label: 'Peringkat',
    hint: 'Podium juara 1, 2, 3.',
    when: 'the narration ranks things (the biggest, fastest, oldest, most dangerous) or names a winner',
    composition:
      'Ranking podium: a three-step winners podium seen from the front, the tallest step in the middle for first place, second on the left, third on the right, each step holding a clear picture of its entry with a label tag on the step. Spotlight on the first place.'
  },
  {
    id: 'evidenceBoard',
    label: 'Papan investigasi',
    hint: 'Foto dan petunjuk yang disambung benang merah.',
    when: 'the narration is a mystery, a conspiracy, a crime or an unsolved case that links clues, people or places',
    composition:
      'Evidence board: a cork board on a dim wall covered with pinned photographs, a small map scrap and paper notes, connected by taut red strings between push pins, lit by a single desk lamp. Two or three items carry the label tags; the rest are pictures only, with no writing on them.'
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
