/* Offline orchestration checks; --render also exercises the real sandbox, FFmpeg and decoded frames. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync, spawn, spawnSync } = require('node:child_process')
const esbuild = require('esbuild')
const repo = path.resolve(__dirname, '..')
fs.mkdirSync(path.join(repo, 'tmp'), { recursive: true })
const work = fs.mkdtempSync(path.join(repo, 'tmp/animation-check-'))
let checks = 0
async function check(name, run) { await run(); checks++; console.log('PASS ' + name) }
const clip = { id: 'clip', projectId: 'project', title: 'Garam laut', story: 'Air dan garam', narration: 'Garam larut dalam air.', durationMs: 4000, shots: [], imageAssetId: null, videoAssetId: null, audioAssetId: null, motionType: 'camera' }
const project = { id: 'project', aspectRatio: '16:9', language: 'id', styleId: 'stickman' }
let currentClip, currentProject, currentJob, currentAudio, currentReference, task, renders, attachments, assets
let progress = []
global.__animationModel = { provider: 'anthropic', model: 'claude-fixture' }
global.__animationProgress = value => progress.push(value)
global.__animationOutputLimit = class OutputLimitError extends Error { code = 'LLM_OUTPUT_LIMIT' }
const motionPlan = require('./fixtures/motion-plan.cjs')
function reset() { currentClip = structuredClone(clip); currentProject = structuredClone(project); currentJob = null; currentAudio = null; currentReference = null; task = null; renders = 0; attachments = []; assets = []; progress = [] }
reset()
global.__animationRepo = {
  getClip: () => currentClip, getProject: () => currentProject, getAsset: id => currentReference?.id === id ? currentReference : currentAudio,
  activeJobFor: () => currentJob,
  insertJob: value => currentJob = { id: 'job', ...value, status: 'queued' },
  insertAsset: value => { const asset = { id: 'asset', ...value }; assets.push(asset); return asset },
  touchProject: () => {},
  getBundle: () => ({ assets }), updateAssetMeta: () => {}
}
global.__animationJobs = { runJob: (job, queue, action) => { assert.equal(queue, 'animation'); task = action; return job } }
global.__animationAttach = { attachToClip: (...args) => attachments.push(args), attachToShot: (...args) => attachments.push(args) }
global.__animationGenerate = async () => ({ title: 'Garam', code: "ctx.fillStyle='#58bde8';ctx.fillRect(0,0,w,h);" })
global.__animationRender = async options => { renders++; fs.writeFileSync(options.output, 'mock'); return { durationMs: Math.ceil(options.durationMs / 1000 * 30) / 30 * 1000, encoder: 'fixture' } }
global.__animationPath = (projectId, rel) => path.join(work, projectId, rel)
// The sound library lives under the data folder, so point it here and keep the user's real one out of the checks.
global.__animationDataDir = path.join(work, 'data')
global.__animationProbeSize = async () => currentProject.aspectRatio === '16:9' ? { width: 1920, height: 1080 } : { width: 1080, height: 1920 }
global.__animationProbeDuration = async () => currentClip.shots.length ? 2000 : 4000
const ctx = () => ({ signal: new AbortController().signal, progress: () => {} })
async function main() {
  const outfile = path.join(work, 'animation.cjs')
  await esbuild.build({ entryPoints: [path.join(repo, 'src/main/animation.ts')], outfile, bundle: true, platform: 'node', format: 'cjs', packages: 'external', tsconfig: path.join(repo, 'tsconfig.node.json'), plugins: [{ name: 'fixtures', setup(b) {
    const stub = (filter, contents) => b.onLoad({ filter }, () => ({ contents, loader: 'js' }))
    stub(/src[\\/]main[\\/]repo\.ts$/, 'export const {activeJobFor,getAsset,getBundle,getClip,getProject,insertAsset,insertJob,touchProject,updateAssetMeta}=globalThis.__animationRepo')
    stub(/src[\\/]main[\\/]jobs\.ts$/, 'export const {runJob}=globalThis.__animationJobs')
    stub(/src[\\/]main[\\/]generation\.ts$/, 'export const {attachToClip,attachToShot}=globalThis.__animationAttach')
    stub(/src[\\/]main[\\/]events\.ts$/, 'export const emit={job:()=>{},asset:()=>{},progress:v=>globalThis.__animationProgress(v)}')
    stub(/src[\\/]main[\\/]paths\.ts$/, "export const assetAbsPath=(...args)=>globalThis.__animationPath(...args);export const binPath=()=>'';export const fontsDir=()=>'';export const dataDir=()=>globalThis.__animationDataDir")
    stub(/src[\\/]main[\\/]services[\\/]llm\.ts$/, "export const activeLlm=()=>({...globalThis.__animationModel});export const generateJson=(o)=>globalThis.__animationGenerate(o)")
    stub(/src[\\/]main[\\/]services[\\/]json\.ts$/, 'export const OutputLimitError=globalThis.__animationOutputLimit')
    stub(/src[\\/]main[\\/]services[\\/]animationRender\.ts$/, 'export const renderAnimation=o=>globalThis.__animationRender(o)')
    stub(/src[\\/]main[\\/]services[\\/]audio\.ts$/, 'export const probeSize=(...args)=>globalThis.__animationProbeSize(...args);export const probeDurationMs=(...args)=>globalThis.__animationProbeDuration(...args)')
  } }] })
  const core = require(outfile)
  const sharedFile = path.join(work, 'shared-animation.cjs')
  await esbuild.build({ entryPoints: [path.join(repo, 'src/shared/animation.ts')], outfile: sharedFile, bundle: true, platform: 'node', format: 'cjs' })
  const { hasAnimationVisual, animationPoster } = require(sharedFile)
  const idea = { title: 'Partikel garam', reason: 'Gerakan partikel memperjelas penjelasan.', direction: 'Perlihatkan partikel menyebar di dalam air, lalu tahan hasilnya.' }
  await check('animation ideas use the selected picture duration without jobs, rendering or writes', async () => {
    const originalGenerate = global.__animationGenerate
    currentClip.visualPrompt = 'Primary picture'
    currentClip.shots = [{ id: 'shot2', prompt: 'A glass of water', imageAssetId: null, videoAssetId: null, motionType: 'camera' }]
    const before = JSON.stringify(currentClip)
    global.__animationGenerate = async options => {
      const context = JSON.parse(options.prompt)
      assert.equal(options.name, 'animation_ideas')
      assert.equal(context.visualDescription, 'A glass of water')
      assert.equal(context.durationSeconds, 2)
      assert.match(options.system, /Indonesian/)
      assert.match(options.system, /Never invent measurements/)
      return { ideas: [idea] }
    }
    assert.deepEqual(await core.recommendAnimationIdeas('clip', 'shot2'), [idea])
    assert.equal(JSON.stringify(currentClip), before)
    assert.equal(currentJob, null); assert.equal(renders, 0); assert.equal(assets.length, 0); assert.equal(attachments.length, 0)
    global.__animationGenerate = originalGenerate; reset()
  })
  await check('animation ideas reject invalid targets and ignore empty, duplicate and oversized ideas', async () => {
    const originalGenerate = global.__animationGenerate
    let calls = 0
    global.__animationGenerate = async () => { calls++; return { ideas: [null, {}, { ...idea, direction: ' ' }, { ...idea, direction: 'x'.repeat(2001) }, idea, idea] } }
    await assert.rejects(core.recommendAnimationIdeas('', null))
    await assert.rejects(core.recommendAnimationIdeas('clip', 'missing'))
    currentClip.durationMs = 61000
    await assert.rejects(core.recommendAnimationIdeas('clip'))
    assert.equal(calls, 0); reset()
    assert.deepEqual(await core.recommendAnimationIdeas('clip'), [idea])
    global.__animationGenerate = async () => ({ ideas: [] })
    await assert.rejects(core.recommendAnimationIdeas('clip'), /belum memberikan ide/)
    global.__animationGenerate = originalGenerate; reset()
  })
  await check('failed or stale animation recommendations never replace media', async () => {
    const originalGenerate = global.__animationGenerate
    global.__animationGenerate = async () => { currentClip.narration += ' Updated'; return { ideas: [idea] } }
    await assert.rejects(core.recommendAnimationIdeas('clip'), /berubah/)
    assert.equal(currentJob, null); assert.equal(renders, 0); assert.equal(attachments.length, 0); reset()
    global.__animationGenerate = async () => { throw Error('AI unavailable') }
    await assert.rejects(core.recommendAnimationIdeas('clip'), /AI unavailable/)
    assert.equal(attachments.length, 0)
    global.__animationGenerate = originalGenerate; reset()
  })
  await check('bad code, invalid targets and unsupported durations fail before rendering', async () => {
    for (const code of [null, {}, { code: '' }, { code: 'x'.repeat(40001) }]) assert.throws(() => core.animationCode(code))
    assert.equal(core.animationCode({ title: 'Test', code: '```js\nctx.fillRect(0,0,w,h);\n```' }).code, 'ctx.fillRect(0,0,w,h);')
    assert.throws(() => core.generateAnimation('clip', '', 'missing'))
    currentClip.durationMs = 61000; assert.throws(() => core.generateAnimation('clip', '')); reset()
  })
  await check('duplicate clicks share one job and conflicting video generation cannot be replaced', async () => {
    const job = core.generateAnimation('clip', 'diagram')
    assert.equal(core.generateAnimation('clip', 'diagram'), job)
    currentJob.provider = 'gflow'; assert.throws(() => core.generateAnimation('clip', 'diagram')); reset()
  })
  await check('rendered MP4 and code are saved and attached, including a picture that has no source image', async () => {
    const originalGenerate = global.__animationGenerate
    global.__animationGenerate = async options => {
      assert.equal(options.maxOutputTokens, 16384)
      assert.ok(options.system.includes('under 18000 characters'))
      return originalGenerate(options)
    }
    core.generateAnimation('clip', 'Show particles')
    assert.equal(await task(ctx()), 'asset')
    assert.equal(renders, 1); assert.equal(attachments.length, 1); assert.equal(assets[0].provider, 'animation')
    const ready = { ...currentClip, videoAssetId: assets[0].id, motionType: 'video' }, byId = { [assets[0].id]: assets[0] }
    assert.equal(hasAnimationVisual(ready, byId), true)
    assert.equal(hasAnimationVisual({ ...ready, narration: 'Changed narration' }, byId), false)
    assert.equal(hasAnimationVisual({ ...ready, story: 'Changed story' }, byId), false)
    assert.equal(hasAnimationVisual({ ...ready, motionType: 'camera' }, byId), false)
    assert.equal(animationPoster({ provider: 'animation', meta: { animationPoster: 'https://example.com/image.png' } }), undefined)
    const spec = JSON.parse(fs.readFileSync(global.__animationPath('project', assets[0].meta.animation.codePath), 'utf8'))
    assert.equal(spec.provider, 'anthropic'); assert.equal(spec.fps, 30); assert.equal(spec.width, 1920)
    assert.ok(fs.existsSync(global.__animationPath('project', assets[0].localPath)))
    global.__animationGenerate = originalGenerate; reset()
  })
  await check('further pictures render only their own span and attach to the selected shot', async () => {
    currentClip.shots = [{ id: 'shot2', prompt: 'Air', imageAssetId: null, videoAssetId: null, motionType: 'camera' }]
    const original = global.__animationRender
    global.__animationRender = async o => { assert.equal(o.durationMs, 2000); return original(o) }
    core.generateAnimation('clip', '', 'shot2'); await task(ctx())
    assert.equal(attachments[0][1], 'shot2'); assert.equal(assets[0].meta.shot, true)
    global.__animationRender = original; reset()
  })
  await check('edits during AI generation or rendering never overwrite newer work', async () => {
    const originalGenerate = global.__animationGenerate, originalRender = global.__animationRender
    global.__animationGenerate = async () => { currentClip.narration += ' Changed'; return originalGenerate() }
    core.generateAnimation('clip', ''); await assert.rejects(task(ctx()), /berubah/)
    assert.equal(renders, 0); assert.equal(attachments.length, 0); reset()
    global.__animationGenerate = originalGenerate
    global.__animationRender = async o => { const result = await originalRender(o); currentClip.videoAssetId = 'new-import'; return result }
    core.generateAnimation('clip', ''); await assert.rejects(task(ctx()), /berubah/)
    assert.equal(attachments.length, 0); assert.equal(assets.length, 0)
    assert.equal(fs.readdirSync(path.join(work, 'project/videos')).some(p => p.startsWith('.animation-')), false)
    global.__animationRender = originalRender; reset()
  })
  await check('caption words from old audio never replace the meaning of an edited narration', async () => {
    const originalGenerate = global.__animationGenerate
    currentClip.audioAssetId = 'old-audio'
    currentAudio = { prompt: 'Old history narration', durationMs: 4000, meta: { words: [{ text: 'History', start: 0, end: 3 }] } }
    global.__animationGenerate = async options => { assert.equal(JSON.parse(options.prompt).narration, clip.narration); return originalGenerate(options) }
    core.generateAnimation('clip', ''); await task(ctx())
    assert.equal(attachments.length, 1)
    global.__animationGenerate = originalGenerate; reset()
  })
  await check('explainer art direction and actual narration timing reach code; style edits reject stale work', async () => {
    const originalGenerate = global.__animationGenerate
    currentProject.editor = { explainer: { style: 'notebook' } }
    currentClip.audioAssetId = 'audio'
    currentAudio = { prompt: clip.narration, durationMs: 4000, meta: { words: [{ text:'Garam',start:0,end:0.5 },{ text:'larut',start:1,end:1.5 },{ text:'dalam',start:2,end:2.4 },{ text:'air.',start:3,end:3.6 }] } }
    global.__animationGenerate = async options => {
      assert.match(options.system, /Original editorial notebook/)
      assert.match(options.system, /ctx.measureText/)
      const request = JSON.parse(options.prompt)
      assert.equal(request.narrationCues.timing, 'caption-words')
      assert.equal(request.narrationCues.cues[0].end, 3.6)
      currentProject.editor.explainer.style = 'diagram'
      return originalGenerate(options)
    }
    core.generateAnimation('clip', ''); await assert.rejects(task(ctx()), /berubah/)
    assert.equal(renders, 0); assert.equal(attachments.length, 0)
    global.__animationGenerate = originalGenerate; reset()
  })
  await check('cancellation and failed media verification leave the original clip untouched', async () => {
    const context = ctx(); core.generateAnimation('clip', '');
    const controller = new AbortController(); context.signal = controller.signal; controller.abort()
    await assert.rejects(task(context)); assert.equal(attachments.length, 0); reset()
    const originalProbe = global.__animationProbeSize; global.__animationProbeSize = async () => null
    core.generateAnimation('clip', ''); await assert.rejects(task(ctx()), /tidak sesuai/)
    assert.equal(attachments.length, 0); global.__animationProbeSize = originalProbe; reset()
  })
  await check('cut-out plans persist validated layer data and render without another AI request', async () => {
    reset(); currentProject.editor={explainer:{style:'cutout',scenes:3}}
    const originalGenerate=global.__animationGenerate
    let calls=0
    global.__animationGenerate=async options=>{
      calls++;assert.match(options.name,/^motion_scene_(outline|layers)$/)
      const context=JSON.parse(options.prompt)
      assert.equal(context.duration,4);assert(context.narrationCues.cues.length)
      return motionPlan(options)
    }
    assert.throws(()=>core.generateAnimation('clip',''),/rencana layer/)
    const draft=await core.planAnimationScene('clip','Penampang')
    assert.equal(core.getAnimationDraft('clip').scene.layers.length,11)
    assert.equal(core.getAnimationDraft('clip').stale,false)
    const edited=structuredClone(draft);edited.scene.layers[0].transform.x=30
    core.saveAnimationDraft('clip',edited)
    assert.equal(core.getAnimationDraft('clip').scene.layers[0].transform.x,30)
    core.generateAnimation('clip','Penampang',null,edited);await task(ctx())
    assert.equal(calls,5);assert.equal(attachments.length,1)
    const spec=JSON.parse(fs.readFileSync(global.__animationPath('project',assets[0].meta.animation.codePath),'utf8'))
    assert.equal(spec.scene.layers[0].transform.x,30);assert(spec.code.includes('drawMotionScene'))
    global.__animationGenerate=originalGenerate;reset()
  })
  await check('cut-out plans refuse stale sources, bad hierarchy and mismatched dimensions before writes', async () => {
    currentProject.editor={explainer:{style:'cutout'}}
    const originalGenerate=global.__animationGenerate
    global.__animationGenerate=async options=>motionPlan(options)
    const draft=await core.planAnimationScene('clip','')
    const invalid=structuredClone(draft);invalid.scene.layers[0].parentId='tree'
    assert.throws(()=>core.saveAnimationDraft('clip',invalid))
    invalid.scene=structuredClone(draft.scene);invalid.scene.height=1000
    assert.throws(()=>core.saveAnimationDraft('clip',invalid),/Format atau durasi/)
    currentClip.narration+=' Edited'
    assert.equal(core.getAnimationDraft('clip').stale,true)
    assert.throws(()=>core.generateAnimation('clip','',null,draft),/berubah/)
    assert.equal(currentJob,null);assert.equal(attachments.length,0)
    global.__animationGenerate=async options=>{currentClip.narration+=' Again';return motionPlan(options)}
    await assert.rejects(core.planAnimationScene('clip',''),/berubah/)
    global.__animationGenerate=originalGenerate;reset()
  })
  await check('voice/media changes can adapt a stale draft locally, retime keys and render without another AI call', async () => {
    reset(); currentProject.editor = { explainer: { style: 'cutout' } }
    const original = global.__animationGenerate, originalProbe = global.__animationProbeDuration
    global.__animationGenerate = async request => motionPlan(request)
    const draft = await core.planAnimationScene('clip', 'Preserved design')
    currentClip.durationMs = 6000; currentClip.audioAssetId = 'new-voice'; currentClip.videoPrompt = 'Updated camera direction'
    currentAudio = { prompt: clip.narration, durationMs: 5600, meta: { words: [{ text: clip.narration, start: 0, end: 5.6 }] } }
    const stale = core.getAnimationDraft('clip')
    assert.equal(stale.stale, true); assert.equal(stale.canAdapt, true)
    assert.throws(() => core.saveAnimationDraft('clip', draft), /berubah/)
    assert.throws(() => core.generateAnimation('clip', draft.direction, null, draft), /berubah/)
    global.__animationGenerate = async () => { throw Error('Unexpected paid AI call') }
    const adapted = core.adaptAnimationDraft('clip', draft.revision, null, true)
    assert.equal(adapted.scene.duration, 6)
    assert.equal(adapted.scene.layers[0].tracks[0].keys.at(-1).time, 6)
    assert.equal(adapted.scene.layers[0].tracks[0].keys.at(-1).value, draft.scene.layers[0].tracks[0].keys.at(-1).value)
    assert.equal(core.getAnimationDraft('clip').stale, false)
    global.__animationProbeDuration = async () => 6000
    core.generateAnimation('clip', adapted.direction, null, adapted); await task(ctx())
    assert.equal(attachments.length, 1); assert.equal(renders, 1)
    global.__animationGenerate = original; global.__animationProbeDuration = originalProbe; reset()
  })
  await check('local adaptation refuses changed meaning, style, format and invalid revision without replacing the draft', async () => {
    reset(); currentProject.editor = { explainer: { style: 'cutout' } }
    const original = global.__animationGenerate
    global.__animationGenerate = async request => motionPlan(request)
    const draft = await core.planAnimationScene('clip', 'Keep semantic guards')
    const oldClip = structuredClone(currentClip), oldProject = structuredClone(currentProject)
    for (const change of [
      () => { currentClip.narration += ' New claim' }, () => { currentClip.story += ' New event' },
      () => { currentClip.visualPrompt = 'New subject' }, () => { currentClip.title = 'New title' },
      () => { currentProject.aspectRatio = '9:16' }, () => { currentProject.language = 'en' },
      () => { currentProject.editor.explainer.style = 'diagram' }
    ]) {
      currentClip = structuredClone(oldClip); currentProject = structuredClone(oldProject); change()
      assert.equal(core.getAnimationDraft('clip').canAdapt, false)
      assert.throws(() => core.adaptAnimationDraft('clip', draft.revision, null, true), /berubah/)
      assert.deepEqual(core.getAnimationDraft('clip').scene, draft.scene)
    }
    currentClip = oldClip; currentProject = oldProject
    assert.throws(() => core.adaptAnimationDraft('clip', 'other revision'), /Draft sudah berubah/)
    assert.throws(() => core.adaptAnimationDraft('clip', draft.revision, null, 'yes'), /tidak valid/)
    global.__animationGenerate = original; reset()
  })
  await check('the project picture style never invalidates motion plans, renders or drafts saved before this rule', async () => {
    reset(); currentProject.editor = { explainer: { style: 'cutout' } }
    const original = global.__animationGenerate, originalRender = global.__animationRender
    global.__animationGenerate = async request => motionPlan(request)
    const draft = await core.planAnimationScene('clip', 'Picture style is unrelated')
    global.__animationGenerate = async () => { throw Error('Unexpected paid AI call') }
    currentProject.styleId = 'different'
    assert.equal(core.getAnimationDraft('clip').stale, false)
    core.saveAnimationDraft('clip', draft)
    global.__animationRender = async options => { currentProject.styleId = 'changed-while-rendering'; return originalRender(options) }
    core.generateAnimation('clip', draft.direction, null, draft); assert.equal(await task(ctx()), 'asset')
    assert.equal(attachments.length, 1)
    global.__animationRender = originalRender; currentJob = null
    const file = fs.readdirSync(path.join(work, 'project/animations')).map(name => path.join(work, 'project/animations', name))
      .filter(name => name.endsWith('.json') && !name.endsWith('.planning.json') && JSON.parse(fs.readFileSync(name, 'utf8')).revision === draft.revision)[0]
    const legacy = JSON.parse(draft.revision); legacy[1] = 'stickman'
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), revision: JSON.stringify(legacy) }))
    const loaded = core.getAnimationDraft('clip')
    assert.equal(loaded.stale, false); assert.equal(loaded.revision, draft.revision)
    core.saveAnimationDraft('clip', loaded)
    assert.equal(core.getAnimationDraft('clip').stale, false)
    global.__animationGenerate = original; reset()
  })
  await check('selected-picture drafts adapt only to that span and keep shot prompts protected', async () => {
    reset(); currentProject.editor = { explainer: { style: 'cutout' } }
    currentClip.shots = [{ id: 'shot2', prompt: 'A glass of water', imageAssetId: null, videoAssetId: null, motionType: 'camera' }]
    const original = global.__animationGenerate
    global.__animationGenerate = async request => motionPlan(request)
    const draft = await core.planAnimationScene('clip', 'Selected picture', 'shot2')
    assert.equal(draft.scene.duration, 2)
    currentClip.durationMs = 6000
    const adapted = core.adaptAnimationDraft('clip', draft.revision, 'shot2')
    assert.equal(adapted.scene.duration, 3); assert.equal(core.getAnimationDraft('clip', 'shot2').stale, false)
    currentClip.shots[0].prompt = 'A different subject'
    assert.equal(core.getAnimationDraft('clip', 'shot2').canAdapt, false)
    assert.throws(() => core.adaptAnimationDraft('clip', adapted.revision, 'shot2'), /berubah/)
    global.__animationGenerate = original; reset()
  })
  const preparePlan = () => {
    reset(); currentProject.editor = { explainer: { style: 'cutout', scenes: 2 } }; currentClip.durationMs = 60000
    // Every case has its own checkpoint identity, while keeping failed drafts for inspection.
    currentClip.narration += ' Case ' + checks
  }
  await check('60-second planning uses bounded calls, preserves cross-batch parenting and reports target progress', async () => {
    preparePlan(); const original = global.__animationGenerate; const calls = []
    global.__animationGenerate = async request => { calls.push(request); return motionPlan(request) }
    const draft = await core.planAnimationScene('clip', 'Satu objek, proses berkesinambungan')
    assert.equal(draft.scene.duration, 60); assert.equal(draft.scene.layers.length, 11)
    assert.equal(calls.length, 5)
    for (const request of calls.slice(1)) {
      const context = JSON.parse(request.prompt)
      assert(context.requestedLayers.length <= 3); assert.equal(request.maxOutputTokens, 8192)
      assert.equal(context.duration, 60); assert.equal(context.narrationCues.cues.length > 0, true)
    }
    assert.equal(draft.scene.layers.find(l => l.id === 'leaves').parentId, 'tree')
    assert(progress.every(p => p.task === 'animationPlan' && p.projectId === 'project' && p.clipId === 'clip' && p.shotId === null))
    assert.equal(progress.at(-1).done, 11); assert.equal(progress.at(-1).total, 11)
    assert.equal(fs.readdirSync(path.join(work, 'project/animations')).some(p => p.endsWith('.planning.json')), false)
    global.__animationGenerate = original; reset()
  })
  await check('output exhaustion reduces only the failed batch; singleton exhaustion stops and preserves progress', async () => {
    preparePlan(); const original = global.__animationGenerate; const completed = []; let failedBatch = false
    global.__animationGenerate = async request => {
      const context = JSON.parse(request.prompt)
      if (request.name === 'motion_scene_layers') {
        if (context.requestedLayers.length > 1) { assert.equal(failedBatch, false); failedBatch = true; throw new global.__animationOutputLimit('terpotong') }
        completed.push(context.requestedLayers[0].id)
      }
      return motionPlan(request)
    }
    const draft = await core.planAnimationScene('clip', 'Recover truncated batch')
    assert.equal(completed.length, 11); assert.equal(new Set(completed).size, 11); assert.equal(draft.scene.layers.length, 11)
    const calls = []
    global.__animationGenerate = async request => {
      calls.push(request)
      if (request.name === 'motion_scene_layers') throw new global.__animationOutputLimit('terpotong')
      return motionPlan(request)
    }
    await assert.rejects(core.planAnimationScene('clip', 'Singleton exhaustion'), /terpotong/)
    assert.equal(calls.length, 3); assert.equal(JSON.parse(calls.at(-1).prompt).requestedLayers.length, 1)
    global.__animationGenerate = original; reset()
  })
  await check('retry resumes saved layers after failure and keeps the previous complete draft intact', async () => {
    preparePlan(); const original = global.__animationGenerate
    global.__animationGenerate = async request => motionPlan(request)
    const oldDraft = await core.planAnimationScene('clip', 'Complete original')
    let calls = 0
    global.__animationGenerate = async request => {
      calls++
      if (calls === 3) throw Error('Quota unavailable')
      return motionPlan(request)
    }
    await assert.rejects(core.planAnimationScene('clip', 'Replacement'), /Quota unavailable/)
    assert.equal(calls, 3); assert.deepEqual(core.getAnimationDraft('clip').scene, oldDraft.scene)
    assert.equal(core.getAnimationDraft('clip').direction, 'Complete original')
    const resumed = []
    global.__animationGenerate = async request => { resumed.push(request); return motionPlan(request) }
    const next = await core.planAnimationScene('clip', 'Replacement')
    assert.equal(resumed.length, 3); assert(resumed.every(r => r.name === 'motion_scene_layers'))
    assert.equal(JSON.parse(resumed[0].prompt).requestedLayers[0].id, 'stem')
    assert.equal(next.direction, 'Replacement'); assert.equal(next.scene.layers.length, 11)
    global.__animationGenerate = original; reset()
  })
  await check('direction, model and source changes invalidate checkpoints; mid-call edits stop further requests', async () => {
    preparePlan(); const original = global.__animationGenerate
    for (const change of [() => 'Changed direction', () => { global.__animationModel.model = 'claude-other'; return 'Plan' }, () => { currentClip.narration += ' Changed'; return 'Plan' }]) {
      let calls = 0
      global.__animationGenerate = async request => { calls++; if (calls === 3) throw Error('Stopped'); return motionPlan(request) }
      await assert.rejects(core.planAnimationScene('clip', 'Plan'), /Stopped/)
      const direction = change(); const nextCalls = []
      global.__animationGenerate = async request => { nextCalls.push(request); return motionPlan(request) }
      await core.planAnimationScene('clip', direction)
      assert.equal(nextCalls[0].name, 'motion_scene_outline')
    }
    let calls = 0
    global.__animationGenerate = async request => {
      calls++; if (calls === 2) global.__animationModel.model = 'claude-newer'
      return motionPlan(request)
    }
    await assert.rejects(core.planAnimationScene('clip', 'Model edit'), /model berubah/)
    assert.equal(calls, 2)
    global.__animationModel.model = 'claude-fixture'; global.__animationGenerate = original; reset()
  })
  await check('invalid outline, IDs and hierarchy stop at the failing stage without paid retries', async () => {
    preparePlan(); const original = global.__animationGenerate
    for (const mode of ['cycle', 'color', 'missing', 'parent', 'duplicate']) {
      let calls = 0
      global.__animationGenerate = async request => {
        calls++; const result = motionPlan(request)
        if (request.name === 'motion_scene_outline') {
          if (mode === 'cycle') result.layers[0].parentId = 'tree'
          if (mode === 'color') result.palette[0] = '#12345'
        } else {
          if (mode === 'missing') result.layers.pop()
          if (mode === 'parent') result.layers[1].parentId = null
          if (mode === 'duplicate') result.layers[1].id = result.layers[0].id
        }
        return result
      }
      await assert.rejects(core.planAnimationScene('clip', mode))
      assert.equal(calls, mode === 'cycle' || mode === 'color' ? 1 : 2)
    }
    global.__animationGenerate = original; reset()
  })
  await check('concurrent requests for the same target share AI work and conflicting directions are rejected', async () => {
    preparePlan(); const original = global.__animationGenerate; let release; let calls = 0
    const pending = new Promise(resolve => { release = resolve })
    global.__animationGenerate = async request => { calls++; if (calls === 1) await pending; return motionPlan(request) }
    const first = core.planAnimationScene('clip', 'Shared plan'), second = core.planAnimationScene('clip', 'Shared plan')
    await assert.rejects(core.planAnimationScene('clip', 'Different plan'), /masih disusun/)
    assert.equal(calls, 1); release()
    assert.deepEqual(await first, await second); assert.equal(calls, 5)
    global.__animationGenerate = original; reset()
  })
  await check('compound illustrated parts pass staged planning, preserve a shared design and render without a second AI call',async()=>{
    reset();currentProject.editor={explainer:{style:'cutout',scenes:3}}
    const original=global.__animationGenerate,sceneFactory=require('./fixtures/illustrated-scene.cjs');let calls=0
    global.__animationGenerate=async request=>{calls++;const c=JSON.parse(request.prompt);if(request.name==='motion_scene_layers'){assert(c.outline.visualDesign);assert.match(request.system,/shape.kind='drawing'/);assert.match(request.system,/4200/)}return motionPlan(request,sceneFactory)}
    const d=await core.planAnimationScene('clip','Compound illustration test')
    assert.equal(calls,4);assert.equal(d.scene.layers.find(l=>l.id==='head').shape.elements.length,16)
    assert(JSON.stringify(d.scene.layers.find(l=>l.id==='head')).length>1050)
    assert.deepEqual(core.getAnimationDraft('clip').scene,d.scene)
    core.generateAnimation('clip',d.direction,null,d);await task(ctx());assert.equal(calls,4);assert.equal(attachments.length,1)
    global.__animationGenerate=original;reset()
  })
  const referenceSharedFile = path.join(work, 'shared-reference.cjs')
  await esbuild.build({ entryPoints: [path.join(repo, 'src/shared/videoReference.ts')], outfile: referenceSharedFile, bundle: true, platform: 'node', format: 'cjs' })
  const { referenceBriefRevision } = require(referenceSharedFile)
  const referenceFolder = global.__animationPath('project', 'references/fixture/run')
  fs.mkdirSync(referenceFolder, { recursive: true })
  const jpeg = path.join(referenceFolder, 'frame.jpg')
  execFileSync(require('ffmpeg-static'), ['-v','error','-y','-f','lavfi','-i','color=green:s=240x320','-frames:v','1',jpeg], { windowsHide: true })
  function prepareReference(style='cutout') {
    reset(); currentProject.editor={explainer:{style,scenes:3,referenceVideoAssetId:'reference'}}
    currentReference={id:'reference',projectId:'project',localPath:'references/fixture/source.mp4',meta:{referenceAnalysis:{
      id:'analysis',version:1,revision:referenceBriefRevision(currentProject),editVersion:1,selectedShotIds:['S1','S3','S5'],
      shots:Array.from({length:5},(_,i)=>({id:'S'+(i+1),title:'Guide '+i,description:'Original observation',imagePrompt:'Saved composition '+i,videoPrompt:'Saved motion '+i,narration:'',uncertainty:'',frames:[0,500,1000].map(atMs=>({atMs,path:'references/fixture/run/frame.jpg'}))}))
    }}}
  }
  const assertReference = (request, expectedCount) => {
    assert.equal(request.images.length,expectedCount);assert(request.images.every(i=>i.mimeType==='image/jpeg'&&i.data.length>0))
    const guide=JSON.parse(JSON.parse(request.prompt).referenceStyleAndMotion)
    assert.deepEqual(guide.shots.map(s=>s.id),['S1','S3','S5']);assert.equal(guide.shots[1].opening,'Saved composition 2');assert.equal(guide.shots[2].motion,'Saved motion 4')
    assert.match(request.system,/reference frames/)
  }
  await check('saved reference prompts and actual frames reach ideas, outlines and detail batches; local render needs neither AI nor frames',async()=>{
    prepareReference();const original=global.__animationGenerate;const calls=[]
    global.__animationGenerate=async request=>{calls.push(request);assertReference(request,request.name==='motion_scene_layers'?3:9);return request.name==='animation_ideas'?{ideas:[idea]}:motionPlan(request)}
    await core.recommendAnimationIdeas('clip')
    const draft=await core.planAnimationScene('clip','Reference aware')
    assert.deepEqual(calls.map(c=>c.name),['animation_ideas','motion_scene_outline',...Array(4).fill('motion_scene_layers')])
    global.__animationGenerate=async()=>{throw Error('Unexpected paid request')}
    fs.renameSync(jpeg,jpeg+'.hidden')
    try {core.generateAnimation('clip',draft.direction,null,draft);await task(ctx());assert.equal(attachments.length,1)}finally{fs.renameSync(jpeg+'.hidden',jpeg)}
    global.__animationGenerate=original;reset()
  })
  await check('free-form animation uses frame evidence too; stale analysis blocks all AI entry points before any call',async()=>{
    prepareReference('diagram');const original=global.__animationGenerate;let calls=0
    global.__animationGenerate=async request=>{calls++;assert.equal(request.name,'canvas_animation');assertReference(request,9);return original(request)}
    core.generateAnimation('clip','Reference free-form');await task(ctx());assert.equal(calls,1)
    prepareReference();delete currentReference.meta.referenceAnalysis
    await assert.rejects(core.recommendAnimationIdeas('clip'),/belum dianalisis/)
    await assert.rejects(core.planAnimationScene('clip','Invalid reference'),/belum dianalisis/)
    currentProject.editor.explainer.style='diagram'
    core.generateAnimation('clip','');await assert.rejects(task(ctx()),/belum dianalisis/)
    assert.equal(calls,1);assert.equal(renders,0)
    global.__animationGenerate=original;reset()
  })
  await check('guide edits invalidate drafts, checkpoints and requests in flight without adopting stale visuals',async()=>{
    prepareReference();const original=global.__animationGenerate
    global.__animationGenerate=async request=>motionPlan(request)
    const draft=await core.planAnimationScene('clip','Reference revision guard')
    currentReference.meta.referenceAnalysis.editVersion++
    assert.equal(core.getAnimationDraft('clip').stale,true);assert.equal(core.getAnimationDraft('clip').canAdapt,false)
    assert.throws(()=>core.generateAnimation('clip',draft.direction,null,draft),/berubah/)
    assert.throws(()=>core.adaptAnimationDraft('clip',draft.revision),/berubah/)
    global.__animationGenerate=async request=>{currentReference.meta.referenceAnalysis.editVersion++;return {ideas:[idea]}}
    await assert.rejects(core.recommendAnimationIdeas('clip'),/berubah/)
    let calls=0
    global.__animationGenerate=async request=>{calls++;if(calls===3)throw Error('Fixture stop');return motionPlan(request)}
    await assert.rejects(core.planAnimationScene('clip','Reference checkpoint'),/Fixture stop/)
    currentReference.meta.referenceAnalysis.editVersion++
    const newCalls=[];global.__animationGenerate=async request=>{newCalls.push(request);return motionPlan(request)}
    await core.planAnimationScene('clip','Reference checkpoint');assert.equal(newCalls[0].name,'motion_scene_outline');assert.equal(newCalls.length,5)
    global.__animationGenerate=async request=>{currentReference.meta.referenceAnalysis.editVersion++;return motionPlan(request)}
    await assert.rejects(core.planAnimationScene('clip','Changed during planning'),/berubah/)
    global.__animationGenerate=original;reset()
  })
  if (process.argv.includes('--render')) {
    const rendererBundle = path.join(work, 'renderer.cjs')
    await esbuild.build({ entryPoints: [path.join(repo, 'src/main/services/animationRender.ts')], outfile: rendererBundle, bundle: true, platform: 'node', format: 'cjs', packages: 'external', tsconfig: path.join(repo, 'tsconfig.node.json') })
    const profile = path.join(work, 'electron-profile'); fs.mkdirSync(profile)
    const runner = path.join(work, 'render-runner.cjs')
    fs.writeFileSync(runner, `
      const {app}=require('electron'),assert=require('node:assert/strict');app.setPath('userData',${JSON.stringify(profile)});app.on('window-all-closed',()=>{});
      app.whenReady().then(async()=>{try{
        const {renderAnimation}=require('./renderer.cjs');
        const code="if(typeof require!=='undefined'||typeof process!=='undefined'||typeof window.api!=='undefined')throw Error('Sandbox missing');if(t===0){fetch('https://example.com').catch(()=>{});window.open('https://example.com')}ctx.fillStyle='#10223b';ctx.fillRect(0,0,w,h);ctx.fillStyle='#56d4ff';ctx.beginPath();ctx.arc(w*(0.2+0.6*t/duration),h*0.45,Math.min(w,h)*0.12,0,Math.PI*2);ctx.fill();ctx.fillStyle='#ffffff';ctx.font='bold '+Math.round(Math.min(w,h)*0.07)+'px Arial';ctx.fillText('GARAM LAUT',w*0.12,h*0.2);";
        for(const [name,width,height]of [['landscape',1920,1080],['portrait',1080,1920]]){
          const result=await renderAnimation({code,width,height,durationMs:600,output:require('path').join(__dirname,name+'.mp4'),signal:new AbortController().signal,progress:()=>{}});
          assert.equal(result.durationMs,600);assert.ok(result.poster.startsWith('data:image/png;base64,'));assert.ok(result.poster.length<600000);console.log('REAL_ANIMATION '+JSON.stringify({name,width,height,durationMs:result.durationMs,encoder:result.encoder}));
        }
        await assert.rejects(renderAnimation({code:'while(true){}',width:320,height:180,durationMs:300,output:require('path').join(__dirname,'hung.mp4'),signal:new AbortController().signal,progress:()=>{}}));
        const controller=new AbortController();setTimeout(()=>controller.abort(),200);
        await assert.rejects(renderAnimation({code,width:320,height:180,durationMs:10000,output:require('path').join(__dirname,'canceled.mp4'),signal:controller.signal,progress:()=>{}}));
        console.log('REAL_ANIMATION_GUARDS passed');app.exit(0);
      }catch(error){console.error(error);app.exit(1)}});
    `)
    await check('real sandbox renders landscape/portrait MP4 and stops hanging or canceled code', async () => {
      const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE
      await new Promise((resolve, reject) => {
        const child = spawn(require('electron'), [runner], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
        let tail = ''; child.stdout.on('data', b => process.stdout.write(b)); child.stderr.on('data', b => { tail = (tail + b.toString()).slice(-3000) })
        child.on('error', reject); child.on('close', code => code === 0 ? resolve() : reject(new Error(tail)))
      })
      const ffmpeg = require('ffmpeg-static')
      for (const [name, width, height] of [['landscape',1920,1080],['portrait',1080,1920]]) {
        const file = path.join(work, name + '.mp4')
        const probe = spawnSync(ffmpeg, ['-hide_banner','-i',file,'-f','null','-'], { windowsHide:true, encoding:'utf8' })
        assert.equal(probe.status, 0); assert.match(probe.stderr, /Video: h264/); assert.ok(probe.stderr.includes(width+'x'+height)); assert.match(probe.stderr, /Duration: 00:00:00.60/); assert.ok(!probe.stderr.includes('Audio:'))
        const first = execFileSync(ffmpeg, ['-v','error','-i',file,'-frames:v','1','-vf','scale=160:90','-f','rawvideo','-pix_fmt','rgb24','pipe:1'], { windowsHide: true })
        const last = execFileSync(ffmpeg, ['-v','error','-ss','0.5','-i',file,'-frames:v','1','-vf','scale=160:90','-f','rawvideo','-pix_fmt','rgb24','pipe:1'], { windowsHide: true })
        assert.equal(first.length, 160*90*3); assert.equal(last.length, first.length); assert.notDeepEqual(first, last)
      }
      assert.equal(fs.existsSync(path.join(work, 'hung.mp4')), false); assert.equal(fs.existsSync(path.join(work, 'canceled.mp4')), false)
    })
  }
  console.log(`${checks} animation checks passed. Artifacts: ${work}`)
}
main().catch(error => { console.error(error); process.exitCode = 1 })
