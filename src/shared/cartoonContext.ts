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
  { id: 'coffee', words: w('kopi|ngopi|kafe|cafe|teh|minum'),
    note: 'a drink: a small table with chairs, the person holding a cup', props: ['table', 'chair'], hold: 'cup' },
  { id: 'school', words: w('sekolah|guru|murid|siswa|kelas|pr|ujian|rapor|belajar|kuliah|mahasiswa'),
    note: 'school or study: desks, a chair, a bookshelf, papers or documents in hand', props: ['desk', 'chair', 'bookshelf'], hold: 'documents' },
  { id: 'travel', words: w('mudik|merantau|perjalanan|koper|stasiun|terminal|bandara|pesawat|kereta|pulang kampung'),
    note: 'travel: a suitcase in hand, a bench to wait on, a sign with the destination', props: ['bench', 'sign'], hold: 'suitcase' },
  { id: 'phone', words: w('hp|ponsel|handphone|telepon|menelepon|video call|chat|whatsapp|wa|belanja online|notifikasi'),
    note: 'a phone: the person holding a phone and looking at it', props: [], hold: 'phone' },
  { id: 'money', words: w('gaji|uang|duit|utang|hutang|tabungan|bayar|membayar|tagihan|cicilan|rupiah'),
    note: 'money: a moneybag or an envelope in hand, a price on a sign', props: ['sign'], hold: 'moneybag' },
  { id: 'night', words: w('malam|tengah malam|gelap|lampu|listrik padam|mati lampu'),
    note: 'the dark: a street lamp, a lantern in hand', props: ['lamp'], hold: 'lantern' },
  { id: 'car', words: w('mobil|macet|sopir|supir|taksi|parkir'),
    note: 'cars: a parked car by the road', props: ['car'] },
  { id: 'bike', words: w('sepeda|bersepeda|gowes'),
    note: 'cycling: a bicycle beside or under the person', props: ['bicycle'] },
  { id: 'sick', words: w('sakit|rumah sakit|dokter|perawat|opname|klinik'),
    note: 'illness: a bed, a small table, a plant by the window', props: ['bed', 'plant'] },
  { id: 'garden', words: w('kebun|tanaman|menanam|bunga|pohon|taman'),
    note: 'a garden: plants, bushes and a tree around the person', props: ['plant', 'bush', 'tree'] },
  { id: 'fishing', words: w('nelayan|perahu|memancing|mancing|ikan'),
    note: 'fishing: a boat at the shore, crates for the catch', props: ['boat', 'crate'] },
  { id: 'reading', words: w('buku|membaca|perpustakaan|surat|menulis'),
    note: 'reading or writing: a bookshelf, a table, paper in hand', props: ['bookshelf', 'table'], hold: 'paper' }
]

/** The worlds a piece of narration implies. */
export function contextsOf(text: string): CartoonContext[] {
  return CARTOON_CONTEXTS.filter((c) => c.words.test(text))
}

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

const INDOOR_ONLY_NOT:CartoonPropKind[] = ['motorbike', 'car', 'boat', 'foodcart', 'stall', 'lamp', 'bicycle', 'tree']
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
      if (INDOOR_SETTINGS.includes(set.setting) && INDOOR_ONLY_NOT.includes(key)) continue
      const anchor = shots[0].actors.find((a) => a.id === shots[0].subject) ?? shots[0].actors[0]
      if (!anchor) continue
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
        yaw: key === 'motorbike' || key === 'car' || key === 'bicycle' ? 90 : 0, scale: key === 'crate' ? 0.6 : 1,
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
