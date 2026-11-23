import * as THREE from 'three'
import { gsap } from 'gsap'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { readOpenMotionSource, type OpenMotionModelData, type OpenMotionSource } from '@shared/openMotion'
import { kit, kitPeople, setKitClock } from './kit'
import reconstructionCode from './vendor/reconstruction.js?raw'

// Upstream's browser helper is isolated here with authored code, never in the application renderer or main process.
new Function(reconstructionCode)()
const reconstruction = (window as unknown as { OpenMotionReconstruction: unknown }).OpenMotionReconstruction
const root = document.getElementById('stage')!
let draw: ((time: number) => void) | null = null
let duration = 1
let channel = ''

declare global {
  interface Window {
    __openMotion: {
      load(source: OpenMotionSource, width: number, height: number, seconds: number, models?: OpenMotionModelData[]): Promise<void>
      frame(time: number): Promise<void>
      /** Where each kit person's head is on the frame (-1 to 1 each way), as seen by the camera that drew last; `f` is how far the face is turned to the lens (1 straight at it, -1 straight away). */
      heads(): { x: number; y: number; r: number; f: number }[]
      /** The lens that drew last: where it stands, where it points and its angle of view; null for a scene without one. */
      lens(): number[] | null
    }
  }
}

// The scene's camera, remembered so the app can ask where people stand in the picture. Three.js defines a renderer's
// render on each instance, so the draw call cannot be wrapped; a camera announces itself when its lens is set up.
// What was drawn last: Three.js tells a scene just before it is rendered, with the camera used. A source can hold
// several scenes (a street, a room, a cutaway) and cut between them, and only the people of the one on screen count.
let drawn: { scene: THREE.Object3D; camera: THREE.Camera } | null = null
THREE.Scene.prototype.onBeforeRender = function (this: THREE.Scene, _renderer, scene, camera): void { drawn = { scene, camera } }

window.__openMotion = {
  lens() {
    if (!drawn) return null
    const camera = drawn.camera as THREE.PerspectiveCamera
    camera.updateMatrixWorld()
    const at = camera.getWorldPosition(new THREE.Vector3()), aim = camera.getWorldDirection(new THREE.Vector3())
    return [at.x, at.y, at.z, aim.x, aim.y, aim.z, camera.fov ?? 0]
  },
  heads() {
    if (!drawn) return []
    const { scene, camera } = drawn
    camera.updateMatrixWorld()
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
    return kitPeople.flatMap(({ head, radius }) => {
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
  async load(source, width, height, seconds, supplied = []) {
    const clean = readOpenMotionSource(source)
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
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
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
    await window.__openMotion.frame(value.time ?? 0)
    parent.postMessage({ type: 'openmotion-result', channel, request: value.request, ready: true }, '*')
  })().catch((error) => parent.postMessage({ type: 'openmotion-result', channel, request: value.request,
    error: String(error instanceof Error ? error.message : error).slice(0, 300) }, '*'))
})
if (parent !== window) parent.postMessage({ type: 'openmotion-boot' }, '*')
