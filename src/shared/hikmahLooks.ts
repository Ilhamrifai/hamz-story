import { HIKMAH_DIRECTION } from './hadith'

/**
 * Visual looks for Hikmah hadis animations. The script, the hadith card and the kit are the same for every look; a look
 * only swaps the art direction and the craft rules that say how the picture changes, so the hadith rules can never be
 * lost by picking a different look. Both "Rekomendasi AI" and the code writer read the same look, which keeps the ideas
 * a user picks drawable in the look they chose.
 */
export interface HikmahLook {
  id: string
  label: string
  note: string
  /** What kind of hadith or mood the look suits, shown to the user and given to the idea writer. */
  fits: string
  direction: string
  craft: string[]
}

/** Rules every look keeps; they come from the anti-slideshow laws (MIT, bangtutorial/bang-motion) and the hadith rules. */
const CORE_RULES = [
  'This is video, not slides. Never swap whole screens by fading one composition out and the next in; the picture changes the way the look below says.',
  // Renders of every look drew a 20%-high figure in a mostly empty frame: unreadable on a phone and nothing for the eye.
  'Fill the frame like a picture, not a diagram: the place reaches all four edges (a sky, wall or board surface at the top, ground, floor or a table at the bottom), the parable object is at least 40% of the frame width in its main shots, and anything the narration names is at least 12% of the frame width. Keep what matters inside x 6% to 94% and y 12% to 78%; the captions sit below.',
  'Vary scale in every section: one wide shot that shows the whole place, medium shots, and at least one extreme close-up where the parable object or a detail of it fills most of the frame.',
  'Something visibly new every 2 to 4 seconds (a camera move, a reveal, a change of state); a held shot still shows at least three small signs of life (dust, a flicker, a sway, a blink of light).',
  'The medium must show at phone size: the texture of the look (chalk grain, paper edges, hatching, glow) is visible on the main object, not only in the background.',
  'Banned defaults that read as generic: a centred title on an empty gradient, everything fading in, generic particle bursts, labels or borders in the corners.',
  'One visual thread: the parable object never disappears. New information is a new state or action of that object or of things around it; anything else the narration names appears around it, then leaves.',
  'At most two text tiers at once: one headline of at most 4 words per line, and one small label. The hadith card counts as an object, not a text tier.',
  'Every second moves (the ambient motion of the look below), not only a slow zoom.',
  'Shot sizes, not breathing: when nothing big happens, move the camera close to the element the narration is about and back out to wide on the next beat.',
  'Entrances are quick (0.3 to 0.5 s, ease-out) and exits quicker; text rises from a mask or with a short directional blur. Under text the background stays below 25% or above 80% luminance.',
  'Never draw a prophet, a companion, an angel, or any person a parable stands for, and no human faces at all. Ordinary people may appear only as faceless figures: seen from behind, as a silhouette, as a stick figure with a blank round head, or as hands.',
  'Show every sentence literally. Each spoken idea becomes a concrete prop, a hand action or a change next to the parable object (a lamp dims, a door opens, a scale tips, a phone lights up only when the narration names it), never an abstract icon floating in empty space.',
  'Camera with kit.cam: it holds most of the time with a slow creep in, and glides (0.6 to 1.3 s) to the part of the picture the narration moves to; to reach a new subject, follow something that travels (a drop, a light, a line, a leaf) instead of fading.',
  'Effects land on words with kit.fx, at most one per sentence: sparkle on a realization, ring when the hadith card arrives, lines for emphasis. They are tied to meaning, never decorative.',
  'Finish the picture with kit.grade() before drawing headlines and the hadith card, so text stays clean.'
]

export const HIKMAH_LOOKS: HikmahLook[] = [
  { id: 'storybook', label: 'Dunia buku cerita', note: 'Dunia kartun bertingkat dengan cahaya hangat dan langit yang berganti suasana.',
    fits: 'Semua hadis, terutama perumpamaan benda dan alam.',
    direction: HIKMAH_DIRECTION,
    craft: [
      'The picture changes because the camera moves to another part of the same world, the parable object changes state, or the light changes.',
      'Ambient motion: breathing light, drifting particles, waves or clouds in the background.',
      'Build the world in depth with kit.view: a sky layer (depth about 0.1), far land blurred a little (about 0.4, blur 4 to 8), the set and the parable object (1), and in about a third of the section a foreground element at the frame edge (about 1.4: a branch, a window frame, a curtain). Draw solid things with kit.shape so they get ink, a shadow side and a rim; lit areas get kit.glow pools and kit.shaft beams.',
      'Use a 4 to 5 degree camera roll for tension and a kick on an impact word, sparingly.',
      'Color: saturated and lit, with deep darks in the shadows and bright highlights.',
      'Small life everywhere: kit.drift dust or leaves in the light, grass and branches as kit.ribbon strokes that sway, and kit.grain({amount: 0.05}) after kit.grade().',
      'To reach a new place, open it through kit.iris shaped like the object the story is about (a window arch, a drop, a lamp circle; rim "none" or "ink") instead of a dissolve.'
    ] },
  { id: 'chalk', label: 'Papan kapur', note: 'Gambar garis kapur putih di papan gelap, satu cahaya emas untuk hal yang paling penting.',
    fits: 'Hadis tentang pilihan, iman, keluarga, dan perbandingan dua jalan.',
    direction: 'Original chalkboard sketch explainer for Islamic reminders: one dark slate board fills the frame (kit.board), and everything is drawn on it as simple white chalk line art, like a teacher sketching while talking: faceless stick figures with blank round heads, a house as five lines, a lantern, a balance scale, a boat on wavy lines, a hill as one slope. Outlines only, no filled shapes. Chalk white for everything; one warm gold for the single meaningful thing (the parable object\'s light, the right choice), always with a soft glow behind it; a cool chalk blue only for a contrasting idea. Calm, intimate and clear, like a small lesson at night. No logos, no creator identity, no handles or watermarks.',
    craft: [
      'Every frame starts with kit.board() in screen space. Draw every line as an array of points with kit.stroke(..., {kind: "chalk"}) so it boils like real chalk, people with kit.figure(..., {kind: "chalk"}), words on the board with kit.write(..., {kind: "chalk"}) and arrows, circles and underlines with kit.mark(..., {kind: "chalk"}). The one gold thing is filled with kit.scribble(..., {kind: "chalk", color: "#F2C14E"}) and has a kit.glow behind it. Do not use kit.sky, kit.shape or kit.shaft in this look.',
      'The picture changes by drawing: new lines draw on with p from kit.seg over 0.6 to 1.4 s, in the order a hand would draw them; drawings that stop being the subject are wiped to a faint ghost (alpha about 0.15) or erased, never cut away. A new beat may redraw the parable object bigger, in a new state, or beside its opposite.',
      'Compose one big drawing group at a time: it fills the middle band (about 22% to 75% of the height) and at least 70% of the width, with a ground line or a divider line when it helps; comparisons sit left and right of a vertical chalk line. Draw the way a teacher does: a faint guide (alpha 0.3) first, then the firm line, then the gold scribble; a small chalk stick (a rounded rectangle) rides the pen tip that kit.stroke returns while a line is drawn.',
      'Gold means meaning: the gold glow grows when hope, iman or the right choice appears and dims when it is lost; at most two coloured elements at once. The board itself never changes colour.',
      'Ambient motion: chalk dust drifts, the glow breathes, lines boil very slightly. The camera only creeps in and pans gently across the board: no roll and no kicks.',
      'Drawings that leave are wiped to a ghost: wrap them in ctx.save(); ctx.globalAlpha = 0.15; ...; ctx.restore() and leave a soft smudge (a faint white kit.glow) where the eraser passed. Drawn objects move on twos with kit.seg2, like a hand moving them.'
    ] },
  { id: 'neon', label: 'Garis neon', note: 'Garis cahaya tipis di malam biru gelap, modern dan dramatis.',
    fits: 'Hadis tentang hati, waktu, dunia dan akhirat, atau cahaya dan gelap.',
    direction: 'Original neon line-art for Islamic reminders: a near-black blue night with a faint perspective grid on the floor and a few far stars; every object and figure is drawn as thin glowing light tubes with kit.stroke(..., {kind: "neon"}), each with a bright white core and a coloured bloom. Cyan (#4FE3FF) for the world, warm gold (#FFC857) for the parable object and the light of the message, soft magenta (#FF5FA2) only for loss or warning. Clean geometric simplified drawings, generous dark space, calm and modern. No logos, no creator identity.',
    craft: [
      'Every frame starts with a dark gradient (#05070F at the top to #0B1430 at the bottom) and a faint grid floor; draw objects with kit.stroke(..., {kind: "neon"}) and people with kit.figure(..., {kind: "neon"}). No filled shapes except soft kit.glow blooms and a dim reflection of gold things on the floor.',
      'The picture changes by tracing: give kit.stroke arrays of points so a bright head runs along the line as it traces on (p from kit.seg over 0.5 to 1.2 s), pass on (the second it completes) so it flickers once as it switches on, and let the camera glide along a connecting line to the next drawing. Old drawings dim to about 20% (ctx.globalAlpha inside save and restore) instead of disappearing.',
      'Ambient motion: slow pulsing bloom, small light particles travelling along the lines, faint stars twinkling.',
      'Keep at most three colours on screen; the gold parable object is always the brightest thing.',
      'The floor is kit.grid({horizon}) and the main drawings stand on it with a faint kit.reflect copy below. Words are neon signs written with kit.write(..., {kind: "neon"}); move to a new place through kit.iris with rim "neon". Finish with kit.grain({amount: 0.04}).'
    ] },
  { id: 'paper', label: 'Kertas lapis', note: 'Potongan kertas berlapis dengan bayangan lembut, seperti diorama.',
    fits: 'Hadis tentang alam, rumah, sedekah, dan kisah perumpamaan yang hangat.',
    direction: 'Original layered papercut diorama for Islamic reminders: every shape is a flat sheet of matte paper with slightly irregular cut edges that casts a soft shadow on the layer behind (kit.paper), arranged in four to six layers in depth. Deep teal, plum and night indigo for the far layers; warm cream, soft coral and gold for the near ones; a lamp or the sun glows warmly through cut windows. No outlines. Faceless cut silhouettes for people. Cosy, handmade and modern. No logos, no creator identity.',
    craft: [
      'Build 4 to 6 paper layers with kit.view (back sheet about 0.1, far hills about 0.35, the set about 0.7, the parable object 1, an occasional foreground sheet about 1.4 at the frame edge). Draw every solid thing with kit.paper(points, fill, {lift}) where points is an array of corners, so the edges look cut by hand; farther layers are darker and more muted, nearer layers lighter, and lift grows with nearness. At least one sheet per frame is patterned paper (pattern "stripes", "dots" or "gingham" with a low patternAlpha).',
      'The picture changes by layers: sheets slide in from below or the side with a small overshoot (kit.ease.back of kit.seg2, so they move on twos like stop-motion paper), fold up on a hinge, or the camera dollies through the layers to the next part of the diorama. A new place opens through kit.iris with rim "paper", like a hole torn in the sheet. The parable object stays on its own sheet; words sit on kit.label paper tags.',
      'Ambient motion: layers sway a few pixels on slow sine waves, kit.drift leaves or petals fall, kit.birds cross, warm kit.glow light breathes through cut windows. Finish with kit.grain({amount: 0.06}).',
      'Do not use kit.shape ink outlines in this look; keep fills flat with only the gentle light falloff kit.paper adds.'
    ] },
  { id: 'silhouette', label: 'Siluet senja', note: 'Siluet hitam di depan langit senja yang luas, sinematis seperti poster film.',
    fits: 'Hadis tentang perjalanan hidup, kematian, kesabaran, dan doa.',
    direction: 'Original cinematic silhouette art for Islamic reminders: a large luminous gradient sky with a big sun or moon fills most of the frame, and every object, figure and landscape is a solid near-black silhouette with only a thin warm rim of light. Low horizon, strong readable shapes against the light, lots of sky, like a film poster. The sky carries the emotion through the story: dusk orange, deep violet, night blue with stars and one warm lamp, dawn gold. No logos, no creator identity.',
    craft: [
      'Fill the sky with kit.sky and a big sun or moon; draw every solid thing with kit.shape(path, "#0A0A12", {ink: false, shade: 0, rim: "rgba(255,190,120,.8)"}) so only a thin warm rim catches the light. Keep the horizon about 60% to 70% down.',
      'The picture changes by light and time: the sky moves through the story with a visible trigger (the sun sinking, a lamp lit), silhouettes walk, rise or are lit from behind, and the camera glides along the horizon to the next subject.',
      'Ambient motion: two layers of kit.clouds, kit.birds crossing the light, kit.drift dust or embers glowing in the low sun, stars twinkling at night, sun rays with kit.shaft. Finish with kit.grain({amount: 0.05}) so the big sky does not band.',
      'Silhouettes must read by outline alone: side views, clear gaps between arms and body, no overlapping clutter.',
      'Organic shapes are tapered brush strokes with kit.ribbon: grass blades along the ground line, branches, reeds, palm fronds, a bird wing. Faceless people are kit.figure with kind "pen", a near-black colour, a thick width (about 0.014 of the short side) and solid: true. A new place or time opens through kit.iris shaped like the object (rim "none").'
    ] },
  // The next three are Bang Motion's explainer styles (MIT, bangtutorial/bang-motion), redrawn with the kit because the
  // app renders Canvas code, not HTML with generated cutouts.
  { id: 'collage', label: 'Kolase kartun', note: 'Kertas krem, potongan ilustrasi bertepi putih, catatan tulisan tangan, dan label warna.',
    fits: 'Hadis tentang kebiasaan sehari-hari, akhlak, dan pelajaran untuk anak muda.',
    direction: 'Original cartoon collage explainer for Islamic reminders: one large sheet of warm cream paper with grain and soft colour stains (kit.paperBg), and on it flat cartoon illustration cutouts with a white sticker edge and a soft shadow (kit.paper with border), handwritten notes in "Permanent Marker", rounded colour pills for key words (orange #F28C38, teal #2A9D8F, red #E63946, mustard #E9B949), and marker scribbles: arrows, circles and underlines that draw on. Bright, friendly and tidy, like a well-made study notebook. Faceless figures only. No logos, no creator identity.',
    craft: [
      'Start each frame with the camera, then kit.view(camera, 1, () => { kit.paperBg({lines: true}); ... }) so the ruled paper moves with the camera. Cutouts use kit.paper(corner points, fill, {border: about 0.01 of the short side, lift}) so their sticker edge is torn by hand, and some carry kit.dots halftone or a pattern; notes are written with kit.write (font "marker", colour #2B2118); titles of things sit on kit.label tags with tape; key words use kit.pill or kit.highlight; arrows, circles, underlines and checks use kit.mark.',
      'Accretion: every spoken phrase ADDS one element and earlier ones stay where they are, so a beat group ends with 3 to 5 elements that explain together: the parable object, a prop that shows what it looks like, a note or pill with the key word, and a scribble that connects them. At most 5 per group.',
      'Camera recipe per group: start close on the first cutout (zoom about 1.35), glide to the second as it arrives, then zoom out to the whole group, and only after the zoom-out has finished let the headline or note appear; hold there. To reach the next group, push the camera through to another part of the same big paper (glide about 0.9 s) and start close on its first cutout.',
      'Cutouts pop in with kit.spring(t - start, "playful") as their scale and sit with a gentle bob; marks draw on in the direction a hand would draw, one at a time. Headlines are dark ink on the paper: kit.headline(..., {colors: ["#2B2118", "#E63946"]}).',
      'Ambient motion: cutouts bob a few pixels on slow sine waves, a pill wiggles once when it lands, handwriting trembles slightly. Finish with kit.grade({saturate: 1.05, vignette: 0.18}) and kit.grain({amount: 0.05, still: true}).'
    ] },
  { id: 'vintage', label: 'Sketsa vintage', note: 'Kertas sepia tua, gambar gaya ukiran tinta, judul serif, catatan warna karat.',
    fits: 'Hadis tentang sejarah, perumpamaan klasik, ilmu, dan perjalanan waktu.',
    direction: 'Original vintage sketchbook for Islamic reminders: aged sepia paper with fibres and soft foxing stains (kit.paperBg with fibers), drawings in the style of an old copperplate engraving: dark sepia ink outlines that draw on (kit.stroke kind "pen", colour #3B2A1A) shaded with fine parallel and cross-hatching (kit.hatch), objects sitting in engraved oval or arched frames, headings in "DM Serif Display", short handwritten annotations in rust (#A4492B), and a translucent gold highlighter (kit.highlight) behind one key phrase. Calm, scholarly and timeless, like turning the pages of an old book. Faceless figures only. No logos, no creator identity.',
    craft: [
      'Start each frame with the camera, then kit.view(camera, 1, () => { kit.paperBg({color: "#E9DCC0", stain: "#A87F4F", fibers: true}); ... }). Draw every object as ink lines with kit.stroke(points, {kind: "pen", color: "#3B2A1A", double: true}) and shade it with kit.hatch(path, {box, light: [-0.6, -0.8], tone, lit}): the side away from the light gets denser and cross-hatched, round things keep a lit spot, and cast shadows are hatched ellipses. Fills, if any, stay pale and close to the paper.',
      'The picture changes like an illustrator at work: outlines draw on first (0.8 to 1.6 s), the hatching fills in after (kit.hatch p), and finished engravings stay on the page as the camera moves slowly to the next one on the same spread. Never snap.',
      'Typography: headings with kit.headline(..., {font: "serif", colors: ["#2B2118", "#8A5A2B"]}); one rust handwritten note (kit.write with colour #A4492B) and one gold kit.highlight per beat at most. Move to the next engraving like an old film: kit.iris with rim "ink" around the next picture.',
      'Ambient motion: very slow drift of the camera, ink lines boil faintly, a few kit.drift dust motes in a beam. Finish with kit.grade({saturate: 0.85, vignette: 0.35}) so the edges darken like old paper, then kit.grain({amount: 0.06}).'
    ] },
  { id: 'action', label: 'Aksi berkelanjutan', note: 'Satu subjek terus bergerak, dunia mengalir di sekitarnya, sudut pandang berganti.',
    fits: 'Hadis tentang perjalanan, waktu yang berlalu, amal yang terus mengalir, dan berlomba dalam kebaikan.',
    direction: 'Original continuous-action flat vector explainer for Islamic reminders: one hero (the parable object itself, or a faceless traveller carrying it) stays near the centre from the first frame to the last and never stops moving, while the world flows past it in two or three parallax layers that loop. Flat cel-shaded vector shapes (kit.shape), speed streaks, dust or splashes, and key words or numbers stated in the narration standing inside the world as signs that the hero passes in front of. Energetic but clear, like a well-made After Effects explainer. No logos, no creator identity.',
    craft: [
      'One hero from 0 to the end: it never leaves the frame and is never replaced; the WORLD changes around it. It bobs on its own (a few px on two sine waves with different periods) and jumps with kit.hop (squash and stretch) while the background layers scroll with kit.loop, the back layer at about half the speed of the front one. Lane changes and banking use kit.spring so they overshoot a little and settle.',
      'Always moving: no second without flow, kit.streaks or particles, even while a word is being read; on a peak a kit.burst turns behind the hero. Words and stated numbers are props in the world (a sign, a milestone, a banner) drawn in a deeper layer so the hero passes in front of them; a changing number rolls with kit.odometer instead of fading.',
      'Change the viewpoint instead of cutting: side view, then top-down, then head-on, then a banked turn where the whole world rotates 8 to 15 degrees; never three beats in a row from the same angle. Switch angles with a quick whip (0.25 s directional blur and a 60 px slide) while the hero keeps moving.',
      'Palette is tempo: when the story rises, the background shifts to a deeper or warmer colour within 0.3 s; it returns when the tempo falls. No split screens: comparisons travel in a second lane of the same world.',
      'Keep the top of the frame calm behind the headline (a dark or very light band of sky); when cream and gold do not contrast with it, pass kit.headline colors that do. Finish with kit.grade().'
    ] }
]

export const hikmahLook = (id: unknown): HikmahLook => HIKMAH_LOOKS.find((l) => l.id === id) ?? HIKMAH_LOOKS[0]

/** The look's craft rules after the shared ones, so a look can add how the picture changes but never drop a hadith rule. */
export const hikmahCraftRules = (id: unknown): string => [...CORE_RULES, ...hikmahLook(id).craft].join('\n')
