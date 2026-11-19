import type { CartoonPlan } from '@shared/cartoon'
import type { CartoonCard, CartoonCardIcon } from '@shared/cartoonCards'
import { modeAt } from '@shared/cartoonPerformance'
import { actorAt, sitDrop } from './camera'
import { headTop } from './cinematic'

type G = CanvasRenderingContext2D
type Project = (x: number, y: number, z: number) => [number, number] | null

const INK = '#2a2230'
const PAPER = '#fffdf6'
const GOLD = '#f5c542'
const RED = '#e2453c'
const GREEN = '#3fae5a'
const CHALK = '#f4f1e6'
const TONE: Record<CartoonCard['tone'], [string, string]> = { yellow: [GOLD, INK], red: [RED, '#ffffff'], green: [GREEN, '#ffffff'], dark: [INK, '#ffffff'] }
const FONT = '"Poppins", "Segoe UI", sans-serif'

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
/** Pop in with a small overshoot, so cards land like the stickers of the reference instead of fading up. */
const pop = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2))

/** Small flat icons shared by bubbles, notes and charts; drawn around (0, 0) in a box of side 2 * r. */
export function drawCardIcon(g: G, icon: CartoonCardIcon, r: number): void {
  const lw = Math.max(1.5, r * 0.09)
  g.lineWidth = lw
  g.lineJoin = g.lineCap = 'round'
  g.strokeStyle = INK
  const shape = (fill: string, path: () => void): void => { g.beginPath(); path(); g.fillStyle = fill; g.fill(); g.stroke() }
  const wheel = (x: number, y: number, rr: number): void => {
    shape('#3a3440', () => g.arc(x, y, rr, 0, Math.PI * 2))
    shape('#c9ccd4', () => g.arc(x, y, rr * 0.45, 0, Math.PI * 2))
  }
  switch (icon) {
    case 'money':
      shape('#7fc37a', () => g.roundRect(-r * 0.95, -r * 0.35, r * 1.6, r * 0.9, r * 0.08))
      shape('#f29bb0', () => g.roundRect(-r * 0.6, -r * 0.6, r * 1.6, r * 0.9, r * 0.08))
      shape('#ffffff', () => g.arc(r * 0.2, -r * 0.15, r * 0.26, 0, Math.PI * 2))
      g.fillStyle = INK; g.font = `800 ${r * 0.3}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Rp', r * 0.2, -r * 0.14)
      break
    case 'coin':
      shape(GOLD, () => g.arc(0, 0, r * 0.75, 0, Math.PI * 2))
      g.beginPath(); g.arc(0, 0, r * 0.5, 0, Math.PI * 2); g.stroke()
      break
    case 'motorbike':
      wheel(-r * 0.6, r * 0.35, r * 0.34); wheel(r * 0.62, r * 0.35, r * 0.34)
      shape(RED, () => { g.moveTo(-r * 0.75, r * 0.05); g.lineTo(-r * 0.2, -r * 0.35); g.lineTo(r * 0.45, -r * 0.4); g.lineTo(r * 0.7, -r * 0.05); g.lineTo(r * 0.2, r * 0.2); g.closePath() })
      shape('#bfe3f2', () => { g.moveTo(r * 0.3, -r * 0.4); g.lineTo(r * 0.45, -r * 0.7); g.lineTo(r * 0.6, -r * 0.4); g.closePath() })
      shape('#2a2230', () => g.roundRect(-r * 0.75, -r * 0.42, r * 0.55, r * 0.14, r * 0.07))
      break
    case 'scooter':
      wheel(-r * 0.55, r * 0.45, r * 0.26); wheel(r * 0.6, r * 0.45, r * 0.26)
      shape('#4a78c9', () => { g.moveTo(-r * 0.8, r * 0.3); g.quadraticCurveTo(-r * 0.75, -r * 0.15, -r * 0.2, -r * 0.1); g.lineTo(r * 0.2, -r * 0.1); g.lineTo(r * 0.35, r * 0.3); g.closePath() })
      shape('#4a78c9', () => { g.moveTo(r * 0.3, r * 0.3); g.lineTo(r * 0.5, -r * 0.7); g.lineTo(r * 0.62, -r * 0.7); g.lineTo(r * 0.55, r * 0.3); g.closePath() })
      shape('#2a2230', () => g.roundRect(-r * 0.6, -r * 0.24, r * 0.6, r * 0.14, r * 0.07))
      break
    case 'car':
      shape('#4a78c9', () => { g.moveTo(-r * 0.95, r * 0.3); g.lineTo(-r * 0.9, -r * 0.05); g.lineTo(-r * 0.5, -r * 0.1); g.lineTo(-r * 0.25, -r * 0.5); g.lineTo(r * 0.45, -r * 0.5); g.lineTo(r * 0.7, -r * 0.1); g.lineTo(r * 0.95, -r * 0.02); g.lineTo(r * 0.95, r * 0.3); g.closePath() })
      shape('#bfe3f2', () => g.roundRect(-r * 0.15, -r * 0.42, r * 0.5, r * 0.28, r * 0.05))
      wheel(-r * 0.5, r * 0.33, r * 0.22); wheel(r * 0.55, r * 0.33, r * 0.22)
      break
    case 'house':
      shape('#f2dfb8', () => g.rect(-r * 0.65, -r * 0.15, r * 1.3, r * 0.85))
      shape('#c8553d', () => { g.moveTo(-r * 0.85, -r * 0.1); g.lineTo(0, -r * 0.8); g.lineTo(r * 0.85, -r * 0.1); g.closePath() })
      shape('#8a5a3a', () => g.rect(-r * 0.15, r * 0.25, r * 0.3, r * 0.45))
      break
    case 'rice':
      for (let i = -3; i <= 3; i++) {
        g.beginPath(); g.moveTo(i * r * 0.08, r * 0.7); g.quadraticCurveTo(i * r * 0.18, 0, i * r * 0.3, -r * 0.6); g.strokeStyle = '#7bb24a'; g.lineWidth = lw * 1.4; g.stroke()
        g.beginPath(); g.ellipse(i * r * 0.3, -r * 0.65, r * 0.07, r * 0.13, i * 0.2, 0, Math.PI * 2); g.fillStyle = '#e8c547'; g.fill()
      }
      g.strokeStyle = INK
      break
    case 'sack':
      shape('#d9b98a', () => { g.moveTo(-r * 0.5, -r * 0.45); g.quadraticCurveTo(-r * 0.85, r * 0.75, 0, r * 0.75); g.quadraticCurveTo(r * 0.85, r * 0.75, r * 0.5, -r * 0.45); g.closePath() })
      shape('#a8834f', () => g.roundRect(-r * 0.4, -r * 0.62, r * 0.8, r * 0.2, r * 0.06))
      break
    case 'phone':
      shape('#2a2230', () => g.roundRect(-r * 0.38, -r * 0.75, r * 0.76, r * 1.5, r * 0.12))
      shape('#8fd3f0', () => g.roundRect(-r * 0.3, -r * 0.6, r * 0.6, r * 1.15, r * 0.06))
      break
    case 'laptop':
      shape('#c9ccd4', () => g.roundRect(-r * 0.7, -r * 0.6, r * 1.4, r * 0.9, r * 0.06))
      shape('#8fd3f0', () => g.rect(-r * 0.6, -r * 0.5, r * 1.2, r * 0.7))
      shape('#9aa0ac', () => { g.moveTo(-r * 0.9, r * 0.3); g.lineTo(r * 0.9, r * 0.3); g.lineTo(r * 0.75, r * 0.5); g.lineTo(-r * 0.75, r * 0.5); g.closePath() })
      break
    case 'check':
      g.beginPath(); g.moveTo(-r * 0.6, 0); g.lineTo(-r * 0.15, r * 0.45); g.lineTo(r * 0.7, -r * 0.5); g.strokeStyle = GREEN; g.lineWidth = r * 0.3; g.stroke(); g.strokeStyle = INK
      break
    case 'cross':
      g.beginPath(); g.moveTo(-r * 0.55, -r * 0.55); g.lineTo(r * 0.55, r * 0.55); g.moveTo(r * 0.55, -r * 0.55); g.lineTo(-r * 0.55, r * 0.55); g.strokeStyle = RED; g.lineWidth = r * 0.28; g.stroke(); g.strokeStyle = INK
      break
    case 'question':
      shape(PAPER, () => g.roundRect(-r * 0.6, -r * 0.7, r * 1.2, r * 1.4, r * 0.12))
      g.fillStyle = INK; g.font = `900 ${r * 1.1}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 0, r * 0.05)
      break
    case 'idea':
      shape('#ffe066', () => g.arc(0, -r * 0.15, r * 0.55, 0, Math.PI * 2))
      shape('#c9ccd4', () => g.roundRect(-r * 0.25, r * 0.35, r * 0.5, r * 0.35, r * 0.06))
      break
    case 'clock':
      shape(PAPER, () => g.arc(0, 0, r * 0.75, 0, Math.PI * 2))
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r * 0.5); g.moveTo(0, 0); g.lineTo(r * 0.35, r * 0.1); g.stroke()
      break
    case 'heart':
      shape(RED, () => { g.moveTo(0, r * 0.65); g.bezierCurveTo(-r * 1.1, -r * 0.1, -r * 0.5, -r * 0.95, 0, -r * 0.35); g.bezierCurveTo(r * 0.5, -r * 0.95, r * 1.1, -r * 0.1, 0, r * 0.65) })
      break
    case 'book':
      shape(PAPER, () => { g.moveTo(0, -r * 0.45); g.lineTo(-r * 0.85, -r * 0.6); g.lineTo(-r * 0.85, r * 0.5); g.lineTo(0, r * 0.65); g.lineTo(r * 0.85, r * 0.5); g.lineTo(r * 0.85, -r * 0.6); g.closePath() })
      g.beginPath(); g.moveTo(0, -r * 0.45); g.lineTo(0, r * 0.65); g.stroke()
      break
    case 'gift':
      shape('#e2453c', () => g.rect(-r * 0.65, -r * 0.2, r * 1.3, r * 0.85))
      shape('#f5c542', () => g.rect(-r * 0.12, -r * 0.2, r * 0.24, r * 0.85))
      shape('#ff6b5e', () => g.rect(-r * 0.75, -r * 0.45, r * 1.5, r * 0.28))
      break
    case 'star':
      shape(GOLD, () => {
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.35 : r * 0.8; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) }
        g.closePath()
      })
      break
    case 'food':
      shape('#ffffff', () => g.ellipse(0, r * 0.25, r * 0.85, r * 0.3, 0, 0, Math.PI * 2))
      shape('#f6f1e4', () => g.arc(0, r * 0.05, r * 0.5, Math.PI, 0))
      break
    case 'drop':
      shape('#5fb7f0', () => { g.moveTo(0, -r * 0.75); g.quadraticCurveTo(r * 0.65, r * 0.1, r * 0.5, r * 0.35); g.arc(0, r * 0.3, r * 0.5, 0, Math.PI); g.quadraticCurveTo(-r * 0.65, r * 0.1, 0, -r * 0.75) })
      break
    case 'none':
      break
  }
}

/** Lines of at most `max` px, breaking at spaces. */
function wrap(g: G, text: string, max: number): string[] {
  const out: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (line && g.measureText(next).width > max) { out.push(line); line = word } else line = next
  }
  if (line) out.push(line)
  return out
}

/** A white comic bubble with a tail toward (tx, ty); a thought bubble is a cloud with trailing dots instead. */
function bubble(g: G, x: number, y: number, w: number, h: number, tx: number, ty: number, thought: boolean, u: number): void {
  g.lineWidth = Math.max(2, u * 2.2)
  g.strokeStyle = INK
  g.fillStyle = '#ffffff'
  if (thought) {
    const bumps = 9
    g.beginPath()
    for (let i = 0; i < bumps; i++) {
      const a = (i / bumps) * Math.PI * 2, bx = x + w / 2 + Math.cos(a) * w * 0.44, by = y + h / 2 + Math.sin(a) * h * 0.38
      g.moveTo(bx + w * 0.17, by)
      g.arc(bx, by, w * 0.17, 0, Math.PI * 2)
    }
    g.fill()
    g.beginPath(); g.ellipse(x + w / 2, y + h / 2, w * 0.44, h * 0.38, 0, 0, Math.PI * 2); g.fill()
    // Only the outer rim is inked, as in a hand-drawn cloud: stroke each bump's outer half.
    for (let i = 0; i < bumps; i++) {
      const a = (i / bumps) * Math.PI * 2, bx = x + w / 2 + Math.cos(a) * w * 0.44, by = y + h / 2 + Math.sin(a) * h * 0.38
      g.beginPath(); g.arc(bx, by, w * 0.17, a - 1.25, a + 1.25); g.stroke()
    }
    const sx = x + w / 2, sy = y + h
    for (const [k, rr] of [[0.35, 0.035], [0.7, 0.022]] as const) {
      g.beginPath(); g.arc(sx + (tx - sx) * k, sy + (ty - sy) * k, w * rr, 0, Math.PI * 2); g.fill(); g.stroke()
    }
    return
  }
  const r = Math.min(h / 2, u * 14)
  const bx = clamp(tx, x + r + u * 10, x + w - r - u * 10)
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fill(); g.stroke()
  g.beginPath()
  g.moveTo(bx - u * 9, y + h - g.lineWidth)
  g.lineTo(bx + (tx - bx) * 0.25 + u * 4, y + h + u * 16)
  g.lineTo(bx + u * 9, y + h - g.lineWidth)
  g.fill()
  g.beginPath(); g.moveTo(bx - u * 9, y + h); g.lineTo(bx + (tx - bx) * 0.25 + u * 4, y + h + u * 16); g.lineTo(bx + u * 9, y + h); g.stroke()
}

/**
 * Draws the cards of shot `index` at t over the finished picture. `project` places a point of the world on the frame
 * (for bubbles over heads); `chalk` draws lines, text and charts in chalk on a board.
 */
export function drawCartoonCards(g: G, plan: CartoonPlan, index: number, t: number, project: Project, width: number, height: number, chalk: boolean): void {
  const shot = plan.shots[index]
  const cards = (shot?.cards ?? []).filter((c) => t >= c.at && t < c.end)
  if (!cards.length) return
  const u = Math.min(width, height) / 360
  const top = height * 0.07, floor = height * 0.64
  let lineY = top + height * 0.08
  for (const card of cards) {
    const k = pop((t - card.at) / 0.32)
    const out = clamp((card.end - t) / 0.18, 0, 1)
    if (k <= 0) continue
    g.save()
    g.globalAlpha = out
    const at = (cx: number, cy: number): void => { g.translate(cx, cy); g.scale(k, k); g.translate(-cx, -cy) }
    const sideX = card.position === 'left' ? width * 0.27 : card.position === 'right' ? width * 0.73 : width / 2
    if (card.kind === 'speech' || card.kind === 'thought') {
      const actor = shot.actors.find((a) => a.id === card.target)
      const p = actor ? actorAt(actor, t) : { x: 0, z: 0 }
      const head = project(p.x, headTop(plan, card.target) + 0.15, p.z) ?? [width / 2, height * 0.4]
      const thought = card.kind === 'thought'
      g.font = `700 ${Math.round(u * 15)}px ${FONT}`
      const lines = card.text ? wrap(g, card.text, width * 0.5) : []
      const tw = Math.max(...lines.map((l) => g.measureText(l).width), 0)
      const iconR = card.icon !== 'none' ? u * (thought ? 34 : 18) : 0
      const w = thought ? Math.max(width * 0.42, tw + u * 70) : Math.max(tw + u * 34, iconR * 2 + u * 34)
      const h = thought ? Math.max(height * 0.13, iconR * 2 + lines.length * u * 18 + u * 40) : lines.length * u * 19 + u * 26 + (iconR ? iconR * 2 + u * 6 : 0)
      const x = clamp(head[0] - w / 2, width * 0.04, width * 0.96 - w)
      const y = clamp(head[1] - h - u * (thought ? 34 : 26), top, floor - h)
      at(x + w / 2, y + h)
      bubble(g, x, y, w, h, head[0], head[1], thought, u)
      let cy = y + (thought ? h * 0.5 - (iconR + lines.length * u * 9) + iconR : u * 13 + iconR)
      if (iconR) { g.save(); g.translate(x + w / 2, cy + (thought ? 0 : u * 2)); drawCardIcon(g, card.icon, iconR); g.restore(); cy += iconR + u * (thought ? 14 : 12) }
      g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'
      g.font = `700 ${Math.round(u * 15)}px ${FONT}`
      lines.forEach((l, i) => g.fillText(l, x + w / 2, cy + i * u * 19 + (iconR ? 0 : u * 6)))
    } else if (card.kind === 'tag') {
      const [fill, ink] = TONE[card.tone]
      g.font = `900 ${Math.round(u * 22)}px ${FONT}`
      const tw = g.measureText(card.text).width, w = tw + u * 26, h = u * 38
      // A tag that names someone hangs just over their head (lower when they sit), the way the reference pins a name
      // badge on a character: at the top of the frame it read as a title, far from the person it was about.
      const owner = shot.actors.find((a) => a.id === card.target)
      const spot = owner ? actorAt(owner, t) : null
      const crown = owner && spot ? project(spot.x, headTop(plan, owner.id) + 0.12 - (modeAt(owner, t) === 'sit' ? sitDrop(plan.cast.find((c) => c.id === owner.id)?.build ?? 'adult', owner.seat) : 0), spot.z) : null
      const y = crown ? clamp(crown[1] - h - u * 8, top, floor - h) : card.position === 'center' ? height * 0.3 : top + height * 0.06
      const x = clamp((crown ? crown[0] : sideX) - w / 2, width * 0.04, width * 0.96 - w)
      at(x + w / 2, y + h / 2)
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.roundRect(x + u * 3, y + u * 4, w, h, u * 6); g.fill()
      g.fillStyle = fill; g.strokeStyle = INK; g.lineWidth = u * 2.2; g.beginPath(); g.roundRect(x, y, w, h, u * 6); g.fill(); g.stroke()
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(card.text, x + w / 2, y + h / 2 + u)
    } else if (card.kind === 'line') {
      const color = chalk ? CHALK : INK
      const iconR = card.icon !== 'none' ? u * 17 : 0
      const lead = iconR ? iconR * 2 + u * 12 : 0
      // A line longer than the frame is written smaller, then on two rows: it used to run off both edges of a vertical frame.
      const room = width * 0.88 - lead
      let size = u * 20
      g.font = `800 ${Math.round(size)}px ${FONT}`
      const full = g.measureText(card.text).width
      if (full > room) { size = Math.max(u * 15, (size * room) / full); g.font = `800 ${Math.round(size)}px ${FONT}` }
      const rows = g.measureText(card.text).width > room ? wrap(g, card.text, room).slice(0, 2) : [card.text]
      const tw = Math.max(...rows.map((r) => g.measureText(r).width)), w = tw + lead
      const step = size * 1.25
      const x = clamp(sideX - w / 2, width * 0.06, Math.max(width * 0.06, width * 0.94 - w)), y = lineY
      lineY += u * 46 + (rows.length - 1) * step
      // Writes on from left to right over half a second, like chalk.
      const reveal = clamp((t - card.at) / 0.5, 0, 1)
      g.save(); g.beginPath(); g.rect(x - u * 4, y - u * 24, (w + u * 8) * reveal, u * 48 + (rows.length - 1) * step); g.clip()
      if (iconR) { g.save(); g.translate(x + iconR, y); drawCardIcon(g, card.icon, iconR); g.restore() }
      g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'middle'
      rows.forEach((row, i) => g.fillText(row, x + lead, y + u + i * step))
      g.restore()
    } else if (card.kind === 'chart') {
      const w = width * 0.78, h = height * 0.24, x = (width - w) / 2, y = height * 0.24
      const color = chalk ? CHALK : INK
      const line = card.trend === 'down' ? RED : GREEN
      const draw = clamp((t - card.at) / 1.1, 0, 1)
      g.strokeStyle = color; g.lineWidth = u * 2.4; g.lineCap = 'round'
      g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + h); g.lineTo(x + w, y + h); g.stroke()
      const pts = Array.from({ length: 6 }, (_, i) => {
        const f = i / 5, rise = card.trend === 'up' ? f : card.trend === 'down' ? 1 - f * 0.55 : 0.5
        const wiggle = Math.sin(i * 1.7) * 0.05
        return [x + u * 14 + f * (w - u * 28), y + h - (u * 10 + (rise * 0.8 + wiggle) * (h - u * 20))] as const
      })
      g.save(); g.beginPath(); g.rect(x, y - h, w * draw + u * 4, h * 3); g.clip()
      g.strokeStyle = line; g.lineWidth = u * 4
      g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke()
      if (card.icon !== 'none') pts.slice(1).forEach(([px, py]) => { g.save(); g.translate(px, py - u * 16); drawCardIcon(g, card.icon, u * 9); g.restore() })
      g.restore()
      if (card.text) {
        const [fill, ink] = TONE[card.trend === 'down' ? 'red' : card.tone === 'dark' ? 'yellow' : card.tone]
        g.font = `900 ${Math.round(u * 15)}px ${FONT}`
        const tw = g.measureText(card.text).width
        const [lx, ly] = card.trend === 'down' ? [pts[4][0] - tw / 2 - u * 8, pts[4][1] - u * 30] : [x + u * 10, y - u * 30]
        g.fillStyle = fill; g.strokeStyle = INK; g.lineWidth = u * 1.8; g.beginPath(); g.roundRect(lx, ly, tw + u * 16, u * 26, u * 4); g.fill(); g.stroke()
        g.fillStyle = ink; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(card.text, lx + u * 8, ly + u * 13.5)
      }
    } else if (card.kind === 'note') {
      const w = u * 104, h = u * 112
      const x = clamp(sideX - w / 2, width * 0.04, width * 0.96 - w), y = height * 0.26
      at(x + w / 2, y)
      g.translate(x + w / 2, y + h / 2); g.rotate(card.position === 'right' ? 0.06 : -0.05); g.translate(-(x + w / 2), -(y + h / 2))
      g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(x + u * 4, y + u * 5, w, h)
      g.fillStyle = card.tone === 'yellow' ? '#fff3a8' : PAPER; g.strokeStyle = '#cfc6b0'; g.lineWidth = u; g.fillRect(x, y, w, h); g.strokeRect(x, y, w, h)
      g.fillStyle = RED; g.beginPath(); g.arc(x + w / 2, y + u * 9, u * 6, 0, Math.PI * 2); g.fill()
      if (card.icon !== 'none') { g.save(); g.translate(x + w / 2, y + h * 0.45); drawCardIcon(g, card.icon, u * 28); g.restore() }
      if (card.text) {
        g.fillStyle = INK; g.font = `800 ${Math.round(u * 11)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'
        wrap(g, card.text.toUpperCase(), w - u * 12).slice(0, 2).forEach((l, i) => g.fillText(l, x + w / 2, y + h * 0.82 + i * u * 13 - (card.text.length > 14 ? u * 6 : 0)))
      }
    } else if (card.kind === 'calendar') {
      // A page a phone viewer can read at a glance, in the middle unless a side is asked for: the word before the number
      // in the red header, the number big, the word after it below ("MUNDUR / 2 / MINGGU"); a text without a number
      // (a weekday) fills the page itself. The old page was a corner thumbnail that cut its label at ten letters.
      const w = u * 104, h = u * 112, x = card.position === 'right' ? width * 0.94 - w : card.position === 'left' ? width * 0.06 : (width - w) / 2, y = top + height * 0.05
      at(x + w / 2, y + h / 2)
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.roundRect(x + u * 3, y + u * 4, w, h, u * 7); g.fill()
      g.fillStyle = '#ffffff'; g.strokeStyle = INK; g.lineWidth = u * 2.4; g.beginPath(); g.roundRect(x, y, w, h, u * 7); g.fill(); g.stroke()
      g.fillStyle = RED; g.beginPath(); g.roundRect(x, y, w, u * 28, [u * 7, u * 7, 0, 0]); g.fill(); g.stroke()
      const parts = card.text.toUpperCase().match(/^(.*?)(\d+)(.*)$/)
      const [label, value, unit] = parts ? [parts[1].trim(), parts[2], parts[3].trim()] : ['', card.text.toUpperCase().trim(), '']
      const fitted = (text: string, weight: number, size: number, room: number): void => { g.font = `${weight} ${Math.round(size)}px ${FONT}`; const m = g.measureText(text).width; if (m > room) g.font = `${weight} ${Math.round(size * room / m)}px ${FONT}` }
      g.textAlign = 'center'; g.textBaseline = 'middle'
      if (label) { g.fillStyle = '#ffffff'; fitted(label, 800, u * 15, w - u * 14); g.fillText(label, x + w / 2, y + u * 15) }
      g.fillStyle = INK; fitted(value, 900, parts ? u * 50 : u * 30, w - u * 16); g.fillText(value, x + w / 2, y + h * (unit ? 0.55 : 0.62))
      if (unit) { fitted(unit, 800, u * 14, w - u * 14); g.fillText(unit, x + w / 2, y + h * 0.86) }
    } else if (card.kind === 'book') {
      const w = width * 0.86, h = height * 0.3, x = (width - w) / 2, y = height * 0.2
      at(x + w / 2, y + h / 2)
      g.fillStyle = '#5a3a24'; g.beginPath(); g.roundRect(x - u * 8, y - u * 8, w + u * 16, h + u * 16, u * 6); g.fill()
      g.fillStyle = PAPER; g.fillRect(x, y, w, h)
      g.strokeStyle = INK; g.lineWidth = u * 1.6; g.strokeRect(x, y, w, h)
      g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.stroke()
      // Scribbled lines stand for the rest of the page, so the one readable sentence is what the eye finds.
      g.strokeStyle = '#8f8a9a'; g.lineWidth = u * 1.2
      for (let row = 0; row < 7; row++) for (const side of [0, 1]) {
        const lx = x + side * w / 2 + u * 12, ly = y + u * 16 + row * h * 0.12
        if (side === 1 && row > 3) continue
        g.beginPath()
        for (let s = 0; s <= 14; s++) g.lineTo(lx + s * ((w / 2 - u * 30) / 14), ly + Math.sin(s * 1.9 + row) * u * 1.5)
        g.stroke()
      }
      g.fillStyle = '#26306a'; g.font = `700 ${Math.round(u * 13)}px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'
      const lines = wrap(g, card.text, w / 2 - u * 28).slice(0, 3)
      const tx = x + w / 2 + u * 14, ty = y + h * 0.64
      lines.forEach((l, i) => g.fillText(l, tx, ty + i * u * 17))
      const circle = clamp((t - card.at - 0.4) / 0.6, 0, 1)
      if (circle > 0) {
        const tw = Math.max(...lines.map((l) => g.measureText(l).width))
        g.strokeStyle = GOLD; g.lineWidth = u * 2.6
        g.beginPath(); g.ellipse(tx + tw / 2, ty + (lines.length - 1) * u * 8.5, tw / 2 + u * 14, lines.length * u * 11 + u * 6, -0.05, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * circle); g.stroke()
      }
    } else if (card.kind === 'compare') {
      const r = u * 40, y = height * 0.36, lx = width * 0.28, rx = width * 0.72
      at(width / 2, y)
      g.save(); g.translate(lx, y); drawCardIcon(g, card.icon, r); g.restore()
      g.save(); g.translate(rx, y); drawCardIcon(g, card.icon2, r * 0.9); g.restore()
      const cross = clamp((t - card.at - 0.35) / 0.3, 0, 1)
      if (cross > 0) { g.save(); g.translate(lx, y); g.globalAlpha *= cross; drawCardIcon(g, 'cross', r * 0.9); g.restore() }
      g.strokeStyle = chalk ? CHALK : INK; g.lineWidth = u * 3
      g.beginPath(); g.moveTo(width * 0.43, y); g.lineTo(width * 0.56, y); g.moveTo(width * 0.53, y - u * 7); g.lineTo(width * 0.56, y); g.lineTo(width * 0.53, y + u * 7); g.stroke()
      if (card.text) { g.fillStyle = chalk ? CHALK : INK; g.font = `800 ${Math.round(u * 14)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(card.text, width / 2, y + r * 1.5) }
    }
    g.restore()
  }
}
