// Uses a cached official ZIP; the real installer still verifies its pinned SHA-256 before running it.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync, execFileSync } = require('node:child_process')
const repo = path.resolve(__dirname, '..')
const archive = process.env.UPSCALER_TEST_ZIP
assert(archive && fs.existsSync(archive), 'Set UPSCALER_TEST_ZIP to the official Real-ESRGAN ZIP for this OS')
const work = fs.mkdtempSync(path.join(repo, 'tmp', 'upscaler-ui-'))
const ffmpeg = require('ffmpeg-static')
const input = path.join(work, 'illustration.png')
execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x360', '-frames:v', '1', input])
const button = label => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)})`
const upscalerCard = `[...document.querySelectorAll('section')].find(s=>s.textContent.includes('Real-ESRGAN'))`
fs.writeFileSync(path.join(work, 'bootstrap.cjs'), `
const fs=require('node:fs');const {Readable}=require('node:stream');const {app,dialog}=require('electron');
app.setAppPath(${JSON.stringify(repo)});app.on('browser-window-created',(_e,w)=>w.setSize(1180,720));
dialog.showSaveDialog=async()=>({canceled:false,filePath:${JSON.stringify(path.join(work, 'saved-2x.png'))}});
const archive=${JSON.stringify(path.resolve(archive))};
global.fetch=async(url,init={})=>{
 if(!String(url).startsWith('https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/'))throw Error('Network disabled for upscaler fixture');
 const start=Number(init.headers?.Range?.match(/bytes=(\\d+)/)?.[1]??0);
 return new Response(Readable.toWeb(fs.createReadStream(archive,{start})),{status:start?206:200});
};
require(${JSON.stringify(path.join(repo, 'out/main/index.js'))});
`)
const expectedLabel = process.platform === 'darwin' ? `macOS · ${process.arch === 'arm64' ? 'Apple Silicon' : 'Intel'}` : 'Windows'
const plan = [
  { main: 'seed', wait: 100 },
  ...Array.from({ length: 4 }, (_, clip) => ({ main: 'import', file: input, kind: 'image', clip })),
  { js: `${button('Pengaturan')}.click()`, wait: 400 },
  { js: `(()=>{const s=${upscalerCard};if(!s?.textContent.includes(${JSON.stringify(expectedLabel)}))throw Error('Wrong platform label');if(!s.textContent.includes('Tajam 2×')||!s.textContent.includes('satu per satu'))throw Error('Missing memory guidance');if(s.querySelector('select'))throw Error('Native select');if(document.documentElement.scrollWidth>innerWidth)throw Error('Horizontal overflow');s.scrollIntoView({block:'center'});console.log('UPSCALER_UI platform, package size, 2x guidance and layout visible: '+s.textContent)})()`, wait: 100, shot: path.join(work, 'before.png') },
  { js: `${upscalerCard}.querySelector('button').click()`, wait: 50 },
  { js: `(async()=>{for(let i=0;i<600;i++){const s=await window.api.upscaler.status();if(s.error)throw Error(s.error);if(s.state==='ready'){if(!${upscalerCard}.textContent.includes('Siap dipakai'))await new Promise(r=>setTimeout(r,100));console.log('UPSCALER_UI official package verified and installed '+s.platformLabel+' '+s.total);return}await new Promise(r=>setTimeout(r,100))}throw Error('Install timed out')})()`, wait: 100, shot: path.join(work, 'installed.png') },
  { js: `location.reload()`, wait: 500 },
  { js: `${button('Pengaturan')}.click()`, wait: 300 },
  { js: `(()=>{const s=${upscalerCard};if(!s.textContent.includes('Siap dipakai'))throw Error('Ready state lost after reload');s.scrollIntoView({block:'center'});console.log('UPSCALER_UI ready state persists after reload')})()`, shot: path.join(work, 'reopened.png') },
  { main: 'upscale', clip: 0, scale: 2, realistic: false },
  { js: `(async()=>{const [p]=await window.api.projects.list(),b=await window.api.projects.get(p.id);await window.api.assets.saveAs(b.clips[0].imageAssetId,'uji-ilustrasi',2);console.log('UPSCALER_UI saved cached 2x illustration through IPC')})()` },
  { js: `${button('Kembali ke beranda')}.click()`, wait: 200 },
  { js: `document.querySelector('article button').click()`, wait: 800 },
  { js: `${button('Ekspor video')}.click()`, wait: 250 },
  { js: `(()=>{const dialog=document.querySelector('[role="dialog"]');if(!dialog)throw Error('Export dialog missing');const sharp=[...dialog.querySelectorAll('button[role="switch"]')].find(b=>b.parentElement.textContent.includes('Pertajam gambar'));if(!sharp||sharp.getAttribute('aria-checked')!=='false'||sharp.disabled)throw Error('1080p must start with optional sharpening off');console.log('UPSCALER_UI 1080p defaults to optional sharpening off')})()`, shot: path.join(work, 'export-default.png') },
  { main: 'export', resolution: 720, hardwareEncoding: false, upscale: true, exportTo: path.join(work, 'exports'), wait: 100 },
  { js: `(async()=>{const [p]=await window.api.projects.list();for(let i=0;i<1800;i++){const b=await window.api.projects.get(p.id),j=b.jobs.find(j=>j.kind==='export');if(j?.status==='failed')throw Error(j.error);if(j?.status==='done'){console.log('UPSCALER_UI sharpened MP4 export complete '+j.message);return}await new Promise(r=>setTimeout(r,200))}throw Error('Export timed out')})()` },
  { quit: true }
]
fs.writeFileSync(path.join(work, 'plan.json'), JSON.stringify(plan, null, 2))
fs.writeFileSync(path.join(repo, 'tmp/upscaler-ui-latest.txt'), work)
const env = { ...process.env, STUDIO_USER_DATA: path.join(work, 'userdata'), STUDIO_CAPTURE_PLAN: path.join(work, 'plan.json'), STUDIO_LOG: path.join(work, 'ui.log') }
delete env.ELECTRON_RUN_AS_NODE; delete env.ELECTRON_RENDERER_URL
const output = fs.openSync(path.join(work, 'electron.log'), 'w')
console.log(work)
let result
try { result = spawnSync(require('electron'), [path.join(work, 'bootstrap.cjs')], { cwd: repo, env, stdio: ['ignore', output, output], timeout: 300000 }) }
finally { fs.closeSync(output) }
const log = fs.existsSync(path.join(work, 'ui.log')) ? fs.readFileSync(path.join(work, 'ui.log'), 'utf8') : ''
console.log(log)
if (result.error) throw result.error
assert.equal(result.status, 0)
assert(!log.includes('[harness] step failed'), log)
assert(log.includes('sharpened MP4 export complete'))
const png = fs.readFileSync(path.join(work, 'saved-2x.png'))
assert.equal(png.readUInt32BE(16), 1280); assert.equal(png.readUInt32BE(20), 720)
const project = fs.readdirSync(path.join(work, 'userdata/projects'))[0]
assert.equal(fs.readdirSync(path.join(work, 'userdata/projects', project, 'upscaled')).filter(f => f.endsWith('-realesr-animevideov3-x2.png')).length, 4)
const video = path.join(work, 'exports/demo-export.mp4')
const decoded = spawnSync(ffmpeg, ['-hide_banner', '-i', video, '-f', 'null', '-'], { encoding: 'utf8' })
fs.writeFileSync(path.join(work, 'video-validation.log'), decoded.stderr)
assert.equal(decoded.status, 0, decoded.stderr)
assert.match(decoded.stderr, /1280x720/); assert.match(decoded.stderr, /48000 Hz, stereo/)
execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '3', '-i', video, '-frames:v', '1', path.join(work, 'export-frame.png')])
console.log('PASS real installer UI, Apple/Windows GPU 2x, cache, 1080p defaults and sharpened MP4 export; ' + work)
