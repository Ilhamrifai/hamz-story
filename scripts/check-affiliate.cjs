/* Offline product advice and Flow routing checks; no account, browser or paid generation. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const root = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(root, 'tmp', 'affiliate-check-'))
let checks = 0
async function check(name, run) { await run(); checks++; console.log('PASS ' + name) }
async function bundle(entry, name, mocks = {}) {
  const outfile = path.join(work, name + '.cjs')
  await esbuild.build({ entryPoints: [path.join(root, entry)], outfile, bundle: true, platform: 'node', format: 'cjs', packages: 'external',
    tsconfig: path.join(root, 'tsconfig.node.json'), plugins: [{ name: 'fixture', setup(build) {
      if (mocks.electron) {
        build.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'fixture' }))
        build.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: mocks.electron, loader: 'js' }))
      }
      for (const [file, contents] of Object.entries(mocks)) {
        if (file === 'electron') continue
        build.onLoad({ filter: new RegExp(file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('/', '[\\\\/]') + '$') }, () => ({ contents, loader: 'ts' }))
      }
    } }] })
  return require(outfile)
}
const fixture = () => ({ id: 'clip', projectId: 'project', title: 'Tumbler', story: 'Tumbler di meja', narration: 'Botol mudah dibawa.',
  durationMs: 9000, visualPrompt: 'Original product packaging', videoPrompt: 'Old primary', imageAssetId: 'image-1', audioAssetId: null,
  motionType: 'camera', cameraPreset: 'zoomin', motionStrength: 'halus', voiceInMs: 0, voiceOutMs: null, voiceStartMs: 0,
  shots: [{ id: 'shot-2', prompt: 'A presenter holds the bottle', videoPrompt: 'Lift the bottle slowly', imageAssetId: 'image-2', motionType: 'camera' }] })
const advice = () => ({ recommended: 'local', local: { reason: 'Menjaga tulisan kemasan.', cameraPreset: 'zoomin', motionStrength: 'halus' },
  gflow: { reason: 'Talent dapat bergerak sederhana.', prompt: 'Slow push-in. Preserve the bottle shape and colors.' } })
async function main() {
  const shared = await bundle('src/shared/affiliate.ts', 'brief')
  const revision = await bundle('src/shared/motionAdvice.ts', 'revision')
  await check('brief validates required product data and bounds untrusted values', () => {
    assert.equal(shared.normalizeAffiliateBrief(null), undefined)
    assert.match(shared.affiliateBriefError(shared.emptyAffiliateBrief()), /nama produk/)
    const b = shared.normalizeAffiliateBrief({ productName: '  Tumbler  ', benefits: 'A'.repeat(2000), presentation: 'bad', cta: 9 })
    assert.equal(b.productName, 'Tumbler'); assert.equal(b.benefits.length, 1500); assert.equal(b.presentation, 'both'); assert.equal(b.cta, '')
    assert.equal(shared.affiliateBriefError(b), null)
    assert.match(shared.AFFILIATE_SCRIPT_RULES, /Never invent prices/)
    assert.match(shared.AFFILIATE_SCRIPT_RULES, /instead of asking for subscriptions/)
  })
  await check('legacy briefs gain a recommended style; custom directions and reference order survive normalization', () => {
    const old = shared.normalizeAffiliateBrief({ productName: 'Bottle' })
    assert.equal(old.salesStyle, 'problem-demo'); assert.match(old.salesPrompt, /3 detik/)
    const custom = shared.normalizeAffiliateBrief({ salesStyle: 'demo', salesPrompt: '  Edited direction  ', productAssetIds: ['b', 'b', 'a', 5, 'c', 'd'] })
    assert.equal(custom.salesPrompt, 'Edited direction'); assert.deepEqual(custom.productAssetIds, ['b', 'a', 'c'])
    assert.equal(shared.normalizeAffiliateBrief({ salesPrompt: 'x'.repeat(3000) }).salesPrompt.length, 2000)
    assert.doesNotMatch(shared.affiliateContext(custom), /productAssetIds/)
    assert.match(shared.affiliateContext(custom), /"productPhotoCount":3/)
  })
  global.__affiliateClip = fixture()
  global.__affiliateProject = { id: 'project', styleId: 'cinematic', aspectRatio: '9:16', durationSec: 30, language: 'id', synopsis: '', editor: { affiliate: { ...shared.emptyAffiliateBrief(), productName: 'Tumbler', benefits: '600 ml' } } }
  global.__affiliateCalls = []
  global.__affiliateResponse = advice()
  const repo = `export const referenceFrameOf=()=>globalThis.__affiliateOpening??null;export const getClip=()=>globalThis.__affiliateClip;export const getProject=()=>globalThis.__affiliateProject;export const getAsset=id=>globalThis.__affiliatePhotoMap?.[id]??(id?{id,projectId:'project',kind:'image',localPath:id+'.png',meta:{}}:null);`
  const llm = `export const generateJson=async req=>{globalThis.__affiliateCalls.push(req);if(globalThis.__affiliateResponse instanceof Error)throw globalThis.__affiliateResponse;return globalThis.__affiliateResponse;};`
  const planner = await bundle('src/main/motionAdvice.ts', 'planner', { 'src/main/repo.ts': repo, 'src/main/services/llm.ts': llm })
  await check('recommendation is read-only and targets the requested secondary picture', async () => {
    const before = JSON.stringify(global.__affiliateClip)
    const value = await planner.recommendMotion('clip', 'shot-2')
    assert.equal(value.recommended, 'local')
    assert.equal(JSON.stringify(global.__affiliateClip), before)
    const req = global.__affiliateCalls.at(-1), context = JSON.parse(req.prompt)
    assert.equal(context.sourcePicture, 'A presenter holds the bottle')
    assert.equal(context.durationSeconds, 4.5)
    assert.match(context.brief, /600 ml/)
    assert.match(req.system, /not the actual pixels/)
    assert.match(req.system, /Never guarantee/)
  })
  await check('bad targets, missing images, malformed advice and AI errors never apply defaults silently', async () => {
    let count = global.__affiliateCalls.length
    await assert.rejects(planner.recommendMotion('clip', 'deleted'), /sudah tidak ada/)
    await assert.rejects(planner.recommendMotion('clip', 7), /tidak valid/)
    global.__affiliateClip.imageAssetId = null
    await assert.rejects(planner.recommendMotion('clip'), /impor gambar/)
    assert.equal(global.__affiliateCalls.length, count)
    global.__affiliateClip = fixture()
    for (const value of [null, {}, { ...advice(), recommended: 'other' }, { ...advice(), local: { ...advice().local, cameraPreset: 'invented' } }, { ...advice(), gflow: { reason: 'reason', prompt: '' } }]) {
      global.__affiliateResponse = value
      await assert.rejects(planner.recommendMotion('clip'), /dua pilihan/)
    }
    global.__affiliateResponse = new Error('model offline')
    await assert.rejects(planner.recommendMotion('clip'), /model offline/)
  })
  await check('source protection includes brief, camera and target image changes', () => {
    const p = global.__affiliateProject, c = fixture(), initial = revision.motionAdviceRevision(p, c, 'shot-2')
    c.shots[0].cameraPreset = 'panright'
    assert.notEqual(initial, revision.motionAdviceRevision(p, c, 'shot-2'))
    const baseline = revision.motionAdviceRevision(p, c, 'shot-2')
    p.editor.affiliate.benefits = '750 ml'
    assert.notEqual(baseline, revision.motionAdviceRevision(p, c, 'shot-2'))
    c.shots[0].imageAssetId = 'changed'
    assert.notEqual(baseline, revision.motionAdviceRevision(p, c, 'shot-2'))
  })
  global.__affiliateResponse = { title: 'Video Tumbler', scenes: [{ title: 'Pembuka', story: 'Tumbler di meja', narration: 'Cari botol yang mudah dibawa?' }] }
  const story = await bundle('src/main/story.ts', 'story', {
    'src/main/repo.ts': repo + `export const clipsOf=()=>[globalThis.__affiliateClip];export const getBundle=()=>({project:globalThis.__affiliateProject});export const replaceScript=(...args)=>globalThis.__affiliateScript=args;export const charactersOf=()=>[];export const applyVisuals=(...args)=>globalThis.__affiliateVisuals=args;export const patchEditor=()=>{};export const setShots=()=>{};export const patchClip=()=>{};export const patchClipText=()=>{};`,
    'src/main/services/llm.ts': llm, 'src/main/events.ts': 'export const emit={progress:()=>{}};',
    'src/main/cooking.ts': "export const generateCookingPlan=async()=>{throw new Error('Only cooking projects may reach the cooking planner')};",
    'src/main/geo.ts': "export const generateGeoPlan=async()=>{throw new Error('Only geo projects may reach the geo planner')};"
  })
  await check('affiliate script uses product brief even without synopsis; ordinary stories keep their prompt', async () => {
    global.__affiliateProject.editor.affiliate.salesPrompt = 'Show one close-up before the CTA'
    await story.generateScript('project')
    let req = global.__affiliateCalls.at(-1)
    assert.match(req.system, /affiliate product videos/)
    assert.match(req.system, /Never invent prices/)
    assert.match(req.prompt, /750 ml/)
    assert.match(req.prompt, /Show one close-up before the CTA/)
    assert.ok(global.__affiliateScript)
    const brief = global.__affiliateProject.editor.affiliate
    delete global.__affiliateProject.editor.affiliate
    global.__affiliateProject.synopsis = 'A story'
    await story.generateScript('project')
    req = global.__affiliateCalls.at(-1)
    assert.match(req.system, /faceless YouTube storytelling/)
    assert.doesNotMatch(req.system, /Never invent prices/)
    global.__affiliateProject.editor.affiliate = brief
  })
  await check('affiliate visuals retain presentation and feasible product demonstrations', async () => {
    global.__affiliateResponse = { characters: [], scenes: [{ scene: 1, setting: 'A desk', action: 'Bottle stands still', camera: 'zoomin', strength: 'halus', transition: 'cut', motion: 'Subtle push-in' }] }
    await story.generateVisuals('project', 'all')
    const req = global.__affiliateCalls.at(-1)
    assert.match(req.system, /product-only shots without people or hands/)
    assert.match(req.system, /original product photo/)
    assert.match(req.prompt, /"presentation":"both"/)
  })

  global.__affiliateQueue = []; global.__affiliateAssets = []; global.__affiliateAttachments = []; global.__affiliateFlow = []
  global.__affiliateExisting = null
  const generation = await bundle('src/main/generation.ts', 'generation', {
    'src/main/generation.ts': fs.readFileSync(path.join(root, 'src/main/generation.ts'), 'utf8') + '\nexport { pictureRefs as fixtureRefs, clipPrompt as fixturePrompt };',
    'src/main/repo.ts': repo + `export const activeJobFor=target=>{globalThis.__affiliateLookup=target;return globalThis.__affiliateExisting};export const insertJob=value=>({...value,id:'job'});export const insertAsset=value=>{const a={...value,meta:value.meta??{},id:'result'};globalThis.__affiliateAssets.push(a);return a};export const patchClip=(id,patch)=>{globalThis.__affiliateAttachments.push([id,patch]);Object.assign(globalThis.__affiliateClip,patch)};export const touchProject=()=>{};export const clipsOf=()=>[];export const updateJob=()=>{};export const unfinishedJobs=()=>[];export const getJob=()=>{};export const updateAssetMeta=()=>{};export const charactersOf=()=>[];export const getCharacter=()=>({id:'presenter',name:'Presenter',sheetAssetId:'sheet'});export const setCharacterSheet=()=>{};`,
    'src/main/jobs.ts': 'export const runJob=(job,queue,task)=>{globalThis.__affiliateQueue.push({job,queue,task});return job};',
    'src/main/paths.ts': `export const assetAbsPath=(id,file)=>${JSON.stringify(work)}+'/'+file;`,
    'src/main/events.ts': 'export const emit={job:()=>{},asset:()=>{},clip:()=>{}};',
    'src/main/videoSounds.ts': 'export const queueVideoSounds=()=>{};',
    'src/main/settings.ts': "export const getSettings=()=>({videoProvider:globalThis.__affiliateVideoProvider??'higgsfield',gflowModel:'veo-fast'});export const dropCache=()=>{};export const readCache=()=>null;export const writeCache=()=>{};",
    'src/main/services/gflow.ts': 'export const imageToVideo=async opts=>{globalThis.__affiliateFlow.push(opts);globalThis.__affiliateDuringFlow?.()};',
    'src/main/services/audio.ts': 'export const probeSize=async()=>({width:720,height:1280});export const probeDurationMs=async()=>8000;',
    'src/main/services/higgsfield.ts': `export const uploadFile=async file=>{globalThis.__affiliateDuringUpload?.();return 'https://fixture/'+file.split('/').at(-1)};export const waitForResult=async()=>{globalThis.__affiliateDuringHf?.();return {video:{url:'https://fixture/result.mp4'}}};export const submit=async(endpoint,body)=>{globalThis.__affiliateHf.push({endpoint,body});return 'remote'};export const estimate=()=>{};`,
    'src/main/services/gemini.ts': 'export const speak=()=>{};', 'src/main/services/elevenlabs.ts': 'export const speak=()=>{};',
    'src/main/services/openaiImage.ts': 'export const generate=()=>{};export const referenceLimit=()=>{};',
    'src/main/services/flowSkill.ts': 'export const skillGenerateImage=()=>{};', 'src/main/services/http.ts': "export const downloadTo=async()=>({bytes:Buffer.from('fixture'),contentType:'video/mp4'});export const sleep=()=>{};",
    'src/main/styleRefs.ts': 'export const styleRefDataUrl=()=>{};export const styleRefPaths=()=>globalThis.__affiliateStyles??[];export const styleRefPublicUrl=()=>{};',
    'src/main/story.ts': 'export const writeShotPrompts=()=>{};', 'src/main/db/index.ts': 'export const getDb=()=>({prepare:()=>({run:()=>{}})});'
  })
  const run = () => global.__affiliateQueue.at(-1).task({ signal: new AbortController().signal, progress: () => {}, setRemote:()=>{} })
  await check('explicit Flow ignores global provider, deduplicates by picture, and refuses missing targets', async () => {
    global.__affiliateClip = fixture()
    const j = generation.generateFlowVideo('clip', 'shot-2')
    assert.equal(j.provider, 'gflow'); assert.equal(j.shotId, 'shot-2')
    assert.equal(global.__affiliateQueue.at(-1).queue, 'gflow')
    assert.deepEqual(global.__affiliateLookup, {clipId:'clip',shotId:'shot-2'})
    global.__affiliateExisting = j
    assert.equal(generation.generateFlowVideo('clip', 'shot-2'), j)
    assert.equal(global.__affiliateQueue.length, 1)
    global.__affiliateExisting = null
    assert.throws(() => generation.generateFlowVideo('clip', 'deleted'), /sudah tidak ada/)
    assert.throws(() => generation.generateFlowVideo('clip', 3), /tidak valid/)
  })
  await check('secondary Flow uses its image, prompt and duration, and attaches only to that picture', async () => {
    await run()
    const opts = global.__affiliateFlow.at(-1)
    assert.match(opts.image, /image-2.png$/)
    assert.match(opts.prompt, /Lift the bottle slowly/)
    assert.equal(opts.seconds, 4.5)
    const asset = global.__affiliateAssets.at(-1)
    assert.equal(asset.meta.shot, true)
    const patch = global.__affiliateAttachments.at(-1)[1]
    assert.equal(patch.videoAssetId, undefined)
    assert.equal(patch.shots[0].videoAssetId, 'result')
  })
  await check('edits before queued work prevent spending; edits during Flow preserve new source', async () => {
    global.__affiliateClip = fixture()
    generation.generateFlowVideo('clip', 'shot-2')
    global.__affiliateClip.shots[0].videoPrompt = 'New edit'
    const count = global.__affiliateFlow.length
    await assert.rejects(run(), /menunggu antrean/)
    assert.equal(global.__affiliateFlow.length, count)
    global.__affiliateClip = fixture()
    generation.generateFlowVideo('clip')
    global.__affiliateDuringFlow = () => { global.__affiliateClip.imageAssetId = 'new-image' }
    const attached = global.__affiliateAttachments.length
    await run()
    assert.equal(global.__affiliateAttachments.length, attached)
    assert.equal(global.__affiliateAssets.at(-1).provider, 'gflow')
    global.__affiliateClip = fixture()
    generation.generateFlowVideo('clip')
    global.__affiliateDuringFlow = () => { global.__affiliateClip.videoAssetId = 'new-video' }
    await run()
    assert.equal(global.__affiliateAttachments.length, attached)
    global.__affiliateDuringFlow = null
  })
  await check('empty picture slots do not shorten the actual preview/export span', async () => {
    global.__affiliateClip = fixture()
    global.__affiliateClip.shots.push({ id:'empty', prompt:'Empty slot', imageAssetId:null, videoAssetId:null, motionType:'camera' })
    generation.generateFlowVideo('clip', 'shot-2')
    await run()
    assert.equal(global.__affiliateFlow.at(-1).seconds, 4.5)
    global.__affiliateResponse = advice()
    await planner.recommendMotion('clip', 'shot-2')
    assert.equal(JSON.parse(global.__affiliateCalls.at(-1).prompt).durationSeconds, 4.5)
  })
  await check('selected-provider video routes secondary and third pictures to Flow without changing picture 1', async () => {
    global.__affiliateVideoProvider = 'gflow'
    global.__affiliateClip = fixture()
    global.__affiliateClip.videoAssetId = 'primary-video'
    generation.generateClipVideo('clip', 'shot-2')
    assert.equal(global.__affiliateQueue.at(-1).job.shotId, 'shot-2')
    assert.equal(global.__affiliateQueue.at(-1).queue, 'gflow')
    await run()
    assert.match(global.__affiliateFlow.at(-1).image, /image-2.png$/)
    assert.equal(global.__affiliateClip.videoAssetId, 'primary-video')
    global.__affiliateClip.shots.push({...global.__affiliateClip.shots[0],id:'shot-3',imageAssetId:'image-3',videoAssetId:null,videoPrompt:'Third motion'})
    generation.generateClipVideo('clip', 'shot-3')
    await run()
    assert.match(global.__affiliateFlow.at(-1).image, /image-3.png$/)
    assert.match(global.__affiliateFlow.at(-1).prompt, /Third motion/)
    assert.equal(global.__affiliateClip.shots[0].videoAssetId, 'result')
    assert.equal(global.__affiliateClip.shots[1].videoAssetId, 'result')
    assert.throws(()=>generation.generateClipVideo('clip','deleted'), /sudah tidak ada/)
    assert.throws(()=>generation.generateClipVideo('clip',3), /tidak valid/)
    global.__affiliateClip.shots[0].imageAssetId = null
    assert.throws(()=>generation.generateClipVideo('clip','shot-2'), /impor gambar/)
    global.__affiliateVideoProvider = 'higgsfield'
  })
  await check('Higgsfield uses secondary image, prompt and span; deduplication is scoped to that picture', async () => {
    global.__affiliateHf = []
    global.__affiliateClip = fixture()
    global.__affiliateClip.videoAssetId = 'primary-video'
    const job = generation.generateClipVideo('clip', 'shot-2')
    assert.equal(job.shotId, 'shot-2'); assert.equal(job.provider, 'higgsfield')
    assert.deepEqual(global.__affiliateLookup, {clipId:'clip',shotId:'shot-2'})
    const count = global.__affiliateQueue.length
    global.__affiliateExisting = job
    assert.equal(generation.generateClipVideo('clip', 'shot-2'), job)
    assert.equal(global.__affiliateQueue.length, count)
    global.__affiliateExisting = null
    await run()
    const req = global.__affiliateHf.at(-1).body
    assert.match(JSON.stringify(req), /image-2.png/)
    assert.match(req.prompt, /Lift the bottle slowly/)
    assert.doesNotMatch(req.prompt, /Old primary/)
    assert.equal(req.duration, 5)
    assert.equal(global.__affiliateClip.videoAssetId, 'primary-video')
    assert.equal(global.__affiliateClip.shots[0].videoAssetId, 'result')
    assert.equal(global.__affiliateAssets.at(-1).meta.shot, true)
    generation.generateClipVideo('clip')
    await run()
    assert.match(JSON.stringify(global.__affiliateHf.at(-1).body), /image-1.png/)
    assert.equal(global.__affiliateClip.videoAssetId, 'result')
  })
  await check('Higgsfield refuses queued or uploading source edits and preserves edits made during generation', async () => {
    const count = global.__affiliateHf.length
    global.__affiliateClip = fixture()
    generation.generateClipVideo('clip', 'shot-2')
    global.__affiliateClip.shots[0].videoPrompt = 'New prompt'
    await assert.rejects(run(), /menunggu antrean/)
    global.__affiliateClip = fixture()
    generation.generateClipVideo('clip', 'shot-2')
    global.__affiliateDuringUpload = ()=>{global.__affiliateClip.shots[0].imageAssetId='new-image'}
    await assert.rejects(run(), /menyiapkan video/)
    global.__affiliateDuringUpload = null
    assert.equal(global.__affiliateHf.length, count)
    global.__affiliateClip = fixture()
    generation.generateClipVideo('clip', 'shot-2')
    const attached = global.__affiliateAttachments.length
    global.__affiliateDuringHf = ()=>{global.__affiliateClip.shots=[]}
    await run()
    assert.equal(global.__affiliateAttachments.length, attached)
    assert.equal(global.__affiliateAssets.at(-1).provider, 'higgsfield')
    global.__affiliateDuringHf = null
  })
  await check('product references obey provider limits, preserve a presenter, and remain out of unrelated images', async () => {
    global.__affiliateProject.editor.affiliate.productAssetIds = ['product-1', 'product-2', 'product-3']
    const signal = new AbortController().signal, p = global.__affiliateProject
    const chars = [{ id:'presenter', name:'Presenter' }]
    const first = { projectId:'project',localPath:'scene.png' }
    global.__affiliateStyles = ['style.webp']
    let refs = await generation.fixtureRefs(3, p, chars, signal, 'local', first, true)
    assert.deepEqual(refs.urls.map(x=>path.basename(x)), ['scene.png','product-1.png','sheet.png'])
    assert.equal(refs.productCount, 1); assert.deepEqual(refs.names, ['Presenter'])
    global.__affiliateStyles = []
    refs = await generation.fixtureRefs(1, p, [], signal, 'local', null, true)
    assert.deepEqual(refs.urls.map(x=>path.basename(x)), ['product-1.png'])
    refs = await generation.fixtureRefs(0, p, [], signal, 'local', null, true)
    assert.deepEqual(refs.urls, [])
    refs = await generation.fixtureRefs(3, p, [], signal, 'local')
    assert.deepEqual(refs.urls, []); assert.equal(refs.productCount, 0)
    const prompt = generation.fixturePrompt(p, fixture(), chars, ['Presenter'], 4000, '9:16', true, 0, 1)
    assert.match(prompt, /Reference images 2 to 2 are PHOTOS OF THE ACTUAL PRODUCT/)
    assert.match(prompt, /after the product photos/); assert.match(prompt, /not prove performance/)
    const referencePrompt = generation.fixturePrompt(p, fixture(), [], [], 4000, '9:16', true, 0, 1, true)
    assert.match(referencePrompt, /opening frame of a reference video/)
    assert.match(referencePrompt, /Replace its product and any source brand/)
    assert.match(referencePrompt, /Reference images 2 to 2 are PHOTOS OF THE ACTUAL PRODUCT/)
  })
  await check('using an original photo changes only the selected picture and never queues generation', () => {
    const beforeJobs = global.__affiliateQueue.length
    global.__affiliateClip = fixture()
    const photo = generation.useAffiliateProductPhoto('clip', 'product-1', 'shot-2')
    assert.equal(photo.localPath, 'product-1.png'); assert.equal(photo.meta.productOriginal, true)
    assert.equal(global.__affiliateClip.imageAssetId, 'image-1')
    assert.equal(global.__affiliateClip.shots[0].imageAssetId, 'result')
    assert.equal(global.__affiliateClip.shots[0].motionType, 'camera')
    assert.equal(global.__affiliateQueue.length, beforeJobs)
    assert.throws(()=>generation.useAffiliateProductPhoto('clip','unselected'), /tidak ada di proyek/)
    assert.throws(()=>generation.useAffiliateProductPhoto('clip','product-1','deleted'), /sudah tidak ada/)
    global.__affiliateExisting = { id:'busy' }
    assert.throws(()=>generation.useAffiliateProductPhoto('clip','product-1'), /Tunggu/)
    global.__affiliateExisting = null
  })
  const photos = await bundle('src/main/affiliatePhotos.ts', 'photos', {
    electron: `const img={isEmpty:()=>false,resize:()=>img,toDataURL:()=> 'data:image/png;base64,fixture'};export const nativeImage={createFromPath:()=>img};`,
    'src/main/repo.ts': repo + `export const insertAsset=value=>({...value,id:'imported'});`,
    'src/main/events.ts': 'export const emit={asset:()=>{}};',
    'src/main/paths.ts': `export const assetAbsPath=(id,file)=>${JSON.stringify(work)}+'/'+id+'/'+file;`,
    'src/main/services/audio.ts': 'export const probeSize=async()=>globalThis.__affiliatePhotoSize??({width:600,height:900});'
  })
  const source = path.join(work, 'original.png')
  fs.writeFileSync(source, Buffer.from([137,80,78,71,13,10,26,10,1,2,3]))
  await check('native picker tokens reject forged, repeated and expired selections before importing', async () => {
    const picked = await photos.rememberProductPhotos([source, source])
    assert.equal(picked.length, 1); assert.notEqual(picked[0].id, source)
    assert.throws(()=>photos.validateProductPhotoIds([source]), /kedaluwarsa/)
    assert.throws(()=>photos.validateProductPhotoIds([picked[0].id,picked[0].id]), /maksimal/)
    assert.throws(()=>photos.validateProductPhotoIds(['a','b','c','d']), /maksimal/)
    const now = Date.now
    try { Date.now=()=>now()+3*60*60*1000; assert.throws(()=>photos.validateProductPhotoIds([picked[0].id]), /kedaluwarsa/) }
    finally { Date.now=now }
    const assets = await photos.importProductPhotos('project', [picked[0].id])
    assert.deepEqual(fs.readFileSync(path.join(work,'project',assets[0].localPath)), fs.readFileSync(source))
    assert.equal(assets[0].provider, 'local'); assert.equal(assets[0].clipId, undefined)
  })
  await check('product imports reject oversized images and ignore foreign or non-image reference assets', async () => {
    const bad = path.join(work,'not-an-image.txt');fs.writeFileSync(bad,'fixture')
    await assert.rejects(photos.rememberProductPhotos([bad]), /PNG/)
    global.__affiliatePhotoSize = {width:12001,height:900}
    await assert.rejects(photos.rememberProductPhotos([source]), /12.000/)
    global.__affiliatePhotoSize = null
    global.__affiliatePhotoMap = { a:{id:'a',projectId:'other',kind:'image'}, b:{id:'b',projectId:'project',kind:'audio'}, c:{id:'c',projectId:'project',kind:'image'} }
    const p={id:'project',editor:{affiliate:{productAssetIds:['a','b','c']}}}
    assert.deepEqual(photos.productPhotosOf(p).map(a=>a.id), ['c'])
  })
  console.log(`${checks} affiliate checks passed. No live AI or Flow generation.`)
}
main().catch(e => { console.error(e); process.exitCode = 1 })
