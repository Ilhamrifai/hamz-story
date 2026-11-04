/* Offline reference-analysis checks. Real FFmpeg, isolated files, mocked AI and repository. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const esbuild = require('esbuild')
const root = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(root, 'tmp', 'reference-check-'))
let checks = 0
async function check(name, run) { await run(); checks++; console.log('PASS ' + name) }
async function bundle(entry, name, mocks = {}) {
  const outfile = path.join(work, name + '.cjs')
  await esbuild.build({ entryPoints: [path.join(root, entry)], outfile, bundle: true, platform: 'node', format: 'cjs', packages: 'external', tsconfig: path.join(root, 'tsconfig.node.json'),
    plugins: [{ name: 'fixture', setup(b) { for (const [file, contents] of Object.entries(mocks)) b.onLoad({ filter: new RegExp(file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('/', '[\\\\/]') + '$') }, () => ({ contents, loader: 'ts' })) } }] })
  return require(outfile)
}
async function main() {
  const shared = await bundle('src/shared/videoReference.ts', 'shared')
  await check('keeps subsecond inserts, rejects excess shots and avoids rounded empty ranges', () => {
    assert.deepEqual(shared.referenceRanges(3000, [2000, 500, 500, NaN, -1, 2999.9, 0.1]), [{ startMs:0,endMs:500 },{ startMs:500,endMs:2000 },{ startMs:2000,endMs:3000 }])
    assert.throws(()=>shared.referenceRanges(91000, []), /90/)
    assert.throws(()=>shared.referenceRanges(20000, Array.from({length:12},(_,i)=>(i+1)*1000)), /12/)
  })
  const video = path.join(work, 'input.mp4')
  const run = spawnSync(require('ffmpeg-static'), ['-y','-f','lavfi','-i','color=red:s=240x320:r=20:d=0.5','-f','lavfi','-i','color=blue:s=240x320:r=20:d=1.5','-f','lavfi','-i','color=green:s=240x320:r=20:d=1','-filter_complex','[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]','-map','[v]','-c:v','libx264','-pix_fmt','yuv420p',video],{encoding:'utf8',windowsHide:true})
  assert.equal(run.status,0,run.stderr)
  global.__ref = { project:{ id:'p',synopsis:'',language:'id',aspectRatio:'9:16',editor:{affiliate:{ productName:'Tumbler',benefits:'600 ml',productAssetIds:['photo'] }} }, assets:[], clips:[{id:'existing'}], calls:[] }
  const repo = `const s=()=>globalThis.__ref;export const getProject=()=>s().project;export const getAsset=id=>s().assets.find(a=>a.id===id);export const getBundle=()=>({project:s().project,assets:s().assets,clips:s().clips});export const insertAsset=a=>{const value={id:'asset-'+s().assets.length,...a};s().assets.push(value);return value};export const updateAssetMeta=(id,meta)=>{getAsset(id).meta=meta};export const appendReferenceScenes=(id,scenes)=>scenes.map(scene=>{const c={id:'clip-'+s().clips.length,...scene};s().clips.push(c);return c.id});`
  const service = await bundle('src/main/videoReference.ts','service', {
    'src/main/repo.ts':repo,
    'src/main/db/index.ts':'export const getDb=()=>({transaction:f=>f});',
    'src/main/paths.ts':`export const binPath=p=>p;export const assetAbsPath=(id,p)=>${JSON.stringify(work)}+'/'+p;`,
    'src/main/events.ts':'export const emit={asset:()=>{},progress:()=>{}};',
    'src/main/services/audio.ts':'export const probeDurationMs=async()=>globalThis.__ref.durationMs??3000;export const probeSize=async()=>({width:240,height:320});',
    'src/main/services/llm.ts':`export const activeLlm=()=>({provider:'fixture',model:'vision'});export const generateJson=async req=>{globalThis.__ref.calls.push(req);if(globalThis.__ref.hold)await globalThis.__ref.hold(req.signal);return {shots:JSON.parse(req.prompt).shots.map(s=>({id:s.id,title:s.id,description:'Produk di meja',imagePrompt:'Replace with actual tumbler',videoPrompt:'Slow push-in',narration:'',uncertainty:'Audio tidak dianalisis'}))}};`
  })
  await check('native import copies video locally and creates no AI request', async () => {
    await assert.rejects(service.importReferenceVideo('p', path.join(work,'input.txt')))
    const asset=await service.importReferenceVideo('p',video)
    assert(fs.existsSync(path.join(work,asset.localPath))); assert.equal(global.__ref.calls.length,0)
    global.__ref.project.editor.affiliate.referenceVideoAssetId=asset.id
  })
  let analysis
  await check('real cut detection and frame extraction preserve every shot; repeated click shares one request', async () => {
    const first=service.analyzeReferenceVideo('p'), second=service.analyzeReferenceVideo('p')
    assert.equal(first,second)
    analysis=(await first).meta.referenceAnalysis
    assert.equal(global.__ref.calls.length,1)
    assert.deepEqual(analysis.shots.map(s=>[s.startMs,s.endMs]),[[0,500],[500,2000],[2000,3000]])
    assert.equal(global.__ref.calls[0].images.length,9)
    assert(global.__ref.calls[0].images.every(i=>i.data.length>0&&i.mimeType==='image/jpeg'))
    assert.match(global.__ref.calls[0].system,/audio is NOT provided/)
  })
  await check('model cannot overwrite timing or evidence; malformed output is refused', () => {
    const shot=analysis.shots[0]
    const value=service.readReferencePlan({shots:[{...shot,startMs:99,frames:[{path:'evil'}]}]},[shot])
    assert.equal(value[0].startMs,0);assert.deepEqual(value[0].frames,shot.frames)
    assert.throws(()=>service.readReferencePlan({shots:[{...shot,id:'wrong'}]},[shot]))
    assert.throws(()=>service.readReferencePlan({shots:[{...shot,imagePrompt:''}]},[shot]))
  })
  await check('apply chronologically appends selected shots and ignores forged paths or timing', () => {
    const edits=[analysis.shots[2],analysis.shots[0]].map(s=>({...s,startMs:99,endMs:100,frames:[{path:'evil'}],title:'Edited '+s.id}))
    const result=service.applyReferenceShots('p',analysis.id,edits)
    assert.equal(result.clips[0].id,'existing');assert.deepEqual(result.clips.slice(1).map(c=>c.durationMs),[500,1000])
    assert(result.clips.slice(1).every(c=>!c.imageAssetId&&!c.videoAssetId))
    assert.deepEqual(result.assets.filter(a=>a.clipId).map(a=>a.meta.referenceShotId),['S1','S3'])
    assert.throws(()=>service.applyReferenceShots('p',analysis.id,edits),/sudah ada/)
    assert.equal(global.__ref.calls.length,1)
    global.__ref.project.synopsis='Changed direction'
    assert.throws(()=>service.applyReferenceShots('p',analysis.id,[analysis.shots[1]]),/brief berbeda/)
    global.__ref.project.synopsis=''
  })
  await check('changed brief during a request cannot publish stale analysis', async () => {
    global.__ref.hold=async()=>{global.__ref.project.synopsis='New direction'}
    await assert.rejects(service.analyzeReferenceVideo('p'),/berubah saat analisis/)
    assert.equal(global.__ref.assets[0].meta.referenceAnalysis.id,analysis.id)
    global.__ref.project.synopsis='';global.__ref.hold=null
  })
  await check('explicit cancellation aborts the provider and keeps previous review intact', async () => {
    global.__ref.hold=signal=>new Promise((resolve,reject)=>{service.cancelReferenceAnalysis('p');if(signal.aborted)reject(new Error('aborted'));else signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true})})
    await assert.rejects(service.analyzeReferenceVideo('p'),/dibatalkan/)
    assert.equal(global.__ref.assets[0].meta.referenceAnalysis.id,analysis.id)
    global.__ref.hold=null
  })
  await check('explainer references allow 110 seconds and guide style without appending reference cuts',async()=>{
    const shared=await bundle('src/shared/videoReference.ts','shared-explainer')
    delete global.__ref.project.editor.affiliate
    global.__ref.project.editor.explainer={style:'cutout',scenes:3}
    global.__ref.durationMs=110000
    const imported=await service.importReferenceVideo('p',video)
    assert.equal(imported.meta.explainerReference,true)
    assert.equal(imported.durationMs,110000)
    assert.deepEqual(shared.referenceLimits(global.__ref.project),{seconds:180,shots:24})
    assert.doesNotThrow(()=>shared.referenceRanges(110000,[],shared.referenceLimits(global.__ref.project)))
    // Restore the synthetic file's actual duration before decoding its frame evidence.
    imported.durationMs=3000
    global.__ref.project.editor.explainer.referenceVideoAssetId=imported.id
    const before=global.__ref.clips.length
    const result=await service.analyzeReferenceVideo('p')
    assert.match(global.__ref.calls.at(-1).system,/narration must be an empty string/)
    assert.equal(global.__ref.clips.length,before)
    assert.throws(()=>service.applyReferenceShots('p',result.meta.referenceAnalysis.id,result.meta.referenceAnalysis.shots),/jumlah adegan/)
    assert(shared.explainerReferenceContext(global.__ref.project,result).includes('Slow push-in'))
    global.__ref.project.synopsis='Another topic'
    assert.equal(shared.explainerReferenceContext(global.__ref.project,result),'')
  })
  console.log(`${checks} reference checks passed; ${work}`)
}
main().catch(error=>{console.error(error);process.exitCode=1})
