// Real Electron/SQLite/playback/export, using temporary data and local sound fixtures only.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { spawnSync } = require('node:child_process')
const root = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(root, 'tmp/transition-sound-ui-'))
const userdata = path.join(work, 'userdata')
const ffmpeg = require('ffmpeg-static')
const bootstrap = path.join(work, 'bootstrap.cjs')
fs.writeFileSync(bootstrap, `
const {app}=require('electron');app.setAppPath(${JSON.stringify(root)});
app.on('browser-window-created',(_e,w)=>w.setSize(1180,720));
global.fetch=async()=>{throw Error('Network disabled by transition fixture')};
require(${JSON.stringify(path.join(root, 'out/main/index.js'))});
`)
const button = t => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(t)})`
const bundle = `const[p]=await window.api.projects.list(),b=await window.api.projects.get(p.id);`
const joint = `document.querySelector('button[aria-label^="Transisi dari"]')`
const track = `document.querySelectorAll('[role="button"][aria-label^="Efek suara Whoosh"]')`
const toggle = `document.querySelector('[role="switch"][aria-label="Bunyi transisi otomatis"]')`
const input = (label, value) => `(()=>{const el=document.querySelector('[aria-label=${JSON.stringify(label)}]');if(!el)throw Error('Missing input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(String(value))});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))})()`
const monitor = `(()=>{window.__soundPlays=[];const Original=window.Audio;window.Audio=function(src){const a=new Original(src),play=a.play.bind(a);a.play=()=>{window.__soundPlays.push({src:a.src,time:a.currentTime,volume:a.volume});return play()};return a}})()`
const exportVideo = name => `(async()=>{${bundle}const j=await window.api.exporter.start(p.id,{fileName:${JSON.stringify(name)},resolution:720,fps:30,hardwareEncoding:false,burnCaptions:false,writeSrt:false,uploadKit:false,upscale:false,normalizeAudio:false,duckMusic:false,folder:${JSON.stringify(path.join(work, 'exports'))}});for(let i=0;i<450;i++){const fresh=await window.api.projects.get(p.id),job=fresh.jobs.find(x=>x.id===j.id);if(job.status==='failed')throw Error(job.error);if(job.status==='done'){console.log('TRANSITION_UI exported '+${JSON.stringify(name)});return}await new Promise(r=>setTimeout(r,150))}throw Error('Export timeout')})()`
function run(name, plan) {
  for (const step of plan) if (step.js) new vm.Script(step.js)
  const planPath = path.join(work, name + '.json'), logPath = path.join(work, name + '.log')
  fs.writeFileSync(planPath, JSON.stringify(plan, null, 2))
  const env = { ...process.env, STUDIO_USER_DATA: userdata, STUDIO_CAPTURE_PLAN: planPath, STUDIO_LOG: logPath }
  delete env.ELECTRON_RUN_AS_NODE
  const r = spawnSync(require('electron'), [bootstrap], { cwd: root, env, windowsHide: true, encoding: 'utf8', timeout: 120000 })
  fs.writeFileSync(path.join(work, name + '-stderr.log'), r.stderr ?? '')
  const log = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : ''
  console.log(log)
  if (r.error) throw r.error
  assert.equal(r.status, 0, r.stderr)
  assert(!log.includes('[harness]'), log)
  return log
}
fs.writeFileSync(path.join(root, 'tmp/transition-sound-ui-latest.txt'), work)
console.log(work)
const first = run('builtin', [
  { main: 'seed', wait: 100 },
  { js: `(async()=>{${bundle}await window.api.projects.save({project:{...b.project,step:4,aspectRatio:'16:9',editor:{...b.project.editor,captionStyle:'none',musicAssetId:null,soundEffects:[],motionSound:{}}},characters:b.characters,clips:b.clips.slice(0,3).map((c,i)=>({...c,durationMs:1500,voiceInMs:0,voiceOutMs:0,narration:'',transition:i===0?'slideleft':i===1?'zoomin':'cut',transitionMs:400,cameraPreset:'static'}))});console.log('TRANSITION_UI image-only project prepared')})()`, wait: 100 },
  { js: exportVideo('transition-builtin'), wait: 100 },
  { js: 'location.reload()', wait: 800 },
  { js: monitor, wait: 0 },
  { js: `document.querySelector('article button').click()`, wait: 800 },
  { js: `(()=>{if(${track}.length!==2)throw Error('Still transitions missing from track');console.log('TRANSITION_UI two auto whooshes on an image-only timeline');${joint}.click()})()`, wait: 1500 },
  { js: `(()=>{if(!window.__soundPlays.some(a=>a.src.includes('motion-whoosh.wav')))throw Error('Audition is silent');const controls=document.querySelector('[data-testid="editor-playback-controls"]');if(!controls.textContent.includes('00:00'))throw Error('Audition moved playhead');if(!${toggle}||${toggle}.getAttribute('aria-checked')!=='true')throw Error('Missing enabled transition control');${toggle}.scrollIntoView({block:'center'});console.log('TRANSITION_UI audition sounds without moving the playhead')})()`, shot: path.join(work, 'transition-panel.png'), wait: 100 },
  { js: `${toggle}.click()`, wait: 1100 },
  { js: `(()=>{if(${track}.length!==0)throw Error('Transition mute did not remove sounds');window.__silentAt=window.__soundPlays.length;console.log('TRANSITION_UI transition switch mutes generated effects')})()`, wait: 2000 },
  { js: `(()=>{if(window.__soundPlays.length!==window.__silentAt)throw Error('Muted audition still plays');${toggle}.click()})()`, wait: 300 },
  { js: `[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith('PudarTenang')).click()`, wait: 150 },
  { js: `(()=>{if(${track}.length!==1)throw Error('Fade should be quiet');[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith('Geser ke kiriPindah')).click();console.log('TRANSITION_UI changing the visual transition updates its sound')})()`, wait: 150 },
  { js: `${button('Musik')}.click()`, wait: 150 },
  { click: { selector: '[role="button"][aria-label^="Efek suara Whoosh"]' }, wait: 150 },
  { js: input('Volume efek suara', -28), wait: 1700 },
  { js: `(async()=>{${bundle}const key='transition:'+b.clips[0].id+':'+b.clips[1].id;if(b.project.editor.motionSound.edits?.[key]?.volumeDb!==-28)throw Error('Joint volume not saved');const copy=await window.api.projects.duplicate(p.id),d=await window.api.projects.get(copy.id),newKey='transition:'+d.clips[0].id+':'+d.clips[1].id;if(d.project.editor.motionSound.edits[newKey]?.volumeDb!==-28||d.project.editor.motionSound.edits[key])throw Error('Duplicate lost or misapplied transition edits');await window.api.projects.remove(copy.id);console.log('TRANSITION_UI per-joint edits save and remap on project duplication')})()`, wait: 100 },
  { js: `document.querySelector('[role="switch"][aria-label="Efek suara otomatis"]').click()`, wait: 100 },
  { js: `${joint}.click()`, wait: 100 },
  { js: `(()=>{if(!${toggle}.disabled||${track}.length)throw Error('Master mute not respected');console.log('TRANSITION_UI master mute disables transition control');${button('Musik')}.click()})()`, wait: 100 },
  { js: `document.querySelector('[role="switch"][aria-label="Efek suara otomatis"]').click()`, wait: 1700 },
  { quit: true }
])
assert(first.includes('TRANSITION_UI master mute disables transition control'))
// A second launch exercises a newly filled library and persistence of the first launch's edits.
const library = path.join(userdata, 'sound-library/transisi/whoosh')
fs.mkdirSync(library, { recursive: true })
const generated = spawnSync(ffmpeg, ['-v','error','-y','-f','lavfi','-i','sine=frequency=600:duration=0.6','-af','afade=t=out:st=0.5:d=0.1',path.join(library,'fixture.wav')], { windowsHide:true, encoding:'utf8' })
assert.equal(generated.status, 0, generated.stderr)
const second = run('library', [
  { js: monitor, wait: 0 },
  { js: `document.querySelector('article button').click()`, wait: 1200 },
  { js: `(async()=>{${bundle}if(!b.assets.some(a=>a.meta.motionSoundSource&&!a.meta.motionSoundRetired))throw Error('Library not prepared');if(${track}.length!==2)throw Error('Auto track missing after reopen');console.log('TRANSITION_UI new library file replaces built-in sound after reopening');document.querySelector('[aria-label="Putar"]').click()})()`, wait: 2200 },
  { js: `(()=>{if(!window.__soundPlays.some(a=>a.src.includes('lib-')))throw Error('Normal playback did not use library sound');document.querySelector('[aria-label="Jeda"]').click();console.log('TRANSITION_UI normal playback plays library transition audio')})()`, shot: path.join(work, 'library-playback.png'), wait: 100 },
  { js: exportVideo('transition-library'), wait: 100 },
  { quit: true }
])
assert(second.includes('TRANSITION_UI exported transition-library'))
for (const name of ['transition-builtin','transition-library']) {
  const file = path.join(work,'exports',name+'.mp4')
  const probe = spawnSync(ffmpeg,['-hide_banner','-i',file,'-f','null','-'],{windowsHide:true,encoding:'utf8'})
  assert.equal(probe.status,0,probe.stderr)
  assert(probe.stderr.includes('1280x720') && probe.stderr.includes('Audio: aac'))
  const decoded = spawnSync(ffmpeg,['-v','error','-i',file,'-map','0:a:0','-ar','48000','-ac','1','-f','f32le','-'],{windowsHide:true,maxBuffer:4*1024*1024})
  assert.equal(decoded.status,0)
  assert(Math.abs(decoded.stdout.length/4/48000-4.5)<0.06,'audio duration matches the 4.5-second video')
  const rms = (from,to) => {
    let sum=0,count=0
    for(let i=Math.round(from*48000);i<Math.round(to*48000);i++){const v=decoded.stdout.readFloatLE(i*4);sum+=v*v;count++}
    return Math.sqrt(sum/count)
  }
  assert(rms(.5,.9)<0.0001,'silence before first joint')
  assert(rms(1.6,1.85)>0.0005,'audible first transition')
  assert(rms(3.1,3.35)>0.0005,'audible second transition')
  assert(rms(3.7,4.2)<0.0001,'silence after transition')
  console.log('TRANSITION_UI verified exported audio timing and duration: '+name)
}
const frame = spawnSync(ffmpeg,['-v','error','-y','-ss','1.7','-i',path.join(work,'exports/transition-library.mp4'),'-frames:v','1',path.join(work,'export-frame.png')],{windowsHide:true,encoding:'utf8'})
assert.equal(frame.status,0,frame.stderr)
console.log('TRANSITION_UI playback, audition, mute, persistence, duplication and both MP4 exports passed without network')
