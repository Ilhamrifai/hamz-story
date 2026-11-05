// Exercises existing-draft recovery, undo, autosave and real MP4 rendering without live AI or user-data writes.
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { spawnSync, execFileSync } = require('node:child_process')
const repo = path.resolve(__dirname, '..')
const sceneArg = process.argv.indexOf('--scene')
const scene = sceneArg < 0 ? require('./fixtures/misframed-scene.cjs')() : JSON.parse(fs.readFileSync(process.argv[sceneArg + 1], 'utf8'))
const adaptedDuration = Math.round((scene.duration + 2.856) * 1000) / 1000
const work = fs.mkdtempSync(path.join(repo, 'tmp/motion-framing-ui-'))
const userdata = path.join(work, 'userdata')
fs.mkdirSync(userdata)
fs.writeFileSync(path.join(work, 'bootstrap.cjs'), `
const {app}=require('electron');app.setAppPath(${JSON.stringify(repo)});
app.on('browser-window-created',(_e,w)=>{if(!app.fixtureWindow){app.fixtureWindow=w;w.setSize(1180,720)}});
const scene=${JSON.stringify(scene)};let outlines=0,batches=0;
global.fetch=async(url,init={})=>{
 if(new URL(url).origin!=='https://api.anthropic.com')throw Error('Network disabled in framing fixture');
 if(!init.body)return new Response(JSON.stringify({data:[{id:'claude-framing-fixture'}]}));
 const body=JSON.parse(init.body),schema=body.output_config.format.schema,c=JSON.parse(body.messages[0].content);
 let result;if(schema.properties.palette){outlines++;result={title:scene.title,background:scene.background,palette:['#8ED1F5','#2E8FD0','#D8433A'],visualDesign:'Original regression vectors with stable palette and geometry.',composition:'An intentionally uncompensated camera and nested object pivot for regression.',layers:scene.layers.map(l=>({id:l.id,name:l.name,parentId:l.parentId,description:'Illustration and keyframes for regression.'}))}}
 else{batches++;result={layers:c.requestedLayers.map(l=>scene.layers.find(s=>s.id===l.id))}}
 return new Response(JSON.stringify({content:[{type:'text',text:JSON.stringify(result)}],stop_reason:'end_turn'}));
};app.on('will-quit',()=>console.log('FRAMING_COUNTS '+JSON.stringify({outlines,batches})));
require(${JSON.stringify(path.join(repo, 'out/main/index.js'))});
`)
const button = text => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)})`
const bundle = `const[p]=await window.api.projects.list(),b=await window.api.projects.get(p.id);`
const panel = `document.querySelector('[aria-label="Layer dan keyframe animasi"]')`
const seek = value => `(()=>{const el=document.querySelector('[aria-label="Waktu pratinjau animasi"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(String(value))});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))})()`
const plan = [
  { main: 'seed', wait: 100 },
  { main: 'key', provider: 'anthropic', wait: 100 },
  { js: `(async()=>{const s=await window.api.settings.get();await window.api.settings.set({llmProvider:'anthropic',llmModels:{...s.llmModels,anthropic:'claude-framing-fixture'}});${bundle}await window.api.projects.save({project:{...b.project,title:'Uji framing motion',step:3,aspectRatio:'9:16',editor:{...b.project.editor,explainer:{style:'cutout',scenes:3}}},characters:b.characters,clips:b.clips.map((c,i)=>i?c:{...c,audioAssetId:null,durationMs:${scene.duration * 1000},title:${JSON.stringify(scene.title)}})});const d=await window.api.story.animationPlan(b.clips[0].id,'');if(d.scene.layers[0].transform.x===0)throw Error('New plan pivot not repaired');await window.api.clips.saveAnimationDraft(b.clips[0].id,{...d,scene:${JSON.stringify(scene)}});console.log('FRAMING_UI new plan repaired; existing broken draft staged for recovery test')})()`, wait: 200 },
  { js: `(async()=>{${bundle}const audio=b.assets.find(a=>a.kind==='audio'&&a.clipId===b.clips[0].id);if(!audio)throw Error('Seed narration absent');await window.api.projects.save({project:b.project,characters:b.characters,clips:b.clips.map((c,i)=>i?c:{...c,durationMs:${adaptedDuration * 1000},audioAssetId:audio.id,motionType:'camera',videoPrompt:'Updated camera direction after narration'})});const d=await window.api.clips.animationDraft(b.clips[0].id);if(!d.stale||!d.canAdapt)throw Error('Voice timing change not reusable');console.log('FRAMING_UI narration makes draft stale but locally reusable')})()`, wait: 200 },
  { js: 'location.reload()', wait: 800 },
  { js: 'document.querySelector("article button").click()', wait: 700 },
  { js: `${button('Animasi kode')}.click()`, wait: 300 },
  { js: `(()=>{if(!${button('Rapikan framing')}||${button('Rapikan framing')}.disabled)throw Error('Stale draft repair locked');if(!${panel}.textContent.includes('waktu keyframe disesuaikan'))throw Error('Retiming guidance absent');${panel}.scrollIntoView({block:'start'});console.log('FRAMING_UI misplaced pivot detected; stale draft repair remains enabled')})()`, shot: path.join(work, 'before.png') },
  { js: `${button('Rapikan framing')}.click()`, wait: 850 },
  { js: `(async()=>{${bundle}const d=await window.api.clips.animationDraft(b.clips[0].id);if(d.scene.layers[0].transform.x!==500||d.scene.layers[0].transform.y!==860)throw Error('Camera not repaired');if(d.stale||Math.abs(d.scene.duration-${adaptedDuration})>.0001)throw Error('Duration not adopted');if(!${button('Urungkan framing')})throw Error('Undo unavailable');console.log('FRAMING_UI local repair adopts current narration duration and revision; undo available')})()` },
  { js: `${button('Urungkan framing')}.click()`, wait: 850 },
  { js: `(async()=>{${bundle}const d=await window.api.clips.animationDraft(b.clips[0].id);if(d.scene.layers[0].transform.x!==0||d.stale||Math.abs(d.scene.duration-${adaptedDuration})>.0001)throw Error('Undo failed or lost retiming');${button('Rapikan framing')}.click();console.log('FRAMING_UI undo restores original pivot while preserving adapted timing')})()`, wait: 850 },
  { js: seek(3), wait: 200 },
  { js: `(()=>{const c=document.querySelector('[aria-label="Pratinjau layer animasi"]');if(!c.getContext('2d').getImageData(0,0,1,1).data[3])throw Error('Canvas empty');${panel}.scrollIntoView({block:'start'});if(document.documentElement.scrollWidth>innerWidth)throw Error('Overflow');console.log('FRAMING_UI corrected Canvas composition at 3 seconds')})()`, shot: path.join(work, 'after.png') },
  { js: `${button('Putar')}.click()`, wait: 600 },
  { js: `(()=>{if(Number(document.querySelector('[aria-label="Waktu pratinjau animasi"]').value)<=3.2)throw Error('Preview did not play');${button('Jeda')}.click();${button('Buat animasi')}.click()})()`, wait: 250 },
  { js: `(async()=>{${bundle}for(let i=0;i<650;i++){const fresh=await window.api.projects.get(p.id),j=fresh.jobs.find(j=>j.provider==='animation');if(j?.status==='failed')throw Error(j.error);if(j?.status==='done'){const a=fresh.assets.find(a=>a.id===fresh.clips[0].videoAssetId);if(!a?.meta.animationPoster)throw Error('Poster missing');console.log('FRAMING_VIDEO '+JSON.stringify({projectId:p.id,path:a.localPath}));console.log('FRAMING_UI real corrected MP4 attached with no extra AI requests');return}await new Promise(r=>setTimeout(r,200))}throw Error('Render timeout')})()`, wait: 200, shot: path.join(work, 'rendered.png') },
  { quit: true }
]
for (const step of plan) if (step.js) new vm.Script(step.js)
fs.writeFileSync(path.join(work, 'plan.json'), JSON.stringify(plan, null, 2))
fs.writeFileSync(path.join(repo, 'tmp/motion-framing-ui-latest.txt'), work)
const env = { ...process.env, STUDIO_USER_DATA: userdata, STUDIO_CAPTURE_PLAN: path.join(work, 'plan.json'), STUDIO_LOG: path.join(work, 'ui.log') }
delete env.ELECTRON_RUN_AS_NODE
const result = spawnSync(require('electron'), [path.join(work, 'bootstrap.cjs')], { cwd: repo, env, windowsHide: true, encoding: 'utf8', timeout: 155000 })
fs.writeFileSync(path.join(work, 'stdout.log'), result.stdout ?? '')
fs.writeFileSync(path.join(work, 'stderr.log'), result.stderr ?? '')
const log = fs.existsSync(path.join(work, 'ui.log')) ? fs.readFileSync(path.join(work, 'ui.log'), 'utf8') : ''
console.log(work); console.log(log); console.log(result.stdout)
if (result.error) throw result.error
if (result.status !== 0 || log.includes('[harness]') || !log.includes('FRAMING_UI real corrected MP4 attached') || !result.stdout.includes('"outlines":1,"batches":' + Math.ceil(scene.layers.length / 3))) {
  console.error(result.stderr); process.exitCode = 1
} else {
  const video = JSON.parse(log.match(/FRAMING_VIDEO (.+)/)[1])
  const source = path.join(userdata, 'projects', video.projectId, video.path)
  fs.copyFileSync(source, path.join(work, 'corrected.mp4'))
  const ffmpeg = require('ffmpeg-static')
  const probe = spawnSync(ffmpeg, ['-hide_banner', '-i', source, '-f', 'null', '-'], { windowsHide: true, encoding: 'utf8' })
  if (probe.status !== 0 || !probe.stderr.includes('1080x1920')) throw Error('Corrected MP4 decode failed: ' + probe.stderr)
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', source, '-vf', 'fps=1/3,scale=180:320,tile=6x1', '-frames:v', '1', path.join(work, 'frames.png')], { windowsHide: true })
  console.log('FRAMING_UI decoded 1080x1920 MP4 and extracted a six-frame contact sheet')
}
