import * as THREE from 'three'
import { propChangeAt, type CartoonArrow, type CartoonArrowDir, type CartoonPlan, type CartoonShot } from '@shared/cartoon'
import { actorAt, cameraAt, propBox } from './camera'
import type { BuiltSet, FeaturedPart } from './sets'
import { NOINK } from './vendor/ink'

// The explainer layer of the 3D world: cutaways, exploded views, x-ray glass, force arrows and callouts. Everything here
// is a pure function of the plan and the time, like the rest of the engine, so a preview frame and an export frame at the
// same second are the same picture.

/** Seconds the cut takes to slide in or the parts take to fly apart. */
const VIEW_SEC = 0.9
const ARROW_GROW_SEC = 0.45

const smooth = (u: number): number => { const x = Math.max(0, Math.min(1, u)); return x * x * x * (x * (6 * x - 15) + 10) }
const pop = (u: number): number => { const x = Math.max(0, Math.min(1, u)); return 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2) }

/**
 * Glass for the part of a body the viewer looks through: bright at grazing angles and nearly clear face-on, the x-ray look
 * of science explainers. Clipping chunks are included so a cutaway can show only the half that was cut away.
 */
function glassMaterial(color: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, clipping: true, fog: false,
    vertexShader: `#include <clipping_planes_pars_vertex>
      varying vec3 vNormal; varying vec3 vView;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal); vView = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: `#include <clipping_planes_pars_fragment>
      uniform vec3 uColor; uniform float uStrength; varying vec3 vNormal; varying vec3 vView;
      void main() {
        #include <clipping_planes_fragment>
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.2);
        gl_FragColor = vec4(uColor * (0.08 + rim * 1.5) * uStrength, 1.0);
      }`
  })
}

const XRAY = '#4fd1e8'

/** A part back in its own place and look, clipping aside; returns its material for the caller to adjust. */
function rest(part: FeaturedPart): THREE.MeshLambertMaterial {
  part.mesh.matrix.copy(part.home)
  part.mesh.visible = true
  part.mesh.layers.set(0)
  const material = part.mesh.material as THREE.MeshLambertMaterial
  material.side = THREE.FrontSide
  material.emissive.setRGB(0, 0, 0)
  seeThrough(material, false)
  material.opacity = 1
  return material
}

/**
 * Opaque materials compile with alpha forced to 1, so turning transparency on or off needs a new program; set only on a
 * change, or every frame would recompile.
 */
function seeThrough(material: THREE.Material, on: boolean): void {
  if (material.transparent !== on) { material.transparent = on; material.needsUpdate = true }
}

/** Switching clipping on or off changes the shader, so it is only touched when it actually changes. */
function unclip(material: THREE.Material): void {
  if (material.clippingPlanes?.length) { material.clippingPlanes = []; material.needsUpdate = true }
}

interface Ghosts { meshes: THREE.Mesh[]; material: THREE.ShaderMaterial }

/** World-space box of a prop or actor at time t, or null when the id names nothing in the shot. */
export function targetBox(plan: CartoonPlan, shot: CartoonShot, id: string, t: number): THREE.Box3 | null {
  const name = id || shot.subject
  const actor = shot.actors.find((a) => a.id === name)
  if (actor) {
    const p = actorAt(actor, t)
    return new THREE.Box3(new THREE.Vector3(p.x - 0.35, 0, p.z - 0.35), new THREE.Vector3(p.x + 0.35, 1.75, p.z + 0.35))
  }
  const prop = plan.sets.find((s) => s.id === shot.set)?.props.find((p) => p.id === name)
  if (!prop) return null
  const b = propBox(prop), c = propChangeAt(shot, prop.id, t)
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(prop.x + c.x, (prop.y ?? 0) + c.lift, prop.z + c.z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (prop.yaw * Math.PI) / 180),
    new THREE.Vector3(prop.scale * c.scale, prop.scale * c.scale * c.height, prop.scale * c.scale)
  )
  return new THREE.Box3(new THREE.Vector3(b.cx - b.hx, b.y0, b.cz - b.hz), new THREE.Vector3(b.cx + b.hx, b.y1, b.cz + b.hz)).applyMatrix4(matrix)
}

export class CinematicLayer {
  private ghosts = new Map<string, Ghosts>()
  private arrows = new Map<string, THREE.Group>()
  private arrowGeometry = {
    shaft: new THREE.CylinderGeometry(1, 1, 1, 16).translate(0, 0.5, 0),
    head: new THREE.ConeGeometry(1, 1, 20).translate(0, 0.5, 0)
  }
  private cutPlane = new THREE.Plane()
  private ghostPlane = new THREE.Plane()
  private cutByShot = new Map<number, { normal: THREE.Vector3; centre: THREE.Vector3; radius: number }>()

  constructor(private scene: THREE.Scene, renderer: THREE.WebGLRenderer, private plan: CartoonPlan, private aspect: number) {
    // Off by default in three.js; only materials that list planes are cut, so the rest of the world is unaffected.
    renderer.localClippingEnabled = true
  }

  /** Poses the subject prop's parts, the glass and the arrows for this shot at time t. Call before rendering it. */
  apply(index: number, t: number, built: BuiltSet): void {
    const shot = this.plan.shots[index]
    const view = shot.view ?? 'normal'
    const active = view === 'normal' ? undefined : shot.subject
    // Every property a view touches is set again on every frame, so a frame never depends on the one drawn before it.
    for (const [id, parts] of built.parts) {
      if (id === active) continue
      for (const part of parts) unclip(rest(part))
      const ghosts = this.ghosts.get(id)
      if (ghosts) for (const g of ghosts.meshes) g.visible = false
    }
    if (built.sea) {
      const sea = built.sea.material as THREE.MeshBasicMaterial
      seeThrough(sea, false)
      sea.opacity = 1
      sea.depthWrite = true
    }
    if (built.deep) built.deep.visible = false
    const parts = active ? built.parts.get(active) : undefined
    if (parts) {
      const k = smooth((t - (shot.viewAt ?? shot.start)) / VIEW_SEC)
      if (view === 'exploded') {
        for (const part of parts) unclip(rest(part))
        const ghosts = this.ghosts.get(shot.subject)
        if (ghosts) for (const g of ghosts.meshes) g.visible = false
        this.explode(parts, t, shot)
      } else this.cut(index, shot, parts, k, view === 'xray', built)
    }
    this.poseArrows(index, shot, t)
  }

  /**
   * An assembly drawing in motion, the outermost parts first. Parts beside the axis slide straight out sideways; parts
   * on the axis (a casing, a lid, a deck) lift off upward in their stacking order, so a casing clears what it encloses;
   * the lowest part stays on the ground as the base; what is inside spreads only a little, so the core stays readable
   * in the middle. Straight radial bursts sent a centred casing almost nowhere and kept hiding the insides.
   */
  private explode(parts: FeaturedPart[], t: number, shot: CartoonShot): void {
    const start = shot.viewAt ?? shot.start, count = Math.max(1, parts.length - 1)
    const offset = new THREE.Vector3(), shift = new THREE.Matrix4()
    const lowest = Math.min(...parts.filter((p) => !p.inner).map((p) => p.centre.y))
    for (const part of parts) {
      const k = smooth((t - start - (part.order / count) * 0.45) / (VIEW_SEC * 0.8))
      if (k <= 0) continue
      const size = part.propSize, d = offset.subVectors(part.centre, part.propCentre)
      const across = Math.hypot(d.x, d.z)
      if (part.inner) offset.set(d.x * 0.3, d.y * 0.6, d.z * 0.3)
      else if (across > size * 0.18) offset.set((d.x / across) * (across * 0.8 + size * 0.28), d.y * 0.2, (d.z / across) * (across * 0.8 + size * 0.28))
      else if (part.centre.y <= lowest + 1e-3) offset.set(0, 0, 0)
      else offset.set(0, Math.max(0, d.y) * 0.6 + size * 0.55, 0)
      offset.multiplyScalar(k)
      part.mesh.matrix.copy(shift.makeTranslation(offset.x, offset.y, offset.z).multiply(part.home))
    }
  }

  /**
   * A plane slides in from the camera's side and stops through the middle of the prop, so the near half is gone and the
   * inside shows. The removed half stays as faint glass, so the viewer still sees the whole shape. In x-ray the shell is
   * all glass and only what is inside stays solid. The plane's direction is fixed per shot from its framing camera, so an
   * orbiting lens looks at a cut that stays put.
   */
  private cut(index: number, shot: CartoonShot, parts: FeaturedPart[], k: number, xray: boolean, built: BuiltSet): void {
    let cut = this.cutByShot.get(index)
    if (!cut) {
      const box = targetBox(this.plan, shot, shot.subject, shot.viewAt ?? shot.start) ?? new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1))
      const centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3())
      // Faces the plan's angle (the lens stands a little off it, see CUTAWAY_SLANT), so the side the plan chose is the
      // side that opens; an x-ray has no cut and keeps facing its own camera.
      const a = (shot.angle * Math.PI) / 180
      const normal = new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a))
      if (xray) {
        const pose = cameraAt(this.plan, index, shot.viewAt ?? shot.start, this.aspect, false)
        normal.set(centre.x - pose.pos[0], 0, centre.z - pose.pos[2])
        if (normal.lengthSq() < 1e-6) normal.set(0, 0, -1)
      }
      cut = { normal: normal.normalize(), centre, radius: Math.hypot(size.x, size.z) / 2 + 0.2 }
      this.cutByShot.set(index, cut)
    }
    // Kept points are those on the far side: distance = normal·p + constant >= 0. The constant starts a radius toward the
    // camera (nothing cut) and ends through the centre.
    this.cutPlane.normal.copy(cut.normal)
    this.cutPlane.constant = -cut.normal.dot(cut.centre) + cut.radius * (1 - k)
    this.ghostPlane.copy(this.cutPlane).negate()
    const ghosts = this.ghostsFor(`${shot.set}:${shot.subject}`, parts)
    // A detailed vessel has a large enclosing shell: grazing front/back faces otherwise bloom over its whole interior.
    const shellStrength = parts.some((part) => part.ghost === false) ? .2 : 1
    ghosts.material.uniforms.uStrength.value = (xray ? 0.35 + 0.65 * k : 0.85) * shellStrength
    ghosts.material.clippingPlanes = xray ? [] : [this.ghostPlane]
    parts.forEach((part, i) => {
      const material = rest(part)
      // The ink's normal pass draws without clipping planes, so cut parts leave it for this shot: an outline of the
      // removed half would float in the air.
      part.mesh.layers.set(NOINK)
      if (part.inner) {
        unclip(material)
        // What the cut reveals glows faintly, so it reads as the point of the shot rather than as more hull.
        material.emissive.copy(material.color).multiplyScalar(0.25 * k)
        return
      }
      const ghost = ghosts.meshes[i]
      ghost.visible = part.ghost !== false && k > 0
      ghost.matrix.copy(part.home)
      if (xray) {
        part.mesh.visible = k < 0.999
        unclip(material)
        // The shell fades into the glass rather than vanishing in one frame.
        seeThrough(material, k > 0 && k < 1)
        material.opacity = 1 - k
        return
      }
      // The same plane object every frame, so moving it never recompiles the material; only switching it on does.
      if (material.clippingPlanes?.[0] !== this.cutPlane) { material.clippingPlanes = [this.cutPlane]; material.needsUpdate = true }
      material.side = THREE.DoubleSide
    })
    // A hull is mostly below the waterline; the sea turns see-through so the cut shows the part that floats.
    if (built.sea) {
      const sea = built.sea.material as THREE.MeshBasicMaterial
      seeThrough(sea, true)
      sea.opacity = 1 - 0.6 * k
      sea.depthWrite = false
      if (built.deep) built.deep.visible = k > 0
    }
  }

  private ghostsFor(id: string, parts: FeaturedPart[]): Ghosts {
    let ghosts = this.ghosts.get(id)
    if (!ghosts) {
      const material = glassMaterial(XRAY)
      const meshes = parts.map((part) => {
        const mesh = new THREE.Mesh(part.mesh.geometry, material)
        mesh.matrixAutoUpdate = false
        mesh.layers.set(NOINK)
        mesh.renderOrder = 4
        mesh.visible = false
        if (part.ghost !== false) part.mesh.parent?.add(mesh)
        return mesh
      })
      ghosts = { meshes, material }
      this.ghosts.set(id, ghosts)
    }
    return ghosts
  }

  /**
   * Arrows are a diagram drawn over the world, so they ignore depth: a buoyancy arrow under the hull must show through
   * the sea. Up pushes on the bottom, down hangs from the centre (weight), left and right push on the side they point
   * from, and inward is pressure from both sides and below.
   */
  private poseArrows(index: number, shot: CartoonShot, t: number): void {
    for (const group of this.arrows.values()) group.visible = false
    const pose = cameraAt(this.plan, index, shot.start, this.aspect, false)
    const right = new THREE.Vector3(pose.look[0] - pose.pos[0], 0, pose.look[2] - pose.pos[2]).normalize().cross(new THREE.Vector3(0, 1, 0)).normalize()
    if (!Number.isFinite(right.x)) right.set(1, 0, 0)
    ;(shot.arrows ?? []).forEach((arrow, i) => {
      if (t < arrow.at) return
      const box = targetBox(this.plan, shot, arrow.target, t)
      if (!box) return
      const grow = pop((t - arrow.at) / ARROW_GROW_SEC)
      for (const [j, placed] of arrowPlacements(arrow, box, right).entries()) {
        const group = this.arrowGroup(`${index}:${i}:${j}`, arrow.color)
        const length = placed.length * grow * (1 + 0.04 * Math.sin((t - arrow.at) * Math.PI * 3))
        if (length < 0.01) continue
        group.visible = true
        // Most arrows grow back from their tip, pushing on the thing; a weight hangs from the centre and grows down.
        group.position.copy(placed.tip).addScaledVector(placed.dir, arrow.dir === 'down' ? -placed.length : -length)
        group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), placed.dir)
        const [shaft, head] = group.children as THREE.Mesh[]
        const radius = placed.length * 0.055
        shaft.scale.set(radius, length * 0.72, radius)
        head.position.y = length * 0.72
        head.scale.set(radius * 2.4, length * 0.28, radius * 2.4)
      }
    })
  }

  private materials: THREE.Material[] = []

  private arrowGroup(key: string, color: string): THREE.Group {
    let group = this.arrows.get(key)
    if (!group) {
      // Brighter than white so the bloom pass gives it a glow, the way diagram overlays read in science shorts.
      const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), depthTest: false, depthWrite: false, transparent: true, fog: false })
      this.materials.push(material)
      group = new THREE.Group()
      for (const geometry of [this.arrowGeometry.shaft, this.arrowGeometry.head]) {
        const mesh = new THREE.Mesh(geometry, material)
        mesh.layers.set(NOINK)
        mesh.renderOrder = 20
        mesh.frustumCulled = false
        group.add(mesh)
      }
      this.scene.add(group)
      this.arrows.set(key, group)
    }
    return group
  }

  dispose(): void {
    for (const g of this.ghosts.values()) g.material.dispose()
    for (const material of this.materials) material.dispose()
    this.arrowGeometry.shaft.dispose()
    this.arrowGeometry.head.dispose()
  }
}

/** Where each arrow of an arrow cue goes: its tip, its direction and its full length (inward is three arrows). */
export function arrowPlacements(arrow: Pick<CartoonArrow, 'dir' | 'size'>, box: THREE.Box3, right: THREE.Vector3): { tip: THREE.Vector3; dir: THREE.Vector3; length: number }[] {
  const centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3())
  const length = Math.max(0.9, Math.max(size.x, size.y, size.z) * 0.32) * arrow.size
  // Extent of the box along the camera's right, so side arrows touch the side the viewer sees.
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => new THREE.Vector3(n & 1 ? box.max.x : box.min.x, n & 2 ? box.max.y : box.min.y, n & 4 ? box.max.z : box.min.z))
  const along = corners.map((c) => c.clone().sub(centre).dot(right))
  const leftEdge = Math.min(...along), rightEdge = Math.max(...along)
  const up = new THREE.Vector3(0, 1, 0)
  const side = (k: number, y: number): THREE.Vector3 => centre.clone().addScaledVector(right, k).setY(y)
  const one = (dir: CartoonArrowDir, scale = 1, y = centre.y): { tip: THREE.Vector3; dir: THREE.Vector3; length: number } => {
    const l = length * scale
    // Up and down sit a little apart, so a weight arrow and a buoyancy arrow on one hull do not cover each other.
    if (dir === 'up') return { tip: side(-length * 0.16, box.min.y), dir: up.clone(), length: l }
    if (dir === 'down') return { tip: side(length * 0.16, centre.y - l), dir: up.clone().negate(), length: l }
    if (dir === 'left') return { tip: side(rightEdge, y), dir: right.clone().negate(), length: l }
    return { tip: side(leftEdge, y), dir: right.clone(), length: l }
  }
  if (arrow.dir !== 'inward') return [one(arrow.dir)]
  const low = centre.y - size.y * 0.2
  return [one('right', 0.65, low), one('left', 0.65, low), { ...one('up', 0.65), tip: side(0, box.min.y) }]
}

/**
 * The gold tags over people's heads in this shot: its own, plus any tag a person got in an earlier shot and keeps (a
 * salary stays on its owner for the rest of the story). Carried tags are there from the shot's first frame, without the pop.
 */
export function shotTags(plan: CartoonPlan, index: number): { target: string; text: string; at: number; carried: boolean }[] {
  const shot = plan.shots[index]
  const own = (shot.labels ?? []).filter((l) => l.style === 'tag').map((l) => ({ target: l.target, text: l.text, at: l.at, carried: false }))
  const here = new Set(shot.actors.map((a) => a.id)), taken = new Set(own.map((l) => l.target))
  const carried: { target: string; text: string; at: number; carried: boolean }[] = []
  for (let i = index - 1; i >= 0; i--) for (const l of [...(plan.shots[i].labels ?? [])].reverse())
    if (l.style === 'tag' && here.has(l.target) && !taken.has(l.target)) { taken.add(l.target); carried.push({ target: l.target, text: l.text, at: shot.start, carried: true }) }
  return [...carried, ...own]
}

/** How high the top of a person's head stands, for the string of their tag. */
export function headTop(plan: CartoonPlan, id: string): number {
  const c = plan.cast.find((x) => x.id === id)
  const round = c?.figure === 'round'
  return c?.build === 'kid' ? (round ? 1.3 : 1.2) : c?.build === 'tall' ? (round ? 1.98 : 1.9) : round ? 1.8 : 1.72
}

/**
 * A gold tag on a string over a person's head, sized like a thing in the scene (smaller with distance) and popping in on
 * its word: the salary-tag look of office-life shorts.
 */
function drawTag(context: CanvasRenderingContext2D, text: string, top: [number, number], anchor: [number, number], unit: number, k: number, width: number, height: number): void {
  const h = Math.max(height * 0.012, Math.min(height * 0.07, unit)), font = h * 0.6
  context.save()
  context.font = `900 ${font}px sans-serif`
  const w = context.measureText(text).width + h * 0.9
  const s = pop(k), x = anchor[0], y = anchor[1]
  if (x + w < 0 || x - w > width || y + h < 0 || y - h > height) { context.restore(); return }
  context.globalAlpha = Math.min(1, k * 2)
  // The string from the tag down to the crown.
  context.strokeStyle = '#3a2610'
  context.lineWidth = Math.max(1, h * 0.05)
  context.beginPath(); context.moveTo(x, y + (h / 2) * s); context.lineTo(top[0], top[1]); context.stroke()
  context.translate(x, y)
  context.scale(s, s)
  const r = h * 0.28
  context.shadowColor = 'rgba(40,25,5,0.35)'; context.shadowBlur = h * 0.25; context.shadowOffsetY = h * 0.08
  context.fillStyle = '#5a3b10'
  context.beginPath(); context.roundRect(-w / 2 - h * 0.06, -h / 2 - h * 0.06, w + h * 0.12, h + h * 0.12, r * 1.15); context.fill()
  context.shadowColor = 'transparent'
  const gold = context.createLinearGradient(0, -h / 2, 0, h / 2)
  gold.addColorStop(0, '#fff1a8'); gold.addColorStop(0.45, '#f7cc4a'); gold.addColorStop(1, '#d9962a')
  context.fillStyle = gold
  context.beginPath(); context.roundRect(-w / 2, -h / 2, w, h, r); context.fill()
  context.fillStyle = 'rgba(255,255,255,0.45)'
  context.beginPath(); context.roundRect(-w / 2 + h * 0.12, -h / 2 + h * 0.08, w - h * 0.24, h * 0.22, h * 0.1); context.fill()
  context.fillStyle = '#3a2610'
  context.textAlign = 'center'; context.textBaseline = 'middle'
  context.fillText(text, 0, h * 0.04)
  context.restore()
}

/** Callouts and arrow names drawn over the finished frame, in plain sans-serif so the preview and the export match. */
export function drawCallouts(context: CanvasRenderingContext2D, plan: CartoonPlan, index: number, t: number, camera: THREE.Camera, width: number, height: number, aspect: number): void {
  const shot = plan.shots[index]
  const labels = (shot.labels ?? []).filter((l) => t >= l.at && l.style !== 'tag')
  const named = (shot.arrows ?? []).filter((a) => a.label && t >= a.at + ARROW_GROW_SEC * 0.6)
  const tags = shotTags(plan, index).filter((l) => t >= l.at - 0.02)
  if (!labels.length && !named.length && !tags.length) return
  const project = (p: THREE.Vector3): [number, number] | null => {
    const v = p.clone().project(camera)
    return v.z > 1 || v.z < -1 ? null : [(v.x * 0.5 + 0.5) * width, (-v.y * 0.5 + 0.5) * height]
  }
  // Tags first, farthest first, so a near person's tag covers a far one's.
  const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld)
  tags.map((tag) => {
    const actor = shot.actors.find((a) => a.id === tag.target)
    if (!actor) return null
    const p = actorAt(actor, t), top = headTop(plan, tag.target)
    // Someone the lens is practically touching is not drawn (see actors.ts), and neither is their tag.
    if (Math.hypot(p.x - eye.x, p.z - eye.z) < 0.75 || (shot.framing === 'pov' && shot.over === tag.target)) return null
    return { tag, p, top, d: Math.hypot(p.x - eye.x, p.z - eye.z) }
  }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => b.d - a.d).forEach(({ tag, p, top }) => {
    const crown = project(new THREE.Vector3(p.x, top, p.z)), anchor = project(new THREE.Vector3(p.x, top + 0.34, p.z)), up = project(new THREE.Vector3(p.x, top + 0.56, p.z))
    if (!crown || !anchor || !up) return
    drawTag(context, tag.text, crown, anchor, Math.abs(anchor[1] - up[1]), tag.carried ? 1 : (t - tag.at) / 0.32, width, height)
  })
  const font = Math.round(Math.min(width, height) * 0.05)
  const taken: [number, number, number, number][] = []
  const pill = (text: string, cx: number, cy: number, fill: string, ink: string, alpha: number, align: 'center' | 'left' | 'right' = 'center'): [number, number, number, number] => {
    context.font = `800 ${font}px sans-serif`
    const w = context.measureText(text).width + font * 1.1, h = font * 1.6
    const left = align === 'left' ? cx : align === 'right' ? cx - w : cx - w / 2
    // Kept out of the bottom third, where the editor puts captions.
    let x = Math.max(width * 0.04, Math.min(width * 0.96 - w, left)), y = Math.max(height * 0.06, Math.min(height * 0.66, cy - h / 2))
    // Nudged down until it no longer covers another callout.
    for (let n = 0; n < 6 && taken.some(([a, b, c, d]) => x < a + c && a < x + w && y < b + d && b < y + h); n++) y += h * 1.2
    taken.push([x, y, w, h])
    context.save()
    context.globalAlpha = alpha
    context.fillStyle = fill
    context.beginPath()
    context.roundRect(x, y, w, h, h / 2)
    context.fill()
    context.fillStyle = ink
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(text, x + w / 2, y + h / 2 + font * 0.04)
    context.restore()
    return [x, y, w, h]
  }
  labels.forEach((label, i) => {
    const box = targetBox(plan, shot, label.target, t)
    const point = box && box.getCenter(new THREE.Vector3()).setY(box.min.y + (box.max.y - box.min.y) * (label.y ?? 0.5))
    const anchor = point && project(point)
    if (!anchor) return
    const k = smooth((t - label.at) / 0.3)
    const centred = Math.abs(anchor[0] - width / 2) < width * 0.15
    const side = centred ? (i % 2 ? 1 : -1) : Math.sign(anchor[0] - width / 2)
    const [x, y, w, h] = pill(label.text, anchor[0] + side * width * 0.16, anchor[1] - height * 0.14 - i * height * 0.02, 'rgba(18,20,28,0.88)', '#ffffff', k)
    // The leader line draws from the pill toward the thing it names.
    const from: [number, number] = [x + w / 2, y + h], to: [number, number] = [from[0] + (anchor[0] - from[0]) * k, from[1] + (anchor[1] - from[1]) * k]
    context.save()
    context.globalAlpha = k
    context.lineCap = 'round'
    for (const [stroke, lineWidth] of [['rgba(18,20,28,0.85)', font * 0.22], ['#ffffff', font * 0.1]] as const) {
      context.strokeStyle = stroke
      context.lineWidth = lineWidth
      context.beginPath()
      context.moveTo(...from)
      context.lineTo(...to)
      context.stroke()
    }
    context.fillStyle = '#ffffff'
    context.beginPath()
    context.arc(to[0], to[1], font * 0.18 * k, 0, Math.PI * 2)
    context.fill()
    context.restore()
  })
  const pose = cameraAt(plan, index, shot.start, aspect, false)
  const right = new THREE.Vector3(pose.look[0] - pose.pos[0], 0, pose.look[2] - pose.pos[2]).normalize().cross(new THREE.Vector3(0, 1, 0)).normalize()
  for (const arrow of named) {
    const box = targetBox(plan, shot, arrow.target, t)
    const first = box && arrowPlacements(arrow, box, right)[0]
    if (!first) continue
    // Named beside the middle of the arrow, on its outer side, so the pill never covers the arrow or its partner: an up
    // arrow sits left of a down arrow on the same body.
    const tail = project(first.tip.clone().addScaledVector(first.dir, -first.length)), tip = project(first.tip)
    if (!tail || !tip) continue
    const mid: [number, number] = [(tail[0] + tip[0]) / 2, (tail[1] + tip[1]) / 2]
    const k = smooth((t - arrow.at - ARROW_GROW_SEC * 0.6) / 0.3)
    const gap = font * 1.4
    if (Math.abs(tip[0] - tail[0]) < Math.abs(tip[1] - tail[1])) {
      const outward = arrow.dir === 'down' ? 1 : -1
      pill(arrow.label, mid[0] + outward * gap, mid[1], arrow.color, '#0b0d12', k, outward > 0 ? 'left' : 'right')
    } else pill(arrow.label, mid[0], mid[1] - gap * 1.4, arrow.color, '#0b0d12', k)
  }
}
