// Real Electron/SQLite/IPC; all provider responses and media are local fixtures.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { spawnSync } = require('node:child_process')
const repo = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(repo, 'tmp/shot-video-ui-'))
const image = path.join(work, 'second.png'), video = path.join(work, 'video.mp4')
for (const [file, args] of [[image, ['-frames:v', '1']], [video, ['-t', '1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p']]]) {
  const r = spawnSync(require('ffmpeg-static'), ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=0x39a4c8:s=180x320:r=20', ...args, file], { windowsHide: true, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}
fs.writeFileSync(path.join(work, 'bootstrap.cjs'), `
const {app,dialog}=require('electron'),fs=require('node:fs');app.setAppPath(${JSON.stringify(repo)});
app.on('browser-window-created',(_e,w)=>w.setSize(1180,720));
dialog.showOpenDialog=async(_w,o)=>({canceled:false,filePaths:[o.title.includes('video')?${JSON.stringify(video)}:${JSON.stringify(image)}]});
const requests=[],uploads=[];let completed=0;
global.fetch=async(url,init={})=>{
 const u=String(url);
 if(u==='https://shot-video.fixture/upload'){uploads.push(Buffer.from(init.body).equals(fs.readFileSync(${JSON.stringify(image)})));return new Response(null,{status:200})}
 if(u==='https://shot-video.fixture/video.mp4')return new Response(fs.readFileSync(${JSON.stringify(video)}),{headers:{'content-type':'video/mp4'}});
 if(!u.startsWith('http://127.0.0.1:29998/'))throw Error('Unexpected network request '+u);
 if(u.includes('/estimate/'))return Response.json({credits:1});
 if(u.endsWith('/files/generate-upload-url'))return Response.json({upload_url:'https://shot-video.fixture/upload',public_url:'https://shot-video.fixture/second.png'});
 if(u.includes('/requests/')){await new Promise(r=>setTimeout(r,800));completed++;return Response.json({status:'completed',video:{url:'https://shot-video.fixture/video.mp4'}})}
 if(init.method==='POST'){requests.push(JSON.parse(init.body));await new Promise(r=>setTimeout(r,1800));return Response.json({request_id:'fixture-video'})}
 throw Error('Unexpected fixture path '+u);
};
app.on('will-quit',()=>fs.writeFileSync(${JSON.stringify(path.join(work, 'requests.json'))},JSON.stringify({requests,uploads,completed})));
require(${JSON.stringify(path.join(repo, 'out/main/index.js'))});
`)
const button = t => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(t)})`
const bundle = `const[p]=await window.api.projects.list(),b=await window.api.projects.get(p.id),c=b.clips[0];`
const generate = button('Buat video AI')
const plan = [
  { main: 'seed', wait: 100 },
  { js: `(async()=>{${bundle}await window.api.projects.save({project:{...b.project,step:3,aspectRatio:'9:16',editor:{...b.project.editor,motionSound:{off:true}}},characters:b.characters,clips:b.clips});await window.api.settings.set({videoProvider:'higgsfield'});await window.api.settings.setKey('higgsfield','fixture:key');await window.api.assets.importClip(c.id,'video');await window.api.clips.setShots(c.id,[{id:'second',prompt:'Second picture',videoPrompt:'Old motion',motionType:'video'},{id:'empty',prompt:'Empty third',motionType:'video'}]);await window.api.assets.importClip(c.id,'image','second');location.reload()})()`, wait: 800 },
  { js: `document.querySelector('article button').click()`, wait: 500 },
  { js: `document.querySelector('[title="Gerak gambar 3"]').click()`, wait: 200 },
  { js: `(()=>{if(!${generate}?.disabled)throw Error('Missing picture can generate');console.log('SHOT_VIDEO_UI missing picture disables generation');document.querySelector('[title="Gerak gambar 2"]').click()})()`, wait: 200 },
  { js: `(()=>{const b=${generate};if(!b||b.disabled)throw Error('Second picture has no enabled generate button');b.scrollIntoView({block:'center'});console.log('SHOT_VIDEO_UI second picture has enabled generate button')})()`, shot: path.join(work, 'generate.png'), wait: 100 },
  { js: `(()=>{const el=document.querySelector('[aria-label="Arahan gerak video gambar 2"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'New second motion');el.dispatchEvent(new Event('input',{bubbles:true}));})()`, wait: 0 },
  { js: `(()=>{const b=${generate};b.click();b.click();})()`, wait: 350 },
  { js: `(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Membuat video'));if(!b?.disabled)throw Error('No busy generation state');const r=b.getBoundingClientRect();if(r.left<0||r.right>innerWidth||r.bottom>innerHeight)throw Error('Generate outside viewport');console.log('SHOT_VIDEO_UI pending button disabled and visible')})()`, shot: path.join(work, 'pending.png'), wait: 100 },
  { js: `(async()=>{${bundle}for(let i=0;i<100;i++){const fresh=await window.api.projects.get(p.id),clip=fresh.clips[0],job=fresh.jobs.find(j=>j.kind==='video'&&j.shotId==='second');if(job?.status==='failed')throw Error(job.error);if(job?.status==='done'){if(clip.videoAssetId!==c.videoAssetId)throw Error('Primary video replaced');if(!clip.shots[0].videoAssetId||clip.shots[0].imageAssetId!==c.shots[0].imageAssetId)throw Error('Second video missing or source replaced');if(clip.shots[0].videoPrompt!=='New second motion')throw Error('Prompt not flushed');const a=fresh.assets.find(a=>a.id===clip.shots[0].videoAssetId);if(!a.meta.shot||a.provider!=='higgsfield')throw Error('Wrong result target');console.log('SHOT_VIDEO_UI result attached only to picture 2 with latest prompt; primary preserved');return}await new Promise(r=>setTimeout(r,100))}throw Error('Video never completed')})()`, wait: 200 },
  { js: `(()=>{if(!${button('Buat ulang video AI')})throw Error('No regenerate action');console.log('SHOT_VIDEO_UI completed picture offers regeneration')})()`, shot: path.join(work, 'completed.png') },
  { quit: true }
]
for (const step of plan) if (step.js) new vm.Script(step.js)
fs.writeFileSync(path.join(work, 'plan.json'), JSON.stringify(plan, null, 2))
fs.writeFileSync(path.join(repo, 'tmp/shot-video-ui-latest.txt'), work)
const env = { ...process.env, STUDIO_USER_DATA: path.join(work, 'userdata'), STUDIO_HF_BASE: 'http://127.0.0.1:29998', STUDIO_CAPTURE_PLAN: path.join(work, 'plan.json'), STUDIO_LOG: path.join(work, 'ui.log') }
delete env.ELECTRON_RUN_AS_NODE
const r = spawnSync(require('electron'), [path.join(work, 'bootstrap.cjs')], { cwd: repo, env, windowsHide: true, encoding: 'utf8', timeout: 50000 })
fs.writeFileSync(path.join(work, 'stderr.log'), r.stderr ?? '')
const log = fs.existsSync(path.join(work, 'ui.log')) ? fs.readFileSync(path.join(work, 'ui.log'), 'utf8') : ''
console.log(work); console.log(log)
if (r.error) throw r.error
assert.equal(r.status, 0, r.stderr)
assert(!log.includes('[harness]'))
assert(log.includes('SHOT_VIDEO_UI completed picture offers regeneration'))
const report = JSON.parse(fs.readFileSync(path.join(work, 'requests.json'), 'utf8'))
assert.equal(report.requests.length, 1)
assert.match(report.requests[0].prompt, /New second motion/)
assert.match(JSON.stringify(report.requests[0]), /shot-video.fixture\/second.png/)
assert.deepEqual(report.uploads, [true])
assert.equal(report.completed, 1)
console.log('SHOT_VIDEO_UI one mocked generation uses picture 2 and latest prompt; no live requests or user data')
