import { drawMotionScene, readMotionScene, type MotionCanvas, type MotionScene } from './motionScene'

type Matrix = [number, number, number, number, number, number]
type Box = [number, number, number, number]
interface State { matrix: Matrix; clip: Box; alpha: number }

const intersect = (a: Box, b: Box): Box => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]
const area = (b: Box): number => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1])

/** Coarse bounds measured through the drawing engine keep keyframes, parents and masks consistent with playback. */
function visibility(scene: MotionScene): number {
  let score = 0
  for (const fraction of [0, 0.15, 0.35, 0.55, 0.75, 1]) {
    let state: State = { matrix: [1, 0, 0, 1, 0, 0], clip: [0, 0, scene.width, scene.height], alpha: 1 }
    const stack: State[] = []
    let bounds: Box = [Infinity, Infinity, -Infinity, -Infinity]
    const multiply = (next: Matrix): void => {
      const [a, b, c, d, e, f] = state.matrix, [g, h, i, j, k, l] = next
      state.matrix = [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f]
    }
    const point = (x: number, y: number): void => {
      const [a, b, c, d, e, f] = state.matrix, px = a * x + c * y + e, py = b * x + d * y + f
      bounds = [Math.min(bounds[0], px), Math.min(bounds[1], py), Math.max(bounds[2], px), Math.max(bounds[3], py)]
    }
    const rectangle = (x: number, y: number, w: number, h: number): void => {
      point(x, y); point(x + w, y); point(x + w, y + h); point(x, y + h)
    }
    const record = (color: string | object): void => {
      const size = area(bounds)
      if (color === 'transparent' || state.alpha < 0.1 || !Number.isFinite(size) || size < 1) return
      // Equal primitive weights keep a full-screen backdrop from hiding a missing foreground object.
      score += area(intersect(bounds, state.clip)) / size
    }
    const ctx: MotionCanvas = {
      fillStyle: 'transparent', strokeStyle: 'transparent', lineWidth: 0, lineCap: 'round', lineJoin: 'round', font: '', textBaseline: 'top',
      get globalAlpha() { return state.alpha }, set globalAlpha(value: number) { state.alpha = value },
      save() { stack.push({ matrix: [...state.matrix], clip: [...state.clip], alpha: state.alpha }) },
      restore() { state = stack.pop()! },
      translate(x, y) { multiply([1, 0, 0, 1, x, y]) },
      scale(x, y) { multiply([x, 0, 0, y, 0, 0]) },
      rotate(angle) { multiply([Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0]) },
      beginPath() { bounds = [Infinity, Infinity, -Infinity, -Infinity] },
      rect: rectangle,
      ellipse(x, y, rx, ry) { rectangle(x - rx, y - ry, rx * 2, ry * 2) },
      moveTo: point, lineTo: point,
      bezierCurveTo(x1, y1, x2, y2, x, y) { point(x1, y1); point(x2, y2); point(x, y) },
      quadraticCurveTo(cx, cy, x, y) { point(cx, cy); point(x, y) }, closePath() {},
      fill() { record(this.fillStyle) }, stroke() { if (this.lineWidth > 0) record(this.strokeStyle) },
      clip() { state.clip = intersect(state.clip, bounds) },
      // The renderer's sole fillRect is its background, which does not indicate subject visibility.
      fillRect() {},
      measureText(text) { return { width: text.length * (parseFloat(this.font.replace(/^600 /, '')) || 36) * 0.6 } },
      fillText(text, x, y) {
        const height = parseFloat(this.font.replace(/^600 /, '')) || 36
        bounds = [Infinity, Infinity, -Infinity, -Infinity]
        rectangle(x, y, this.measureText(text).width, height); record(this.fillStyle)
      }
    }
    drawMotionScene(ctx, scene, scene.duration * fraction, scene.width, scene.height)
  }
  return score
}

/** Recover a common AI mistake: a zero-position group with a nonzero pivot shifts every child off screen. */
export function repairMotionFraming(input: MotionScene): { scene: MotionScene; groupIds: string[] } {
  let scene = readMotionScene(input)
  const groupIds: string[] = []
  let before = visibility(scene)
  for (const group of scene.layers) {
    const tr = group.transform
    if (group.shape.kind !== 'group' || Math.abs(tr.x) > 0.001 || Math.abs(tr.y) > 0.001
      || Math.hypot(tr.anchorX, tr.anchorY) < 40 || !scene.layers.some((l) => l.parentId === group.id)) continue
    // An early large translation is usually an intentional entrance, rather than a forgotten pivot position.
    if (group.tracks.some((track) => (track.property === 'x' || track.property === 'y') && track.keys.some((key) =>
      key.time <= scene.duration * 0.25 && Math.abs(key.value) > Math.max(40, Math.abs(track.property === 'x' ? tr.anchorX : tr.anchorY) * 0.15)))) continue
    const candidate = structuredClone(scene)
    const layer = candidate.layers.find((l) => l.id === group.id)!
    layer.transform.x += tr.anchorX; layer.transform.y += tr.anchorY
    for (const track of layer.tracks) {
      if (track.property === 'x' || track.property === 'y') {
        const offset = track.property === 'x' ? tr.anchorX : tr.anchorY
        for (const key of track.keys) key.value += offset
      }
    }
    // A pivot can intentionally lie outside the frame. Keep it unless the sampled scene clearly improves.
    try { readMotionScene(candidate) } catch { continue }
    const after = visibility(candidate)
    if (after > before + 2) { scene = candidate; before = after; groupIds.push(group.id) }
  }
  return { scene, groupIds }
}
