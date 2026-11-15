const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawn, spawnSync, execFileSync } = require('node:child_process')
const repo = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(repo, 'tmp', 'cartoon-performance-ui-'))
const fixture = require('./fixtures/cartoon-office-performance.cjs')()
const file = path.join(work, 'scene.json')
fs.writeFileSync(file, JSON.stringify(fixture, null, 2))
const button = label => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)})`
const getBundle = `const [p]=await window.api.projects.list(),b=await window.api.projects.get(p.id);`
const plan = [
  { main: 'seedCartoon', durationMs: 9000, narration: 'Nara datang membawa laporan. Bu Maya menjelaskan. Rio mencatat, sementara Nara mendengarkan dan menanggapi.' },
  { js: `(async()=>{${getBundle}await window.api.projects.save({project:{...b.project,title:'Uji acting kantor',step:3,aspectRatio:'9:16',editor:{...b.project.editor,cartoon:{...b.project.editor.cartoon,look:'daily'}}},clips:b.clips,characters:b.characters});window.api.on.job(j=>{if(j.kind==='video')console.log('OFFICE_RENDER '+j.status+' '+j.message)})})()` },
  { main: 'cartoon', file, wait: 100 },
  { js: `(async()=>{${getBundle}const a=b.assets.find(a=>a.id===b.clips[0].videoAssetId);if(!a||a.width!==1080||a.height!==1920||Math.abs(a.durationMs-9000)>50)throw Error('Native render failed');const d=await window.api.clips.cartoonDraft(b.clips[0].id);if(d.plan.shots[0].actors[0].actions.length!==2||d.plan.shots[1].activity!=='quiet')throw Error('Performance lost on save');console.log('OFFICE_UI native 1080p render, cast, actions and quiet meeting persisted')})()` },
  { js: 'location.reload()', wait: 700 },
  { js: `document.querySelector('article button').click()`, wait: 600 },
  { js: `${button('Buka klip terpilih')}.click()`, wait: 1000 },
  { js: `(async()=>{for(let i=0;i<100;i++){const slider=document.querySelector('[aria-label="Geser waktu pratinjau"]');if(slider&&!slider.disabled){const list=document.querySelector('[aria-label="Daftar shot"]');if(!list.textContent.includes('Nara')||!list.textContent.includes('mengetik')||!list.textContent.includes('mendengarkan')||!list.textContent.includes('Suasana: tenang'))throw Error('Missing action summary');if(document.documentElement.scrollWidth>innerWidth)throw Error('Horizontal overflow');if(document.querySelector('[role="alert"]'))throw Error('Preview error');slider.parentElement.parentElement.scrollIntoView({block:'center'});console.log('OFFICE_UI preview and per-character action summary fit at 1180x720');return}await new Promise(r=>setTimeout(r,100))}throw Error('Preview timed out')})()`, wait:100, shot: path.join(work, 'preview.png') },
  { js: `${button('Putar')}.click()`, wait: 750, shot: path.join(work, 'playing.png') },
  { js: `${button('Jeda')}.click()`, wait: 100 },
  { js: `${button('Tutup')}.click()`, wait: 100 },
  { js: `(async()=>{${getBundle}const job=await window.api.exporter.start(p.id,{fileName:'acting-kantor',resolution:720,fps:30,hardwareEncoding:false,burnCaptions:false,writeSrt:false,uploadKit:false,upscale:false,normalizeAudio:true,duckMusic:true,folder:${JSON.stringify(path.join(work, 'exports'))}});for(let i=0;i<1200;i++){const fresh=await window.api.projects.get(p.id),j=fresh.jobs.find(j=>j.id===job.id);if(j?.status==='failed')throw Error(j.error);if(j?.status==='done'){console.log('OFFICE_UI composition export complete '+j.message);return}await new Promise(r=>setTimeout(r,200))}throw Error('Export timed out')})()` },
  { main: 'seed', wait: 100 },
  { main: 'export', resolution: 720, hardwareEncoding: false, exportTo: path.join(work, 'demo-export'), wait: 100 },
  { js: `(async()=>{${getBundle}for(let i=0;i<1200;i++){const fresh=await window.api.projects.get(p.id),j=fresh.jobs.find(j=>j.kind==='export');if(j?.status==='failed')throw Error(j.error);if(j?.status==='done'){console.log('OFFICE_UI standard demo export complete');return}await new Promise(r=>setTimeout(r,200))}throw Error('Demo export timed out')})()` },
  { quit: true }
]
fs.writeFileSync(path.join(work, 'plan.json'), JSON.stringify(plan, null, 2))
fs.writeFileSync(path.join(work, 'bootstrap.cjs'), `const {app}=require('electron');app.setAppPath(${JSON.stringify(repo)});app.on('browser-window-created',(_e,w)=>w.setSize(1180,720));global.fetch=async()=>{throw Error('Network disabled for office performance fixture')};require(${JSON.stringify(path.join(repo, 'out/main/index.js'))});`)
fs.writeFileSync(path.join(repo, 'tmp/cartoon-performance-ui-latest.txt'), work)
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
    fs.writeFileSync(path.join(work, 'result.txt'), 'status=' + status + '\n' + log)
    console.log(log.slice(-9000))
    assert.equal(status, 0)
    assert(!log.includes('[harness] step failed'), log)
    assert(log.includes('standard demo export complete'))
    const ff = require('ffmpeg-static'), video = path.join(work, 'exports/acting-kantor.mp4')
    const decoded = spawnSync(ff, ['-hide_banner', '-i', video, '-f', 'null', '-'], { encoding: 'utf8' })
    fs.writeFileSync(path.join(work, 'validation.log'), decoded.stderr)
    assert.equal(decoded.status, 0, decoded.stderr)
    assert.match(decoded.stderr, /720x1280/); assert.match(decoded.stderr, /48000 Hz, stereo/)
    for (const [i, at] of [0.5, 2.2, 3.5, 4.6, 6.6, 8.2].entries())
      execFileSync(ff, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(at), '-i', video, '-frames:v', '1', path.join(work, `render-${i}.png`)])
    console.log('PASS native 3D performance, preview, persisted actions, speech/listeners, room policy and two MP4 exports; ' + work)
  } catch (error) { console.error(error); process.exitCode = 1 }
})
