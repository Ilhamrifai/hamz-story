import * as THREE from 'three'
import { gsap } from 'gsap'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { readOpenMotionSource, type OpenMotionExtra, type OpenMotionFigures, type OpenMotionModelData, type OpenMotionSample, type OpenMotionSource, type OpenMotionTextPiece } from '@shared/openMotion'
import { kit, kitBeforeDraw, kitExtras, kitGrounds, kitHeld, kitHolds, kitLabels, kitPeople, kitShot, resetKitExtras, setKitCast, setKitClock, stageOf } from './kit'
import reconstructionCode from './vendor/reconstruction.js?raw'

// Upstream's browser helper is isolated here with authored code, never in the application renderer or main process.
new Function(reconstructionCode)()
const reconstruction = (window as unknown as { OpenMotionReconstruction: unknown }).OpenMotionReconstruction
const root = document.getElementById('stage')!
let draw: ((time: number) => void) | null = null
let duration = 1
let channel = ''

export interface OpenMotionStage { cast?: { id: string; look: string }[]; motion?: number; limit?: number; off?: boolean; hides?: { id: string; from: number; to: number }[] }

declare global {
  interface Window {
    __openMotion: {
      /**
       * `stage` is what the host knows about the video's background people: how the known ones are dressed, how lively
       * they move, how many may show, and `off` to hide them all. Left out, it is read from the draft passed as source.
       */
      load(source: OpenMotionSource, width: number, height: number, seconds: number, models?: OpenMotionModelData[], stage?: OpenMotionStage): Promise<void>
      /** The background people the scene built, with how the kit dressed each. */
      extras(): OpenMotionExtra[]
      frame(time: number): Promise<void>
      /** Where each kit person's head is on the frame (-1 to 1 each way), as seen by the camera that drew last; `f` is how far the face is turned to the lens (1 straight at it, -1 straight away). */
      heads(): { x: number; y: number; r: number; f: number }[]
      /** The lens that drew last: where it stands, where it points and its angle of view; null for a scene without one. */
      lens(): number[] | null
      /**
       * Draws the whole scene every `step` seconds without capturing it. `texts`: for each text a kit.label showed,
       * how long it was in the picture at all (`seen`) and its longest unbroken stretch whole in frame, facing the
       * lens and large enough to read (`best`), in seconds. `samples`: at each step the lens and, when kit.shot
       * filmed an object, where that object is in the frame (-1 to 1) and how much of the frame it fills.
       */
      read(step: number): { texts: OpenMotionTextPiece[]; samples: OpenMotionSample[] }
    }
  }
}

// The scene's camera, remembered so the app can ask where people stand in the picture. Three.js defines a renderer's
// render on each instance, so the draw call cannot be wrapped; a camera announces itself when its lens is set up.
// What was drawn last: Three.js tells a scene just before it is rendered, with the camera used. A source can hold
// several scenes (a street, a room, a cutaway) and cut between them, and only the people of the one on screen count.
let drawn: { scene: THREE.Object3D; camera: THREE.Camera } | null = null
THREE.Scene.prototype.onBeforeRender = function (this: THREE.Scene, _renderer, scene, camera): void { drawn = { scene, camera }; kitBeforeDraw(scene, camera) }


const painted = (): Promise<void> => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))

window.__openMotion = {
  lens() {
    if (!drawn) return null
    const camera = drawn.camera as THREE.PerspectiveCamera
    camera.updateMatrixWorld()
    const at = camera.getWorldPosition(new THREE.Vector3()), aim = camera.getWorldDirection(new THREE.Vector3())
    return [at.x, at.y, at.z, aim.x, aim.y, aim.z, camera.fov ?? 0]
  },
  read(step) {
    const samples: OpenMotionSample[] = []
    if (!draw || !(step > 0)) return { texts: [], samples }
    const pieces = new Map<string, { label: number; text: string; seen: number; best: number; run: number; last: number }>()
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    for (let i = 0; i * step < duration; i++) {
      setKitClock(i * step)
      drawn = null
      kitShot.focus = null
      draw(i * step)
      const shot = drawn as { scene: THREE.Object3D; camera: THREE.Camera } | null
      if (!shot) continue
      shot.camera.updateMatrixWorld()
      const eye = shot.camera.getWorldPosition(new THREE.Vector3())
      const aim = shot.camera.getWorldDirection(new THREE.Vector3())
      const filmed = kitShot.focus as { target: THREE.Object3D; asked: string; used: string; close: boolean } | null
      let focus: OpenMotionSample['focus'] = null
      if (filmed) {
        const box = new THREE.Box3().setFromObject(filmed.target)
        if (box.isEmpty()) box.setFromCenterAndSize(filmed.target.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0.1, 0.1, 0.1))
        const seen = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => new THREE.Vector3(n & 1 ? box.max.x : box.min.x, n & 2 ? box.max.y : box.min.y, n & 4 ? box.max.z : box.min.z).project(shot.camera))
        const xs = seen.map((p) => p.x), ys = seen.map((p) => p.y), ahead = seen.every((p) => p.z > -1 && p.z < 1)
        focus = { asked: filmed.asked, used: filmed.used, close: filmed.close, x: ahead ? (Math.min(...xs) + Math.max(...xs)) / 2 : 9, y: ahead ? (Math.min(...ys) + Math.max(...ys)) / 2 : 9,
          w: (Math.max(...xs) - Math.min(...xs)) / 2, h: (Math.max(...ys) - Math.min(...ys)) / 2 }
      }
      const sample: OpenMotionSample = { t: i * step, lens: [eye.x, eye.y, eye.z, aim.x, aim.y, aim.z, (shot.camera as THREE.PerspectiveCamera).fov ?? 0], focus, crowd: 0 }
      samples.push(sample)
      if (kitExtras.length) {
        // What the background people did in this frame: who the kit had to hide, and who stands where nobody can.
        const figures: OpenMotionFigures = { shown: 0, seen: [], covered: [], withheld: [], sunk: [], bumped: [], strayed: [], clipped: [], cropped: [], masked: [] }
        // The solid things of the place, each with the way into its own space: a point is inside a cart or a wall
        // when it lies inside that mesh's box as the mesh itself is turned, so a slanted fence is not a square block.
        const people = new Set(kitPeople.map((p) => p.root)), solids: { inverse: THREE.Matrix4; box: THREE.Box3 }[] = []
        const gather = (o: THREE.Object3D): void => {
          if (!o.visible || people.has(o)) return
          const mesh = o as THREE.Mesh
          if (mesh.isMesh && mesh.geometry) {
            if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
            const box = mesh.geometry.boundingBox!, size = new THREE.Box3().copy(box).applyMatrix4(mesh.matrixWorld).getSize(new THREE.Vector3())
            // The ground, a road, a sky and a room hold the scene; a thing lower than a shin is stepped over.
            if (size.y >= 0.3 && !(size.x > 12 && size.z > 12) && size.x * size.z < 150) solids.push({ inverse: new THREE.Matrix4().copy(mesh.matrixWorld).invert(), box })
          }
          for (const child of o.children) gather(child)
        }
        if (kitExtras.some((e) => !e.hidden)) gather(shot.scene)
        const ground = kitGrounds.find((g) => stageOf(g.ground) === shot.scene)
        for (const one of kitExtras) {
          const group = one.person.group
          if (stageOf(group) !== shot.scene) continue
          if (one.hidden === 'cover' || one.hidden === 'front') figures.covered.push(one.id)
          if (['cover', 'front', 'limit', 'tight'].includes(one.hidden)) figures.withheld?.push(one.id)
          if (one.hidden) continue
          figures.shown++
          if (one.seen) figures.seen?.push(one.id)
          const at = group.getWorldPosition(new THREE.Vector3())
          if (at.y < -0.05) figures.sunk.push(one.id)
          const crowded = kitPeople.some((other) => {
            if (other.root === group || stageOf(other.root) !== shot.scene || kitExtras.some((e) => e.person.group === other.root && e.hidden)) return false
            const there = other.root.getWorldPosition(new THREE.Vector3())
            return Math.hypot(there.x - at.x, there.z - at.z) < 0.5 && Math.abs(there.y - at.y) < 1.5
          })
          if (crowded) figures.bumped.push(one.id)
          // Knee, belly and chest: any of them inside a solid thing is someone standing in it.
          const size = group.getWorldScale(new THREE.Vector3()).x
          if ([0.45, 0.9, 1.3].some((high) => { const point = new THREE.Vector3(at.x, at.y + high * size, at.z); return solids.some((solid) => solid.box.containsPoint(point.clone().applyMatrix4(solid.inverse))) })) figures.clipped?.push(one.id)
          // How the head sits in the picture. A large head sliced by the frame's edge reads as a mistake (a far one
          // leaving the frame does not), and the face of someone who reacts or helps has to be clear of posts and roofs.
          const crown = one.person.head.getWorldPosition(new THREE.Vector3()), middle2 = crown.clone().project(shot.camera)
          if (middle2.z > -1 && middle2.z < 1) {
            const tall = (shot.camera as THREE.PerspectiveCamera).aspect || 1
            const r = Math.abs(crown.clone().addScaledVector(new THREE.Vector3().setFromMatrixColumn(shot.camera.matrixWorld, 0), 0.42 * size).project(shot.camera).x - middle2.x)
            const overX = Math.abs(middle2.x) + r - 1, overY = Math.abs(middle2.y) + r * tall - 1
            const partly = Math.abs(middle2.x) - r < 1 && Math.abs(middle2.y) - r * tall < 1
            if (r >= 0.08 && partly && (overX > 0.5 * r || overY > 0.5 * r * tall)) figures.cropped?.push(one.id)
            else if (r >= 0.035 && overX <= 0 && overY <= 0 && (one.kind === 'reactive' || one.kind === 'supporting' || one.kind === 'demonstrator')) {
              const hidden = solids.some((solid) => {
                const from = eye.clone().applyMatrix4(solid.inverse), to = crown.clone().applyMatrix4(solid.inverse), way = to.clone().sub(from), far = way.length()
                const hit = new THREE.Ray(from, way.normalize()).intersectBox(solid.box, new THREE.Vector3())
                return !!hit && hit.distanceTo(from) < far - 1e-3 && !solid.box.containsPoint(to)
              })
              if (hidden) figures.masked?.push(one.id)
            }
          }
          if (ground) {
            const middle = ground.ground.getWorldPosition(new THREE.Vector3())
            if (Math.hypot(at.x - middle.x, at.z - middle.z) > ground.radius * ground.ground.getWorldScale(new THREE.Vector3()).x) figures.strayed.push(one.id)
          }
        }
        sample.figures = figures
      }
      kitLabels.forEach((label, index) => {
        if (label.passing) return
        let top: THREE.Object3D = label.plate
        for (let o: THREE.Object3D | null = label.plate; o; o = o.parent) { if (!o.visible) return; top = o }
        if (top !== shot.scene) return
        label.plate.updateWorldMatrix(true, false)
        const points = corners.map(([x, y]) => label.plate.localToWorld(new THREE.Vector3((x * label.width) / 2, (y * label.height) / 2, 0)).project(shot.camera))
        if (points.some((p) => p.z > 1 || p.z < -1)) return
        const centre = label.plate.getWorldPosition(new THREE.Vector3())
        const facing = label.plate.getWorldDirection(new THREE.Vector3()).dot(eye.clone().sub(centre).normalize())
        if (facing <= 0 || !points.some((p) => Math.abs(p.x) < 1 && Math.abs(p.y) < 1)) return
        const ys = points.map((p) => p.y), tall = (Math.max(...ys) - Math.min(...ys)) / 2
        // Whole in frame, turned to the lens, and at least a fiftieth of the frame tall: smaller letters are a blur on a phone.
        const readable = facing > 0.35 && tall >= 0.02 && points.every((p) => Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1)
        if (readable) sample.crowd = (sample.crowd ?? 0) + 1
        const text = label.text(), key = `${index}\n${text}`
        const piece = pieces.get(key) ?? { label: index, text, seen: 0, best: 0, run: 0, last: -2 }
        piece.seen += step
        if (readable) {
          piece.run = piece.last === i - 1 ? piece.run + step : step
          piece.last = i
          piece.best = Math.max(piece.best, piece.run)
        }
        pieces.set(key, piece)
      })
    }
    return { texts: [...pieces.values()].map(({ label, text, seen, best }) => ({ label, text, seen, best })), samples }
  },
  heads() {
    if (!drawn) return []
    const { scene, camera } = drawn
    camera.updateMatrixWorld()
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
    return kitPeople.flatMap(({ head, radius, extra }) => {
      // A background person walks in and out of the picture and may turn their back: only the story's people are judged.
      if (extra) return []
      // Someone hidden or not on stage is not a framing mistake.
      let top: THREE.Object3D = head
      for (let o: THREE.Object3D | null = head; o; o = o.parent) { if (!o.visible) return []; top = o }
      if (top !== scene) return []
      const centre = head.getWorldPosition(new THREE.Vector3()), scale = head.getWorldScale(new THREE.Vector3()).x
      const middle = centre.clone().project(camera)
      if (middle.z > 1 || middle.z < -1) return []
      const edge = centre.clone().addScaledVector(right, radius * scale).project(camera)
      const toLens = camera.getWorldPosition(new THREE.Vector3()).sub(centre).normalize()
      return [{ x: middle.x, y: middle.y, r: Math.abs(edge.x - middle.x), f: head.getWorldDirection(new THREE.Vector3()).dot(toLens) }]
    })
  },
  extras() { return kitExtras.map(({ id, kind, role, look, anomaly }) => ({ id, kind, role, look, ...(anomaly ? { anomaly } : {}) })) },
  async load(source, width, height, seconds, supplied = [], stage) {
    const clean = readOpenMotionSource(source)
    // A draft carries what its own test run measured; a preview or a render passes the draft as the source.
    const draft = source as { extras?: unknown; extraMotion?: unknown; extraLimit?: unknown; extraHides?: unknown }
    const known: OpenMotionStage = stage ?? { cast: Array.isArray(draft.extras) ? (draft.extras as { id: string; look: string }[]) : [], motion: typeof draft.extraMotion === 'number' ? draft.extraMotion : 1, limit: typeof draft.extraLimit === 'number' ? draft.extraLimit : 5,
      hides: Array.isArray(draft.extraHides) ? (draft.extraHides as { id: string; from: number; to: number }[]) : [] }
    setKitCast(known.cast, known.motion, known.limit, known.off === true, known.hides)
    // The user's models are parsed first: a scene is built in one go and expects them ready.
    const models: Record<string, (height?: number) => THREE.Group> = {}
    for (const { name, data } of supplied.slice(0, 8)) {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
      const parsed = await new Promise<THREE.Object3D>((resolve, reject) => new GLTFLoader().parse(bytes.buffer, '', (gltf) => resolve(gltf.scene), () => reject(new Error(`Model "${name}" tidak bisa dibaca. Ekspor ulang sebagai .glb tanpa kompresi Draco.`))))
      const box = new THREE.Box3().setFromObject(parsed), size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3())
      models[name] = (height = 1) => {
        // Each call is its own copy, standing on the ground and centred, so the scene only has to place and turn it.
        const copy = parsed.clone(true), holder = new THREE.Group(), scale = height / Math.max(1e-6, size.y)
        copy.position.set(-centre.x, -box.min.y, -centre.z)
        copy.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true } })
        holder.add(copy)
        holder.scale.setScalar(scale)
        return holder
      }
    }
    if (![width, height, seconds].every(Number.isFinite) || width < 16 || height < 16 || seconds < 0.3 || seconds > 60)
      throw new Error('Ukuran atau durasi OpenMotion tidak valid.')
    gsap.globalTimeline.clear()
    gsap.ticker.sleep()
    kitPeople.length = 0
    kitLabels.length = 0
    kitHolds.length = 0
    kitHeld.length = 0
    resetKitExtras()
    drawn = null
    root.replaceChildren()
    root.style.width = `${width}px`
    root.style.height = `${height}px`
    root.innerHTML = clean.html
    document.getElementById('scene-style')!.textContent = clean.css
    duration = seconds
    // kit comes last so a source written before it existed still receives its arguments in the same places.
    draw = new Function('THREE', 'gsap', 'root', 'w', 'h', 'duration', 'reconstruction', 'kit', 'models', `"use strict";\n${clean.code}`)(THREE, gsap, root, width, height, seconds, reconstruction, kit, models) as typeof draw
    gsap.ticker.sleep()
    if (typeof draw !== 'function') throw new Error('Kode harus mengembalikan fungsi render(t). Susun ulang adegannya.')
    setKitClock(0)
    draw(0)
  },
  async frame(time) {
    if (!draw || !Number.isFinite(time)) throw new Error('Adegan belum siap atau waktu tidak valid.')
    const at = Math.max(0, Math.min(duration - 0.00001, time))
    setKitClock(at)
    draw(at)
    // Capture waits for browser paint, including DOM layout and the WebGL surface, at exactly the requested time.
    await painted()
  }
}

// Sandboxed preview frames have no preload or same-origin access to the app; only their owning parent drives time.
window.addEventListener('message', (event: MessageEvent) => {
  if (event.source !== parent || !event.data || event.data.type !== 'openmotion') return
  const value = event.data
  if (typeof value.channel !== 'string' || value.channel.length > 100) return
  if (channel && value.channel !== channel) return
  channel = value.channel
  void (async () => {
    if (value.action === 'load') await window.__openMotion.load(value.source, value.width, value.height, value.duration, Array.isArray(value.models) ? value.models : [])
    else if (value.action !== 'seek') return
    // The preview must not wait for a paint that never comes: a frame the browser has stopped painting (covered,
    // scrolled away, the window in the background) gets no animation frame, and the panel then gave up on the scene
    // as "too slow". The picture is drawn either way; the export still waits for the real paint.
    await Promise.race([window.__openMotion.frame(value.time ?? 0), new Promise<void>((resolve) => setTimeout(resolve, 700))])
    parent.postMessage({ type: 'openmotion-result', channel, request: value.request, ready: true }, '*')
  })().catch((error) => parent.postMessage({ type: 'openmotion-result', channel, request: value.request,
    error: String(error instanceof Error ? error.message : error).slice(0, 300) }, '*'))
})
if (parent !== window) parent.postMessage({ type: 'openmotion-boot' }, '*')
