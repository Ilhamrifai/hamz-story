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
  await check('OpenMotion observes long dissolving sequences without inventing original cut boundaries', () => {
    const project = {editor:{openMotion:{},explainer:{style:'cutout'}},language:'id',aspectRatio:'9:16'}
    const limits = shared.referenceLimits(project)
    const ranges = shared.referenceRanges(78600, [], limits)
    assert.equal(ranges.length,10);assert.equal(ranges[0].startMs,0);assert.equal(ranges.at(-1).endMs,78600)
    assert(ranges.every((r,i)=>r.endMs>r.startMs&&r.endMs-r.startMs<=8000&&(!i||r.startMs===ranges[i-1].endMs)))
    const cuts = shared.referenceRanges(78600,[12000,56000],limits)
    assert(cuts.some(r=>r.endMs===12000));assert(cuts.some(r=>r.startMs===56000))
    assert.throws(()=>shared.referenceRanges(180000,Array.from({length:20},(_,i)=>(i+1)*1000),limits),/bagian pengamatan/)
    assert.equal(shared.referenceRanges(78600,[],{seconds:180,shots:24}).length,1)
    const revision=shared.referenceBriefRevision(project);project.synopsis='Independent new story'
    assert.equal(shared.referenceBriefRevision(project),revision)
  })
  await check('OpenMotion visual coverage includes intermediate mechanisms and stays within the image budget', () => {
    const analysis={shots:Array.from({length:24},(_,i)=>({id:'S'+i,frames:[0,1,2,3,4].map(n=>({atMs:i*8000+n*1900,path:`${i}-${n}.jpg`}))}))}
    const samples=shared.referenceFrameSamples(analysis,12)
    assert.equal(samples.length,12);assert.equal(samples.reduce((n,s)=>n+s.frames.length,0),36)
    assert.equal(samples[0].shot.id,'S0');assert.equal(samples.at(-1).shot.id,'S23')
    const chosen=shared.referenceFrameSamples({...analysis,selectedShotIds:['S7','S8','S15']},12)
    assert.deepEqual(chosen.map(s=>s.shot.id),['S7','S8','S15']);assert(chosen.every(s=>s.frames.length===3))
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
    'src/main/services/llm.ts':`export const activeLlm=()=>({provider:'fixture',model:globalThis.__ref.model??'vision'});export const generateJson=async req=>{globalThis.__ref.calls.push(req);if(globalThis.__ref.hold)await globalThis.__ref.hold(req.signal);const result={shots:JSON.parse(req.prompt).shots.map(s=>({id:s.id,title:s.id,description:'Produk di meja',imagePrompt:'Replace with actual tumbler',videoPrompt:'Slow push-in',narration:'',uncertainty:'Audio tidak dianalisis'}))};return globalThis.__ref.reply?globalThis.__ref.reply(result,req):result};`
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
  await check('router-sized descriptions remain intact; schema and parser share limits and strict ID matching', () => {
    const shot=analysis.shots[0], description='D'.repeat(1364)
    const parsed=service.readReferencePlan({shots:[{...shot,id:' s1 ',description,narration:null,uncertainty:null}]},[shot])
    assert.equal(parsed[0].description,description);assert.equal(parsed[0].narration,'');assert.equal(parsed[0].uncertainty,'')
    const schema=global.__ref.calls[0].schema.properties.shots
    assert.equal(schema.minItems,3);assert.equal(schema.maxItems,3)
    assert.deepEqual(schema.items.properties.id.enum,['S1','S2','S3'])
    for(const [key,field]of Object.entries(schema.items.properties)){
      if(key==='id')continue
      assert.doesNotThrow(()=>service.readReferencePlan({shots:[{...shot,[key]:'A'.repeat(field.maxLength)}]},[shot]))
      assert.throws(()=>service.readReferencePlan({shots:[{...shot,[key]:'A'.repeat(field.maxLength+1)}]},[shot]),/melewati/)
    }
    assert.throws(()=>service.readReferencePlan({shots:[shot,shot]},[shot]),/lebih dari sekali/)
    const captured=path.join(root,'tmp/reference-validation-diagnostic/reply.json')
    if(fs.existsSync(captured)){
      const reply=JSON.parse(fs.readFileSync(captured,'utf8')), evidence=analysis.shots.slice(0,2)
      const accepted=service.readReferencePlan(reply,evidence)
      assert.deepEqual(accepted.map(s=>s.description),reply.shots.map(s=>s.description.trim()))
      console.log('CAPTURED_ROUTER_REPLY accepted descriptions '+accepted.map(s=>s.description.length).join(', '))
    }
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
    global.__ref.project.synopsis=''
  })
  await check('saved explainer directions and selections are versioned, preserving original evidence without AI or clip changes',()=>{
    const p=global.__ref.project, asset=global.__ref.assets.find(a=>a.id===p.editor.explainer.referenceVideoAssetId)
    const original=structuredClone(asset.meta.referenceAnalysis), before=global.__ref.calls.length, clips=JSON.stringify(global.__ref.clips)
    const input={analysisId:original.id,editVersion:0,selectedShotIds:['S3','S1'],shots:original.shots.map(s=>({...s,title:'Edited '+s.id,imagePrompt:'Saved opening '+s.id,videoPrompt:'Saved motion '+s.id,frames:[],startMs:999,description:'Forged evidence',narration:'Ignored'}))}
    const saved=service.saveReferenceGuide('p',input).meta.referenceAnalysis
    assert.equal(saved.editVersion,1);assert.deepEqual(saved.selectedShotIds,['S1','S3'])
    saved.shots.forEach((s,i)=>{assert.deepEqual(s.frames,original.shots[i].frames);assert.equal(s.startMs,original.shots[i].startMs);assert.equal(s.description,original.shots[i].description);assert.equal(s.narration,'')})
    const context=JSON.parse(shared.explainerReferenceContext(p,asset))
    assert.deepEqual(context.shots.map(s=>s.id),['S1','S3']);assert.equal(context.shots[1].opening,'Saved opening S3');assert.equal(context.shots[0].motion,'Saved motion S1')
    assert.equal(context.editVersion,1);assert.equal(context.sourceId,asset.id)
    assert.equal(global.__ref.calls.length,before);assert.equal(JSON.stringify(global.__ref.clips),clips)
    assert.equal(service.saveReferenceGuide('p',{...input,editVersion:1}).meta.referenceAnalysis.editVersion,1)
    const snapshot=JSON.stringify(asset.meta)
    for(const bad of [null,{...input},{...input,editVersion:1,selectedShotIds:[]},{...input,editVersion:1,selectedShotIds:['unknown']},{...input,editVersion:1,shots:[null,null,null]},{...input,editVersion:1,shots:input.shots.map(s=>({...s,imagePrompt:''}))}]){
      assert.throws(()=>service.saveReferenceGuide('p',bad));assert.equal(JSON.stringify(asset.meta),snapshot)
    }
    p.synopsis='Changed brief';assert.throws(()=>service.saveReferenceGuide('p',{...input,editVersion:1}));p.synopsis=''
    p.editor.explainer.referenceVideoAssetId='missing';assert.throws(()=>service.saveReferenceGuide('p',{...input,editVersion:1}));p.editor.explainer.referenceVideoAssetId=asset.id
  })
  await check('guide context remains valid bounded JSON and frame samples cover only selected shots',()=>{
    const p=global.__ref.project, asset=global.__ref.assets.find(a=>a.id===p.editor.explainer.referenceVideoAssetId)
    const a=asset.meta.referenceAnalysis
    assert.deepEqual(shared.referenceFrameSamples(a).map(s=>s.shot.id),['S1','S3'])
    const long={...a,selectedShotIds:undefined,shots:Array.from({length:24},(_,i)=>({...a.shots[0],id:'S'+i,title:'T'.repeat(120),description:'D'.repeat(1000),imagePrompt:'I'.repeat(2400),videoPrompt:'V'.repeat(2400),uncertainty:'U'.repeat(1000)}))}
    const bounded=shared.explainerReferenceContext(p,{...asset,meta:{referenceAnalysis:long}})
    assert(bounded.length<=12000);assert.equal(JSON.parse(bounded).shots.length,24)
    const samples=shared.referenceFrameSamples(long)
    assert.deepEqual(samples.map(s=>s.shot.id),['S0','S11','S23']);assert(samples.reduce((n,s)=>n+s.frames.length,0)<=9)
    assert.deepEqual(shared.referenceFrameSamples({...a,selectedShotIds:[]}),[])
    assert.deepEqual(shared.referenceFrameSamples({...a,shots:[]}),[])
    assert.deepEqual(shared.referenceFrameSamples({...a,shots:[{...a.shots[0],frames:[]}]}).map(s=>s.frames),[[]])
  })
  const reference=await bundle('src/main/animationReference.ts','animation-reference',{
    'src/main/repo.ts':repo,
    'src/main/paths.ts':`export const assetAbsPath=(id,p)=>${JSON.stringify(work)}+'/'+p;`
  })
  await check('animation reads bounded real JPEG evidence; rejects missing, external, oversize or invalid frames before AI',()=>{
    const p=global.__ref.project, asset=global.__ref.assets.find(a=>a.id===p.editor.explainer.referenceVideoAssetId)
    const a=structuredClone(asset.meta.referenceAnalysis), guide=reference.animationReference(p)
    assert.equal(guide.images.length,6);assert.equal(guide.detailImages.length,2)
    assert(guide.images.every(i=>Buffer.from(i.data,'base64').subarray(0,3).equals(Buffer.from([255,216,255]))))
    assert(guide.images.every(i=>!i.label.includes('S2')))
    for(const bad of ['missing.jpg','input.mp4', '../outside.jpg']){
      asset.meta.referenceAnalysis=structuredClone(a);asset.meta.referenceAnalysis.shots[0].frames[0].path=bad
      assert.throws(()=>reference.animationReference(p),/Frame referensi/)
    }
    const badPath=path.join(path.dirname(a.shots[0].frames[0].path),'bad.jpg').replaceAll('\\','/')
    for(const bytes of [Buffer.from('invalid'),Buffer.alloc(525001,255)]){
      fs.writeFileSync(path.join(work,badPath),bytes);asset.meta.referenceAnalysis=structuredClone(a);asset.meta.referenceAnalysis.shots[0].frames[0].path=badPath
      assert.throws(()=>reference.animationReference(p),/Frame referensi/)
    }
    asset.meta.referenceAnalysis=a;p.synopsis='Changed';assert.throws(()=>reference.animationReference(p),/belum dianalisis/);p.synopsis=''
    delete p.editor.explainer.referenceVideoAssetId;assert.deepEqual(reference.animationReference(p),{context:''});p.editor.explainer.referenceVideoAssetId=asset.id
  })
  await check('real no-cut MP4 yields dense OpenMotion evidence in bounded model batches', async()=>{
    let input=process.argv[2],durationMs=78600
    if(input){
      input=path.resolve(input)
      const probe=spawnSync(require('ffmpeg-static'),['-hide_banner','-i',input],{encoding:'utf8',windowsHide:true})
      const time=probe.stderr.match(/Duration: (\d+):(\d+):(\d+\.\d+)/);assert(time,'Reference duration missing')
      durationMs=Math.round((Number(time[1])*3600+Number(time[2])*60+Number(time[3]))*1000)
    }else{
      input=path.join(work,'openmotion-long.mp4')
      const made=spawnSync(require('ffmpeg-static'),['-v','error','-y','-f','lavfi','-i','color=c=0x447799:s=120x200:r=5:d=78.6','-c:v','libx264','-pix_fmt','yuv420p',input],{encoding:'utf8',windowsHide:true});assert.equal(made.status,0,made.stderr)
    }
    const p=global.__ref.project;p.editor={openMotion:{},explainer:{style:'cutout'}};global.__ref.durationMs=durationMs;delete global.__ref.hold
    const asset=await service.importReferenceVideo('p',input);p.editor.explainer.referenceVideoAssetId=asset.id
    const before=global.__ref.calls.length
    const analyzed=await service.analyzeReferenceVideo('p'),windows=analyzed.meta.referenceAnalysis.shots,calls=global.__ref.calls.slice(before)
    assert(windows.length>=Math.ceil(durationMs/8000));assert(windows.every(s=>s.endMs-s.startMs<=8000&&s.frames.length===5))
    assert(calls.every(r=>r.images.length<=10&&r.system.includes('observation windows')))
    assert.equal(calls.reduce((n,r)=>n+r.images.length,0),windows.length*5)
    const final=windows.at(-1).frames.at(-1)
    assert(final.atMs>=windows.at(-1).startMs&&final.atMs<=durationMs-50)
    assert(calls.at(-1).images.at(-1).label.includes(`source time ${final.atMs} ms`))
    if(!process.argv[2])assert(final.atMs<durationMs-50,'The synthetic audio/container tail should exercise fallback sampling')
    const guide=reference.animationReference(p);assert(guide.images.length<=36);assert(guide.images.length>9)
    console.log('OPENMOTION_COVERAGE '+JSON.stringify({durationMs,windows:windows.length,analysisFrames:windows.length*5,plannerFrames:guide.images.length,batchImages:calls.map(r=>r.images.length)}))
  })
  await check('partial valid rows survive failures; retry and resume request only unfinished IDs',async()=>{
    const p=global.__ref.project,asset=global.__ref.assets.find(a=>a.id===p.editor.explainer.referenceVideoAssetId)
    const previous=asset.meta.referenceAnalysis, before=global.__ref.calls.length
    global.__ref.reply=result=>({shots:result.shots.map(s=>s.id==='S2'?{...s,imagePrompt:''}:s)})
    await assert.rejects(service.analyzeReferenceVideo('p'),/1\/10 bagian tersimpan/)
    assert.equal(asset.meta.referenceAnalysis.id,previous.id)
    assert.deepEqual(asset.meta.referenceWork.completed.map(s=>s.id),['S1'])
    assert.deepEqual(global.__ref.calls.slice(before).map(r=>JSON.parse(r.prompt).shots.map(s=>s.id)),[['S1','S2'],['S2']])
    const checkpoint=structuredClone(asset.meta.referenceWork), start=global.__ref.calls.length
    delete global.__ref.reply
    const result=await service.analyzeReferenceVideo('p')
    assert.equal(result.meta.referenceAnalysis.id,checkpoint.id)
    assert.deepEqual(result.meta.referenceAnalysis.shots.map(s=>s.frames),checkpoint.evidence.map(s=>s.frames))
    assert(!global.__ref.calls.slice(start).some(r=>JSON.parse(r.prompt).shots.some(s=>s.id==='S1')))
    assert.equal(asset.meta.referenceWork,undefined)
    global.__ref.checkpoint=checkpoint
  })
  await check('checkpoint validates source, brief, model and frame integrity before reuse',async()=>{
    const p=global.__ref.project,asset=global.__ref.assets.find(a=>a.id===p.editor.explainer.referenceVideoAssetId)
    const saved=structuredClone(global.__ref.checkpoint), good=asset.meta.referenceAnalysis
    const fail=async modify=>{
      asset.meta.referenceWork=structuredClone(saved);modify?.(asset.meta.referenceWork)
      global.__ref.hold=async()=>{throw Error('Provider unavailable')}
      await assert.rejects(service.analyzeReferenceVideo('p'),/Provider unavailable/)
      delete global.__ref.hold
      assert.equal(asset.meta.referenceAnalysis.id,good.id)
      return structuredClone(asset.meta.referenceWork)
    }
    const same=await fail();assert.equal(same.id,saved.id);assert.equal(same.completed.length,1)
    global.__ref.model='changed-model'
    const changed=await fail();assert.equal(changed.id,saved.id);assert.equal(changed.completed.length,0);assert.equal(changed.model,'changed-model')
    delete global.__ref.model
    for(const modify of [w=>{w.fingerprint='stale'},w=>{w.revision='stale'},w=>{w.evidence[0].frames[0].path='../outside.jpg'},w=>{w.evidence[0].frames[0].path=w.evidence[1].frames[0].path}]){
      const fresh=await fail(modify);assert.notEqual(fresh.id,saved.id);assert.equal(fresh.completed.length,0)
    }
    const bytes=path.join(work,saved.evidence[0].frames[0].path),original=fs.readFileSync(bytes)
    fs.writeFileSync(bytes,'invalid JPEG')
    try{const fresh=await fail();assert.notEqual(fresh.id,saved.id)}finally{fs.writeFileSync(bytes,original)}
    asset.meta.referenceWork=structuredClone(saved)
    global.__ref.hold=async()=>{global.__ref.model='switched-mid-request'}
    await assert.rejects(service.analyzeReferenceVideo('p'),/Model penyusun berubah/)
    assert.equal(asset.meta.referenceAnalysis.id,good.id)
    delete global.__ref.hold;delete global.__ref.model;delete global.__ref.checkpoint
  })
  console.log(`${checks} reference checks passed; ${work}`)
}
main().catch(error=>{console.error(error);process.exitCode=1})
