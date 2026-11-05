// Real Electron/IPC/Canvas with a fake Claude endpoint and an isolated user-data folder.
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { spawnSync } = require('node:child_process')
const repo = path.resolve(__dirname, '..')
fs.mkdirSync(path.join(repo, 'tmp'), { recursive: true })
const work = fs.mkdtempSync(path.join(repo, 'tmp/motion-planner-ui-'))
const userdata = path.join(work, 'userdata')
fs.mkdirSync(userdata)
fs.writeFileSync(path.join(work, 'bootstrap.cjs'), `
const {app}=require('electron');app.setAppPath(${JSON.stringify(repo)});
app.on('browser-window-created',(_e,w)=>w.setSize(1180,720));
const motionPlan=require(${JSON.stringify(path.join(repo, 'scripts/fixtures/motion-plan.cjs'))});
let outlines=0,batches=0,failed=false,completed=[];
global.fetch=async(url,init={})=>{
  if(new URL(url).origin!=='https://api.anthropic.com')throw Error('Network disabled by motion fixture');
  if(!init.body)return new Response(JSON.stringify({data:[{id:'claude-motion-fixture'}]}));
  const body=JSON.parse(init.body),schema=body.output_config.format.schema;
  const name=schema.properties.palette?'motion_scene_outline':'motion_scene_layers';
  const prompt=body.messages[0].content,context=JSON.parse(prompt);
  if(context.duration!==60)throw Error('Unexpected clip duration');
  if(name==='motion_scene_outline'){outlines++;await new Promise(r=>setTimeout(r,200))}
  else{
    batches++;await new Promise(r=>setTimeout(r,1200));
    if(batches===2&&!failed){failed=true;return new Response(JSON.stringify({error:{message:'Fixture rate limit'}}),{status:429})}
    const ids=context.requestedLayers.map(l=>l.id);
    if(ids.some(id=>completed.includes(id)))throw Error('Completed layers requested again');
    completed.push(...ids);
  }
  const result=motionPlan({name,prompt});
  return new Response(JSON.stringify({content:[{type:'text',text:JSON.stringify(result)}],stop_reason:'end_turn'}));
};
app.on('will-quit',()=>console.log('MOTION_COUNTS '+JSON.stringify({outlines,batches,failed,layers:completed.length})));
require(${JSON.stringify(path.join(repo, 'out/main/index.js'))});
`)
const button = text => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)})`
const open = `(()=>{const b=${button('Animasi kode')};if(!b)throw Error('Missing animation button');b.scrollIntoView({block:'center'});b.click()})()`
const panel = `document.querySelector('[aria-label="Layer dan keyframe animasi"]')`
const direction = 'Penampang tanah dan akar; satu objek dengan tiga tahap penjelasan selama satu menit.'
const plan = [
  { main: 'seed', wait: 100 },
  { main: 'key', provider: 'anthropic', wait: 100 },
  { js: `(async()=>{const s=await window.api.settings.get();await window.api.settings.set({llmProvider:'anthropic',llmModels:{...s.llmModels,anthropic:'claude-motion-fixture'}});const[p]=await window.api.projects.list(),b=await window.api.projects.get(p.id);await window.api.projects.save({project:{...b.project,step:3,aspectRatio:'9:16',editor:{...b.project.editor,explainer:{style:'cutout',scenes:2}}},characters:b.characters,clips:b.clips.map(c=>({...c,audioAssetId:null,durationMs:60000,narration:'Akar tumbuh di bawah tanah. Cabangnya menjangkau bagian tanah yang lain. Ini adalah ilustrasi proses pertumbuhan akar.'}))})})()`, wait: 200 },
  { js: 'location.reload()', wait: 800 },
  { js: 'document.querySelector("article button").click()', wait: 800 },
  { js: open, wait: 200 },
  { js: `(()=>{const el=document.querySelector('[aria-label="Arahan animasi"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(direction)});el.dispatchEvent(new Event('input',{bubbles:true}))})()`, wait: 100 },
  { js: `${button('Susun rencana layer')}.click()`, wait: 100 },
  { js: `(async()=>{for(let i=0;i<100;i++){const p=document.querySelector('[aria-label="Layer selesai"]');if(p?.value===3){${panel}.scrollIntoView({block:'start'});console.log('MOTION_UI progress shows 3/11 completed layers and elapsed time');return}await new Promise(r=>setTimeout(r,50))}throw Error('Live progress absent')})()`, shot: path.join(work, 'progress.png') },
  { js: `(async()=>{for(let i=0;i<100;i++){const p=${panel};if(p?.querySelector('[role="alert"]')){if(!p.textContent.includes('Tahap yang selesai tersimpan'))throw Error('Resume guidance absent');if(document.querySelector('[aria-label="Arahan animasi"]').value!==${JSON.stringify(direction)})throw Error('Direction lost');console.log('MOTION_UI failed batch stops; saved progress and direction remain');return}await new Promise(r=>setTimeout(r,50))}throw Error('Failure absent')})()`, shot: path.join(work, 'failure.png') },
  { js: 'location.reload()', wait: 800 },
  { js: 'document.querySelector("article button").click()', wait: 700 },
  { js: open, wait: 200 },
  { js: `(()=>{if(document.querySelector('[aria-label="Arahan animasi"]').value!==${JSON.stringify(direction)})throw Error('Direction lost after reopen');${button('Susun rencana layer')}.click()})()`, wait: 100 },
  { js: `(async()=>{for(let i=0;i<150;i++){if(document.querySelector('[aria-label="Pratinjau layer animasi"]')){const[p]=await window.api.projects.list(),b=await window.api.projects.get(p.id),d=await window.api.clips.animationDraft(b.clips[0].id);if(d.scene.duration!==60||d.scene.layers.length!==11||d.stale||d.direction!==${JSON.stringify(direction)})throw Error('Final draft invalid');const c=document.querySelector('canvas[aria-label="Pratinjau layer animasi"]');if(!c.getContext('2d').getImageData(0,0,1,1).data[3])throw Error('Canvas empty');${panel}.scrollIntoView({block:'start'});if(document.documentElement.scrollWidth>innerWidth)throw Error('Horizontal overflow');console.log('MOTION_UI resumed after reload; 60-second draft and Canvas ready');return}await new Promise(r=>setTimeout(r,75))}throw Error('Resume timed out')})()`, shot: path.join(work, 'resumed.png') },
  { js: `(()=>{const input=document.querySelector('[aria-label="Posisi X"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'12');input.dispatchEvent(new Event('input',{bubbles:true}))})()`, wait: 850 },
  { js: `(async()=>{const[p]=await window.api.projects.list(),b=await window.api.projects.get(p.id),d=await window.api.clips.animationDraft(b.clips[0].id);if(d.scene.layers[0].transform.x!==12)throw Error('Edit lost');console.log('MOTION_UI resumed plan remains editable and auto-saves')})()` },
  { quit: true }
]
for (const step of plan) if (step.js) new vm.Script(step.js)
fs.writeFileSync(path.join(work, 'plan.json'), JSON.stringify(plan, null, 2))
fs.writeFileSync(path.join(repo, 'tmp/motion-planner-ui-latest.txt'), work)
const env = { ...process.env, STUDIO_USER_DATA: userdata, STUDIO_CAPTURE_PLAN: path.join(work, 'plan.json'), STUDIO_LOG: path.join(work, 'ui.log') }
delete env.ELECTRON_RUN_AS_NODE
const result = spawnSync(require('electron'), [path.join(work, 'bootstrap.cjs')], { cwd: repo, env, windowsHide: true, encoding: 'utf8', timeout: 65000 })
fs.writeFileSync(path.join(work, 'stdout.log'), result.stdout ?? '')
fs.writeFileSync(path.join(work, 'stderr.log'), result.stderr ?? '')
const log = fs.existsSync(path.join(work, 'ui.log')) ? fs.readFileSync(path.join(work, 'ui.log'), 'utf8') : ''
console.log(work); console.log(log); console.log(result.stdout)
if (result.error) throw result.error
if (result.status !== 0 || log.includes('[harness]') || !log.includes('MOTION_UI resumed plan remains editable') || !result.stdout.includes('"outlines":1,"batches":5,"failed":true,"layers":11')) {
  console.error(result.stderr); process.exitCode = 1
}
