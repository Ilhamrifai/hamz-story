// Real Electron/SQLite/IPC with local imported fixtures; no AI calls and no writes to user projects.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const {spawnSync}=require('node:child_process')
const repo=path.resolve(__dirname,'..'),work=fs.mkdtempSync(path.join(repo,'tmp/media-versions-ui-')),userdata=path.join(work,'userdata')
fs.mkdirSync(userdata)
const ffmpeg=require('ffmpeg-static'),image=path.join(work,'image.png'),video=path.join(work,'video.mp4')
for(const [file,args] of [[image,['-frames:v','1']],[video,['-t','0.5','-c:v','libx264','-pix_fmt','yuv420p']]]){
 const r=spawnSync(ffmpeg,['-v','error','-y','-f','lavfi','-i','color=0x39a4c8:s=180x320:r=20',...args,file],{windowsHide:true,encoding:'utf8'});assert.equal(r.status,0,r.stderr)
}
fs.writeFileSync(path.join(work,'bootstrap.cjs'),`
const {app,dialog}=require('electron');app.setAppPath(${JSON.stringify(repo)});let first=true;
app.on('browser-window-created',(_e,w)=>{if(first){first=false;w.setSize(1180,720)}});
dialog.showOpenDialog=async(_w,o)=>({canceled:false,filePaths:[o.title.includes('video')?${JSON.stringify(video)}:${JSON.stringify(image)}]});
global.fetch=async()=>{throw Error('Network disabled by versions fixture')};
require(${JSON.stringify(path.join(repo,'out/main/index.js'))});
`)
const button=t=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(t)})`
const bundle=`const[p]=await window.api.projects.list(),b=await window.api.projects.get(p.id),c=b.clips[0];`
const open=`document.querySelector('[aria-label="Kelola versi gambar dan video"]').click()`
const imageVersions=`b.assets.filter(a=>a.clipId===c.id&&a.kind==='image'&&!a.meta.shot&&!a.meta.hiddenFromVersions)`
const plan=[
 {main:'seed',wait:100},
 {js:`(async()=>{${bundle}await window.api.projects.save({project:{...b.project,step:3,aspectRatio:'9:16'},characters:b.characters,clips:b.clips});await window.api.assets.importClip(c.id,'image');await window.api.clips.copyVisual(c.id,1);await window.api.assets.importClip(c.id,'image');location.reload()})()`,wait:800},
 {js:'document.querySelector("article button").click()',wait:500},
 {js:open,wait:200},
 {js:`(()=>{const p=document.querySelector('[aria-label="Versi gambar dan video"]');if(p.querySelectorAll('[aria-label^="Hapus versi gambar"]').length!==3)throw Error('All versions need a delete button');const r=p.getBoundingClientRect();if(r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight)throw Error('Picker outside viewport');console.log('VERSIONS_UI three versions each have a delete action at 1180x720')})()`,shot:path.join(work,'version-picker.png')},
 {js:`document.querySelector('[aria-label="Hapus versi gambar 3"]').click()`,wait:100},
 {js:`${button('Batal')}.click()`,wait:100},
 {js:`(async()=>{${bundle}if(${imageVersions}.length!==3)throw Error('Cancel removed a version');${open}})()`,wait:100},
 {js:`document.querySelector('[aria-label="Hapus versi gambar 3"]').click()`,wait:100},
 {js:`${button('Hapus versi')}.click()`,wait:400},
 {js:`(async()=>{${bundle}const versions=${imageVersions}.sort((a,b)=>a.createdAt-b.createdAt);if(versions.length!==2||c.imageAssetId!==versions[1].id||b.project.coverAssetId!==versions[1].id)throw Error('Active removal did not use previous version/cover');if(b.clips[1].imageAssetId===null)throw Error('Copied clip lost image');const removed=b.assets.find(a=>a.meta.hiddenFromVersions);if(!removed)throw Error('Removal not persisted');await window.api.assets.setActive(c.id,removed.id).then(()=>{throw Error('Deleted version selected again')},()=>{});await window.api.assets.removeVersion(b.clips[1].id,versions[0].id).then(()=>{throw Error('Wrong clip accepted')},()=>{});console.log('VERSIONS_UI active version removal falls back; cancel and ownership checks preserve state');location.reload()})()`,wait:800},
 {js:'document.querySelector("article button").click()',wait:500},
 {js:open,wait:100},
 {js:`document.querySelector('[aria-label="Hapus versi gambar 1"]').click()`,wait:100},
 {js:`${button('Hapus versi')}.click()`,wait:400},
 {js:`(async()=>{${bundle}const versions=${imageVersions};if(versions.length!==1||c.imageAssetId!==versions[0].id)throw Error('Inactive removal changed active image');console.log('VERSIONS_UI deleted version stays absent after reload; inactive removal keeps active image');${open}})()`,wait:100},
 {js:`document.querySelector('[aria-label="Hapus versi gambar 1"]').click()`,wait:100},
 {js:`${button('Hapus versi')}.click()`,wait:400},
 {js:`(async()=>{${bundle}if(c.imageAssetId!==null||b.project.coverAssetId!==null||${imageVersions}.length)throw Error('Last image removal left a dangling active pointer');await window.api.assets.importClip(c.id,'video');await window.api.assets.importClip(c.id,'video');console.log('VERSIONS_UI last image clears active pointer; copied clip remains intact')})()`,wait:400},
 {js:open,wait:100},
 {js:`document.querySelector('[aria-label="Hapus versi video 2"]').click()`,wait:100},
 {js:`${button('Hapus versi')}.click()`,wait:400},
 {js:`(async()=>{${bundle}const v=b.assets.filter(a=>a.clipId===c.id&&a.kind==='video'&&!a.meta.hiddenFromVersions);if(v.length!==1||c.videoAssetId!==v[0].id||c.mediaInMs!==0||c.motionType!=='video')throw Error('Video fallback failed');${open}})()`,wait:100},
 {js:`document.querySelector('[aria-label="Hapus versi video 1"]').click()`,wait:100},
 {js:`${button('Hapus versi')}.click()`,wait:400},
 {js:`(async()=>{${bundle}if(c.videoAssetId!==null||c.motionType!=='camera'||c.mediaInMs!==0)throw Error('Last video not detached');if(document.querySelector('[aria-label="Kelola versi gambar dan video"]'))throw Error('Empty picker remains');console.log('VERSIONS_RESULT '+JSON.stringify({projectId:p.id,sharedPath:b.assets.find(a=>a.id===b.clips[1].imageAssetId).localPath,hidden:b.assets.filter(a=>a.meta.hiddenFromVersions).length}));console.log('VERSIONS_UI video deletion falls back then returns to camera; all removals persist')})()`,shot:path.join(work,'removed.png')},
 {quit:true}
]
for(const step of plan)if(step.js)new vm.Script(step.js)
fs.writeFileSync(path.join(work,'plan.json'),JSON.stringify(plan,null,2));fs.writeFileSync(path.join(repo,'tmp/media-versions-ui-latest.txt'),work)
const env={...process.env,STUDIO_USER_DATA:userdata,STUDIO_CAPTURE_PLAN:path.join(work,'plan.json'),STUDIO_LOG:path.join(work,'ui.log')};delete env.ELECTRON_RUN_AS_NODE
const r=spawnSync(require('electron'),[path.join(work,'bootstrap.cjs')],{cwd:repo,env,windowsHide:true,encoding:'utf8',timeout:50000})
fs.writeFileSync(path.join(work,'stdout.log'),r.stdout??'');fs.writeFileSync(path.join(work,'stderr.log'),r.stderr??'')
const log=fs.existsSync(path.join(work,'ui.log'))?fs.readFileSync(path.join(work,'ui.log'),'utf8'):''
console.log(work);console.log(log)
if(r.error)throw r.error
assert.equal(r.status,0,r.stderr);assert(!log.includes('[harness]'));assert(log.includes('VERSIONS_UI video deletion falls back'))
const result=JSON.parse(log.match(/VERSIONS_RESULT (.+)/)[1]);assert.equal(result.hidden,5);assert(fs.existsSync(path.join(userdata,'projects',result.projectId,result.sharedPath)))
console.log('VERSIONS_UI shared source file is preserved for copied clips; no network requests')
