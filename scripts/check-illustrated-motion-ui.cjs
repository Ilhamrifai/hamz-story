// Real UI/Canvas/MP4 with hand-authored compound illustrations and a fake AI endpoint. No live generation.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const {spawnSync,execFileSync}=require('node:child_process')
const repo=path.resolve(__dirname,'..'),work=fs.mkdtempSync(path.join(repo,'tmp/illustrated-motion-ui-')),userdata=path.join(work,'userdata')
fs.mkdirSync(userdata)
fs.writeFileSync(path.join(work,'bootstrap.cjs'),`
const {app}=require('electron'),fs=require('node:fs');app.setAppPath(${JSON.stringify(repo)});
let outlines=0,batches=0,first=true;
app.on('browser-window-created',(_e,w)=>{if(!first)return;first=false;w.setSize(1180,720);w.webContents.on('console-message',async e=>{if(e.message==='ILLUSTRATION_CAPTURE'){const png=await w.webContents.executeJavaScript("document.querySelector('[aria-label=\\"Pratinjau layer animasi\\"]').toDataURL('image/png')");fs.writeFileSync(${JSON.stringify(path.join(work,'preview.png'))},Buffer.from(png.split(',')[1],'base64'))}})});
const motionPlan=require(${JSON.stringify(path.join(repo,'scripts/fixtures/motion-plan.cjs'))}),sceneFactory=require(${JSON.stringify(path.join(repo,'scripts/fixtures/illustrated-scene.cjs'))});
global.fetch=async(url,init={})=>{if(new URL(url).origin!=='https://api.anthropic.com')throw Error('Network disabled in illustration fixture');if(!init.body)return new Response(JSON.stringify({data:[{id:'claude-illustration-fixture'}]}));const b=JSON.parse(init.body),schema=b.output_config.format.schema,name=schema.properties.palette?'motion_scene_outline':'motion_scene_layers';if(name==='motion_scene_outline')outlines++;else batches++;const result=motionPlan({name,prompt:b.messages[0].content},sceneFactory);return new Response(JSON.stringify({content:[{type:'text',text:JSON.stringify(result)}],stop_reason:'end_turn'}))};
app.on('will-quit',()=>console.log('ILLUSTRATION_COUNTS '+JSON.stringify({outlines,batches})));
require(${JSON.stringify(path.join(repo,'out/main/index.js'))});
`)
const button=t=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(t)})`
const bundle=`const[p]=await window.api.projects.list(),b=await window.api.projects.get(p.id);`
const plan=[
 {main:'seed',wait:100},{main:'key',provider:'anthropic',wait:100},
 {js:`(async()=>{const s=await window.api.settings.get();await window.api.settings.set({llmProvider:'anthropic',llmModels:{...s.llmModels,anthropic:'claude-illustration-fixture'}});${bundle}await window.api.projects.save({project:{...b.project,title:'Uji ilustrasi majemuk',step:3,aspectRatio:'9:16',editor:{...b.project.editor,explainer:{style:'cutout',scenes:3}}},characters:b.characters,clips:b.clips.slice(0,1).map(c=>({...c,title:'Pemandu dan kapal',narration:'Pemandu berdiri di dermaga. Kapal mengapung di atas air.',audioAssetId:null,durationMs:2000}))});await window.api.story.animationPlan(b.clips[0].id,'');location.reload()})()`,wait:800},
 {js:'document.querySelector("article button").click()',wait:600},
 {js:`${button('Animasi kode')}.click()`,wait:400},
 {js:`(async()=>{${bundle}const d=await window.api.clips.animationDraft(b.clips[0].id);if(d.stale||d.scene.layers.find(l=>l.id==='head').shape.elements.length!==16)throw Error('Compound illustration lost');const panel=document.querySelector('[aria-label="Layer dan keyframe animasi"]');panel.scrollIntoView({block:'start'});if(document.documentElement.scrollWidth>innerWidth)throw Error('Overflow');console.log('ILLUSTRATION_UI compound character/ship and curved detail appear in local Canvas')})()`,shot:path.join(work,'illustrated-preview.png')},
 {js:`(async()=>{${bundle}const d=await window.api.clips.animationDraft(b.clips[0].id);const head=d.scene.layers.find(l=>l.id==='head');for(let i=0;i<8;i++){const l=structuredClone(head);l.id='hidden'+i;l.parentId=null;l.transform.opacity=0;d.scene.layers.push(l)}await window.api.clips.saveAnimationDraft(b.clips[0].id,d);console.log('ILLUSTRATION_UI saved a valid detailed scene beyond the old geometry budget');location.reload()})()`,wait:800},
 {js:'document.querySelector("article button").click()',wait:600},
 {js:`${button('Animasi kode')}.click()`,wait:400},
 {js:`(async()=>{${bundle}const d=await window.api.clips.animationDraft(b.clips[0].id);if(d.scene.layers.length!==17||d.stale)throw Error('Large draft lost after reload');if(${button('Buat animasi')}.disabled)throw Error('Render action disabled');console.log('ILLUSTRATION_CAPTURE');console.log('ILLUSTRATION_UI detailed draft survives reload and remains editable')})()`,wait:300},
 {js:`${button('Putar')}.click()`,wait:300},
 {js:`(()=>{if(Number(document.querySelector('[aria-label="Waktu pratinjau animasi"]').value)<.1)throw Error('Playback not advancing');${button('Jeda')}.click();${button('Buat animasi')}.click()})()`,wait:100},
 {js:`(async()=>{${bundle}for(let i=0;i<400;i++){const f=await window.api.projects.get(p.id),j=f.jobs.find(j=>j.provider==='animation');if(j?.status==='failed')throw Error(j.error);if(j?.status==='done'){const a=f.assets.find(a=>a.id===f.clips[0].videoAssetId);if(!a?.meta.animationPoster)throw Error('Render poster absent');console.log('ILLUSTRATION_VIDEO '+JSON.stringify({projectId:p.id,path:a.localPath,codePath:a.meta.animation.codePath}));console.log('ILLUSTRATION_UI real detailed MP4 rendered with no extra AI calls');return}await new Promise(r=>setTimeout(r,150))}throw Error('Render timed out')})()`,shot:path.join(work,'rendered.png')},
 {quit:true}
]
for(const step of plan)if(step.js)new vm.Script(step.js)
fs.writeFileSync(path.join(work,'plan.json'),JSON.stringify(plan,null,2));fs.writeFileSync(path.join(repo,'tmp/illustrated-motion-ui-latest.txt'),work)
const env={...process.env,STUDIO_USER_DATA:userdata,STUDIO_CAPTURE_PLAN:path.join(work,'plan.json'),STUDIO_LOG:path.join(work,'ui.log')};delete env.ELECTRON_RUN_AS_NODE
const r=spawnSync(require('electron'),[path.join(work,'bootstrap.cjs')],{cwd:repo,env,windowsHide:true,encoding:'utf8',timeout:90000})
fs.writeFileSync(path.join(work,'stdout.log'),r.stdout??'');fs.writeFileSync(path.join(work,'stderr.log'),r.stderr??'')
const log=fs.existsSync(path.join(work,'ui.log'))?fs.readFileSync(path.join(work,'ui.log'),'utf8'):''
console.log(work);console.log(log);console.log(r.stdout)
if(r.error)throw r.error
assert.equal(r.status,0,r.stderr);assert(!log.includes('[harness]'));assert(log.includes('ILLUSTRATION_UI real detailed MP4'));assert(r.stdout.includes('"outlines":1,"batches":3'))
const video=JSON.parse(log.match(/ILLUSTRATION_VIDEO (.+)/)[1]),source=path.join(userdata,'projects',video.projectId,video.path),ffmpeg=require('ffmpeg-static')
const spec=JSON.parse(fs.readFileSync(path.join(userdata,'projects',video.projectId,video.codePath),'utf8'))
assert(spec.code.length>40000);fs.copyFileSync(source,path.join(work,'illustrated.mp4'))
const probe=spawnSync(ffmpeg,['-hide_banner','-i',source,'-f','null','-'],{windowsHide:true,encoding:'utf8'})
assert.equal(probe.status,0,probe.stderr);assert.match(probe.stderr,/1080x1920/);assert.match(probe.stderr,/Duration: 00:00:02.00/)
execFileSync(ffmpeg,['-v','error','-i',source,'-frames:v','1','-y',path.join(work,'frame.png')],{windowsHide:true})
const raw=file=>execFileSync(ffmpeg,['-v','error','-i',file,'-frames:v','1','-vf','scale=360:640','-f','rawvideo','-pix_fmt','rgb24','pipe:1'],{windowsHide:true,maxBuffer:2000000})
const preview=raw(path.join(work,'preview.png')),rendered=raw(source)
assert.equal(preview.length,rendered.length)
let delta=0;for(let i=0;i<preview.length;i++)delta+=Math.abs(preview[i]-rendered[i])
assert(delta/preview.length<5,'Preview and encoded first frame differ: '+delta/preview.length)
console.log('ILLUSTRATION_UI decoded 1080p MP4; mean preview/encoded pixel difference '+(delta/preview.length).toFixed(2))
