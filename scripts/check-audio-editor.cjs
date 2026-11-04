const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { execFileSync, spawnSync } = require('node:child_process')
const repo = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(repo, 'tmp', 'audio-editor-'))
const userdata = path.join(work, 'userdata')
fs.mkdirSync(userdata)
const effect = path.join(work, 'bubble.wav')
execFileSync(require('ffmpeg-static'), ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=880:duration=4', '-c:a', 'pcm_s16le', effect], { windowsHide: true })
fs.writeFileSync(path.join(work, 'bootstrap.cjs'), `
const {app,dialog}=require('electron');app.setAppPath(${JSON.stringify(repo)});
app.on('browser-window-created',(_e,w)=>w.setSize(1180,720));
let picks=0;dialog.showOpenDialog=async()=>++picks===1?{canceled:true,filePaths:[]}:{canceled:false,filePaths:[${JSON.stringify(effect)}]};
global.fetch=async()=>{throw Error('Network disabled for audio editor fixture')};
require(${JSON.stringify(path.join(repo, 'out/main/index.js'))});
`)
const button = text => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)})`
const input = (label, value) => `(()=>{const el=document.querySelector('[aria-label=${JSON.stringify(label)}]');if(!el)throw Error('Missing input '+${JSON.stringify(label)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(String(value))});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))})()`
const bundle = `const [p]=await window.api.projects.list(),b=await window.api.projects.get(p.id);`
const plan = [
  { main: 'seed', wait: 100 },
  { js: `(async()=>{${bundle}await window.api.projects.save({project:{...b.project,step:4,aspectRatio:'9:16',editor:{...b.project.editor,captionStyle:'none'}},clips:b.clips,characters:b.characters})})()`, wait: 100 },
  { js: 'location.reload()', wait: 800 },
  { js: `(()=>{window.audioFixture=[];const Original=window.Audio;window.Audio=function(src){const a=new Original(src);window.audioFixture.push(a);return a};document.querySelector('article button').click()})()`, wait: 800 },
  { js: `${button('Musik')}.click()`, wait: 150 },
  { js: `${button('Tambah efek suara')}.click()`, wait: 350 },
  { js: `(async()=>{${bundle}if(b.project.editor.soundEffects?.length)throw Error('Canceled picker changed project');console.log('AUDIO_UI canceled picker preserves project')})()` },
  { js: `${button('Tambah efek suara')}.click()`, wait: 1200 },
  { js: `(async()=>{const [p]=await window.api.projects.list();let b;for(let i=0;i<50;i++){b=await window.api.projects.get(p.id);if(b.project.editor.soundEffects?.length===1)break;await new Promise(r=>setTimeout(r,100))}const e=b.project.editor.soundEffects;if(e?.length!==1)throw Error('Effect not added');const a=b.assets.find(a=>a.id===e[0].assetId);if(a.kind!=='audio'||a.meta.soundEffect!==true||a.durationMs!==4000)throw Error('Wrong effect asset');if(!document.querySelector('[aria-label^="Efek suara bubble"]'))throw Error('Missing timeline item');console.log('AUDIO_UI native picker imports non-looping audio into its own track')})()`, shot: path.join(work, 'effects-added.png') },
  { js: input('Mulai di video (dtk)', 2), wait: 100 },
  { js: input('Mulai di file (dtk)', .5), wait: 100 },
  { js: input('Durasi efek (dtk)', 1.8), wait: 100 },
  { js: input('Volume efek suara', -16), wait: 100 },
  { js: input('Fade masuk efek', 150), wait: 100 },
  { js: input('Fade keluar efek', 300), wait: 1200 },
  { js: `(async()=>{${bundle}const e=b.project.editor.soundEffects[0];if(e.startMs!==2000||e.inMs!==500||e.durationMs!==1800||e.volumeDb!==-16||e.fadeInMs!==150||e.fadeOutMs!==300)throw Error('Effect fields did not persist '+JSON.stringify(e));console.log('AUDIO_UI effect timing, gain, and fades saved')})()` },
  { js: `${button('Duplikat')}.click()`, wait: 1200 },
  { js: `(async()=>{${bundle}const effects=b.project.editor.soundEffects;if(effects.length!==2||effects[0].id===effects[1].id||effects[0].assetId!==effects[1].assetId)throw Error('Duplicate did not reuse the source');console.log('AUDIO_UI duplicate reuses the audio asset with independent timing')})()` },
  { js: input('Mulai di video (dtk)', 2.5), wait: 1200 },
  { js: `(()=>{const els=[...document.querySelectorAll('[role="button"][aria-label^="Efek suara bubble"]')];if(els.length!==2||Math.abs(els[0].getBoundingClientRect().top-els[1].getBoundingClientRect().top)<20)throw Error('Overlapping effects cover each other');console.log('AUDIO_UI overlaps get separate lanes');if(document.documentElement.scrollWidth>innerWidth)throw Error('Horizontal overflow at 1180px');const frame=document.querySelector('[data-testid="editor-preview-frame"]').getBoundingClientRect(),controls=document.querySelector('[data-testid="editor-playback-controls"]'),stage=controls.parentElement.getBoundingClientRect();if(Math.abs(frame.width/frame.height-9/16)>.01||controls.getBoundingClientRect().bottom>stage.bottom)throw Error('Portrait preview or playback controls clipped');console.log('AUDIO_UI preview preserves aspect ratio and controls fit at 1180x720')})()`, shot: path.join(work, 'effects-overlap-1180.png') },
  { drag: { selector: '[role="button"][aria-label^="Efek suara bubble"][aria-pressed="true"]', dx: 55 }, wait: 1200 },
  { js: `(async()=>{${bundle}const e=b.project.editor.soundEffects[1];if(e.startMs<=2500||e.inMs!==500||e.durationMs!==1800)throw Error('Move altered trim or did not move');console.log('AUDIO_UI real pointer drag moves effect without shifting source')})()` },
  { drag: { selector: '[role="button"][aria-label^="Efek suara bubble"][aria-pressed="true"] [title="Tarik untuk mengatur akhir efek suara"]', dx: -25 }, wait: 1200 },
  { js: `(async()=>{${bundle}const e=b.project.editor.soundEffects[1];if(e.durationMs>=1800||e.inMs!==500)throw Error('Right trim failed');console.log('AUDIO_UI real edge drag trims effect')})()` },
  { js: input('Mulai di video (dtk)', 2.5), wait: 150 },
  { js: input('Durasi efek (dtk)', 1.8), wait: 150 },
  { js: `${button('Putar dari efek')}.click()`, wait: 350 },
  { key: 'Space', wait: 200 },
  { js: `(()=>{if(!window.audioFixture.some(a=>a.src.includes('sound-effects')))throw Error('Effect never entered playback engine');if(!${button('Potong')}||${button('Potong')}.disabled)throw Error('Split unavailable inside effect');${button('Potong')}.click()})()`, wait: 1200 },
  { js: `(async()=>{${bundle}if(b.project.editor.soundEffects.length!==3||b.clips.length!==4)throw Error('Split cut a scene instead of the selected effect');console.log('AUDIO_UI split affects only selected effect, leaving scene and narration intact')})()` },
  { js: `document.querySelector('[role="button"][aria-label^="Efek suara bubble"][aria-pressed="true"]').focus()` },
  { key: 'Delete', wait: 1200 },
  { js: `(async()=>{${bundle}if(b.project.editor.soundEffects.length!==2||b.clips.length!==4)throw Error('Delete removed wrong timeline item');console.log('AUDIO_UI Delete removes selected effect only')})()` },
  { js: `${button('Pilih musik')}.click()`, wait: 100 },
  { js: input('Fade masuk musik', 600), wait: 150 },
  { js: input('Fade keluar musik', 1500), wait: 1200 },
  { js: `(async()=>{${bundle}if(b.project.editor.musicFadeInMs!==600||b.project.editor.musicFadeOutMs!==1500)throw Error('Music fades not saved');const copy=await window.api.projects.duplicate(p.id),d=await window.api.projects.get(copy.id);if(d.project.editor.soundEffects.length!==2||d.project.editor.soundEffects.some(e=>!d.assets.some(a=>a.id===e.assetId&&a.projectId===d.project.id))||d.project.editor.soundEffects[0].assetId===b.project.editor.soundEffects[0].assetId)throw Error('Duplicate kept foreign asset IDs');await window.api.projects.remove(copy.id);console.log('AUDIO_UI music fades persist and project duplication remaps effect assets')})()`, shot: path.join(work, 'music-fades-1180.png') },
  { js: 'location.reload()', wait: 850 },
  { js: `document.querySelector('article button').click()`, wait: 700 },
  { js: `${button('Musik')}.click()`, wait: 150 },
  { js: `(async()=>{${bundle}if(b.project.editor.soundEffects.length!==2||Number(document.querySelector('[aria-label="Fade masuk musik"]').value)!==600||Number(document.querySelector('[aria-label="Fade keluar musik"]').value)!==1500)throw Error('Audio settings lost after reopen');console.log('AUDIO_UI effects and music fades survive reopening')})()`, shot: path.join(work, 'audio-reopened.png') },
  { js: `(async()=>{${bundle}const job=await window.api.exporter.start(p.id,{fileName:'audio-editor',resolution:720,fps:30,hardwareEncoding:false,burnCaptions:false,writeSrt:false,uploadKit:false,upscale:false,normalizeAudio:false,duckMusic:true,folder:${JSON.stringify(path.join(work, 'exports'))}});for(let i=0;i<450;i++){await new Promise(r=>setTimeout(r,200));const fresh=await window.api.projects.get(p.id),j=fresh.jobs.find(j=>j.id===job.id);if(j?.status==='failed')throw Error(j.error);if(j?.status==='done'){console.log('AUDIO_UI export complete '+j.message);return}}throw Error('Export timed out')})()`, wait: 200 },
  { quit: true }
]
for (const step of plan) if (step.js) new vm.Script(step.js)
fs.writeFileSync(path.join(work, 'plan.json'), JSON.stringify(plan, null, 2))
fs.writeFileSync(path.join(repo, 'tmp', 'audio-editor-latest.txt'), work)
const env = { ...process.env, STUDIO_USER_DATA: userdata, STUDIO_CAPTURE_PLAN: path.join(work, 'plan.json'), STUDIO_LOG: path.join(work, 'ui.log') }
delete env.ELECTRON_RUN_AS_NODE
console.log(work)
const result = spawnSync(require('electron'), [path.join(work, 'bootstrap.cjs')], { cwd: repo, env, windowsHide: true, encoding: 'utf8', timeout: 160000 })
fs.writeFileSync(path.join(work, 'stdout.log'), result.stdout ?? '')
fs.writeFileSync(path.join(work, 'stderr.log'), result.stderr ?? '')
const log = fs.existsSync(path.join(work, 'ui.log')) ? fs.readFileSync(path.join(work, 'ui.log'), 'utf8') : ''
console.log(log)
if (result.error) throw result.error
if (result.status !== 0 || log.includes('[harness]') || !log.includes('AUDIO_UI export complete')) process.exitCode = 1
else {
  const video = path.join(work, 'exports', 'audio-editor.mp4')
  const probe = spawnSync(require('ffmpeg-static'), ['-hide_banner', '-i', video, '-f', 'null', '-'], { encoding: 'utf8', windowsHide: true })
  if (probe.status !== 0 || !probe.stderr.includes('Audio: aac') || !probe.stderr.includes('720x1280')) throw Error('Export invalid: ' + probe.stderr)
  console.log('PASS real Electron audio editor interactions, persistence, and portrait MP4 export')
}
