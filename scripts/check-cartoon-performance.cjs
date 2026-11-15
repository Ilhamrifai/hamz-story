const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const repo = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(repo, 'tmp', 'cartoon-performance-'))
const fixture = require('./fixtures/cartoon-office-performance.cjs')
let checks = 0
async function check(name, run) { await run(); checks++; console.log('PASS ' + name) }
const near = (a, b, e = 1e-6) => assert(Math.abs(a - b) < e, `${a} != ${b}`)
async function bundle(file) {
  const out = path.join(work, path.basename(file, '.ts') + '.cjs')
  await esbuild.build({ entryPoints: [path.join(repo, file)], outfile: out, bundle: true, platform: 'node', format: 'cjs', tsconfig: path.join(repo, 'tsconfig.node.json') })
  return require(out)
}
async function main() {
  const core = await bundle('src/shared/cartoon.ts'), perf = await bundle('src/shared/cartoonPerformance.ts')
  const bg = await bundle('src/shared/cartoonBackground.ts'), sound = await bundle('src/shared/motionSound.ts')
  const read = raw => core.readCartoonPlan(raw, raw.duration ?? 9)
  const plan = read(fixture())
  await check('new actions validate, clamp, deduplicate targets and round-trip with legacy plans', () => {
    assert.deepEqual(read(plan), plan)
    const raw = fixture(); raw.shots[0].actors[0].actions = [
      { start: -20, end: 1, action: 'talk', target: 'missing' }, { start: .5, end: 2, action: 'point', target: 'rio' },
      { start: 2, end: 2, action: 'walk' }, { start: 2.1, end: 100, action: 'not-supported', target: 'nara' }]
    const actions = read(raw).shots[0].actors[0].actions
    assert.deepEqual(actions.map(c => [c.start, c.end, c.action, c.target]), [[0, 1, 'talk', ''], [1, 2, 'point', 'rio'], [2.1, 3, 'stand', '']])
    raw.shots[0].actors[0].role = 'background'
    assert.equal(read(raw).shots[0].actors[0].role, 'lead', 'the framed subject always stays visible')
    for (const shot of raw.shots) for (const actor of shot.actors) { delete actor.actions; delete actor.role; delete actor.lookAt }
    const legacy = read(raw)
    assert.deepEqual(read(legacy), legacy)
  })
  await check('walk-stop-point actions share a continuous distance clock, exact endpoints and smooth starts', () => {
    const a = { ...plan.shots[0].actors[0], x: 0, toX: 4, z: 0, toZ: 0, moveStart: 0, moveEnd: 6,
      actions: [{ start: 0, end: 2, action: 'walk', target: '' }, { start: 2, end: 4, action: 'point', target: 'rio' }, { start: 4, end: 6, action: 'walk', target: '' }] }
    near(perf.actorMotionAt(a, -1).x, 0); near(perf.actorMotionAt(a, 7).x, 4)
    near(perf.actorMotionAt(a, 2).x, 2); near(perf.actorMotionAt(a, 3).x, 2)
    assert(perf.actorMotionAt(a, .01).speed < perf.actorMotionAt(a, 1).speed)
    near(perf.actorMotionAt(a, 1).phase, (1 / perf.CARTOON_STRIDE_METERS) % 1)
    assert.equal(perf.modeAt(a, 3), 'point'); assert.equal(perf.actorMotionAt(a, 3).moving, false)
    const frames = [.1, 1, 2, 3, 4.5, 5.9].map(t => perf.actorMotionAt(a, t))
    for (let i = frames.length - 1; i >= 0; i--) assert.deepEqual(perf.actorMotionAt(a, [.1, 1, 2, 3, 4.5, 5.9][i]), frames[i])
    const contacts = perf.actorFootsteps(a, 0, 6)
    assert(contacts.length > 2)
    for (const c of contacts) {
      assert(c.at < 2 || c.at > 4, 'no footsteps while pointing')
      const gap = Math.abs(perf.actorMotionAt(a, c.at).phase - c.foot * .5)
      assert(Math.min(gap, 1 - gap) < 1e-5)
    }
    assert.equal(perf.actorFootsteps({ ...a, role: 'background' }, 0, 6).length, 0)
  })
  await check('only a speaking beat opens a mouth, listeners look at their speaker, nods and shakes end cleanly', () => {
    const shot = plan.shots[1], speaker = shot.actors[0], listener = shot.actors[1], typist = shot.actors[2]
    const speaking = perf.performanceAt(speaker, shot, plan, 3.4)
    assert(speaking.mouthOpen > 0); assert(speaking.target)
    assert.equal(perf.performanceAt(listener, shot, plan, 3.4).mouthOpen, 0)
    assert.notEqual(perf.performanceAt(listener, shot, plan, 4.95).headBob, 0)
    assert.equal(perf.performanceAt(listener, shot, plan, 5.15).headBob, 0)
    assert(perf.performanceAt(typist, shot, plan, 4).working)
    assert.equal(perf.performanceAt(typist, shot, plan, 4).mode, 'sit')
    assert.equal(perf.performanceAt(speaker, shot, plan, 3.05).mouthOpen, 0)
    assert.equal(perf.performanceAt(speaker, shot, plan, 5.5).mouthOpen, 0)
  })
  await check('measured words snap close reaction/action times; missing timing remains explicitly unsnapped', () => {
    const raw = fixture(); raw.shots[0].actors[0].faces = [{ at: 1.78, expr: 'oh' }]
    const p = read(raw), a = p.shots[0].actors[0]
    const snapped = perf.alignPerformanceWords(p, [{ text: 'laporan', start: 1.85, end: 2.55 }]).shots[0].actors[0]
    near(snapped.faces[0].at, 1.85); near(snapped.actions[1].start, 1.85); near(snapped.actions[1].end, 2.55)
    assert.equal(perf.alignPerformanceWords(p), p)
    assert.equal(a.faces[0].at, 1.78)
  })
  await check('retiming narration preserves all participants, targets and action boundaries', () => {
    const timed = core.retimeCartoonPlan(plan, 18)
    for (let i = 0; i < plan.shots.length; i++) for (let j = 0; j < plan.shots[i].actors.length; j++) {
      const before = plan.shots[i].actors[j], after = timed.shots[i].actors[j]
      assert.equal(after.id, before.id)
      for (let k = 0; k < before.actions.length; k++) {
        near(after.actions[k].start, before.actions[k].start * 2)
        near(after.actions[k].end, before.actions[k].end * 2)
        assert.equal(after.actions[k].target, before.actions[k].target)
      }
    }
  })
  await check('full shots center both participants so the conversation partner is visible in portrait', async () => {
    const cameraCore = await bundle('src/renderer/src/cartoon/camera.ts'), THREE = await import('three')
    for (const t of [.1, .5, 1, 1.6, 2.4]) {
      const pose = cameraCore.cameraAt(plan, 0, t, 9 / 16, false)
      const camera = new THREE.PerspectiveCamera(pose.fov, 9 / 16, .2, 100)
      camera.position.fromArray(pose.pos); camera.lookAt(...pose.look); camera.updateMatrixWorld()
      for (const a of plan.shots[0].actors) {
        const at = perf.actorMotionAt(a, t), screen = new THREE.Vector3(at.x, 1.6, at.z).project(camera)
        assert(Math.abs(screen.x) < 1, `${a.id} outside portrait conversation at ${t}: ${screen.x}`)
      }
    }
  })
  await check('busy offices, quiet meetings, private rooms and empty scenes keep distinct background policies', () => {
    const directed = core.everydayDirection(plan)
    assert(directed.shots[0].crowds.some(c => c.mode === 'walk'))
    assert(directed.shots[1].crowds.every(c => c.mode === 'sit'))
    assert.deepEqual(core.everydayDirection(directed), directed)
    const p = read(fixture()); p.shots[0].activity = 'empty'; p.shots[0].crowds = [{ count: 9, x: 0, z: 0, radius: 2, mode: 'walk', expr: 'shock' }]
    assert.equal(core.everydayDirection(p).shots[0].crowds.length, 0)
    p.shots[0].activity = 'quiet'
    assert(core.everydayDirection(p).shots[0].crowds.every(c => c.mode !== 'walk'))
    p.sets[0].setting = 'bossroom'; p.shots[0].crowds = []; p.shots[0].activity = 'auto'
    assert.equal(core.everydayDirection(p).shots[0].crowds.length, 0)
  })
  await check('office extras stay in the room, avoid furniture, turn without teleporting and seek deterministically', () => {
    const p = core.everydayDirection(plan), shot = p.shots[2], crowd = shot.crowds.find(c => c.mode === 'walk')
    let visible = 0
    for (let seed = 40; seed < 46; seed++) {
      let last
      for (let t = 0; t < 12; t += 1 / 30) {
        const at = bg.backgroundWalkAt(crowd, seed, t, shot, p)
        assert.deepEqual(bg.backgroundWalkAt(crowd, seed, t, shot, p), at)
        if (!at.visible) continue
        visible++
        const [x0, x1, z0, z1] = bg.OFFICE_ROOMS.office
        assert(at.x >= x0 && at.x <= x1 && at.z >= z0 && at.z <= z1)
        for (const [x, z, yaw] of bg.OFFICE_CUBICLES) {
          const r = yaw * Math.PI / 180, dx = at.x - x, dz = at.z - z
          assert(Math.abs(Math.cos(r) * dx - Math.sin(r) * dz) >= 1.4 - 1e-6 || Math.abs(Math.sin(r) * dx + Math.cos(r) * dz) >= 1.15 - 1e-6)
        }
        if (last) assert(Math.hypot(at.x - last.x, at.z - last.z) < .05, 'no loop teleport')
        last = at
      }
    }
    assert(visible > 30)
  })
  await check('audio contacts use the drawn gait; tool actions and silent background extras respect their beats', () => {
    const p = core.everydayDirection(plan), cues = sound.cartoonSoundCues(p)
    const expected = perf.actorFootsteps(p.shots[0].actors[0], 0, 3)
    for (const c of expected) assert(cues.some(e => e.kind === (c.foot ? 'step2' : 'step1') && Math.abs(e.atMs / 1000 - c.at) < .002))
    assert(!cues.some(c => c.kind.startsWith('step') && c.atMs >= 3000))
    const raw = fixture(); raw.shots[0].actors[0].actions = [{ start: 1, end: 2, action: 'hammer', target: '' }]
    const tools = sound.cartoonSoundCues(read(raw)).filter(c => c.kind === 'knock')
    assert(tools.length > 0 && tools.every(c => c.atMs >= 1000 && c.atMs < 2000))
  })
  await check('the real planner sends action, attention, background and measured word contracts to the selected model', async () => {
    const project = { id: 'project', synopsis: 'Nara datang ke rapat kantor.', language: 'id', aspectRatio: '9:16', editor: { cartoon: { look: 'daily', roster: { places: ['lobby', 'meeting', 'office'], cast: [] } } } }
    const clip = { id: 'clip', projectId: 'project', narration: 'Nara berjalan. Maya menjelaskan laporan.', title: 'Rapat kantor', story: 'Tiga rekan punya tugas berbeda.', durationMs: 9000, shots: [] }
    global.__officePlanner = { project, clip, context: { durationMs: 9000, narration: clip.narration,
      cues: { timing: 'caption-words', cues: [{ start: 0, end: 3, text: 'Nara berjalan.' }, { start: 3, end: 6, text: 'Maya menjelaskan laporan.' }] },
      performanceWords: [{ text: 'berjalan', start: .12, end: 1.7 }] } }
    const imageFile = path.join(work, 'project/references/cartoon/ship.jpg')
    fs.mkdirSync(path.dirname(imageFile), { recursive: true })
    require('node:child_process').execFileSync(require('ffmpeg-static'), ['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','color=c=lightblue:s=320x180','-frames:v','1',imageFile])
    project.editor.cartoon.references = [{ assetId: 'ship', clipId: 'clip', shotId: null, note: 'Ikuti siluet kapal, abaikan teks.' }]
    global.__officePlanner.asset = { id: 'ship', projectId: 'project', kind: 'image', localPath: 'references/cartoon/ship.jpg', prompt: 'kapal.jpg', meta: { cartoonReference: true } }
    global.__officePlannerCall = async options => {
      assert.equal(options.name, 'cartoon_scene')
      const input = JSON.parse(options.prompt)
      assert.equal(input.narration, clip.narration)
      assert.equal(input.performanceWords[0].start, .12)
      assert.equal(options.images.length, 1)
      assert.equal(options.images[0].data, fs.readFileSync(imageFile).toString('base64'))
      assert.equal(input.sceneReferenceNotes[0].note, 'Ikuti siluet kapal, abaikan teks.')
      assert.match(options.system, /A photo is not an imported 3D mesh/)
      assert.match(options.system, /Separate spoken narration from on-screen message text/)
      assert.equal(options.schema.properties.shots.items.properties.chat.anyOf[0].type, 'null')
      assert.match(options.system, /walk, stop, listen, then point in the SAME shot/)
      assert.match(options.system, /narration describing their thoughts or walking does not make every mouth move/)
      assert.match(options.system, /empty for a deserted office/)
      assert.match(options.system, /phoneme lip sync/)
      assert.equal(options.schema.properties.shots.items.properties.actors.items.properties.actions.type, 'array')
      return fixture()
    }
    const out = path.join(work, 'planner.cjs')
    await esbuild.build({ entryPoints: [path.join(repo, 'src/main/cartoon.ts')], outfile: out, bundle: true, platform: 'node', format: 'cjs', external: ['electron'], tsconfig: path.join(repo, 'tsconfig.node.json'),
      plugins: [{ name: 'offline-planner', setup(build) {
        const stub = (file, contents) => build.onLoad({ filter: new RegExp('src[\\\\/]main[\\\\/]' + file.replaceAll('/', '[\\\\/]') + '\\.ts$') }, () => ({ contents, loader: 'js' }))
        stub('repo', 'export const getClip=()=>globalThis.__officePlanner.clip; export const getProject=()=>globalThis.__officePlanner.project; export const clipsOf=()=>[globalThis.__officePlanner.clip]; export const getAsset=()=>globalThis.__officePlanner.asset??null; export const getJob=()=>null; export const activeJobFor=()=>null; export const insertAsset=()=>{}; export const insertJob=()=>{}; export const touchProject=()=>{}')
        stub('paths', `export const assetAbsPath=(id,rel)=>${JSON.stringify(work)}+'/'+id+'/'+rel`)
        stub('events', 'export const emit={job(){},progress(){}}')
        stub('animation', 'export const animationContext=()=>globalThis.__officePlanner.context')
        stub('generation', 'export const attachToClip=()=>{};export const attachToShot=()=>{}')
        stub('jobs', 'export const runJob=()=>{}')
        stub('motionSounds', 'export const ensureMotionSoundBank=async()=>{}')
        stub('critic', 'export const critiqueVideo=async()=>{}')
        stub('services/audio', 'export const probeDurationMs=async()=>9000;export const probeSize=async()=>({width:1080,height:1920})')
        stub('services/cartoonRender', 'export const renderCartoon=async()=>{}')
        stub('services/llm', 'export const generateJson=o=>globalThis.__officePlannerCall(o);export const activeLlm=()=>({provider:"anthropic",model:"fixture"})')
      } }] })
    const actual = require(out), draft = await actual.planCartoon('clip', 'Kantor ramai; penyaji bicara dan rekan mendengarkan.')
    assert.equal(draft.plan.cast.length, 3)
    assert(draft.plan.shots[1].actors.some(a => a.actions.some(c => c.action === 'type')))
    assert.equal(draft.plan.shots[1].activity, 'quiet')
    assert.deepEqual(actual.getCartoonDraft('clip').plan, draft.plan)
    assert.equal(actual.getCartoonDraft('clip').stale, false)
    project.editor.cartoon.references[0].note = 'Referensi berubah'
    assert.equal(actual.getCartoonDraft('clip').stale, true)
    global.__officePlanner.asset.projectId = 'another-project'
    await assert.rejects(actual.planCartoon('clip', ''), /referensi adegan tidak tersedia/)
    global.__officePlanner.asset.projectId = 'project'
    global.__officePlanner.asset.localPath = '../outside.jpg'
    await assert.rejects(actual.planCartoon('clip', ''), /referensi adegan tidak tersedia/)
    project.editor.cartoon.references = []
    project.editor.cartoon.roster.places = ['ocean']
    global.__officePlanner.context.durationMs = 12000
    global.__officePlanner.context.performanceWords = []
    const firstShips = require('./fixtures/cartoon-towing.cjs')()
    global.__officePlannerCall = async options => {
      assert.equal(JSON.parse(options.prompt).existingVessels.length, 0)
      assert.match(options.system, /Use kind tugboat for a harbour tug/)
      assert(options.schema.properties.sets.items.properties.props.items.properties.kind.enum.includes('tugboat'))
      assert.equal(options.schema.properties.shots.items.properties.tows.type, 'array')
      return firstShips
    }
    const first = await actual.planCartoon('clip', 'Kapal tunda menarik kapal kontainer.')
    clip.id = 'clip-two'
    global.__officePlannerCall = async options => {
      assert.equal(JSON.parse(options.prompt).existingVessels.length, 2)
      const drift = require('./fixtures/cartoon-towing.cjs')()
      drift.sets[0].props.forEach(p => { p.color = '#ff00ff'; p.scale = 3 })
      return drift
    }
    const second = await actual.planCartoon('clip-two', 'Kapal yang sama dari kamera lain.')
    for (let i = 0; i < first.plan.sets[0].props.length; i++) {
      const a = first.plan.sets[0].props[i], b = second.plan.sets[0].props[i]
      assert.equal(a.vesselId, b.vesselId); assert.equal(a.vesselSeed, b.vesselSeed)
      assert.equal(a.color, b.color); assert.equal(a.scale, b.scale)
    }
    console.log('PASS real planner persists vessel designs and prevents colour/scale drift across clips')
  })
  fs.writeFileSync(path.join(work, 'plan.json'), JSON.stringify(core.everydayDirection(plan), null, 2))
  console.log(`${checks} performance checks passed; ${work}`)
}
main().catch(e => { console.error(e); process.exitCode = 1 })
