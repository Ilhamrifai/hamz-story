import { cartoonPropBox, type CartoonHold, type CartoonPlan, type CartoonProp, type CartoonPropKind } from './cartoon'
import { shotNarration, type TimedLine } from './cinematic'

/**
 * Context-aware props: the objects a narration implies without naming them. A courier story needs a motorbike, parcels
 * and a street even when the line only says "dia mengantar paket". The planner gets them as hints per line, and after it
 * answers, a set whose story clearly lives in one of these worlds but has none of its key objects gets one placed beside
 * the action (the engine also hides any prop that ends up between the lens and a face).
 */
export interface CartoonContext {
  id: string
  words: RegExp
  /** What the planner is told, in English: the objects and how to use them. */
  note: string
  /** Prop kinds that belong in this world; the first two are the key ones a set gets when the planner left them out. */
  props: CartoonPropKind[]
  /** Colours of props added after planning (cardboard parcels, not a wooden crate). */
  colors?: Partial<Record<CartoonPropKind, string>>
  /** What the person the line is about holds, when their hand is empty. */
  hold?: CartoonHold
  /** The hands are busy with this (flying a kite, praying, running): what a person "always carries" is put away. */
  busy?: boolean
}

const w = (alternatives: string): RegExp => new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${alternatives})(?=$|[^\\p{L}\\p{N}])`, 'iu')

export const CARTOON_CONTEXTS: CartoonContext[] = [
  { id: 'delivery', words: w('kurir|paket|paketnya|ekspedisi|ongkir|antar(?:kan)? (?:paket|barang)|mengantar|kiriman|resi|delivery|courier|parcel'),
    note: 'a delivery: a motorbike parked by the street, a stack of cardboard parcels (crate props in cardboard brown #c8955a, scale 0.5 to 0.7), the courier holding a parcel, a house front or a lane',
    props: ['motorbike', 'crate'], colors: { crate: '#c8955a' }, hold: 'parcel' },
  { id: 'ojek', words: w('ojek|ojol|motor|motornya|bonceng|helm'),
    note: 'riding: a motorbike beside the rider, a lane or a town street', props: ['motorbike'] },
  { id: 'trade', words: w('jualan|berjualan|dagang|dagangan|pedagang|warung|lapak|pembeli|pelanggan|laris|sepi pembeli|pasar'),
    note: 'selling: a stall or a food cart with the seller behind it, crates of goods, a small price sign', props: ['stall', 'crate', 'foodcart', 'sign'] },
  // Things people do with their hands in everyday stories. A narration about flying a kite used to come out as two
  // people standing and talking: the engine had no kite, and the one a model built from boxes was not drawn.
  { id: 'kite', words: w('layangan|layangannya|layanganku|layang-layang|kite|kites'),
    note: 'flying a kite: the built-in kite prop with its base 0.3 m beside the flyer, who just stands with hold none (the engine puts the spool and the string in their stretched hand; no custom spool or string), framed full with both people so the flyer, the string and the kite are in one picture; a change with fromLift -2.8 to toLift 0 makes it take off on the word, toLift -3 with toTilt 120 makes it dive into the ground',
    props: ['kite'], busy: true },
  { id: 'bird', words: w('burung|burung-burung|bird|birds'),
    note: 'a bird: the built-in bird prop flying beside the people (a change with toX lets it fly across), looked at or pointed at while the line is about it', props: ['bird'] },
  { id: 'run', words: w('lari|berlari|lari-lari|berlarian|kabur|mengejar|dikejar|balapan|running|chase'),
    note: 'running: the runners use march over 3 to 5 m at about 3 m per second (the one case faster than walking pace) with follow side or a track move, hands empty, a grin or a worried face', props: [], busy: true },
  { id: 'ball', words: w('bola|sepak bola|futsal|kelereng|bulu tangkis|badminton|lompat tali|petak umpet'),
    note: 'a game: the ball or toy as a small custom prop on the ground beside the players (a sphere 0.3 m across, moved with a change when it is kicked or thrown), the players looking at it', props: [], busy: true },
  { id: 'pray', words: w('salat|sholat|shalat|berdoa|sujud|wudu|wudhu|mengaji|berzikir|berdzikir'),
    note: 'worship: calm people with empty hands, standing or sitting on the ground (mode sit), no phone and no bag in hand', props: [], busy: true },
  { id: 'food', words: w('makan|sarapan|nasi|bakso|mi ayam|mie|gorengan|jajan|masak|memasak|lauk'),
    note: 'food: a table or a food cart with the dish on it as a small custom prop (a bowl, a plate), the eater at it holding a cup or a lunchbox', props: [] },
  { id: 'coffee', words: w('kopi|ngopi|kafe|cafe|teh|minum|es|jus|sirop|sirup'),
    note: 'a drink: a small table with chairs, the person holding a cup', props: ['table', 'chair'], hold: 'cup' },
  { id: 'school', words: w('sekolah|guru|murid|siswa|kelas|pr|ujian|rapor|belajar|kuliah|mahasiswa'),
    note: 'school or study: desks, a chair, a bookshelf, papers or documents in hand', props: ['desk', 'chair', 'bookshelf'], hold: 'documents' },
  { id: 'travel', words: w('mudik|merantau|perjalanan|koper|stasiun|terminal|bandara|pesawat|kereta|pulang kampung'),
    note: 'travel: a suitcase in hand, a bench to wait on, a sign with the destination', props: ['bench', 'sign'], hold: 'suitcase' },
  { id: 'phone', words: w('hp|ponsel|handphone|telepon|menelepon|video call|chat|whatsapp|wa|belanja online|notifikasi'),
    note: 'a phone: the person holding a phone and looking at it', props: [], hold: 'phone' },
  // Hints only: money words are everywhere, and a sack of money dropped into every scene that says "bayar" would be wrong.
  { id: 'money', words: w('gaji|uang|duit|utang|hutang|bayar|membayar|tagihan|cicilan|rupiah'),
    note: 'money: a moneybag or an envelope in hand; an amount the line says goes on a moneysack or a cashpile as its text', props: [], hold: 'moneybag' },
  { id: 'price', words: w('harga|harganya|diskon|subsidi|tarif|ongkos|per kilo|sekilo|per liter|seliter'),
    note: 'a price: a priceboard with text "LABEL|VALUE" beside the buyer or the seller; a price that goes up or down is written "OLD>NEW" and flips on the word of the new value (a change on the board starting there), with a cheer or a shocked face next to it', props: [] },
  { id: 'budget', words: w('anggaran|apbn|apbd|triliun|miliar|pajak|utang negara|dana desa|dana pendidikan|bunga utang|defisit'),
    note: 'public money: a moneysack (scale 2 to 3) or a cashpile (scale 3 to 6, a mountain) with the amount as its text, people small beside it; money that moves from one use to another rides a truck with text and arrives at a house with text (the school, the clinic, the village hall)', props: [] },
  { id: 'compare', words: w('kali lipat|berkali-kali|\\d+ kali|setara dengan|dibanding(?:kan)?|lebih besar dari|lebih kecil dari|sebanding'),
    note: 'a comparison: two chartbar props side by side, a small one (scale 0.3) and a tall one (scale 2 to 3), each with its figure as text; the tall one grows with a change fromHeight 0.05 to toHeight 1 while a low crane shot climbs it', props: [] },
  { id: 'savings', words: w('tabungan|menabung|nabung|celengan|dana darurat'),
    note: 'savings: a piggybank beside the saver, the amount as its text', props: [] },
  { id: 'night', words: w('malam|tengah malam|gelap|lampu|listrik padam|mati lampu'),
    note: 'the dark: a street lamp, a lantern in hand', props: ['lamp'], hold: 'lantern' },
  { id: 'car', words: w('mobil|macet|sopir|supir|taksi|parkir'),
    note: 'cars: a parked car by the road', props: ['car'] },
  // Hints only (no props added after planning): a truck the village talks about or an excavator that is merely ordered
  // is not always in the picture, and one dropped beside the speaker would be wrong.
  { id: 'truck', words: w('truk|truknya|truk sayur|muatan truk|angkutan barang'),
    note: 'a truck: the built-in truck prop (a box truck), seen from its side', props: [] },
  { id: 'pickup', words: w('pikap|pick ?up|mobil bak|bak terbuka'),
    note: 'a pickup: the built-in pickup prop with its open bed, seen from its side', props: [] },
  { id: 'ambulance', words: w('ambulans|ambulan|ambulance'),
    note: 'an ambulance: the built-in ambulance prop (white, red cross, light bar)', props: [] },
  { id: 'excavator', words: w('ekskavator|excavator|alat berat|beko|backhoe|buldoser|bulldozer'),
    note: 'heavy machinery: the built-in excavator prop (yellow, on tracks), full size when it is there; a card or a sign when it is only planned', props: [] },
  { id: 'landslide', words: w('longsor|banjir bandang|air bah|lahar|lumpur meluncur|banjir lumpur'),
    note: 'a landslide or flash flood: the built-in mudflow prop moving with changes toward what it threatens, log props carried along, weather storm or rain', props: [] },
  { id: 'bike', words: w('sepeda|bersepeda|gowes'),
    note: 'cycling: a bicycle beside or under the person', props: ['bicycle'], busy: true },
  { id: 'sick', words: w('sakit|rumah sakit|dokter|perawat|opname|klinik'),
    note: 'illness: a bed, a small table, a plant by the window', props: ['bed', 'plant'] },
  { id: 'garden', words: w('kebun|tanaman|menanam|bunga|pohon|taman'),
    note: 'a garden: plants, bushes and a tree around the person', props: ['plant', 'bush', 'tree'] },
  { id: 'fishing', words: w('nelayan|perahu|memancing|mancing|ikan'),
    note: 'fishing: a boat at the shore, crates for the catch', props: ['boat', 'crate'], busy: true },
  { id: 'reading', words: w('buku|membaca|perpustakaan|surat|menulis'),
    note: 'reading or writing: a bookshelf, a table, paper in hand', props: ['bookshelf', 'table'], hold: 'paper' }
]

/** The worlds a piece of narration implies. */
export function contextsOf(text: string): CartoonContext[] {
  return CARTOON_CONTEXTS.filter((c) => c.words.test(text))
}

/** Whether a scene's narration gives the hands something to do, so the thing a person usually carries is put away. */
export const handsBusy = (text: string): boolean => contextsOf(text).some((c) => c.busy)

/** Whether a line itself brings up something that is held (a phone, in a line about a chat). */
export const namesHold = (text: string, hold: CartoonHold): boolean => contextsOf(text).some((c) => c.hold === hold)

/** One hint per narration line that implies objects, given to the planning model next to the line times. */
export function propHints(cues: TimedLine[]): { start: number; end: number; text: string; objects: string[] }[] {
  return cues.flatMap((cue) => {
    const found = contextsOf(cue.text)
    return found.length ? [{ start: cue.start, end: cue.end, text: cue.text, objects: found.map((c) => c.note) }] : []
  })
}

export const CARTOON_CONTEXT_RULE =
  'Context props: propHints lists, per narration line, the objects the story world implies even when the line does not name them (a courier means a motorbike, cardboard parcels and a street). Add them on your own initiative, in the set that line plays in, without being asked: one to three of them near the people, beside or behind them as seen from the camera, never between the lens and a face. Give the person the hold it names when their hand is empty. Leave out objects that make no sense in the place (no motorbike inside an office).'

function segmentDistance(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, len = dx * dx + dz * dz
  const u = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len)) : 0
  return Math.hypot(x - (ax + dx * u), z - (az + dz * u))
}

const INDOOR_ONLY_NOT:CartoonPropKind[] = ['motorbike', 'car', 'boat', 'foodcart', 'stall', 'lamp', 'bicycle', 'tree', 'truck', 'pickup', 'ambulance', 'excavator', 'log', 'mudflow', 'kite', 'bird']
const INDOOR_SETTINGS = ['room', 'office', 'lobby', 'meeting', 'bossroom', 'pantry', 'bedroom']
const WATER_SETTINGS = ['ocean', 'underwater', 'deck']

/**
 * After planning: a set whose shots clearly play in one of these worlds gets the key objects it lacks (at most two)
 * placed beside the first person in it, and the person each line is about gets the context's hold if their hand is
 * empty. Never adds a prop that does not belong in the place, and never on top of a person or another prop.
 */
export function addContextProps(plan: CartoonPlan, cues: TimedLine[]): { plan: CartoonPlan; added: string[] } {
  const added: string[] = []
  const sets = plan.sets.map((set) => {
    if (WATER_SETTINGS.includes(set.setting)) return set
    const shots = plan.shots.filter((s) => s.set === set.id)
    if (!shots.length) return set
    const text = shots.map((s) => shotNarration(s, cues)).join(' ')
    const props = [...set.props]
    for (const context of contextsOf(text)) for (const key of context.props.slice(0, 2)) {
      if (props.some((p) => p.kind === key)) continue
      // The planner's own version of the thing (a custom prop it named after it) stands in for the built-in one.
      if (props.some((p) => p.kind === 'custom' && context.words.test(`${p.id} ${p.text}`.replace(/[_-]+/g, ' ')))) continue
      if (INDOOR_SETTINGS.includes(set.setting) && INDOOR_ONLY_NOT.includes(key)) continue
      const anchor = shots[0].actors.find((a) => a.id === shots[0].subject) ?? shots[0].actors[0]
      if (!anchor) continue
      if (key === 'kite') {
        // In the flyer's hand rather than beside the action, and flying over whoever stands with them, so both people
        // and the kite fit one narrow frame.
        const partner = shots[0].actors.find((a) => a !== anchor && a.role !== 'background' && Math.abs(a.x - anchor.x) < 3)
        const side = partner && partner.x < anchor.x ? -1 : 1
        props.push({ id: `${context.id}-${key}`, kind: key, x: Math.round((anchor.x + side * 0.3) * 10) / 10, z: Math.round((anchor.z - 0.05) * 100) / 100, yaw: side < 0 ? 180 : 0, scale: 1, color: '', text: '', parts: [], y: 0, pattern: 'none' })
        added.push(`${set.id}:${key}`)
        continue
      }
      // Every walk, stretched 4 m past its end: a front tracking camera rides ahead of the walker, so a prop there sits
      // right in front of the lens.
      const paths = shots.flatMap((s) => s.actors.map((a) => {
        const dx = a.toX - a.x, dz = a.toZ - a.z, len = Math.hypot(dx, dz)
        return len < 0.1 ? [a.x, a.z, a.x, a.z] : [a.x, a.z, a.toX + (dx / len) * 4, a.toZ + (dz / len) * 4]
      }))
      const box = cartoonPropBox({ kind: key, parts: [] })
      const reach = Math.max(box.hx, box.hz)
      // Behind and beside the person (most framings look from +z), never where anyone stands, walks or is filmed from.
      const spots = [[1.6, -1.6], [-1.6, -1.6], [0, -2.6], [2.6, -2.4], [-2.6, -2.4], [3.4, -0.6], [-3.4, -0.6], [0, -4]]
      const free = spots.map(([dx, dz]) => [anchor.x + dx * Math.max(1, reach), anchor.z + dz * Math.max(1, reach)])
        .find(([x, z]) => Math.abs(x) < 7.5 && Math.abs(z) < 7.5
          && paths.every(([ax, az, bx, bz]) => segmentDistance(x, z, ax, az, bx, bz) > reach + 1)
          && props.every((p) => Math.hypot(p.x - x, p.z - z) > reach + Math.max(...(() => { const b = cartoonPropBox(p); return [b.hx, b.hz] })()) * p.scale + 0.3))
      if (!free) continue
      const prop: CartoonProp = {
        id: `${context.id}-${key}`, kind: key, x: Math.round(free[0] * 10) / 10, z: Math.round(free[1] * 10) / 10,
        // Side-on to the usual camera on the +z side: a car lies along z, so it is turned; a motorbike or bicycle already
        // lies along x, and turning it showed two thin wheels end-on.
        yaw: key === 'car' ? 90 : 0, scale: key === 'crate' ? 0.6 : 1,
        color: context.colors?.[key] ?? '', text: '', parts: [], y: 0, pattern: 'none'
      }
      props.push(prop)
      added.push(`${set.id}:${key}`)
    }
    return props.length === set.props.length ? set : { ...set, props }
  })
  const shots = plan.shots.map((shot) => {
    const holds = contextsOf(shotNarration(shot, cues)).map((c) => c.hold).filter((h): h is CartoonHold => !!h)
    if (!holds.length) return shot
    const actors = shot.actors.map((a) => (a.id === shot.subject && a.hold === 'none' ? { ...a, hold: holds[0] } : a))
    return actors.some((a, i) => a !== shot.actors[i]) ? { ...shot, actors } : shot
  })
  return { plan: { ...plan, sets, shots }, added }
}
