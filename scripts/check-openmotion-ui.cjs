const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawn, spawnSync } = require('node:child_process')
const repo = path.resolve(__dirname, '..'), ffmpeg = require('ffmpeg-static')
fs.mkdirSync(path.join(repo, 'tmp'), { recursive: true })
const work = fs.mkdtempSync(path.join(repo, 'tmp/openmotion-ui-'))
const fixture = require('./fixtures/openmotion-scene.cjs')
const reference = path.join(work, 'reference.mp4')
const made = spawnSync(ffmpeg, ['-v','error','-y','-f','lavfi','-i','testsrc2=s=320x180:r=30:d=2','-c:v','libx264','-pix_fmt','yuv420p',reference], { windowsHide:true,encoding:'utf8' })
assert.equal(made.status, 0, made.stderr)
const bundle = 'const [p]=await window.api.projects.list(),b=await window.api.projects.get(p.id);'
const button = label => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)})`
const wait = (condition, message) => `(async()=>{for(let i=0;i<240;i++){if(${condition})return;await new Promise(r=>setTimeout(r,100))}console.log(document.body.innerText);throw Error(${JSON.stringify(message)})})()`
const plan = [
  {main:'seed',wait:100},
  {main:'key',provider:'anthropic',wait:100},
  {js:`(async()=>{await window.api.projects.create({openMotion:true,synopsis:'Cerita sendiri',durationSec:60,language:'id',aspectRatio:'16:9',styleId:'cinematic'});${bundle}if(!b.project.editor.openMotion||!b.project.editor.explainer||b.project.editor.cartoon)throw Error('New mode missing');await window.api.projects.remove(p.id);console.log('OPENMOTION_UI separate project creation passed')})()`},
  {js:`(async()=>{${bundle}const s=await window.api.settings.get();await window.api.settings.set({llmProvider:'anthropic',llmModels:{...s.llmModels,anthropic:'openmotion-fixture'}});await window.api.projects.save({project:{...b.project,step:1,aspectRatio:'16:9',editor:{...b.project.editor,openMotion:{},explainer:{style:'cutout',scenes:'auto'}}},characters:b.characters,clips:b.clips.slice(0,1).map(c=>({...c,durationMs:2000,narration:'Narasi milik saya sendiri.',audioAssetId:null}))});})()`},
  {js:'location.reload()',wait:800},
  {js:'document.querySelector("article button").click()',wait:700},
  {js:`if(!document.querySelector('[aria-label="Pengaturan OpenMotion"]'))throw Error('OpenMotion options absent');${button('Upload video referensi')}.click()`,wait:600},
  {js:`${button('Analisis adegan')}.click()`,wait:200},
  {js:`${wait(`${button('Lanjutkan analisis')}&&!${button('Lanjutkan analisis')}.disabled`,'Resume button missing after invalid AI reply')}.then(()=>${button('Lanjutkan analisis')}.scrollIntoView({block:'center'}))`,wait:150,shot:path.join(work,'resume.png')},
  {js:`if(!document.body.innerText.includes('0/1 bagian tersimpan'))throw Error('Saved progress missing');console.log('OPENMOTION_UI resume action and saved progress visible');${button('Lanjutkan analisis')}.click()`,wait:200},
  {js:wait(`document.querySelector('[aria-label="Prompt gerakan referensi 1"]')`,'Analysis did not finish'),shot:path.join(work,'reference.png')},
  {js:`${button('Tutup')}.click()`,wait:150},
  {js:`(async()=>{${bundle}await window.api.projects.save({project:{...b.project,synopsis:'Cerita lain sesudah upload, tanpa menyalin ucapan referensi.',step:3},characters:b.characters,clips:b.clips});const draft=await window.api.openMotion.draft(b.clips[0].id);if(draft)throw Error('Unexpected initial draft');console.log('OPENMOTION_UI reference survives independent story change')})()`},
  {js:'location.reload()',wait:800},
  {js:'document.querySelector("article button").click()',wait:600},
  {js:`${button('Buka rekonstruksi')}.click()`,wait:250},
  ...[['Figuran','Manual'],['Kepadatan','Minim'],['Karakter anomali','Mati'],['Kepadatan','Ramai'],['Karakter anomali','Nyala'],['Kepadatan','Seimbang'],['Figuran','Otomatis'],['Karakter anomali','Otomatis']].map(([group,label]) => ({js:`[...document.querySelector('[aria-label="Figuran OpenMotion"] [role="group"][aria-label='+JSON.stringify(${JSON.stringify(group)})+']').querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)}).click()`,wait:200})),
  {js:`(async()=>{for(let i=0;i<80;i++){${bundle}const e=b.project.editor.openMotion.extras;if(e?.mode==='auto'&&e.density==='balanced'&&e.anomaly==='auto'){console.log('OPENMOTION_UI actor mode, all densities and anomaly switches saved');return}await new Promise(r=>setTimeout(r,100))}throw Error('Actor settings failed to persist')})()`,shot:path.join(work,'actors-settings.png')},
  {js:`${button('Susun dari referensi')}.click()`,wait:100},
  {js:wait(`${button('Buat video')}&&!${button('Buat video')}.disabled`,'Preview did not become ready'),shot:path.join(work,'preview.png')},
  {js:`(()=>{if(innerWidth!==1180||innerHeight!==720)throw Error('Wrong viewport '+innerWidth+'x'+innerHeight);if(document.documentElement.scrollWidth>innerWidth)throw Error('Horizontal overflow');const f=document.querySelector('iframe[title="Pratinjau OpenMotion"]');if(f.getAttribute('sandbox')!=='allow-scripts')throw Error('Preview sandbox relaxed');try{void f.contentWindow.document;throw Error('Unexpected same origin')}catch(e){if(e.name!=='SecurityError')throw e}console.log('OPENMOTION_UI HTML/Three.js preview ready in isolated iframe at 1180x720')})()`},
  {js:`${button('Putar')}.click()`,wait:800,shot:path.join(work,'playing.png')},
  {js:`${button('Jeda')}?.click()`,wait:100},
  {js:`${button('Buat video')}.click()`,wait:100},
  {js:`(async()=>{${bundle}for(let i=0;i<1500;i++){const fresh=await window.api.projects.get(p.id),job=fresh.jobs.find(j=>j.kind==='video');if(job?.status==='failed')throw Error(job.error);if(job?.status==='done'){const a=fresh.assets.find(a=>a.id===fresh.clips[0].videoAssetId);if(!a?.meta.openMotion||a.width!==1920||a.height!==1080||Math.abs(a.durationMs-2000)>50)throw Error('Wrong rendered asset');console.log('OPENMOTION_UI RENDER '+a.localPath+' project='+p.id);return}await new Promise(r=>setTimeout(r,100))}throw Error('Render timeout')})()`,wait:100},
  {js:`${button('Tutup')}.click()`,wait:100},
  {js:`(async()=>{${bundle}const draft=await window.api.openMotion.draft(b.clips[0].id);if(draft.stale)throw Error('Render invalidated its own source');let refused=false;try{await window.api.openMotion.save(b.clips[0].id,draft,'wrong',draft.sourceRevision)}catch{refused=true}if(!refused)throw Error('Missing revision guard');const saved=await window.api.openMotion.save(b.clips[0].id,{...draft,html:draft.html+'<span>EDIT</span>'},draft.revision,draft.sourceRevision);if(!saved.html.includes('EDIT'))throw Error('Source edit not saved');refused=false;try{await window.api.openMotion.save(b.clips[0].id,draft,draft.revision,draft.sourceRevision)}catch{refused=true}if(!refused)throw Error('Concurrent source overwrite allowed');await window.api.projects.save({project:b.project,characters:b.characters,clips:b.clips.map(c=>({...c,narration:'Narasi berubah setelah render.'}))});if(!(await window.api.openMotion.draft(b.clips[0].id)).stale)throw Error('Narration failed to invalidate draft');refused=false;try{await window.api.openMotion.render(b.clips[0].id)}catch{refused=true}if(!refused)throw Error('Stale render allowed');console.log('OPENMOTION_UI persisted source, revision guard, post-render stability and stale narration guards passed')})()`},
  {main:'export',resolution:720,hardwareEncoding:false,exportTo:path.join(work,'exports'),wait:100},
  {js:`(async()=>{${bundle}for(let i=0;i<1000;i++){const fresh=await window.api.projects.get(p.id),j=fresh.jobs.find(j=>j.kind==='export');if(j?.status==='failed')throw Error(j.error);if(j?.status==='done'){console.log('OPENMOTION_UI composition export complete');return}await new Promise(r=>setTimeout(r,100))}throw Error('Export timeout')})()`},
  {main:'seed',wait:100},
  {main:'export',resolution:720,hardwareEncoding:false,exportTo:path.join(work,'demo-export'),wait:100},
  {js:`(async()=>{${bundle}for(let i=0;i<1500;i++){const fresh=await window.api.projects.get(p.id),j=fresh.jobs.find(j=>j.kind==='export');if(j?.status==='failed')throw Error(j.error);if(j?.status==='done'){console.log('OPENMOTION_UI standard demo export complete');return}await new Promise(r=>setTimeout(r,100))}throw Error('Demo export timeout')})()`},
  {quit:true}
]
fs.writeFileSync(path.join(work,'plan.json'),JSON.stringify(plan,null,2))
fs.writeFileSync(path.join(work,'bootstrap.cjs'), `
const {app,dialog}=require('electron');app.setAppPath(${JSON.stringify(repo)});
app.on('browser-window-created',(_e,w)=>w.webContents.once('did-finish-load',()=>{if(w.webContents.getURL().endsWith('/index.html'))w.setContentSize(1180,720)}));
dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(reference)}]});
const fixture=${JSON.stringify(fixture)};
let analysisRequests=0;
global.fetch=async(url,init={})=>{
 if(new URL(url).origin!=='https://api.anthropic.com')throw Error('Network disabled for OpenMotion fixture');
 if(!init.body)return new Response(JSON.stringify({data:[{id:'openmotion-fixture'}]}));
 const body=JSON.parse(init.body),schema=body.output_config.format.schema,raw=body.messages[0].content,images=raw.filter(c=>c.type==='image'),context=JSON.parse(raw.find(c=>c.type==='text').text);
 if(!images.length||images.some(i=>i.source.media_type!=='image/jpeg'||!i.source.data))throw Error('Real reference frames missing');
 let result;if(schema.properties.shots){analysisRequests++;result={shots:context.shots.map(s=>({id:s.id,title:'Kubus diorama',description:'Kubus biru, kamera berpindah. '.repeat(45),imagePrompt:analysisRequests<=2?'':'Blue cube on a light diorama floor',videoPrompt:'Orbit camera, keep object in frame',narration:null,uncertainty:'Only sampled frames, no source rig'}))};console.log('OPENMOTION_MOCK analysis '+images.length)}
 else {if(context.narration!=='Narasi milik saya sendiri.'||!context.motionReference.includes('Orbit camera'))throw Error('Independent narration or motion guide missing');result=fixture;console.log('OPENMOTION_MOCK scene '+images.length)}
 return new Response(JSON.stringify({content:[{type:'text',text:JSON.stringify(result)}],stop_reason:'end_turn'}));
};require(${JSON.stringify(path.join(repo,'out/main/index.js'))});`)
const env={...process.env,STUDIO_USER_DATA:path.join(work,'userdata'),STUDIO_CAPTURE_PLAN:path.join(work,'plan.json'),STUDIO_LOG:path.join(work,'ui.log')}
delete env.ELECTRON_RUN_AS_NODE;delete env.ELECTRON_RENDERER_URL
fs.writeFileSync(path.join(repo,'tmp/openmotion-ui-latest.txt'),work)
const out=fs.openSync(path.join(work,'electron.log'),'w')
const child=spawn(require('electron'),[path.join(work,'bootstrap.cjs')],{cwd:repo,env,stdio:['ignore',out,out]});fs.closeSync(out)
const timeout=setTimeout(()=>child.kill('SIGKILL'),10*60*1000)
console.log(work)
child.on('error',e=>{clearTimeout(timeout);throw e})
child.on('close',status=>{
 clearTimeout(timeout)
 try{
  const log=fs.readFileSync(path.join(work,'ui.log'),'utf8'),electron=fs.readFileSync(path.join(work,'electron.log'),'utf8');console.log(log.slice(-6000));
  assert.equal(status,0);assert(!log.includes('[harness] step failed'),log);assert(log.includes('resume action and saved progress visible'));assert(log.includes('composition export complete'));assert(log.includes('standard demo export complete'));assert(electron.includes('OPENMOTION_MOCK scene'));
  const match=log.match(/OPENMOTION_UI RENDER (\S+) project=(\S+)/);assert(match);
  const file=path.join(work,'userdata/projects',match[2],match[1]);
  const decoded=spawnSync(ffmpeg,['-hide_banner','-i',file,'-f','null','-'],{encoding:'utf8',windowsHide:true});assert.equal(decoded.status,0,decoded.stderr);assert.match(decoded.stderr,/1920x1080/);
  for(const [i,t]of[0,.8,1.7].entries()){const r=spawnSync(ffmpeg,['-v','error','-y','-ss',String(t),'-i',file,'-frames:v','1',path.join(work,'render-'+i+'.png')],{encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stderr)}
  console.log('PASS OpenMotion reference import/analysis, separate narration, sandbox preview, HTML/3D MP4, source edits, stale guards and composition export; '+work)
 }catch(error){console.error(error);process.exitCode=1}
})
