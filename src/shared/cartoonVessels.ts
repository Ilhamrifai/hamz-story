import type { CartoonPart, CartoonPattern, CartoonPlan, CartoonProp } from './cartoon'

export const VESSEL_KINDS = ['tugboat', 'cargoship'] as const
export type VesselKind = (typeof VESSEL_KINDS)[number]
export const isDetailedVessel = (kind: string): kind is VesselKind => (VESSEL_KINDS as readonly string[]).includes(kind)
export const VESSEL_SIZE = {
  tugboat: { width: 4.8, length: 10.4, bottom: -1.1, deck: 1.3, top: 5.6, color: '#d37428' },
  cargoship: { width: 6.4, length: 34, bottom: -1.25, deck: 2.05, top: 10.5, color: '#29455e' }
} as const

/** Large subjects need a distant lens; keep that framing decision from washing away their identity colours. */
export function vesselFogRange(distance: number, near: number, far: number): { near: number; far: number } {
  return { near: Math.max(near, distance * .8), far: Math.max(far, distance + far * .7) }
}

/** Renderer-only shapes are not extra primitives the language model must assemble. */
export type VesselPart = Omit<CartoonPart, 'shape'> & {
  shape: CartoonPart['shape'] | 'vesselHull' | 'ring'
  hull?: VesselKind
  band?: 'upper' | 'lower'
  rotation?: [number, number, number, number]
}

export interface VesselDesign {
  id: string
  kind: VesselKind
  color: string
  scale: number
  pattern: CartoonPattern
  seed: number
}

export function vesselSeed(key: string): number {
  let n = 2166136261
  for (const char of key) { n ^= char.codePointAt(0)!; n = Math.imul(n, 16777619) }
  return n >>> 0
}

export function readVesselDesigns(raw: unknown): VesselDesign[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  return raw.slice(0, 32).flatMap((d) => {
    if (!d || typeof d !== 'object' || typeof d.id !== 'string' || !d.id || !isDetailedVessel(d.kind) || seen.has(`${d.kind}:${d.id}`)) return []
    seen.add(`${d.kind}:${d.id}`)
    const kind: VesselKind = d.kind
    return [{ id: d.id.slice(0, 40), kind: d.kind, color: /^#[0-9a-f]{6}$/i.test(d.color) ? d.color.toLowerCase() : VESSEL_SIZE[kind].color,
      scale: typeof d.scale === 'number' && Number.isFinite(d.scale) ? Math.max(.2, Math.min(6, d.scale)) : 1,
      pattern: ['stripes', 'dots', 'dazzle'].includes(d.pattern) ? d.pattern : 'none', seed: Number.isFinite(d.seed) ? d.seed >>> 0 : vesselSeed(d.id) }]
  })
}

/** Design is project-local; placement, heading and movement remain free in each scene. */
export function keepVesselDesigns(plan: CartoonPlan, saved: unknown, projectId: string): { plan: CartoonPlan; designs: VesselDesign[] } {
  const designs = readVesselDesigns(saved)
  const sets = plan.sets.map((set) => ({ ...set, props: set.props.map((prop) => {
    if (!isDetailedVessel(prop.kind)) return prop
    // Missing IDs on older plans mean the recurring ship of that kind, rather than a new random ship in every set.
    const key = prop.vesselId || prop.kind
    let design = designs.find((d) => d.id === key && d.kind === prop.kind)
    if (!design) {
      if (designs.length >= 32) throw new Error('Proyek ini sudah punya 32 desain kapal. Minta AI memakai kembali kapal yang sudah ada.')
      design = { id: key, kind: prop.kind, color: prop.color || VESSEL_SIZE[prop.kind].color, scale: prop.scale,
        pattern: prop.pattern, seed: vesselSeed(`${projectId}|${key}`) }
      designs.push(design)
    }
    return { ...prop, vesselId: design.id, vesselSeed: design.seed, color: design.color, scale: design.scale, pattern: design.pattern }
  }) }))
  return { plan: { ...plan, sets }, designs }
}

const part = (shape: VesselPart['shape'], x: number, y: number, z: number, w: number, h: number, d: number, color: string): VesselPart =>
  ({ shape, x, y, z, w, h, d, color, tilt: 0 })

function beam(a: [number, number, number], b: [number, number, number], radius: number, color: string): VesselPart {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], length = Math.hypot(dx, dy, dz)
  const x = dx / length, y = dy / length, z = dz / length, n = Math.hypot(z, -x, 1 + y)
  return { ...part('cylinder', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, radius * 2, length, radius * 2, color),
    rotation: n < 1e-6 ? [1, 0, 0, 0] : [z / n, 0, -x / n, (1 + y) / n] }
}

function railing(points: [number, number][], y: number, height: number): VesselPart[] {
  const out: VesselPart[] = []
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i]
    out.push(beam([x, y, z], [x, y + height, z], .026, '#e3e7e6'))
    if (i) for (const level of [.52, 1]) out.push(beam([points[i - 1][0], y + height * level, points[i - 1][1]], [x, y + height * level, z], .022, '#e3e7e6'))
  }
  return out
}

function hull(kind: VesselKind, color: string): VesselPart[] {
  const s = VESSEL_SIZE[kind], h = s.deck - s.bottom, y = (s.deck + s.bottom) / 2
  return [
    { ...part('vesselHull', 0, y, 0, s.width, h, s.length, color), hull: kind, band: 'upper' },
    { ...part('vesselHull', 0, y, 0, s.width, h, s.length, '#934538'), hull: kind, band: 'lower' }
  ]
}

function inside(width: number, length: number, deck: number): VesselPart[] {
  return [
    { ...part('box', 0, -.6, 0, width * .7, .12, length * .76, '#a0a5a5'), inner: true },
    ...[-.25, 0, .25].map((z) => ({ ...part('box', 0, .4, length * z, width * .75, 1.8, .12, '#b9bebe'), inner: true })),
    { ...part('box', 0, deck * .2, -length * .3, width * .4, 1, length * .13, '#53775e'), inner: true }
  ]
}

export function vesselParts(prop: Pick<CartoonProp, 'kind' | 'color' | 'vesselSeed' | 'vesselId' | 'id'>): VesselPart[] | null {
  if (!isDetailedVessel(prop.kind)) return null
  const c = prop.color || VESSEL_SIZE[prop.kind].color
  if (prop.kind === 'tugboat') {
    const out: VesselPart[] = [...hull('tugboat', c),
      part('box', 0, 1.35, -2.7, 3.6, .12, 3.2, '#828779'),
      part('box', 0, 2.05, .6, 2.65, 1.45, 3.2, '#f2ead8'),
      part('box', 0, 3.05, 1, 2.9, .85, 2.75, c),
      part('box', 0, 3.75, 1.05, 3.05, .65, 2.55, '#efe9d9'),
      part('box', 0, 4.15, 1.05, 3.35, .16, 2.85, '#eee7d4'),
      part('box', 0, 3.82, 2.34, 2.7, .4, .045, '#203c4a'),
      part('box', 0, 3.82, -.25, 2.7, .4, .045, '#203c4a'),
      ...[-1, 1].flatMap((side) => [
        part('box', side * 1.55, 3.82, 1.05, .045, .4, 2.25, '#203c4a'),
        part('box', side * .78, 3.82, 2.38, .045, .44, .05, '#eae8df'),
        part('box', side * .95, 2.1, -1.05, .45, 1.15, .055, '#a5afb0'),
        part('cylinder', side * 1.15, 3.6, -.8, .42, 2, .42, c),
        part('cylinder', side * 1.15, 4.62, -.8, .47, .14, .47, '#222a2c')
      ]),
      beam([0, 4.2, 1.1], [0, 5.55, 1.1], .045, '#dfe3df'),
      beam([-.6, 5.05, 1.1], [.6, 5.05, 1.1], .06, '#242f34'),
      part('box', -.48, 4.3, 1.3, .13, .14, .15, '#df5547'), part('box', .48, 4.3, 1.3, .13, .14, .15, '#46a86e'),
      // A tow winch is a drum across the working deck, not a plank stretching across open water.
      ...[-.85, .85].map((x): VesselPart => ({ ...part('cylinder', x, 1.9, -2.55, .94, .13, .94, '#27343b'), rotation: [0, 0, -Math.SQRT1_2, Math.SQRT1_2] })),
      { ...part('cylinder', 0, 1.9, -2.55, .72, 1.6, .72, '#b59d72'), rotation: [0, 0, -Math.SQRT1_2, Math.SQRT1_2] },
      part('cylinder', 0, 1.5, 4.3, .22, .3, .22, '#3d4647'), part('cylinder', 0, 1.5, -4, .22, .3, .22, '#3d4647'),
      ...[-1, 1].flatMap((side) => [part('box', side * .95, 1.8, -2.55, .2, .9, .85, '#3f4b50'),
        beam([side * 1.65, 1.35, -3.7], [side * 1.65, 1.7, -3.7], .11, '#3d4647')]),
      ...inside(4.8, 10.4, 1.3)
    ]
    for (const side of [-1, 1]) for (const z of [-3.5, -2, -.5, 1, 2.5, 3.7]) out.push({ ...part('ring', side * 2.28, .95, z, .82, .82, .28, '#252d31'), rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] })
    for (const z of [4.15, 4.65]) out.push(part('box', 0, 1.1, z, z > 4.5 ? 1.8 : 3.1, .48, .4, '#252d31'))
    out.push(...railing([[-1.95, -4.3], [-2.12, -2.8], [-2.12, -1]], 1.35, .65), ...railing([[1.95, -4.3], [2.12, -2.8], [2.12, -1]], 1.35, .65))
    return out
  }
  const out: VesselPart[] = [...hull('cargoship', c),
    part('box', 0, 3.65, -12.8, 4.65, 3.2, 3.3, '#ebe9de'),
    part('box', 0, 6.1, -12.8, 4.45, 1.7, 3.1, '#ebe9de'),
    part('box', 0, 7.5, -12.55, 5.55, 1.1, 3.45, '#f1ede1'),
    part('box', 0, 8.16, -12.55, 5.85, .18, 3.7, '#d8d9d2'),
    part('box', 0, 7.65, -10.8, 5.1, .48, .05, '#1c3b4b'),
    ...[-1, 1].flatMap((side) => [part('box', side * 2.8, 7.65, -12.55, .05, .48, 2.9, '#1c3b4b'),
      ...[3.2, 4.2, 5.5, 6.5].flatMap((y) => [-13.6, -12.7, -11.8].map((z) => part('box', side * 2.34, y, z, .04, .32, .44, '#284452')))]),
    part('box', 0, 8.9, -14.3, 1.45, 1.8, 1.3, c), part('box', 0, 9.85, -14.3, 1.5, .18, 1.35, '#202b31'),
    beam([0, 8.3, -12], [0, 10.45, -12], .045, '#e0e3df'), beam([-.9, 9.8, -12], [.9, 9.8, -12], .055, '#27343b'),
    part('cylinder', 0, 2.45, 15.2, .25, .8, .25, '#485053'),
    part('cylinder', 0, 2.25, -15.7, .25, .8, .25, '#485053'),
    part('box', 0, 2.15, 12.4, 3.8, .12, 3.4, '#a0a18f'),
    ...[-1, 1].flatMap((side) => [part('cylinder', side * .9, 2.4, 12.8, .4, .5, .4, '#485053'), part('cylinder', side * 2.8, 2.45, 11.3, .25, .8, .25, '#485053')]),
    ...railing([[-2.9, -15], [-3, -11], [-3, -6], [-3, 0], [-3, 6], [-2.8, 11], [-1.6, 14.7], [0, 16.4], [1.6, 14.7], [2.8, 11], [3, 6], [3, 0], [3, -6], [3, -11], [2.9, -15]], 2.08, .75),
    ...inside(6.4, 34, 2.05)
  ]
  const palette = ['#b85639', '#477e96', '#c8a04a', '#568874', '#a4a79e', '#49637f']
  const seed = prop.vesselSeed ?? vesselSeed(prop.vesselId || prop.id)
  for (let row = 0; row < 4; row++) for (let column = 0; column < 3; column++) for (let tier = 0; tier < 3; tier++) {
    const x = (column - 1) * 1.87, y = 2.88 + tier * 1.7, z = -7.4 + row * 4.75
    const tint = palette[(seed + row * 11 + column * 7 + tier * 3) % palette.length]
    out.push(part('box', x, y, z, 1.78, 1.58, 4.55, tint))
    // Corrugations sit just outside each face; restrained colour keeps them readable without turning into stripes.
    for (const side of [-1, 1]) for (let k = 0; k < 6; k++) out.push(part('box', x + side * .91, y, z - 1.9 + k * .76, .045, 1.43, .07, tint))
    out.push(part('box', x, y, z + 2.3, .025, 1.4, .025, '#697778'),
      part('box', x - .47, y, z + 2.3, .035, 1.4, .035, '#b0b3aa'), part('box', x + .47, y, z + 2.3, .035, 1.4, .035, '#b0b3aa'))
  }
  return out
}

/** Closed, indexed loft with a flared chine and tapered bow; coordinates are normalized to the part's dimensions. */
export function vesselHullData(kind: VesselKind, band: 'upper' | 'lower'): { positions: number[]; indices: number[]; uvs: number[] } {
  const stations = kind === 'cargoship' ? [[-.5, .62], [-.46, .9], [-.35, 1], [.2, 1], [.34, .9], [.43, .57], [.49, .15], [.5, .025]]
    : [[-.5, .7], [-.44, .95], [-.28, 1], [.15, 1], [.32, .9], [.43, .67], [.49, .22], [.5, .08]]
  const size = VESSEL_SIZE[kind], water = -(size.deck + size.bottom) / (2 * (size.deck - size.bottom))
  let polygon = [[-.5, .5], [-.5, .18], [-.42, -.22], [-.2, -.5], [.2, -.5], [.42, -.22], [.5, .18], [.5, .5]]
  const keep = (y: number): boolean => band === 'upper' ? y >= water : y <= water
  const clipped: number[][] = []
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length]
    if (keep(a[1])) clipped.push(a)
    if (keep(a[1]) !== keep(b[1])) { const k = (water - a[1]) / (b[1] - a[1]); clipped.push([a[0] + (b[0] - a[0]) * k, water]) }
  }
  polygon = clipped
  const positions: number[] = [], indices: number[] = [], uvs: number[] = [], n = polygon.length
  for (const [z, w] of stations) for (const [x, y] of polygon) { positions.push(x * w, y, z); uvs.push(z + .5, y + .5) }
  for (let ring = 0; ring < stations.length - 1; ring++) for (let i = 0; i < n; i++) {
    const a = ring * n + i, b = ring * n + (i + 1) % n, c = (ring + 1) * n + i, d = (ring + 1) * n + (i + 1) % n
    indices.push(a, b, c, b, d, c)
  }
  for (const [ring, front] of [[0, false], [stations.length - 1, true]] as const) {
    const at = positions.length / 3, mid = polygon.reduce((s, p) => s + p[1], 0) / n
    positions.push(0, mid, stations[ring][0]); uvs.push(.5, .5)
    for (let i = 0; i < n; i++) { const a = ring * n + i, b = ring * n + (i + 1) % n; indices.push(at, front ? a : b, front ? b : a) }
  }
  return { positions, indices, uvs }
}

export const CARTOON_VESSEL_RULES = [
  'Use kind tugboat for a harbour tug: a compact rounded working hull, rubber tyre fenders, forward wheelhouse with windows, aft working deck and tow winch. Never substitute a sailboat, cargo ship, flat raft or a custom pile of boxes for a tug.',
  'The improved cargoship has a tapered hull, aft bridge, railings and corrugated container rows. tugboat and cargoship point toward local +z, float at y=0, and have built-in interiors for cutaway/xray. Never add a box platform or a sign to imitate their hull.',
  'vesselId identifies the same vessel across sets and clips. Reuse existingVessels IDs and designs exactly; a different camera does not change hull colour, container colours or scale. Leave vesselId empty to use the recurring vessel of that kind. Only an explicitly different ship gets a new stable ID. Per-set prop id may differ.',
  'Stylized base lengths are tugboat 10.4 and cargoship 34 scene metres. For a giant container ship beside a harbour tug, for example choose cargoship scale 1.8 and tugboat 0.6 on their first appearance, then keep those scales. Camera framing controls shot size, never resize an established ship to fit a close-up.',
  'For towing use shot.tows, not a blue box, rigid rod or plank across the water. Each link has from (tugboat prop id), to (assisted ship id), start/end seconds, fromAnchor/toAnchor (auto, bow, stern, port or starboard), slack (0 to 1.5 scene metres). Auto selects the nearest deck attachment points. For pushing alongside leave tows empty. Both props must be in that set. Move both ships coherently, keeping a safe visible gap; do not run a towline through a hull.'
].join('\n')
