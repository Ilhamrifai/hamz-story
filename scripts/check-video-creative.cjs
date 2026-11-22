/* Offline contract checks: no live AI, real project database or video generation. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const repo = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(repo, 'tmp', 'video-creative-check-'))
let checks = 0
async function check(name, run) { await run(); checks++; console.log('PASS ' + name) }
async function bundle(entry, name, mocks = {}) {
  const outfile = path.join(work, name + '.cjs')
  await esbuild.build({
    entryPoints: [path.join(repo, entry)], outfile, bundle: true, platform: 'node', format: 'cjs',
    tsconfig: path.join(repo, entry.includes('/renderer/') ? 'tsconfig.web.json' : 'tsconfig.node.json'),
    packages: 'external',
    plugins: [{ name: 'offline', setup(build) {
      for (const [suffix, contents] of Object.entries(mocks)) {
        const filter = new RegExp(suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('/', '[\\\\/]') + '$')
        build.onLoad({ filter }, () => ({ contents, loader: 'js' }))
      }
    } }]
  })
  return require(outfile)
}
const fixture = () => ({
  id: 'clip-1', projectId: 'project-1', title: 'Source story', story: 'A presenter explains the region.', narration: 'The route reaches the coast.', durationMs: 9000, audioAssetId: null,
  visualPrompt: 'Layout: map\nSubject: map of Java\nText: "Java"; "Coast"', videoPrompt: 'Old motion one', imageAssetId: 'image-1', motionType: 'video',
  shots: [
    { id: 'shot-2', prompt: 'Layout: diagram\nSubject: two stages\nText: "Start"; "Finish"', videoPrompt: 'Old motion two', imageAssetId: 'image-2', motionType: 'video' },
    { id: 'shot-3', prompt: 'Subject: ocean', videoPrompt: 'Old motion three', imageAssetId: 'image-3', motionType: 'video' }
  ]
})
async function main() {
  const shared = await bundle('src/shared/videoCreative.ts', 'shared')
  await check('OpenMotion uses its own composer while existing animation families keep their routes', () => {
    assert.equal(shared.allowsCodeAnimation({ openMotion: {} }), false)
    assert.equal(shared.allowsCartoon({ explainer: { style: 'cutout' } }), false)
    assert.equal(shared.allowsCodeAnimation({ cartoon: {} }), false)
    assert.equal(shared.allowsCodeAnimation({}), true)
  })
  global.__videoClip = fixture()
  global.__videoProject = { id: 'project-1', styleId: 'comic', aspectRatio: '16:9' }
  global.__videoResponse = { videoPrompt: '  A gentle push in. Keep the map labels readable.  ' }
  global.__videoCalls = []
  const service = await bundle('src/main/videoCreative.ts', 'planner', {
    'src/main/repo.ts': 'export const getClip = () => globalThis.__videoClip; export const getProject = () => globalThis.__videoProject; export const getAsset = () => null;',
    'src/main/services/llm.ts': 'export const generateJson = async req => { globalThis.__videoCalls.push(req); if(globalThis.__videoResponse instanceof Error) throw globalThis.__videoResponse; return globalThis.__videoResponse; };'
  })
  await check('all eight modes preserve source facts and use the selected picture duration', async () => {
    assert.equal(shared.VIDEO_CREATIVE_MODES.length, 8)
    for (const mode of shared.VIDEO_CREATIVE_MODES) {
      assert.match(await service.writeCreativeVideo('clip-1', mode.id), /^A gentle/)
      const req = global.__videoCalls.at(-1)
      const context = JSON.parse(req.prompt)
      assert.equal(context.sourcePicture, global.__videoClip.visualPrompt)
      assert.deepEqual(context.exactLabels, ['Java', 'Coast'])
      assert.equal(context.durationSeconds, 3)
      assert.ok(req.system.includes(mode.direction))
      assert.match(req.system, /No speech/)
      assert.match(req.system, /do not redesign/)
      assert.match(req.system, /Preserve every existing label exactly/)
    }
  })
  await check('secondary picture context never falls back to picture 1', async () => {
    const before = JSON.stringify(global.__videoClip)
    await service.writeCreativeVideo('clip-1', 'diagram', 'shot-2')
    const data = JSON.parse(global.__videoCalls.at(-1).prompt)
    assert.equal(data.sourcePicture, global.__videoClip.shots[0].prompt)
    assert.equal(data.existingMotion, 'Old motion two')
    assert.deepEqual(data.exactLabels, ['Start', 'Finish'])
    assert.equal(JSON.stringify(global.__videoClip), before, 'planner must not mutate project or shots')
  })
  await check('invalid mode/target and missing descriptions reject before AI call', async () => {
    const count = global.__videoCalls.length
    await assert.rejects(service.writeCreativeVideo('clip-1', 'bogus'), /tidak valid/)
    await assert.rejects(service.writeCreativeVideo('clip-1', 'map', 123), /tidak valid/)
    await assert.rejects(service.writeCreativeVideo('clip-1', 'map', 'deleted'), /sudah tidak ada/)
    global.__videoClip.shots[0].prompt = ''
    await assert.rejects(service.writeCreativeVideo('clip-1', 'map', 'shot-2'), /deskripsi/)
    assert.equal(global.__videoCalls.length, count)
    global.__videoClip = fixture()
  })
  await check('malformed or empty AI output rejects; model errors propagate', async () => {
    for (const value of [null, {}, { videoPrompt: '' }, { videoPrompt: '   ' }, { videoPrompt: 42 }]) {
      global.__videoResponse = value
      await assert.rejects(service.writeCreativeVideo('clip-1', 'auto'), /belum memberikan/)
    }
    global.__videoResponse = new Error('offline model error')
    await assert.rejects(service.writeCreativeVideo('clip-1', 'auto'), /offline model error/)
  })

  const ui = await bundle('src/renderer/src/pages/project/CreativeVideoMenu.tsx', 'menu', {
    'src/renderer/src/pages/project/AnimationMaker.tsx': 'export const AnimationMaker = () => null;',
    'src/renderer/src/pages/project/CartoonMaker.tsx': 'export const CartoonMaker = () => null;',
    'src/renderer/src/store/project.ts': 'export const useProject = Object.assign(select => select(globalThis.__videoState), {getState: () => globalThis.__videoState});',
    'src/renderer/src/store/app.ts': 'export const useApp = select => select({toast: (...args) => globalThis.__videoToasts.push(args)});',
    'src/renderer/src/pages/project/ClipShots.tsx': 'export const flushShots = async () => {globalThis.__videoEvents.push("flushShots");return globalThis.__videoShotFlush}; export const saveShots = async (id, shots) => {globalThis.__videoEvents.push("saveShots");globalThis.__videoState.clips[0].shots = shots;return globalThis.__videoShotSave};',
    'src/renderer/src/lib/progress.ts': 'export const useElapsed = () => null;',
    'src/renderer/src/components/ui.tsx': 'export const Button = () => null; export const Menu = () => null;'
  })
  // Call only this component with a tiny hook shim; React elements remain real for inspecting its menu.
  const React = require('react')
  const internals = React.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE
  const oldDispatcher = internals.H
  const reset = () => {
    global.__videoToasts = []
    global.__videoEvents = []
    global.__videoShotFlush = true
    global.__videoShotSave = true
    global.__videoBusy = false
    global.__videoAnimationOpen = false
    global.__videoState = {
      project: { ...global.__videoProject }, clips: [fixture()], saveState: 'saved', saveError: null,
      flush: async () => global.__videoEvents.push('flush'),
      updateClip: (id, patch) => { assert.equal(id, 'clip-1');Object.assign(global.__videoState.clips[0], patch);global.__videoEvents.push('updateClip') }
    }
  }
  let resolveRequest, rejectRequest
  const start = async (shotId = null, mode = 'auto') => {
    global.window = { api: { story: { creativeVideo: (...args) => {
      global.__videoEvents.push(['request', ...args]);
      return new Promise((resolve, reject) => { resolveRequest = resolve;rejectRequest = reject })
    } } } }
    let hook = 0
    internals.H = { useState: () => { const index = hook++; return [false, value => {if(index===0)global.__videoBusy=value;else if(index===1)global.__videoAnimationOpen=value}] } }
    let tree
    try { tree = ui.CreativeVideoMenu({ clipId: 'clip-1', shotId }) } finally { internals.H = oldDispatcher }
    const menu = tree.props.children[0]
    assert.deepEqual(menu.props.items.map(i => i.label), shared.VIDEO_CREATIVE_MODES.flatMap(m => m.id==='footage' ? [m.label,'Animasi kode','Motion graphic editorial','Motion kartun 3D'] : [m.label]))
    const maker = tree.props.children[2]
    assert.equal(maker.props.shotId, shotId)
    assert.equal(maker.props.hideTrigger, true)
    menu.props.items.find(i => i.label === (mode === 'animation' ? 'Animasi kode' : shared.VIDEO_CREATIVE_MODES.find(m => m.id === mode).label)).run()
    await new Promise(resolve => setImmediate(resolve))
    return menu
  }
  const finish = async () => { await new Promise(resolve => setImmediate(resolve));assert.equal(global.__videoBusy, false) }
  await check('animation menu opens the composer for the selected picture without AI or video requests', async () => {
    for(const shot of [null, 'shot-2']) {
      reset(); await start(shot, 'animation')
      assert.equal(global.__videoAnimationOpen, true)
      assert.deepEqual(global.__videoEvents, [])
      assert.equal(global.__videoState.clips[0].videoPrompt, 'Old motion one')
    }
  })
  await check('main picture receives editable prompt after saves and never starts generation', async () => {
    reset();await start();resolveRequest('New camera direction');await finish()
    assert.equal(global.__videoState.clips[0].videoPrompt, 'New camera direction')
    assert.equal(global.__videoState.clips[0].shots[0].videoPrompt, 'Old motion two')
    assert.deepEqual(global.__videoEvents, ['flush','flushShots',['request','clip-1','auto',null],'updateClip','flush'])
    assert.equal(global.__videoToasts.at(-1)[0], 'success')
  })
  await check('selected secondary picture changes alone and preserves concurrent unrelated edits', async () => {
    reset();await start('shot-2','diagram')
    global.__videoState.clips[0].shots[1].videoPrompt = 'New manual edit on picture 3'
    resolveRequest('New diagram direction');await finish()
    const clip = global.__videoState.clips[0]
    assert.equal(clip.videoPrompt, 'Old motion one')
    assert.equal(clip.shots[0].videoPrompt, 'New diagram direction')
    assert.equal(clip.shots[1].videoPrompt, 'New manual edit on picture 3')
    assert.equal(global.__videoToasts.at(-1)[0], 'success')
  })
  await check('newer edits to target prompt, image, description, motion, story or format survive', async () => {
    for (const change of [
      s => { s.clips[0].shots[0].videoPrompt = 'New manual motion' },
      s => { s.clips[0].shots[0].imageAssetId = 'new-image' },
      s => { s.clips[0].shots[0].prompt = 'new description' },
      s => { s.clips[0].shots[0].motionType = 'camera' },
      s => { s.clips[0].narration = 'New narration' },
      s => { s.clips[0].durationMs = 12000 },
      s => { s.project.aspectRatio = '9:16' }
    ]) {
      reset();await start('shot-2');change(global.__videoState)
      resolveRequest('Do not overwrite');await finish()
      assert.ok(!global.__videoEvents.includes('saveShots'))
      assert.equal(global.__videoToasts.at(-1)[0], 'info')
    }
  })
  await check('deleted target and project navigation do not receive stale results', async () => {
    reset();await start('shot-2');global.__videoState.clips[0].shots.shift()
    resolveRequest('Deleted target');await finish();assert.ok(!global.__videoEvents.includes('saveShots'))
    reset();await start();global.__videoState.project = null
    resolveRequest('Other project');await finish();assert.ok(!global.__videoEvents.includes('updateClip'))
  })
  await check('duplicate clicks share one request and errors restore availability', async () => {
    reset();const menu = await start();menu.props.items[0].run()
    assert.equal(global.__videoEvents.filter(e => Array.isArray(e)).length, 1)
    rejectRequest(new Error('Model unavailable'));await finish()
    assert.equal(global.__videoToasts.at(-1)[0], 'error')
    await start();resolveRequest('Retry works');await finish()
    assert.equal(global.__videoState.clips[0].videoPrompt, 'Retry works')
  })
  await check('failed pre-save stops request; failed prompt save cannot report success', async () => {
    reset();global.__videoState.saveState = 'error';global.__videoState.saveError = 'Disk unavailable';await start();await finish()
    assert.equal(global.__videoEvents.filter(e => Array.isArray(e)).length, 0)
    assert.deepEqual(global.__videoToasts.at(-1), ['error','Disk unavailable'])
    reset();global.__videoShotFlush = false;await start('shot-2');await finish()
    assert.equal(global.__videoEvents.filter(e => Array.isArray(e)).length, 0)
    reset();await start('shot-2');global.__videoShotSave = false;resolveRequest('Save fails');await finish()
    assert.ok(!global.__videoToasts.some(t => t[0] === 'success'))
    reset();await start();global.__videoState.flush = async () => {global.__videoState.saveState='error';global.__videoState.saveError='Disk full'}
    resolveRequest('Save fails');await finish()
    assert.deepEqual(global.__videoToasts.at(-1), ['error','Disk full'])
  })
  const saves = await bundle('src/renderer/src/pages/project/ClipShots.tsx', 'shot-saves', {
    'src/renderer/src/store/project.ts': 'export const useProject = {getState: () => ({applyClip: (id, patch) => {globalThis.__videoSavedLocal=patch;}})}; export const isRunning = () => false; export const jobFor = () => null;',
    'src/renderer/src/store/app.ts': 'export const useApp = {getState: () => ({toast: (...args) => globalThis.__videoToasts.push(args)})};'
  })
  await check('real shot save helper reports failures, flushes edits and excludes asset ownership', async () => {
    reset()
    let fail = false, sent
    global.window = {api:{clips:{setShots:async (id,shots)=>{sent={id,shots};if(fail)throw new Error('Actual save failed');return shots}}}}
    const shots = fixture().shots
    assert.equal(await saves.saveShots('clip-1',shots),true)
    assert.equal(sent.id,'clip-1')
    assert.equal(sent.shots[0].imageAssetId,undefined)
    assert.equal(global.__videoSavedLocal.shots[0].imageAssetId,'image-2')
    fail=true
    assert.equal(await saves.saveShots('clip-1',shots),false)
    assert.equal(await saves.saveShots('clip-1',shots,10000),true)
    assert.equal(await saves.flushShots('clip-1'),false)
    assert.equal(await saves.flushShots('clip-1'),true)
    assert.equal(global.__videoToasts.at(-1)[0],'error')
  })
  console.log(`${checks} video creative checks passed. No live AI or video calls.`)
}
main().catch(error => { console.error(error);process.exitCode = 1 })
