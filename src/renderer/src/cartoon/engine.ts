import { TowLines } from './towing'
import { isDetailedVessel, vesselFogRange } from '@shared/cartoonVessels'
import { drawCartoonChat } from './chat'
import { drawCartoonCards } from './cards'
import { FlatEngine } from './flat'
import * as THREE from 'three'
import { BlendFunction, BloomEffect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode } from 'postprocessing'
import { cartoonFlipAt, lightningAt, propChangeAt, type CartoonLight, type CartoonPlan, type CartoonShot } from '@shared/cartoon'
import { Stage } from './actors'
import { CAMERA_NEAR, blockingProps, blurOf, cameraAt, cameraPaths, drawLightning, flashAt, layersAt, motionSmearAt } from './camera'
import { CinematicLayer, drawCallouts } from './cinematic'
import { drawKites } from './kite'
import { PLATE_FLIP_SEC, plateAt } from './plates'
import { buildSet, makeStars, type BuiltSet } from './sets'
import { GRADES, GRADE_STRENGTH, GradeEffect, gradeFor } from './vendor/grade'
import { InkPass, NOINK } from './vendor/ink'
import { LensBlur } from './vendor/lensblur'
import { LIGHTS, LOOK } from './vendor/lights'
import { cloudHD, ctex } from './vendor/paint'
import { CHAR, TONE, untone } from './vendor/shade'

const CLOUD_COUNT = 9
const UNDERWATER_FOG = '#2f86c4'

const SKY_VERTEX = 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
const SKY_FRAGMENT = `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; varying vec3 vP;
  void main(){ float el = asin(clamp(normalize(vP).y, -1.0, 1.0));
    vec3 c = mix(c0, c1, smoothstep(0.0, e.x, el));
    c = mix(c, c2, smoothstep(e.x, e.y, el));
    c = mix(c, c3, smoothstep(e.y, e.z, el));
    c = mix(c, c4, smoothstep(e.z, e.w, el));
    gl_FragColor = vec4(c, 1.0); }`

const discTexture = (): THREE.Texture => ctex('sunDisc', 128, 128, (g) => {
  const gradient = g.createRadialGradient(64, 64, 58, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gradient
  g.fillRect(0, 0, 128, 128)
})

const haloTexture = (): THREE.Texture => ctex('sunHalo', 256, 256, (g) => {
  const gradient = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  gradient.addColorStop(0, 'rgba(255,255,255,0.75)')
  gradient.addColorStop(0.3, 'rgba(255,255,255,0.3)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gradient
  g.fillRect(0, 0, 256, 256)
})

/** What the preview and the export window drive: a canvas that holds the frame for any time. */
export interface CartoonRenderer {
  readonly output: HTMLCanvasElement
  renderAt(t: number): void
  dispose(): void
}

/** The flat look paints the plan in 2D; every other look renders the 3D world. */
export function makeCartoonEngine(plan: CartoonPlan, width: number, height: number): CartoonRenderer {
  return plan.style === 'flat' ? new FlatEngine(plan, width, height) : new CartoonEngine(plan, width, height)
}

/**
 * Draws a plan frame by frame as a pure function of time. The Storyboard preview and the export window both use this
 * class, so what the user approves is what gets rendered.
 */
export class CartoonEngine {
  /** The finished frame: a 2D canvas, because a crossfade stacks two renders of the WebGL canvas. */
  readonly output: HTMLCanvasElement
  private context: CanvasRenderingContext2D
  private renderer: THREE.WebGLRenderer
  private composer: EffectComposer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(40, 1, CAMERA_NEAR, 1500)
  private sun = new THREE.DirectionalLight('#fff0d6', 2.6)
  private hemi = new THREE.HemisphereLight('#cfe6ff', '#6c5c8c', 1)
  private fog = new THREE.Fog('#bccbec', 25, 420)
  private sky: THREE.Mesh
  private skyMaterial: THREE.ShaderMaterial
  private disc: THREE.Sprite
  private halo: THREE.Sprite
  private stars: THREE.Points
  private clouds: THREE.Mesh[] = []
  /** Falling streaks for a rainy set, following the camera; null when no set of the plan has rain. */
  private rain: THREE.LineSegments | null = null
  private cloudMaps: Record<CartoonLight, THREE.Texture[]>
  private lens = new LensBlur({ maxCoC: 24, nearScale: 1.2 })
  private grade = new GradeEffect(GRADES.day, GRADE_STRENGTH.day)
  private ink: InkPass
  private stage: Stage
  private towing: TowLines
  private sets = new Map<string, BuiltSet>()
  private sunByShot = new Map<number, THREE.Vector3>()
  private aspect: number
  private cinema: CinematicLayer

  constructor(private plan: CartoonPlan, private width: number, private height: number) {
    this.aspect = width / height
    this.output = document.createElement('canvas')
    this.output.width = width
    this.output.height = height
    this.context = this.output.getContext('2d')!
    this.renderer = new THREE.WebGLRenderer({ antialias: false, stencil: false, powerPreference: 'high-performance' })
    this.renderer.setSize(width, height, false)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.NoToneMapping
    this.camera.aspect = this.aspect

    this.sun.castShadow = true
    // A preview gets a smaller shadow map; 4096 only matters at full size.
    const shadow = height >= 1000 ? 4096 : 2048
    this.sun.shadow.mapSize.set(shadow, shadow)
    // Soft-edged shadows: hard pixel edges were part of what made the picture look stiff.
    this.sun.shadow.radius = height >= 1000 ? 4 : 2.5
    this.scene.add(this.hemi, this.sun, this.sun.target)

    this.skyMaterial = new THREE.ShaderMaterial({
      uniforms: { c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() }, c3: { value: new THREE.Color() }, c4: { value: new THREE.Color() }, e: { value: new THREE.Vector4() } },
      vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, side: THREE.BackSide, depthWrite: false, fog: false
    })
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), this.skyMaterial)
    this.sky.renderOrder = -1
    this.sky.frustumCulled = false
    this.sky.layers.set(NOINK)
    this.disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTexture(), color: new THREE.Color(6, 4.4, 2.4), fog: false, depthWrite: false }))
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }))
    this.disc.renderOrder = -0.5
    this.halo.renderOrder = 5
    for (const sprite of [this.disc, this.halo]) {
      sprite.frustumCulled = false
      sprite.layers.set(NOINK)
    }
    this.stars = makeStars(7)
    this.scene.add(this.sky, this.disc, this.halo, this.stars)

    this.cloudMaps = {
      day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)),
      golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)),
      night: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.night.cloud))
    }
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const a = (i / CLOUD_COUNT) * Math.PI * 2 + 0.3, d = 620 + (i % 3) * 60, w = 130 + (i % 4) * 30
      const cloud = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false }))
      cloud.position.set(Math.cos(a) * d, 120 + (i % 4) * 38, Math.sin(a) * d)
      cloud.scale.set(w, w / 2, 1)
      cloud.layers.set(NOINK)
      this.clouds.push(cloud)
      this.scene.add(cloud)
    }

    plan.sets.forEach((set, i) => {
      // Props a shot animates, and props some shot has to leave out because they would cover a face, get groups of their own.
      const moving = new Set(plan.shots.flatMap((s, index) => (s.set === set.id ? [...(s.changes ?? []).map((c) => c.target), ...blockingProps(plan, index, this.aspect)] : [])))
      // Only props a shot cuts, pulls apart or turns to glass are built part by part; the rest stay merged and cheap.
      const featured = new Set(plan.shots.filter((s) => s.set === set.id && (s.view ?? 'normal') !== 'normal').map((s) => s.subject))
      // The plan's own scenery seed (per project and place) when it has one; plans made before it keep their streets.
      const built = buildSet(set, cameraPaths(plan, set.id, this.aspect), this.aspect, set.variant || i * 17 + 3, moving, featured)
      built.root.visible = false
      this.sets.set(set.id, built)
      this.scene.add(built.root)
    })
    this.stage = new Stage(this.scene, plan, height)
    this.towing = new TowLines(this.scene, plan)
    if (plan.sets.some((s) => s.weather === 'rain' || s.weather === 'storm')) this.rain = rainStreaks(this.scene)
    this.cinema = new CinematicLayer(this.scene, this.renderer, plan, this.aspect)

    // Ink comes before the lens blur so lines blur with what they belong to; bloom after it so glows defocus with
    // their source; the grade is display-referred, so it follows tone mapping.
    this.ink = new InkPass(this.scene, this.camera)
    const bloom = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.5, luminanceThreshold: 1, luminanceSmoothing: 0.2, mipmapBlur: true, levels: 6, radius: 0.6 })
    this.composer = new EffectComposer(this.renderer, { multisampling: 4, frameBufferType: THREE.HalfFloatType })
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.composer.addPass(this.ink)
    this.composer.addPass(new EffectPass(this.camera, this.lens.pre))
    this.composer.addPass(new EffectPass(this.camera, this.lens.main))
    this.composer.addPass(new EffectPass(this.camera, bloom, new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), this.grade))
    this.composer.setSize(width, height, false)
  }

  /** The sun follows the shot's camera and stays frozen for the shot, as in the source: faces light consistently. */
  private shotSun(index: number, shot: CartoonShot, indoor: boolean): THREE.Vector3 {
    const known = this.sunByShot.get(index)
    if (known) return known
    const light = LIGHTS[shot.light]
    const pose = cameraAt(this.plan, index, shot.start, this.aspect, false)
    const forward = new THREE.Vector3(pose.look[0] - pose.pos[0], 0, pose.look[2] - pose.pos[2])
    if (forward.lengthSq() < 1e-4) forward.set(0, 0, -1)
    forward.normalize()
    const right = new THREE.Vector3(-forward.z, 0, forward.x)
    const az = (((indoor ? 120 : light.az) * Math.PI) / 180)
    const el = (((indoor ? 62 : light.el) * Math.PI) / 180)
    const dir = forward.multiplyScalar(Math.cos(az)).addScaledVector(right, Math.sin(az)).multiplyScalar(Math.cos(el))
    dir.y = Math.sin(el)
    dir.normalize()
    this.sunByShot.set(index, dir)
    return dir
  }

  private drawShot(index: number, t: number): void {
    const shot = this.plan.shots[index]
    const built = this.sets.get(shot.set)!
    for (const set of this.sets.values()) set.root.visible = set === built
    const blocking = blockingProps(this.plan, index, this.aspect)
    for (const [target, group] of built.movers) {
      group.visible = !blocking.has(target)
      const c = propChangeAt(shot, target, t)
      group.scale.set(c.scale, c.scale * c.height, c.scale)
      group.position.set((group.userData.baseX ?? 0) + c.x, (group.userData.baseY ?? 0) + c.lift, (group.userData.baseZ ?? 0) + c.z)
      group.rotation.z = (-c.tilt * Math.PI) / 180
    }
    // Plates that flip to a second value: the old words close, the new ones spring open, and they stay.
    for (const flip of built.plates) {
      const now = plateAt(this.plan, shot.set, flip.prop, flip.text, t)
      const picture = cartoonFlipAt(this.plan, shot.set, flip.prop.id, t) >= PLATE_FLIP_SEC * 0.33 ? flip.after : flip.before
      for (const face of flip.faces) {
        const material = face.material as THREE.MeshBasicMaterial
        if (material.map !== picture) { material.map = picture; material.needsUpdate = true }
        face.scale.y = (face.userData.open as number) * now.open
      }
    }
    const setting = this.plan.sets.find((s) => s.id === shot.set)?.setting
    const lightName: CartoonLight = setting === 'space' ? 'night' : shot.light
    const L = LIGHTS[lightName], K = LOOK[lightName]
    const pose = cameraAt(this.plan, index, t, this.aspect)
    const cam = this.camera
    cam.position.set(...pose.pos)
    cam.up.set(0, 1, 0)
    cam.lookAt(...pose.look)
    cam.rotateZ(pose.roll)
    cam.fov = pose.fov
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    cam.layers.enable(NOINK)

    const focus = new THREE.Vector3(...pose.look), distance = cam.position.distanceTo(focus)
    const sunDir = this.shotSun(index, shot, built.indoor)
    this.hemi.color.set(L.sky)
    this.hemi.groundColor.set(L.ground)
    this.hemi.intensity = L.hemiI
    this.sun.color.set(L.sunCol)
    this.sun.intensity = L.sunI
    let reach = THREE.MathUtils.clamp(distance * 1.15 + 7, 12, 95)
    if (lightName === 'golden') reach = Math.max(reach, 30)
    this.sun.position.copy(focus).addScaledVector(sunDir, 220)
    this.sun.target.position.copy(focus)
    const shadowCam = this.sun.shadow.camera
    shadowCam.left = -reach
    shadowCam.right = reach
    shadowCam.top = reach
    shadowCam.bottom = -reach
    shadowCam.near = 20
    shadowCam.far = 480
    shadowCam.updateProjectionMatrix()
    this.sun.shadow.bias = L.bias
    this.sun.shadow.normalBias = L.normalBias * (reach / 12)
    TONE.uLitCol.value.set(...L.lit)
    TONE.uShadeCol.value.set(...L.shade)
    TONE.uShadeLift.value.set(...L.lift)
    TONE.uLambert.value = L.lambert
    TONE.uSideK.value = L.sideK
    TONE.uTerm.value = L.term
    TONE.uBounce.value.set(...K.bounce)
    TONE.uSat.value = K.sat
    CHAR.uCharTint.value.set(...L.charTint)
    CHAR.uCharShade.value = L.charShade
    CHAR.uGrad.value = L.charGrad
    CHAR.uBodyGrad.value = L.bodyGrad
    CHAR.uSideTint.value.set(...L.sideTint)

    const u = this.skyMaterial.uniforms
    K.sky.c.forEach((hex, i) => untone(hex, u[`c${i}`].value as THREE.Color))
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg))
    ;(u.e.value as THREE.Vector4).set(e[1], e[2], e[3], e[4])
    this.sky.visible = !built.indoor && !built.underwater
    this.sky.position.copy(cam.position)
    untone(L.fog, this.fog.color)
    this.fog.near = built.indoor ? 200 : L.fogNear
    this.fog.far = built.indoor ? 1400 : L.fogFar
    if (!built.indoor && this.plan.sets.find((s) => s.id === shot.set)?.props.some((p) => p.id === shot.subject && isDetailedVessel(p.kind))) {
      const range = vesselFogRange(distance, this.fog.near, this.fog.far)
      this.fog.near = range.near; this.fog.far = range.far
    }
    this.scene.fog = this.fog
    this.scene.background = null
    if (built.underwater) {
      // Sea water swallows colour fast: a close blue fog and a deep blue behind everything, the reference's look.
      this.fog.color.set(UNDERWATER_FOG)
      this.fog.near = 6
      this.fog.far = 75
      this.scene.background = new THREE.Color(UNDERWATER_FOG)
    }

    // Weather greys the sky and the haze, softens the sun and pulls the fog in; the world's own colours stay.
    const weather = (!built.indoor && !built.underwater && this.plan.sets.find((s) => s.id === shot.set)?.weather) || 'clear'
    if (weather !== 'clear') {
      const grey = new THREE.Color(lightName === 'night' ? '#1c2233' : weather === 'mist' ? '#d3d9df' : weather === 'storm' ? '#5f6878' : lightName === 'golden' ? '#b8a8a0' : '#9aa5b3')
      const k = weather === 'cloudy' ? 0.6 : weather === 'rain' ? 0.75 : 0.85
      const wet = weather === 'rain' || weather === 'storm'
      for (let i = 0; i < 5; i++) (u[`c${i}`].value as THREE.Color).lerp(grey, k)
      this.fog.color.lerp(grey, k)
      this.fog.near = weather === 'mist' ? 4 : this.fog.near * 0.5
      this.fog.far = weather === 'mist' ? 75 : wet ? Math.min(this.fog.far, 170) : this.fog.far * 0.75
      this.sun.intensity *= weather === 'mist' ? 0.55 : weather === 'storm' ? 0.3 : 0.4
      this.hemi.intensity *= 1.3
    }
    if (this.rain) {
      this.rain.visible = weather === 'rain' || weather === 'storm'
      // The streak pattern repeats every 14 m, so sliding it down and wrapping reads as rain that never runs out.
      this.rain.position.set(cam.position.x, cam.position.y - 12 - ((t * 12) % 14), cam.position.z)
    }
    const showDisc = !built.indoor && !built.underwater && lightName !== 'day' && weather === 'clear'
    this.disc.visible = this.halo.visible = showDisc
    if (showDisc) {
      // At night the disc is the moon, high in the frame rather than behind the subject.
      const dir = lightName === 'night' ? new THREE.Vector3(pose.look[0] - pose.pos[0], 0, pose.look[2] - pose.pos[2]).normalize().multiplyScalar(0.85).setY(0.5).normalize() : sunDir
      this.disc.position.copy(cam.position).addScaledVector(dir, 900)
      this.disc.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(lightName === 'night' ? 2.6 : 1.7)))
      ;(this.disc.material as THREE.SpriteMaterial).color.set(L.sunDisc).multiplyScalar(lightName === 'night' ? 1.6 : 6)
      this.halo.position.copy(this.disc.position)
      this.halo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(lightName === 'night' ? 9 : 24)))
      ;(this.halo.material as THREE.SpriteMaterial).color.set(L.sunDisc).multiplyScalar(lightName === 'night' ? 0.5 : 1.3)
    }
    this.stars.visible = !built.indoor && !built.underwater && lightName === 'night'
    this.stars.position.copy(cam.position)
    this.clouds.forEach((cloud, i) => {
      cloud.visible = !built.indoor && !built.underwater && setting !== 'space'
      ;(cloud.material as THREE.MeshBasicMaterial).color.setScalar(weather === 'clear' ? 1.1 : 0.72)
      cloud.lookAt(cam.position.x, cloud.position.y, cam.position.z)
      ;(cloud.material as THREE.MeshBasicMaterial).map = this.cloudMaps[lightName][i % 4]
    })
    for (const glow of built.nightOnly) glow.visible = lightName === 'night'
    if (built.water) {
      built.water.offset.set(t * 0.03, t * 0.012)
    }

    this.cinema.apply(index, t, built)
    this.stage.pose(shot, t, cam, sunDir, L.actorShadow)
    this.towing.pose(shot, t)
    this.lens.focus = Math.max(0.3, focus.clone().sub(cam.position).dot(cam.getWorldDirection(new THREE.Vector3())))
    this.lens.cInf = blurOf(shot)
    gradeFor(this.grade, lightName)
    this.composer.render()
  }

  /** Draws the frame for time t (seconds) into `output`. Synchronous: when it returns the pixels are there. */
  renderAt(t: number): void {
    const time = Math.max(0, Math.min(this.plan.duration - 1e-3, t))
    this.compose(time)
    const smear = motionSmearAt(this.plan, time, this.aspect)
    const shift = smear.dx * this.width
    const grow = Math.abs(smear.zoom - 1) * this.height
    if (Math.abs(shift) < 1.5 && grow < 1.5) return this.overlay(time)
    // Copies about 2 px apart read as a smooth streak; the frame itself is sample 0, so the edges never show stale pixels.
    const copies = Math.min(48, Math.max(4, Math.ceil(Math.max(Math.abs(shift), grow) / 2)))
    this.accum ??= Object.assign(document.createElement('canvas'), { width: this.width, height: this.height })
    const a = this.accum.getContext('2d')!
    a.globalAlpha = 1
    a.setTransform(1, 0, 0, 1, 0, 0)
    a.drawImage(this.output, 0, 0)
    for (let k = 1; k <= copies; k++) {
      const u = k / copies - 0.5 - 0.5 / copies
      const s = Math.pow(smear.zoom, u)
      // A running mean: copy k weighs 1/(k+1) against everything drawn before it. Zoom is about the frame centre, where the camera aims.
      a.globalAlpha = 1 / (k + 1)
      a.setTransform(s, 0, 0, s, (1 - s) * this.width / 2 + shift * u, (1 - s) * this.height / 2)
      a.drawImage(this.output, 0, 0)
    }
    a.setTransform(1, 0, 0, 1, 0, 0)
    a.globalAlpha = 1
    this.context.drawImage(this.accum, 0, 0)
    this.overlay(time)
  }

  /**
   * Callouts go on after the motion smear, so their text stays sharp. They belong to the shot drawn last, whose camera
   * is still the engine's camera: in a dissolve that is the incoming shot.
   */
  private overlay(time: number): void {
    const layers = layersAt(this.plan, time)
    drawCallouts(this.context, this.plan, layers[layers.length - 1].index, time, this.camera, this.width, this.height, this.aspect)
    const project = (x: number, y: number, z: number): [number, number] | null => {
      const v = new THREE.Vector3(x, y, z).project(this.camera)
      return v.z > 1 || v.z < -1 ? null : [(v.x * 0.5 + 0.5) * this.width, (-v.y * 0.5 + 0.5) * this.height]
    }
    // Kites go under the cards: a drawing over the picture in both looks, its string in the flyer's hand.
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0)
    drawKites(this.context, this.plan, layers[layers.length - 1].index, time, project, { x: right.x, z: right.z }, undefined, { width: this.width, height: this.height })
    drawCartoonCards(this.context, this.plan, layers[layers.length - 1].index, time, project, this.width, this.height, false)
    drawCartoonChat(this.context, this.plan.shots[layers[layers.length - 1].index].chat, time, this.width, this.height)
  }

  private accum: HTMLCanvasElement | undefined

  private compose(time: number): void {
    const c = this.context
    for (const layer of layersAt(this.plan, time)) {
      this.drawShot(layer.index, time)
      c.globalAlpha = layer.alpha
      c.drawImage(this.renderer.domElement, 0, 0, this.width, this.height)
    }
    drawLightning(c, lightningAt(this.plan, time), this.width, this.height)
    const flash = flashAt(this.plan, time)
    c.globalAlpha = flash
    if (flash > 0) {
      c.fillStyle = '#ffffff'
      c.fillRect(0, 0, this.width, this.height)
    }
    c.globalAlpha = 1
  }

  dispose(): void {
    if (this.rain) { this.rain.geometry.dispose(); (this.rain.material as THREE.Material).dispose() }
    this.cinema.dispose()
    this.stage.dispose()
    this.towing.dispose()
    this.lens.dispose()
    this.ink.dispose()
    this.composer.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}

/** Thin light streaks in a 24 x 28 m column around the lens, two copies of one 14 m pattern so it can wrap seamlessly. */
function rainStreaks(scene: THREE.Scene): THREE.LineSegments {
  let seed = 7
  const r = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const count = 1400, positions: number[] = []
  for (let i = 0; i < count; i++) {
    const x = (r() - 0.5) * 24, y = r() * 14, z = (r() - 0.5) * 24
    for (const lift of [0, 14]) positions.push(x, y + lift, z, x + 0.04, y + lift - 0.6, z)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: '#d4dde8', transparent: true, opacity: 0.55, depthWrite: false, fog: false }))
  lines.frustumCulled = false
  lines.layers.set(NOINK)
  lines.visible = false
  scene.add(lines)
  return lines
}
