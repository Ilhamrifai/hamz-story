// Real reference import, FFmpeg extraction, IPC and React; isolated profile and a fake Claude endpoint.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { spawnSync } = require('node:child_process')
const repo = path.resolve(__dirname, '..')
fs.mkdirSync(path.join(repo, 'tmp'), { recursive: true })
const work = fs.mkdtempSync(path.join(repo, 'tmp/reference-animation-ui-'))
const userdata = path.join(work, 'userdata')
fs.mkdirSync(userdata)
const reference = path.join(work, 'reference.mp4')
const video = spawnSync(require('ffmpeg-static'), ['-v','error','-y','-f','lavfi','-i','color=red:s=240x320:r=20:d=1','-f','lavfi','-i','color=blue:s=240x320:r=20:d=1','-f','lavfi','-i','color=green:s=240x320:r=20:d=1','-filter_complex','[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]','-map','[v]','-c:v','libx264','-pix_fmt','yuv420p',reference], { encoding:'utf8', windowsHide:true })
assert.equal(video.status, 0, video.stderr)
fs.writeFileSync(path.join(work, 'bootstrap.cjs'), `
const {app,dialog}=require('electron');app.setAppPath(${JSON.stringify(repo)});
app.on('browser-window-created',(_e,w)=>w.setSize(1180,720));
dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(reference)}]});
const motionPlan=require(${JSON.stringify(path.join(repo,'scripts/fixtures/motion-plan.cjs'))});
let analyses=0,ideas=0,outlines=0,batches=0;
global.fetch=async(url,init={})=>{
  if(new URL(url).origin!=='https://api.anthropic.com')throw Error('Network disabled by reference fixture');
  if(!init.body)return new Response(JSON.stringify({data:[{id:'claude-reference-fixture'}]}));
  const body=JSON.parse(init.body),schema=body.output_config.format.schema,raw=body.messages[0].content;
  if(!Array.isArray(raw))throw Error('Actual reference images absent');
  const images=raw.filter(c=>c.type==='image'),prompt=raw.find(c=>c.type==='text').text,context=JSON.parse(prompt);
  if(images.some(i=>i.source.media_type!=='image/jpeg'||!i.source.data))throw Error('Invalid image attachment');
  let result;
  if(schema.properties.shots){
    analyses++;if(images.length!==9)throw Error('Expected three real shots with three frames each');
    result={shots:context.shots.map(s=>({id:s.id,title:'Penampang '+s.id,description:'Original visual observation '+s.id,imagePrompt:'Original opening '+s.id,videoPrompt:'Original motion '+s.id,narration:'',uncertainty:'Only sampled evidence'}))};
  }else{
    const guide=JSON.parse(context.referenceStyleAndMotion);
    if(JSON.stringify(guide.shots.map(s=>s.id))!==JSON.stringify(['S1','S3'])||guide.shots[0].opening!=='Saved opening with layered soil'||guide.shots[0].motion!=='Saved roots growing with trim paths')throw Error('Saved guide or selection missing');
    if(schema.properties.ideas){ideas++;if(images.length!==6)throw Error('Ideas missing frames');result={ideas:[{title:'Penampang berlapis',reason:'Gerak akar mengikuti penjelasan.',direction:'Gambarkan penampang dengan akar tumbuh dan kamera halus.'}]}}
    else{
      const name=schema.properties.palette?'motion_scene_outline':'motion_scene_layers';
      if(name==='motion_scene_outline'){outlines++;if(images.length!==6)throw Error('Outline missing frames')}
      else{batches++;if(images.length!==2)throw Error('Detail evidence must be bounded')}
      if(guide.editVersion===2&&guide.shots[1].motion!=='Updated motion after draft')throw Error('Replanned guide outdated');
      result=motionPlan({name,prompt});
    }
  }
  console.log('REFERENCE_REQUEST '+JSON.stringify({images:images.length,analyses,ideas,outlines,batches}));
  return new Response(JSON.stringify({content:[{type:'text',text:JSON.stringify(result)}],stop_reason:'end_turn'}));
};
app.on('will-quit',()=>console.log('REFERENCE_COUNTS '+JSON.stringify({analyses,ideas,outlines,batches})));
require(${JSON.stringify(path.join(repo,'out/main/index.js'))});
`)
const button = text => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)})`
const set = (label,value) => `(()=>{const e=document.querySelector('[aria-label="${label}"]');if(!e||e.disabled)throw Error('Missing editable field ${label}');Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`
const bundle = `const[p]=await window.api.projects.list(),b=await window.api.projects.get(p.id);`
const waitFor = (condition, message) => `(async()=>{for(let i=0;i<160;i++){if(${condition})return;await new Promise(r=>setTimeout(r,75))}console.log(document.body.innerText);throw Error(${JSON.stringify(message)})})()`
const openAnimation = `(()=>{const b=${button('Animasi kode')};b.scrollIntoView({block:'center'});b.click()})()`
const plan = [
  {main:'seed',wait:100},
  {main:'key',provider:'anthropic',wait:100},
  {js:`(async()=>{const s=await window.api.settings.get();await window.api.settings.set({llmProvider:'anthropic',llmModels:{...s.llmModels,anthropic:'claude-reference-fixture'}});${bundle}await window.api.projects.save({project:{...b.project,step:1,synopsis:'Penjelasan pertumbuhan akar.',aspectRatio:'9:16',editor:{...b.project.editor,explainer:{style:'cutout',scenes:3}}},characters:b.characters,clips:b.clips.slice(0,1).map(c=>({...c,audioAssetId:null,durationMs:60000,narration:'Akar tumbuh di dalam tanah. Cabangnya menjangkau bagian tanah lain. Ini adalah ilustrasi proses pertumbuhan akar.'}))});location.reload()})()`,wait:800},
  {js:'document.querySelector("article button").click()',wait:600},
  {js:`${button('Upload video referensi')}.click()`,wait:800},
  {js:`${button('Analisis adegan')}.click()`,wait:300},
  {js:waitFor(`document.querySelector('[aria-label="Prompt gambar referensi 1"]')`,'Reference analysis modal absent'),wait:100},
  {js:`(()=>{const save=${button('Simpan arahan animasi')};if(!save||save.disabled)throw Error('Unchanged guide must still allow explicit save');save.click()})()`,wait:400},
  {js:`(async()=>{${bundle}const a=b.assets.find(a=>a.id===b.project.editor.explainer.referenceVideoAssetId).meta.referenceAnalysis;if((a.editVersion??0)!==0)throw Error('Unchanged save must not invalidate drafts');if(!document.body.innerText.includes('Arahan referensi tersimpan. Buka Storyboard'))throw Error('Save acknowledgement absent');if(${button('Simpan arahan animasi')}.disabled)throw Error('Save stays disabled after acknowledgement');console.log('REFERENCE_UI unchanged guide saves explicitly without a new revision or AI request')})()`,shot:path.join(work,'unchanged-save.png')},
  {js:set('Prompt gambar referensi 1','Saved opening with layered soil'),wait:80},
  {js:set('Prompt gerakan referensi 1','Saved roots growing with trim paths'),wait:80},
  {js:`document.querySelector('[aria-label="Pilih adegan referensi 2"]').click()`,wait:100},
  {js:`(()=>{const modal=document.querySelector('[role="dialog"]');if(modal.textContent.includes('Tambahkan ke Storyboard'))throw Error('Wrong reference mode');if(${button('Simpan arahan animasi')}.disabled)throw Error('Guide save unavailable');console.log('REFERENCE_UI edited prompts and selected two guide shots');})()`,shot:path.join(work,'guide-edit.png')},
  {js:`${button('Simpan arahan animasi')}.click()`,wait:400},
  {js:`(async()=>{${bundle}const a=b.assets.find(a=>a.id===b.project.editor.explainer.referenceVideoAssetId).meta.referenceAnalysis;if(a.editVersion!==1||a.selectedShotIds.join(',')!=='S1,S3'||a.shots[0].imagePrompt!=='Saved opening with layered soil')throw Error('Guide not persisted');document.querySelector('[role="dialog"] button[aria-label="Tutup"]').click();location.reload()})()`,wait:800},
  {js:'document.querySelector("article button").click()',wait:500},
  {js:`${button('Periksa 3 adegan')}.click()`,wait:200},
  {js:`(()=>{const save=${button('Simpan arahan animasi')};if(save.disabled)throw Error('Saved guide must remain saveable after reload');save.click()})()`,wait:400},
  {js:`(async()=>{${bundle}const a=b.assets.find(a=>a.id===b.project.editor.explainer.referenceVideoAssetId).meta.referenceAnalysis;if(a.editVersion!==1||a.selectedShotIds.join(',')!=='S1,S3')throw Error('Repeated save changed guide revision or selection');console.log('REFERENCE_UI persisted guide can be saved again without losing edits or selection')})()`},
  {js:`(()=>{if(document.querySelector('[aria-label="Prompt gambar referensi 1"]').value!=='Saved opening with layered soil'||document.querySelector('[aria-label="Pilih adegan referensi 2"]').getAttribute('aria-pressed')!=='false')throw Error('Review edits lost after reload');document.querySelector('[aria-label="Pilih adegan referensi 1"]').click();document.querySelector('[aria-label="Pilih adegan referensi 3"]').click()})()`,wait:120},
  {js:`(()=>{if(!${button('Simpan arahan animasi')}.disabled||!document.querySelector('[role="dialog"]').textContent.includes('Pilih minimal satu adegan'))throw Error('Empty guide not explained');${button('Urungkan perubahan')}.click()})()`,wait:120},
  {js:`(()=>{if(document.querySelector('[aria-label="Pilih adegan referensi 1"]').getAttribute('aria-pressed')!=='true'||document.querySelector('[aria-label="Pilih adegan referensi 2"]').getAttribute('aria-pressed')!=='false')throw Error('Undo guide selection failed');document.querySelector('[role="dialog"] button[aria-label="Tutup"]').click();document.querySelector('nav[aria-label="Langkah pembuatan"] button:nth-child(3)').click();console.log('REFERENCE_UI guide edits survived reload; empty selection can be undone')})()`,wait:600},
  {js:openAnimation,wait:400},
  {js:`(()=>{const p=document.querySelector('[aria-label="Acuan visual animasi"]');if(!p.textContent.includes('2 adegan acuan')||!p.textContent.includes('6 contoh frame')||p.querySelectorAll('img').length!==2||[...p.querySelectorAll('img')].some(i=>!i.complete||!i.naturalWidth))throw Error('Visual guide thumbnails absent');console.log('REFERENCE_UI active saved guide and real thumbnails visible')})()`,shot:path.join(work,'active-guide.png')},
  {js:`${button('Rekomendasi AI')}.click()`,wait:200},
  {js:waitFor(`document.querySelector('[aria-label="Pakai ide Penampang berlapis"]')`,'Ideas missing real frame evidence')},
  {js:`document.querySelector('[aria-label="Pakai ide Penampang berlapis"]').click()`,wait:100},
  {js:`${button('Susun rencana layer')}.click()`,wait:100},
  {js:waitFor(`document.querySelector('canvas[aria-label="Pratinjau layer animasi"]')`,'Layer plan failed'),wait:150},
  {js:`(async()=>{${bundle}const d=await window.api.clips.animationDraft(b.clips[0].id);if(d.stale||d.scene.layers.length!==11||d.scene.duration!==60||${button('Buat animasi')}.disabled)throw Error('Plan invalid');const canvas=document.querySelector('canvas[aria-label="Pratinjau layer animasi"]');if(!canvas.getContext('2d').getImageData(0,0,1,1).data[3])throw Error('Preview empty');console.log('REFERENCE_UI ideas and 60-second layer plan received real image evidence');const a=b.assets.find(a=>a.id===b.project.editor.explainer.referenceVideoAssetId).meta.referenceAnalysis;await window.api.affiliate.saveReferenceGuide(p.id,{analysisId:a.id,editVersion:a.editVersion,selectedShotIds:a.selectedShotIds,shots:a.shots.map(s=>({...s,videoPrompt:s.id==='S3'?'Updated motion after draft':s.videoPrompt}))})})()`,wait:500},
  {js:`(async()=>{${bundle}const d=await window.api.clips.animationDraft(b.clips[0].id);if(!d.stale||d.canAdapt||!${button('Buat animasi')}.disabled||!document.querySelector('[role="dialog"]').textContent.includes('referensi berubah'))throw Error('Guide changes did not invalidate draft');document.querySelector('[aria-label="Layer dan keyframe animasi"]').scrollIntoView({block:'start'});console.log('REFERENCE_UI reference edits immediately stale the draft and block rendering')})()`,shot:path.join(work,'stale-guide.png')},
  {js:`${button('Susun ulang dengan AI')}.click()`,wait:100},
  {js:waitFor(`${button('Buat animasi')}&&!${button('Buat animasi')}.disabled`,'Updated guide replan failed'),wait:100},
  {js:`(async()=>{${bundle}const d=await window.api.clips.animationDraft(b.clips[0].id);if(d.stale)throw Error('Replan still stale');console.log('REFERENCE_UI replan uses revised guide; no video generated automatically');await window.api.projects.save({project:{...b.project,synopsis:b.project.synopsis+' Changed topic'},clips:b.clips,characters:b.characters});location.reload()})()`,wait:800},
  {js:'document.querySelector("article button").click()',wait:500},
  {js:openAnimation,wait:400},
  {js:`(()=>{const p=document.querySelector('[aria-label="Acuan visual animasi"]');if(!p.textContent.includes('Referensi perlu dianalisis')||!${button('Rekomendasi AI')}.disabled||!${button('Susun ulang dengan AI')}.disabled||!${button('Buat animasi')}.disabled)throw Error('Stale analysis must block requests');if(document.documentElement.scrollWidth>innerWidth)throw Error('Horizontal overflow');console.log('REFERENCE_UI changed brief shows analysis guidance and blocks all AI actions')})()`,shot:path.join(work,'analysis-required.png')},
  {quit:true}
]
for(const step of plan)if(step.js)new vm.Script(step.js)
fs.writeFileSync(path.join(work,'plan.json'),JSON.stringify(plan,null,2))
fs.writeFileSync(path.join(repo,'tmp/reference-animation-ui-latest.txt'),work)
const env={...process.env,STUDIO_USER_DATA:userdata,STUDIO_CAPTURE_PLAN:path.join(work,'plan.json'),STUDIO_LOG:path.join(work,'ui.log')}
delete env.ELECTRON_RUN_AS_NODE
const result=spawnSync(require('electron'),[path.join(work,'bootstrap.cjs')],{cwd:repo,env,windowsHide:true,encoding:'utf8',timeout:65000})
fs.writeFileSync(path.join(work,'stdout.log'),result.stdout??'');fs.writeFileSync(path.join(work,'stderr.log'),result.stderr??'')
const log=fs.existsSync(path.join(work,'ui.log'))?fs.readFileSync(path.join(work,'ui.log'),'utf8'):''
console.log(work);console.log(log);console.log(result.stdout)
if(result.error)throw result.error
if(result.status!==0||log.includes('[harness]')||!log.includes('REFERENCE_UI changed brief shows analysis guidance')||!result.stdout.includes('"analyses":1,"ideas":1,"outlines":2,"batches":8')){console.error(result.stderr);process.exitCode=1}
