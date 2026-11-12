/**
 * What kind of concepts "Rekomendasi AI" should suggest for a code animation, and how full the frame should be. The kind
 * only steers the ideas; the density also reaches the code writer, because a busy idea drawn under the default
 * "generous negative space" rule comes out as empty as before.
 */
export const ANIMATION_IDEA_KINDS = [
  { id: 'mix', label: 'Campuran · rekomendasi', note: 'Tiga pendekatan berbeda yang paling pas untuk bagian ini',
    rule: 'Make the three concepts use three different visual approaches (for example a diagram, a comparison and a visual metaphor), each chosen because it explains this section well.' },
  { id: 'diagram', label: 'Diagram unik', note: 'Penampang, siklus, akar, jaringan, corong, timbangan',
    rule: 'Every concept is an unusual, purpose-built diagram, never a plain box-and-arrow chart: a cutaway, a flow through pipes or branches, a cycle wheel, a tree or root system, a network of connected nodes, a layered stack, a funnel or a balance. Label the parts the narration names and animate how something travels through the diagram. The three diagrams differ in structure, not only in colour.' },
  { id: 'infographic', label: 'Infografis ramai', note: 'Banyak panel kecil, ikon, callout, dan lencana',
    rule: 'Every concept is a lively infographic: several small panels or zones around one central subject, rows of icons, callouts with leader lines, small badges, and bars or icon counts only for quantities the narration states (otherwise no numbers at all). The three concepts differ in layout: radial, grid, and stacked or flowing.' },
  { id: 'compare', label: 'Perbandingan', note: 'Layar terbelah, sebelum-sesudah, dua jalan',
    rule: 'Every concept is a comparison: a split screen, before and after, two paths, a tipping scale or a spectrum, with matching elements on both sides so the difference is obvious at a glance. Use three different comparison structures.' },
  { id: 'journey', label: 'Alur perjalanan', note: 'Jalan, sungai, tangga, atau rantai langkah',
    rule: 'Every concept is a journey or sequence: a road, path, river, staircase, timeline or chain of steps that the camera travels along, with one stop for each narration beat and something that changes at every stop.' },
  { id: 'metaphor', label: 'Metafora visual', note: 'Satu benda sehari-hari yang berubah mengikuti makna',
    rule: 'Every concept is one strong visual metaphor for the idea of the narration (an everyday object or natural thing that stands for it) which transforms with each beat, with small labels tying it back to the meaning. Use three different metaphors.' },
  { id: 'typography', label: 'Tipografi + ilustrasi', note: 'Kata kunci besar yang berinteraksi dengan gambar kecil',
    rule: 'Every concept combines big kinetic key words with small illustrated props that act them out: words are pushed, filled, cracked, lifted or carried by the props. Key words come from the narration; keep each on screen long enough to read.' }
] as const

export const ANIMATION_DENSITIES = [
  { id: 'calm', label: 'Tenang',
    rule: 'Visual density: calm. One focal subject, generous negative space, at most two supporting elements on screen at once, slow reveals, and no particles.' },
  { id: 'balanced', label: 'Seimbang',
    rule: 'Art direction: one dominant focal subject, generous negative space, a consistent 3-to-5-color palette and clear foreground/background hierarchy. Begin with meaningful motion immediately, reveal one relationship at a time, then hold the takeaway long enough to read. Use easing and small staggered entrances; avoid decorative particles, random bouncing, strobes and a constant zoom.' },
  { id: 'rich', label: 'Ramai',
    rule: 'Visual density: rich. Keep one focal subject and a clear reading order, but surround it with 3 to 6 supporting visual elements that each come from the narration (small labelled icons, callouts with leader lines, connector lines, mini panels, a textured or patterned background, and ambient motion tied to the subject such as particles flowing along a path). New detail arrives on every narration beat and earlier detail stays on screen, dimmer, so the frame fills up as the section goes on. Busy means more pictures, not more text: keep the style\'s text limits and the caption zone, use a consistent 4-to-6-color palette, and never strobe or bounce at random.' }
] as const

export type AnimationIdeaKind = typeof ANIMATION_IDEA_KINDS[number]['id']
export type AnimationDensity = typeof ANIMATION_DENSITIES[number]['id']

export interface AnimationIdeaOptions { kind?: string; density?: string }

export const animationIdeaKind = (id: unknown) => ANIMATION_IDEA_KINDS.find((k) => k.id === id) ?? ANIMATION_IDEA_KINDS[0]
export const animationDensity = (id: unknown) => ANIMATION_DENSITIES.find((d) => d.id === id) ?? ANIMATION_DENSITIES[1]
