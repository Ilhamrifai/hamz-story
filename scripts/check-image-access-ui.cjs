// Real Electron/IPC with a refusing image endpoint; no real accounts or provider requests.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const repo = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(repo, 'tmp/image-access-ui-'))
const button = text => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)})`
fs.writeFileSync(path.join(work, 'bootstrap.cjs'), `
const {app}=require('electron');app.setAppPath(${JSON.stringify(repo)});
app.on('browser-window-created',(_e,w)=>w.setSize(1180,720));
let generations=0;
global.fetch=async(url,init={})=>{
 if(!String(url).startsWith('http://localhost:20128/v1/'))throw Error('Unexpected network request');
 if(init.method==='POST'){
  if(JSON.parse(init.body).model==='bang-story-key-check')return Response.json({detail:'unknown model'},{status:400});
  generations++;return Response.json({error:{message:'[codex/gpt-image-2.5] No account entitled to image generation (ChatGPT Free plans are not supported) (reset after 27s)'}},{status:403});
 }
 if(String(url).includes('/models/info'))return Response.json({name:'Fixture image',capabilities:[]});
 return Response.json({data:[{id:'codex/gpt-image-2.5'}]});
};
app.on('will-quit',()=>require('node:fs').writeFileSync(${JSON.stringify(path.join(work, 'requests.json'))},JSON.stringify({generations})));
require(${JSON.stringify(path.join(repo, 'out/main/index.js'))});
`)
const bundle = `const[p]=await window.api.projects.list(),b=await window.api.projects.get(p.id),c=b.clips[0];`
const plan = [
  { main: 'seed', wait: 100 },
  { js: `(async()=>{${bundle}await window.api.projects.save({project:{...b.project,step:3,aspectRatio:'9:16'},characters:[],clips:b.clips.map(c=>({...c,characterIds:[]}))});await window.api.settings.setImageEndpoint('http://localhost:20128/v1','');await window.api.settings.set({imageProvider:'openai',imageApiModel:'codex/gpt-image-2.5'});})()`, wait: 100 },
  { js: `${button('Pengaturan')}.click()`, wait: 500 },
  { js: `(()=>{const p=[...document.querySelectorAll('p')].find(p=>p.textContent.includes('Tes koneksi memeriksa endpoint'));if(!p)throw Error('Missing connection guidance');if(!document.body.textContent.includes('Akses generasi akun belum diuji'))throw Error('Connection success overstated');p.scrollIntoView({block:'center'});console.log('IMAGE_ACCESS_UI connection success explicitly leaves generation access untested')})()`, shot: path.join(work, 'settings.png') },
  { js: `${button('Kembali ke beranda')}.click()`, wait: 200 },
  { js: `document.querySelector('article button').click()`, wait: 500 },
  { js: `(async()=>{${bundle}window.__imageBefore=c.imageAssetId;const job=await window.api.generate.clipImage(c.id);for(let i=0;i<60;i++){const fresh=await window.api.projects.get(p.id),j=fresh.jobs.find(j=>j.id===job.id);if(j.status==='failed'){if(!j.error.includes('Plus/Pro')||!j.error.includes('sambungkan ulang')||j.error.includes('Free')||j.error.includes('reset after'))throw Error('Unhelpful refusal');if(fresh.clips[0].imageAssetId!==window.__imageBefore)throw Error('Existing image changed');console.log('IMAGE_ACCESS_UI refusal explains account access without inferring the plan and preserves existing image');return}await new Promise(r=>setTimeout(r,100))}throw Error('Refusal did not finish')})()`, wait: 200 },
  { js: `(()=>{const a=[...document.querySelectorAll('[role="alert"]')].find(a=>a.textContent.includes('pemeriksaan akses gambar'));if(!a||!a.textContent.includes('sambungkan ulang'))throw Error('Missing actionable error toast');const r=a.getBoundingClientRect();if(r.bottom>innerHeight||r.right>innerWidth)throw Error('Toast outside viewport');console.log('IMAGE_ACCESS_UI actionable toast visible at 1180x720')})()`, shot: path.join(work, 'refusal.png') },
  { quit: true }
]
fs.writeFileSync(path.join(work, 'plan.json'), JSON.stringify(plan, null, 2))
const env = { ...process.env, STUDIO_USER_DATA: path.join(work, 'userdata'), STUDIO_CAPTURE_PLAN: path.join(work, 'plan.json'), STUDIO_LOG: path.join(work, 'ui.log') }
delete env.ELECTRON_RUN_AS_NODE
const r = spawnSync(require('electron'), [path.join(work, 'bootstrap.cjs')], { cwd: repo, env, windowsHide: true, encoding: 'utf8', timeout: 45000 })
fs.writeFileSync(path.join(work, 'stderr.log'), r.stderr ?? '')
const log = fs.existsSync(path.join(work, 'ui.log')) ? fs.readFileSync(path.join(work, 'ui.log'), 'utf8') : ''
console.log(work); console.log(log)
if (r.error) throw r.error
assert.equal(r.status, 0, r.stderr)
assert(!log.includes('[harness]'))
assert(log.includes('IMAGE_ACCESS_UI actionable toast visible'))
assert.equal(JSON.parse(fs.readFileSync(path.join(work, 'requests.json'), 'utf8')).generations, 1)
console.log('IMAGE_ACCESS_UI exactly one refused generation; no real network or user data touched')
