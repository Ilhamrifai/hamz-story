const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawn, spawnSync, execFileSync } = require('node:child_process')
const repo = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(repo, 'tmp', 'cartoon-chat-ui-'))
const file = path.join(work, 'scene.json'), image = path.join(work, 'ship-reference.png'), invalid = path.join(work, 'bad.png')
fs.writeFileSync(file, JSON.stringify(require('./fixtures/cartoon-chat-ship.cjs')(), null, 2))
fs.writeFileSync(invalid, 'This is not an image.')
const ff = require('ffmpeg-static')
execFileSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=lightblue:s=640x360', '-vf', 'drawbox=x=100:y=220:w=440:h=50:color=gray:t=fill,drawbox=x=280:y=160:w=120:h=60:color=gray:t=fill,drawbox=x=330:y=80:w=8:h=80:color=gray:t=fill,drawbox=x=300:y=100:w=70:h=10:color=gray:t=fill', '-frames:v', '1', image])
const button = label => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)})`
const bundle = `const p=(await window.api.projects.list()).find(p=>p.title==='Demo chat dan kapal'),b=await window.api.projects.get(p.id);`
const seek = t => `(()=>{const s=document.querySelector('[aria-label="Geser waktu pratinjau"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,'${t}');s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`
const plan = [
  { main: 'seedCartoon', durationMs: 12000, narration: 'Nara menerima pesan dari Bu Maya lalu membalasnya. Berikutnya terlihat contoh kapal perang di laut.' },
  { js: `(async()=>{const [p]=await window.api.projects.list(),b=await window.api.projects.get(p.id);await window.api.projects.save({project:{...b.project,title:'Demo chat dan kapal',step:3,aspectRatio:'9:16',editor:{...b.project.editor,cartoon:{look:'daily',references:[{assetId:'deleted-reference',clipId:'deleted-clip',shotId:null,note:'Referensi bagian lama'}]}}},clips:b.clips,characters:b.characters})})()` },
  { main: 'cartoon', file, wait: 100 },
  { js: `(async()=>{${bundle}const a=b.assets.find(a=>a.id===b.clips[0].videoAssetId);if(!a||a.width!==1080||a.height!==1920||Math.abs(a.durationMs-12000)>50)throw Error('Native chat render failed');const d=await window.api.clips.cartoonDraft(b.clips[0].id);if(d.plan.shots[0].chat.messages[1].text!=='Sebentar lagi, Bu.'||d.plan.shots[2].subject!=='escort'||d.plan.shots[2].set!=='sea'||!d.plan.sets.find(s=>s.id==='sea')?.props.some(p=>p.kind==='warship'))throw Error('Chat/ship plan lost');console.log('CHAT_UI native portrait render preserves exact messages and naval object shot')})()` },
  { js: 'location.reload()', wait: 700 },
  { js: 'document.querySelector("article button").click()', wait: 600 },
  { js: `${button('Buka klip terpilih')}.click()`, wait: 800 },
  { js: `(async()=>{for(let i=0;i<100;i++){const s=document.querySelector('[aria-label="Geser waktu pratinjau"]');if(s&&!s.disabled){if(!document.querySelector('[aria-label="Contoh arahan adegan"]')||!document.querySelector('[aria-label="Referensi visual adegan"]')||!document.querySelector('[aria-label="Percakapan shot 1"]').textContent.includes('Laporan sudah selesai?'))throw Error('Missing chat/reference controls');if(document.documentElement.scrollWidth>innerWidth)throw Error('Horizontal overflow');s.parentElement.parentElement.scrollIntoView({block:'center'});console.log('CHAT_UI templates, reference picker and exact chat summary fit at 1180x720');return}await new Promise(r=>setTimeout(r,100))}throw Error('Preview timed out')})()` },
  { js: `(async()=>{const section=document.querySelector('[aria-label="Referensi visual adegan"]'),details=section.querySelector('details');if(!details?.textContent.includes('Bagian yang sudah dihapus'))throw Error('Missing stale-scope management');details.open=true;${button('Lepas referensi')}.click();${bundle}for(let i=0;i<100;i++){const fresh=await window.api.projects.get(p.id);if(!fresh.project.editor.cartoon.references.length){if((await window.api.clips.cartoonDraft(fresh.clips[0].id)).stale)throw Error('Other scope must not invalidate this draft');console.log('CHAT_UI references from deleted parts can be released without invalidating this scene');return}await new Promise(r=>setTimeout(r,100))}throw Error('Reference release not saved')})()` },
  { js: seek(2), wait: 100, shot: path.join(work, 'chat.png') },
  { js: seek(9.5), wait: 100, shot: path.join(work, 'warship.png') },
  { js: `${button('Tambah gambar')}.click()`, wait: 500 },
  { js: `(async()=>{for(let i=0;i<100;i++){const field=document.querySelector('[aria-label="Catatan referensi 1"]'),pic=document.querySelector('img[alt="Referensi adegan 1"]');if(field&&pic?.complete&&pic.naturalWidth){Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,'Ikuti lambung dan posisi radar, abaikan teks.');field.dispatchEvent(new Event('input',{bubbles:true}));field.parentElement.scrollIntoView({block:'center'});console.log('CHAT_UI real image picker imports bounded JPEG and displays visual reference');return}await new Promise(r=>setTimeout(r,100))}throw Error('Reference preview timed out')})()`, wait: 600, shot: path.join(work, 'reference.png') },
  { js: `(async()=>{${bundle}for(let i=0;i<100;i++){const fresh=await window.api.projects.get(p.id),r=fresh.project.editor.cartoon.references?.[0];if(r?.note==='Ikuti lambung dan posisi radar, abaikan teks.'){const a=fresh.assets.find(a=>a.id===r.assetId);if(a.kind!=='image'||a.width>1024||a.height>1024||r.clipId!==fresh.clips[0].id||r.shotId!==null)throw Error('Invalid reference ownership/scope');if(!(await window.api.clips.cartoonDraft(r.clipId)).stale||!${button('Buat video')}.disabled)throw Error('Reference change must invalidate old draft');const duplicate=await window.api.projects.duplicate(p.id),copy=await window.api.projects.get(duplicate.id),cr=copy.project.editor.cartoon.references[0];if(cr.assetId===r.assetId||cr.clipId===r.clipId||cr.clipId!==copy.clips[0].id||!copy.assets.some(a=>a.id===cr.assetId&&a.projectId===duplicate.id))throw Error('Duplicate references not remapped');if(!(await window.api.assets.dataUrl(cr.assetId)).startsWith('data:image/'))throw Error('Copied image missing');console.log('CHAT_UI reference notes persist, stale draft is blocked, duplicate remaps project/clip/asset ownership');return}await new Promise(r=>setTimeout(r,100))}throw Error('Reference note not saved')})()` },
  { js: `(async()=>{${bundle}const before=(await window.api.projects.get(p.id)).assets.length;let refused=false;try{await window.api.assets.pickCartoonReferences(p.id)}catch{refused=true}if(!refused||(await window.api.projects.get(p.id)).assets.length!==before)throw Error('Invalid image published');console.log('CHAT_UI invalid PNG rejected before asset publication')})()` },
  { js: `${button('Tutup')}.click()`, wait: 100 },
  { js: `(async()=>{${bundle}const job=await window.api.exporter.start(p.id,{fileName:'chat-dan-kapal',resolution:720,fps:30,hardwareEncoding:false,burnCaptions:false,writeSrt:false,uploadKit:false,upscale:false,normalizeAudio:true,duckMusic:true,folder:${JSON.stringify(path.join(work, 'exports'))}});for(let i=0;i<1200;i++){const fresh=await window.api.projects.get(p.id),j=fresh.jobs.find(j=>j.id===job.id);if(j?.status==='failed')throw Error(j.error);if(j?.status==='done'){console.log('CHAT_UI composition export complete');return}await new Promise(r=>setTimeout(r,200))}throw Error('Export timed out')})()` },
  { main: 'seed', wait: 100 },
  { main: 'export', resolution: 720, hardwareEncoding: false, exportTo: path.join(work, 'demo-export'), wait: 100 },
  { js: `(async()=>{for(let i=0;i<1200;i++){const projects=await window.api.projects.list(),p=projects.find(p=>!p.title.startsWith('Demo chat dan kapal')),b=await window.api.projects.get(p.id),j=b.jobs.find(j=>j.kind==='export');if(j?.status==='failed')throw Error(j.error);if(j?.status==='done'){console.log('CHAT_UI standard demo export complete');return}await new Promise(r=>setTimeout(r,200))}throw Error('Demo export timed out')})()` },
  { quit: true }
]
fs.writeFileSync(path.join(work, 'plan.json'), JSON.stringify(plan, null, 2))
fs.writeFileSync(path.join(work, 'bootstrap.cjs'), `const {app,dialog}=require('electron');let pick=0;app.setAppPath(${JSON.stringify(repo)});app.on('browser-window-created',(_e,w)=>w.setSize(1180,720));dialog.showOpenDialog=async()=>({canceled:false,filePaths:[++pick===1?${JSON.stringify(image)}:${JSON.stringify(invalid)}]});global.fetch=async()=>{throw Error('Network disabled for chat fixture')};require(${JSON.stringify(path.join(repo, 'out/main/index.js'))});`)
fs.writeFileSync(path.join(repo, 'tmp/cartoon-chat-ui-latest.txt'), work)
const env = { ...process.env, STUDIO_USER_DATA: path.join(work, 'userdata'), STUDIO_CAPTURE_PLAN: path.join(work, 'plan.json'), STUDIO_LOG: path.join(work, 'ui.log') }
delete env.ELECTRON_RUN_AS_NODE; delete env.ELECTRON_RENDERER_URL
console.log(work)
const output = fs.openSync(path.join(work, 'electron.log'), 'w')
const child = spawn(require('electron'), [path.join(work, 'bootstrap.cjs')], { cwd: repo, env, stdio: ['ignore', output, output] })
fs.closeSync(output)
const timeout = setTimeout(() => child.kill('SIGKILL'), 15 * 60 * 1000)
child.on('error', error => { clearTimeout(timeout); throw error })
child.on('close', status => {
  clearTimeout(timeout)
  try {
    const log = fs.existsSync(path.join(work, 'ui.log')) ? fs.readFileSync(path.join(work, 'ui.log'), 'utf8') : ''
    console.log(log.slice(-6000))
    assert.equal(status, 0); assert(!log.includes('[harness] step failed'), log)
    assert(log.includes('reference notes persist')); assert(log.includes('standard demo export complete'))
    const video = path.join(work, 'exports/chat-dan-kapal.mp4')
    const decoded = spawnSync(ff, ['-hide_banner', '-i', video, '-f', 'null', '-'], { encoding: 'utf8' })
    fs.writeFileSync(path.join(work, 'validation.log'), decoded.stderr)
    assert.equal(decoded.status, 0, decoded.stderr); assert.match(decoded.stderr, /720x1280/); assert.match(decoded.stderr, /48000 Hz, stereo/)
    for (const [i, at] of [.7, 1.8, 3.8, 6.5, 9.5].entries()) execFileSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(at), '-i', video, '-frames:v', '1', path.join(work, `frame-${i}.png`)])
    console.log('PASS real chat/warship render, UI reference import, persistence, invalid input, duplication and two MP4 exports; ' + work)
  } catch (error) { console.error(error); process.exitCode = 1 }
})
