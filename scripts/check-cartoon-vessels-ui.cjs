const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path')
const { spawn, spawnSync, execFileSync } = require('node:child_process')
const repo = path.resolve(__dirname, '..'), work = fs.mkdtempSync(path.join(repo, 'tmp', 'cartoon-vessels-ui-'))
const file = path.join(work, 'scene.json')
fs.writeFileSync(file, JSON.stringify(require('./fixtures/cartoon-towing.cjs')(), null, 2))
const button = label => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)})`
const bundle = `const p=(await window.api.projects.list()).find(p=>p.title==='Demo kapal tunda'),b=await window.api.projects.get(p.id);`
const seek = t => `(()=>{const s=document.querySelector('[aria-label="Geser waktu pratinjau"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,'${t}');s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));})()`
const plan = [
  { main: 'seedCartoon', durationMs: 12000, narration: 'Kapal tunda kecil membantu menarik kapal kontainer. Kabin, bumper dan winch punya tugas berbeda. Bentuk dan warna kapalnya tetap sama saat kamera berganti.' },
  { js: `(async()=>{const [p]=await window.api.projects.list(),b=await window.api.projects.get(p.id);await window.api.projects.save({project:{...b.project,title:'Demo kapal tunda',step:3,aspectRatio:'9:16'},clips:b.clips,characters:b.characters})})()` },
  { main: 'cartoon', file, wait: 100 },
  { js: `(async()=>{${bundle}const a=b.assets.find(a=>a.id===b.clips[0].videoAssetId);if(!a||a.width!==1080||a.height!==1920||Math.abs(a.durationMs-12000)>50)throw Error('Native vessel render failed');const d=await window.api.clips.cartoonDraft(b.clips[0].id),props=d.plan.sets.flatMap(s=>s.props);for(const id of ['tug_utama','kargo_utama']){const list=props.filter(p=>p.vesselId===id);if(list.length<2||list.some(p=>p.color!==list[0].color||p.scale!==list[0].scale||p.vesselSeed!==list[0].vesselSeed))throw Error('Vessel design drift');}if(d.plan.shots[0].tows.length!==1||d.plan.shots[3].view!=='cutaway')throw Error('Tow/cutaway lost');console.log('VESSEL_UI native 1080p render: shaped hulls, flexible towline, shared design and cutaway persist')})()` },
  { js: 'location.reload()', wait: 700 },
  { js: 'document.querySelector("article button").click()', wait: 600 },
  { js: `${button('Buka klip terpilih')}.click()`, wait: 800 },
  { js: `(async()=>{for(let i=0;i<100;i++){const s=document.querySelector('[aria-label="Geser waktu pratinjau"]');if(s&&!s.disabled){if(!document.querySelector('[aria-label="Daftar shot"]').textContent.includes('1 tali tarik')||!${button('Tugboat & kapal kontainer')})throw Error('Missing vessel controls');if(document.documentElement.scrollWidth>innerWidth||document.querySelector('[role="alert"]'))throw Error('Preview layout/error');s.parentElement.parentElement.scrollIntoView({block:'center'});console.log('VESSEL_UI preview, vessel example and tow summary fit 1180x720');return}await new Promise(r=>setTimeout(r,100))}throw Error('Preview timed out')})()` },
  { js: seek(1.5), wait: 100, shot: path.join(work, 'towing.png') },
  { js: seek(5.5), wait: 100, shot: path.join(work, 'tugboat.png') },
  { js: `window.__vesselFrame=document.querySelector('[aria-label="Pratinjau motion kartun 3D"] canvas').toDataURL()` },
  { js: seek(8.5), wait: 100, shot: path.join(work, 'cargoship.png') },
  { js: seek(5.5), wait: 100 },
  { js: `(()=>{if(document.querySelector('[aria-label="Pratinjau motion kartun 3D"] canvas').toDataURL()!==window.__vesselFrame)throw Error('Vessel seek changed the same frame');console.log('VESSEL_UI backward seek returns identical vessel pixels')})()` },
  { js: seek(11.7), wait: 100, shot: path.join(work, 'cutaway.png') },
  { js: `${button('Tutup')}.click()`, wait: 100 },
  { js: `(async()=>{${bundle}const job=await window.api.exporter.start(p.id,{fileName:'kapal-tunda',resolution:720,fps:30,hardwareEncoding:false,burnCaptions:false,writeSrt:false,uploadKit:false,upscale:false,normalizeAudio:true,duckMusic:true,folder:${JSON.stringify(path.join(work, 'exports'))}});for(let i=0;i<1200;i++){const fresh=await window.api.projects.get(p.id),j=fresh.jobs.find(j=>j.id===job.id);if(j?.status==='failed')throw Error(j.error);if(j?.status==='done'){console.log('VESSEL_UI composition export complete');return}await new Promise(r=>setTimeout(r,200))}throw Error('Export timed out')})()` },
  { main: 'seed', wait: 100 },
  { main: 'export', resolution: 720, hardwareEncoding: false, exportTo: path.join(work, 'demo-export'), wait: 100 },
  { js: `(async()=>{for(let i=0;i<1200;i++){const p=(await window.api.projects.list()).find(p=>p.title!=='Demo kapal tunda'),b=await window.api.projects.get(p.id),j=b.jobs.find(j=>j.kind==='export');if(j?.status==='failed')throw Error(j.error);if(j?.status==='done'){console.log('VESSEL_UI standard demo export complete');return}await new Promise(r=>setTimeout(r,200))}throw Error('Demo export timed out')})()` },
  { quit: true }
]
fs.writeFileSync(path.join(work, 'plan.json'), JSON.stringify(plan, null, 2))
fs.writeFileSync(path.join(work, 'bootstrap.cjs'), `const {app}=require('electron');app.setAppPath(${JSON.stringify(repo)});app.on('browser-window-created',(_e,w)=>w.setSize(1180,720));global.fetch=async()=>{throw Error('Network disabled for vessel fixture')};require(${JSON.stringify(path.join(repo, 'out/main/index.js'))});`)
fs.writeFileSync(path.join(repo, 'tmp/cartoon-vessels-ui-latest.txt'), work)
const env = { ...process.env, STUDIO_USER_DATA: path.join(work, 'userdata'), STUDIO_CAPTURE_PLAN: path.join(work, 'plan.json'), STUDIO_LOG: path.join(work, 'ui.log') }
delete env.ELECTRON_RUN_AS_NODE; delete env.ELECTRON_RENDERER_URL
console.log(work)
const output = fs.openSync(path.join(work, 'electron.log'), 'w')
const child = spawn(require('electron'), [path.join(work, 'bootstrap.cjs')], { cwd: repo, env, stdio: ['ignore', output, output] }); fs.closeSync(output)
const timeout = setTimeout(() => child.kill('SIGKILL'), 15 * 60 * 1000)
child.on('error', error => { clearTimeout(timeout); throw error })
child.on('close', status => {
  clearTimeout(timeout)
  try {
    const log = fs.existsSync(path.join(work, 'ui.log')) ? fs.readFileSync(path.join(work, 'ui.log'), 'utf8') : ''
    console.log(log.slice(-6000)); assert.equal(status, 0); assert(!log.includes('[harness] step failed'), log)
    assert(log.includes('identical vessel pixels')); assert(log.includes('standard demo export complete'))
    const ff = require('ffmpeg-static'), video = path.join(work, 'exports/kapal-tunda.mp4')
    const decoded = spawnSync(ff, ['-hide_banner', '-i', video, '-f', 'null', '-'], { encoding: 'utf8' })
    fs.writeFileSync(path.join(work, 'validation.log'), decoded.stderr)
    assert.equal(decoded.status, 0, decoded.stderr); assert.match(decoded.stderr, /720x1280/); assert.match(decoded.stderr, /48000 Hz, stereo/)
    for (const [i, at] of [1.5, 3.7, 5.5, 8.5, 11.7].entries()) execFileSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(at), '-i', video, '-frames:v', '1', path.join(work, `frame-${i}.png`)])
    console.log('PASS actual vessel rendering, towline, design continuity, cutaway, deterministic preview and two MP4 exports; ' + work)
  } catch (error) { console.error(error); process.exitCode = 1 }
})
