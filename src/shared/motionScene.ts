export const MOTION_PROPERTIES = ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'opacity', 'reveal'] as const
export type MotionProperty = typeof MOTION_PROPERTIES[number]
export interface MotionKey { time: number; value: number; easing: 'linear' | 'smooth' | 'hold' }
export interface MotionTrack { property: MotionProperty; keys: MotionKey[] }
export interface MotionTransform {
  x: number; y: number; scaleX: number; scaleY: number; rotation: number
  anchorX: number; anchorY: number; opacity: number; reveal: number
}
export interface MotionDrawingElement {
  kind: 'rect' | 'ellipse' | 'path'
  x: number; y: number; width: number; height: number
  fill: string; stroke: string; strokeWidth: number
  path: { op: 'M' | 'L' | 'C' | 'Q' | 'Z'; values: number[] }[]
}
export interface MotionShape {
  kind: 'group' | 'rect' | 'ellipse' | 'path' | 'text' | 'drawing'
  width: number; height: number; fill: string; stroke: string; strokeWidth: number
  text: string; fontSize: number; points: { x: number; y: number }[]
  elements?: MotionDrawingElement[]
}
export interface MotionLayer {
  id: string; name: string; parentId: string | null; shape: MotionShape; transform: MotionTransform
  mask: { x: number; y: number; width: number; height: number } | null; tracks: MotionTrack[]
}
export interface MotionScene {
  version: 1; title: string; width: number; height: number; duration: number; background: string; layers: MotionLayer[]
}
export interface MotionDraft { scene: MotionScene; revision: string; direction: string; stale?: boolean; canAdapt?: boolean }
export const MOTION_SCENE_MAX_CHARS = 120_000
export const MOTION_RENDER_MAX_CHARS = 160_000

const numberSchema = { type: 'number' }
const transformProperties = Object.fromEntries(['x', 'y', 'scaleX', 'scaleY', 'rotation', 'anchorX', 'anchorY', 'opacity', 'reveal'].map((p) => [p, numberSchema]))
const boxProperties = Object.fromEntries(['x', 'y', 'width', 'height'].map((p) => [p, numberSchema]))
export const MOTION_SCENE_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    version: { type: 'integer', enum: [1] }, title: { type: 'string' }, width: numberSchema, height: numberSchema,
    duration: numberSchema, background: { type: 'string' },
    layers: { type: 'array', minItems: 1, maxItems: 48, items: {
      type: 'object', additionalProperties: false,
      properties: {
        id: { type: 'string' }, name: { type: 'string' }, parentId: { type: ['string', 'null'] },
        shape: { type: 'object', additionalProperties: false, properties: {
          kind: { type: 'string', enum: ['group', 'rect', 'ellipse', 'path', 'text', 'drawing'] },
          width: numberSchema, height: numberSchema, fill: { type: 'string' }, stroke: { type: 'string' }, strokeWidth: numberSchema,
          text: { type: 'string' }, fontSize: numberSchema,
          points: { type: 'array', maxItems: 120, items: { type: 'object', additionalProperties: false, properties: { x: numberSchema, y: numberSchema }, required: ['x', 'y'] } },
          elements: { type: 'array', maxItems: 32, items: { type: 'object', additionalProperties: false, properties: {
            kind: { type: 'string', enum: ['rect', 'ellipse', 'path'] }, x: numberSchema, y: numberSchema, width: numberSchema, height: numberSchema,
            fill: { type: 'string' }, stroke: { type: 'string' }, strokeWidth: numberSchema,
            path: { type: 'array', maxItems: 48, items: { type: 'object', additionalProperties: false, properties: {
              op: { type: 'string', enum: ['M', 'L', 'C', 'Q', 'Z'] }, values: { type: 'array', maxItems: 6, items: numberSchema }
            }, required: ['op', 'values'] } }
          }, required: ['kind', 'x', 'y', 'width', 'height', 'fill', 'stroke', 'strokeWidth', 'path'] } }
        }, required: ['kind', 'width', 'height', 'fill', 'stroke', 'strokeWidth', 'text', 'fontSize', 'points', 'elements'] },
        transform: { type: 'object', additionalProperties: false, properties: transformProperties, required: Object.keys(transformProperties) },
        mask: { anyOf: [{ type: 'null' }, { type: 'object', additionalProperties: false, properties: boxProperties, required: Object.keys(boxProperties) }] },
        tracks: { type: 'array', maxItems: 7, items: { type: 'object', additionalProperties: false, properties: {
          property: { type: 'string', enum: [...MOTION_PROPERTIES] },
          keys: { type: 'array', minItems: 1, maxItems: 24, items: { type: 'object', additionalProperties: false, properties: {
            time: numberSchema, value: numberSchema, easing: { type: 'string', enum: ['linear', 'smooth', 'hold'] }
          }, required: ['time', 'value', 'easing'] } }
        }, required: ['property', 'keys'] } }
      }, required: ['id', 'name', 'parentId', 'shape', 'transform', 'mask', 'tracks']
    } }
  }, required: ['version', 'title', 'width', 'height', 'duration', 'background', 'layers']
}

/** Bounded data, rather than model-authored JavaScript, drives the cut-out renderer. */
export function readMotionScene(input: unknown): MotionScene {
  const fail = (): never => { throw new Error('Rencana layer atau keyframe tidak valid. Periksa nilai, waktu, dan hubungan induknya.') }
  if (!input || typeof input !== 'object' || JSON.stringify(input).length > MOTION_SCENE_MAX_CHARS) return fail()
  const s = input as MotionScene
  const n = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
  const color = (v: unknown): v is string => typeof v === 'string' && /^(#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|transparent)$/i.test(v)
  if (s.version !== 1 || typeof s.title !== 'string' || s.title.length > 160 || !n(s.width, 100, 2000) ||
    !n(s.height, 100, 2000) || !n(s.duration, 0.3, 60) || !color(s.background) || !Array.isArray(s.layers) || !s.layers.length || s.layers.length > 48) return fail()
  const ids = new Set<string>()
  let elementCount = 0, commandCount = 0
  for (const l of s.layers) {
    if (!l || typeof l.id !== 'string' || !/^[a-zA-Z0-9_-]{1,60}$/.test(l.id) || ids.has(l.id) || typeof l.name !== 'string' || l.name.length > 100 ||
      !(l.parentId === null || typeof l.parentId === 'string') || !l.shape || !l.transform || !Array.isArray(l.tracks) || l.tracks.length > 7) return fail()
    ids.add(l.id)
    const sh = l.shape, tr = l.transform
    if (!['group', 'rect', 'ellipse', 'path', 'text', 'drawing'].includes(sh.kind) || !n(sh.width, 0, 6000) || !n(sh.height, 0, 6000) ||
      !color(sh.fill) || !color(sh.stroke) || !n(sh.strokeWidth, 0, 60) || typeof sh.text !== 'string' || sh.text.length > 240 ||
      !n(sh.fontSize, 12, 180) || !Array.isArray(sh.points) || sh.points.length > 120 ||
      sh.points.some((p) => !p || !n(p.x, -6000, 6000) || !n(p.y, -6000, 6000)) || (sh.kind === 'path' && sh.points.length < 2)) return fail()
    if (sh.elements !== undefined && !Array.isArray(sh.elements)) return fail()
    const elements = sh.elements ?? []
    if (elements.length > 32 || (sh.kind === 'drawing' ? !elements.length : elements.length > 0)) return fail()
    elementCount += elements.length
    for (const el of elements) {
      if (!el || !['rect', 'ellipse', 'path'].includes(el.kind) || !n(el.x, -6000, 6000) || !n(el.y, -6000, 6000)
        || !n(el.width, 0, 6000) || !n(el.height, 0, 6000) || !color(el.fill) || !color(el.stroke) || !n(el.strokeWidth, 0, 60)
        || !Array.isArray(el.path) || el.path.length > 48 || (el.kind === 'path' ? el.path.length < 2 || el.path[0]?.op !== 'M' : el.path.length > 0)) return fail()
      commandCount += el.path.length
      for (const cmd of el.path) {
        const arity = cmd ? ({ M: 2, L: 2, C: 6, Q: 4, Z: 0 } as Record<string, number>)[cmd.op] : undefined
        if (arity === undefined || !Array.isArray(cmd.values) || cmd.values.length !== arity || cmd.values.some((v) => !n(v, -6000, 6000))) return fail()
      }
    }
    if (elementCount > 384 || commandCount > 2000) return fail()
    for (const k of Object.keys(transformProperties) as (keyof MotionTransform)[]) {
      const [min, max] = k === 'opacity' || k === 'reveal' ? [0, 1] : k === 'scaleX' || k === 'scaleY' ? [0.01, 8] : [-6000, 6000]
      if (!n(tr[k], min, max)) return fail()
    }
    if (l.mask !== null && (!l.mask || !n(l.mask.x, -6000, 6000) || !n(l.mask.y, -6000, 6000) || !n(l.mask.width, 0, 6000) || !n(l.mask.height, 0, 6000))) return fail()
    const properties = new Set<string>()
    for (const track of l.tracks) {
      if (!track || !MOTION_PROPERTIES.includes(track.property) || properties.has(track.property) || !Array.isArray(track.keys) || !track.keys.length || track.keys.length > 24) return fail()
      properties.add(track.property)
      let previous = -1
      for (const key of track.keys) {
        const [min, max] = track.property === 'opacity' || track.property === 'reveal' ? [0, 1] : track.property === 'scaleX' || track.property === 'scaleY' ? [0.01, 8] : [-6000, 6000]
        if (!key || !n(key.time, 0, s.duration) || key.time <= previous || !n(key.value, min, max) || !['linear', 'smooth', 'hold'].includes(key.easing)) return fail()
        previous = key.time
      }
    }
  }
  const byId = new Map(s.layers.map((l) => [l.id, l]))
  for (const layer of s.layers) {
    const visited = new Set([layer.id])
    let p = layer.parentId
    while (p !== null) {
      if (visited.has(p) || !byId.has(p) || visited.size > 12) return fail()
      visited.add(p); p = byId.get(p)!.parentId
    }
  }
  return JSON.parse(JSON.stringify(s)) as MotionScene
}

/** Fit a preserved design to a new narration span, keeping every key's relative position and easing. */
export function retimeMotionScene(input: MotionScene, duration: number): MotionScene {
  const scene = readMotionScene(input)
  const ratio = duration / scene.duration
  for (const layer of scene.layers) for (const track of layer.tracks) for (const key of track.keys) key.time = Math.min(duration, key.time * ratio)
  scene.duration = duration
  return readMotionScene(scene)
}

// This subset keeps the drawing engine usable in both Node's typecheck and the DOM renderer.
export interface MotionCanvas {
  fillStyle: string | object; strokeStyle: string | object; lineWidth: number; globalAlpha: number
  lineCap: string; lineJoin: string; font: string; textBaseline: string
  save(): void; restore(): void; scale(x: number, y: number): void; translate(x: number, y: number): void; rotate(r: number): void
  fillRect(x: number, y: number, w: number, h: number): void; beginPath(): void; rect(x: number, y: number, w: number, h: number): void
  ellipse(x: number, y: number, rx: number, ry: number, rotation: number, start: number, end: number): void
  moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; fill(): void; stroke(): void; clip(): void
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void; closePath(): void
  measureText(text: string): { width: number }; fillText(text: string, x: number, y: number): void
}

/** Self-contained so the same function can be sent to the offline render window without another runtime. */
export function drawMotionScene(ctx: MotionCanvas, scene: MotionScene, time: number, width: number, height: number): void {
  const clamp = (v: number): number => Math.max(0, Math.min(1, v))
  const t = Math.max(0, Math.min(scene.duration, time))
  const valueAt = (keys: MotionKey[]): number => {
    if (t <= keys[0].time) return keys[0].value
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i].time) {
        const a = keys[i - 1], b = keys[i], p = clamp((t - a.time) / (b.time - a.time))
        const e = a.easing === 'hold' ? (p === 1 ? 1 : 0) : a.easing === 'smooth' ? p * p * (3 - 2 * p) : p
        return a.value + (b.value - a.value) * e
      }
    }
    return keys[keys.length - 1].value
  }
  const children = new Map<string | null, MotionLayer[]>()
  for (const layer of scene.layers) { const list = children.get(layer.parentId) ?? []; list.push(layer); children.set(layer.parentId, list) }
  const paint = (layer: MotionLayer): void => {
    const tr = { ...layer.transform }
    for (const track of layer.tracks) tr[track.property] = valueAt(track.keys)
    const shape = layer.shape
    ctx.save()
    ctx.translate(tr.x, tr.y); ctx.rotate(tr.rotation * Math.PI / 180); ctx.scale(tr.scaleX, tr.scaleY); ctx.translate(-tr.anchorX, -tr.anchorY)
    ctx.globalAlpha *= clamp(tr.opacity)
    if (layer.mask) { const m = layer.mask; ctx.beginPath(); ctx.rect(m.x, m.y, m.width, m.height); ctx.clip() }
    ctx.fillStyle = shape.fill; ctx.strokeStyle = shape.stroke; ctx.lineWidth = shape.strokeWidth; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.beginPath()
    if (shape.kind === 'rect') ctx.rect(0, 0, shape.width, shape.height)
    if (shape.kind === 'ellipse') ctx.ellipse(shape.width / 2, shape.height / 2, shape.width / 2, shape.height / 2, 0, 0, Math.PI * 2)
    if (shape.kind === 'path') {
      const points = shape.points
      let length = 0
      for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
      let remaining = length * clamp(tr.reveal)
      ctx.moveTo(points[0].x, points[0].y)
      for (let i = 1; i < points.length && remaining > 0; i++) {
        const a = points[i - 1], b = points[i], distance = Math.hypot(b.x - a.x, b.y - a.y)
        const p = distance ? Math.min(1, remaining / distance) : 1
        ctx.lineTo(a.x + (b.x - a.x) * p, a.y + (b.y - a.y) * p)
        remaining -= distance
      }
    }
    if (shape.kind !== 'text' && shape.kind !== 'group' && shape.kind !== 'drawing') {
      if (shape.fill !== 'transparent') ctx.fill()
      if (shape.stroke !== 'transparent' && shape.strokeWidth > 0 && (shape.kind !== 'path' || tr.reveal > 0)) ctx.stroke()
    }
    if (shape.kind === 'drawing') for (const el of shape.elements ?? []) {
      ctx.save(); ctx.translate(el.x, el.y); ctx.beginPath()
      ctx.fillStyle = el.fill; ctx.strokeStyle = el.stroke; ctx.lineWidth = el.strokeWidth
      if (el.kind === 'rect') ctx.rect(0, 0, el.width, el.height)
      if (el.kind === 'ellipse') ctx.ellipse(el.width / 2, el.height / 2, el.width / 2, el.height / 2, 0, 0, Math.PI * 2)
      for (const cmd of el.path) {
        const v = cmd.values
        if (cmd.op === 'M') ctx.moveTo(v[0], v[1])
        else if (cmd.op === 'L') ctx.lineTo(v[0], v[1])
        else if (cmd.op === 'C') ctx.bezierCurveTo(v[0], v[1], v[2], v[3], v[4], v[5])
        else if (cmd.op === 'Q') ctx.quadraticCurveTo(v[0], v[1], v[2], v[3])
        else ctx.closePath()
      }
      if (el.fill !== 'transparent') ctx.fill()
      if (el.stroke !== 'transparent' && el.strokeWidth > 0) ctx.stroke()
      ctx.restore()
    }
    if (shape.kind === 'text') {
      ctx.font = `600 ${shape.fontSize}px Arial`; ctx.textBaseline = 'top'
      let line = '', row = 0
      const limit = Math.max(1, Math.floor(shape.height / (shape.fontSize * 1.25)))
      for (const word of shape.text.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word
        if (line && ctx.measureText(next).width > shape.width) {
          if (row < limit) ctx.fillText(line, 0, row++ * shape.fontSize * 1.25)
          line = word
        } else line = next
      }
      if (line && row < limit) ctx.fillText(line, 0, row * shape.fontSize * 1.25)
    }
    for (const child of children.get(layer.id) ?? []) paint(child)
    ctx.restore()
  }
  ctx.save(); ctx.fillStyle = scene.background; ctx.fillRect(0, 0, width, height)
  const scale = Math.min(width / scene.width, height / scene.height)
  ctx.translate((width - scene.width * scale) / 2, (height - scene.height * scale) / 2); ctx.scale(scale, scale)
  for (const layer of children.get(null) ?? []) paint(layer)
  ctx.restore()
}

export function motionSceneCode(scene: MotionScene): string {
  const valid = readMotionScene(scene)
  return `(${drawMotionScene.toString()})(ctx,${JSON.stringify(valid)},t,w,h);`
}
