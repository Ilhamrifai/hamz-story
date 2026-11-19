import { CARTOON_PLATES, cartoonFlipAt, cartoonPlateText, type CartoonPlan, type CartoonPlate, type CartoonProp } from '@shared/cartoon'

type G = CanvasRenderingContext2D

const INK = '#241726'
const PAPER = '#fffaf0'
const FONT = '"Poppins", "Segoe UI", sans-serif'

/**
 * Whether dark ink reads better than white on a colour. A planner gives a building a pale wall colour, and its name
 * board takes that colour: white letters on it could not be read.
 */
function pale(hex: string): boolean {
  const found = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!found) return false
  const n = parseInt(found[1], 16)
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.58
}

/** Seconds a plate takes to flip to its new value: it squashes shut on the old one and springs open on the new. */
export const PLATE_FLIP_SEC = 0.34

/** Words broken into at most `rows` lines that fit `width` at the current font. */
function wrap(g: G, words: string, width: number, rows: number): string[] {
  const out: string[] = []
  let line = ''
  for (const word of words.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (line && g.measureText(next).width > width) { out.push(line); line = word } else line = next
  }
  if (line) out.push(line)
  return out.length > rows ? [...out.slice(0, rows - 1), out.slice(rows - 1).join(' ')] : out
}

/** The biggest bold size at which `words` fit the box in at most `rows` lines; returns the lines to draw. */
function fit(g: G, words: string, width: number, height: number, rows: number, weight = 800): { size: number; lines: string[] } {
  let size = height
  for (let i = 0; i < 18; i++) {
    g.font = `${weight} ${Math.max(4, Math.round(size))}px ${FONT}`
    const lines = wrap(g, words, width, rows)
    const wide = Math.max(...lines.map((l) => g.measureText(l).width), 1)
    if (lines.length * size * 1.08 <= height && wide <= width) return { size, lines }
    size *= Math.min(0.92, Math.max(0.6, Math.min(width / wide, height / (lines.length * size * 1.08))))
  }
  g.font = `${weight} ${Math.max(4, Math.round(size))}px ${FONT}`
  return { size, lines: wrap(g, words, width, rows) }
}

function lines(g: G, found: { size: number; lines: string[] }, cx: number, cy: number): void {
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  found.lines.forEach((l, i) => g.fillText(l, cx, cy + (i - (found.lines.length - 1) / 2) * found.size * 1.08))
}

/**
 * One plate in the rectangle x, y, w, h of any 2D context: the texture of a 3D plate and the flat painter's picture are
 * the same drawing. `price` is a price board (a coloured header with the label, the value big under it), `tag` a paper
 * label tied to a sack or standing on a pile, `panel` words painted on a side, `name` a building's name board.
 */
export function paintPlate(g: G, x: number, y: number, w: number, h: number, words: { head: string; value: string }, look: CartoonPlate['look'], tint: string): void {
  const edge = Math.max(1.5, Math.min(w, h) * 0.045)
  g.save()
  g.lineJoin = 'round'
  if (look === 'price') {
    const head = words.head ? h * 0.3 : 0
    g.fillStyle = PAPER
    g.fillRect(x, y, w, h)
    if (head) {
      g.fillStyle = tint || '#c8362b'
      g.fillRect(x, y, w, head)
      g.fillStyle = pale(tint) ? INK : '#ffffff'
      lines(g, fit(g, words.head.toUpperCase(), w * 0.9, head * 0.7, 1), x + w / 2, y + head / 2)
    }
    g.fillStyle = INK
    lines(g, fit(g, words.value, w * 0.9, (h - head) * 0.8, 2, 900), x + w / 2, y + head + (h - head) / 2)
    g.strokeStyle = INK
    g.lineWidth = edge
    g.strokeRect(x + edge / 2, y + edge / 2, w - edge, h - edge)
  } else {
    g.fillStyle = look === 'name' ? (tint || '#23408e') : PAPER
    g.strokeStyle = INK
    g.lineWidth = edge
    g.beginPath(); g.roundRect(x + edge / 2, y + edge / 2, w - edge, h - edge, Math.min(w, h) * (look === 'tag' ? 0.16 : 0.06)); g.fill(); g.stroke()
    g.fillStyle = look === 'name' && !pale(tint) ? '#ffffff' : INK
    const text = [words.head, words.value].filter(Boolean)
    if (text.length === 2) {
      // A label over its value: the value is what the eye should land on.
      lines(g, fit(g, text[0].toUpperCase(), w * 0.86, h * 0.3, 1, 700), x + w / 2, y + h * 0.26)
      lines(g, fit(g, text[1], w * 0.88, h * 0.46, 1, 900), x + w / 2, y + h * 0.66)
    } else lines(g, fit(g, look === 'name' ? (text[0] ?? '').toUpperCase() : text[0] ?? '', w * 0.88, h * 0.78, 2), x + w / 2, y + h / 2)
  }
  g.restore()
}

/** What a prop's plate shows at time t, or null when the prop has none or nothing to write on it. */
export function plateOf(prop: CartoonProp): { plate: CartoonPlate; text: string; flips: boolean } | null {
  const plate = CARTOON_PLATES[prop.kind]
  const text = prop.text.trim() || plate?.fallback || ''
  return plate && text ? { plate, text, flips: text.includes('>') } : null
}

/**
 * How tall a flipping plate is drawn at time t (1 is whole) and which words it shows: it closes on the old value over
 * the first third of the flip and springs open on the new one.
 */
export function plateAt(plan: Pick<CartoonPlan, 'shots'>, setId: string, prop: CartoonProp, text: string, t: number): { words: { head: string; value: string }; open: number } {
  const since = text.includes('>') ? cartoonFlipAt(plan, setId, prop.id, t) : -1
  if (since < 0) return { words: cartoonPlateText(text, false), open: 1 }
  const u = Math.min(1, since / PLATE_FLIP_SEC)
  if (u < 0.33) return { words: cartoonPlateText(text, false), open: Math.max(0.06, 1 - u / 0.33) }
  const k = (u - 0.33) / 0.67
  // Overshoots a little and settles, like a board clacking over.
  return { words: cartoonPlateText(text, true), open: Math.max(0.06, 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2)) }
}
