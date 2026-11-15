// Runs the real installer through Electron/IPC in temporary data. Requires network, never opens Chrome.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const repo = path.resolve(__dirname, '..')
const python = process.env.FLOW_INSTALL_PYTHON
assert(python && fs.existsSync(python), 'Set FLOW_INSTALL_PYTHON to a trusted CPython 3.10–3.14 executable')
const work = fs.mkdtempSync(path.join(repo, 'tmp/flow-runtime-ui-'))
const button = text => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)})`
fs.writeFileSync(path.join(work, 'bootstrap.cjs'), `
const {app}=require('electron');app.setAppPath(${JSON.stringify(repo)});
app.on('browser-window-created',(_e,w)=>w.setSize(1180,720));
app.on('quit',()=>require('node:fs').writeFileSync(${JSON.stringify(path.join(work, 'quit.txt'))},'ok'));
require(${JSON.stringify(path.join(repo, 'out/main/index.js'))});
`)
const plan = [
  { js: `(async()=>{await window.api.settings.set({videoProvider:'gflow',gflowBackend:'flow-skill',gflowPython:${JSON.stringify(python)}})})()`, wait: 100 },
  { js: `${button('Pengaturan')}.click()`, wait: 500 },
  { js: `(()=>{if(!document.body.textContent.includes('macOS Intel dan Apple Silicon'))throw Error('Missing platform guidance');${button('Siapkan runtime')}.scrollIntoView({block:'center'});console.log('FLOW_RUNTIME_UI platform guidance and installer visible at 1180x720')})()`, wait: 100, shot: path.join(work, 'before.png') },
  { js: `${button('Siapkan runtime')}.click()`, wait: 500 },
  { js: `(()=>{if(!${button('Siapkan runtime')}.disabled)throw Error('Duplicate install allowed');if(!document.querySelector('[role="status"]')?.textContent.includes('Menyiapkan runtime'))throw Error('Missing elapsed progress');console.log('FLOW_RUNTIME_UI install disables repeated clicks and shows elapsed progress')})()`, shot: path.join(work, 'installing.png') },
  { js: `(async()=>{for(let i=0;i<1200;i++){if(!${button('Siapkan runtime')}.disabled){if(!document.body.textContent.includes('Runtime siap. Klik Login Google'))throw Error('Installer did not succeed: '+[...document.querySelectorAll('[role="alert"]')].map(e=>e.textContent).join(' '));const s=await window.api.settings.get();if(s.gflowPython!=='')throw Error('Custom interpreter not cleared');console.log('FLOW_RUNTIME_UI real installer succeeded and saved managed runtime');return}await new Promise(r=>setTimeout(r,100))}throw Error('Installer timed out')})()`, wait: 100, shot: path.join(work, 'installed.png') },
  { js: `${button('Cek koneksi & kredit')}.click()`, wait: 100 },
  { js: `(async()=>{for(let i=0;i<200;i++){if(!${button('Cek koneksi & kredit')}.disabled){if(!document.body.textContent.includes('Profil ini belum login'))throw Error('Missing sign-in guidance');const status=await window.api.gflow.status();if(status.state!=='signedOut')throw Error('Managed runtime failed doctor');if(!status.path.includes('flow-skill'))throw Error('Unexpected runtime path');console.log('FLOW_RUNTIME_UI managed runtime doctor passed; unsigned profile requests login without opening Chrome');return}await new Promise(r=>setTimeout(r,100))}throw Error('Status timed out')})()`, shot: path.join(work, 'ready-for-login.png') },
  { quit: true }
]
fs.writeFileSync(path.join(work, 'plan.json'), JSON.stringify(plan, null, 2))
const env = { ...process.env, STUDIO_USER_DATA: path.join(work, 'userdata'), STUDIO_CAPTURE_PLAN: path.join(work, 'plan.json'), STUDIO_LOG: path.join(work, 'ui.log') }
delete env.ELECTRON_RUN_AS_NODE
const output = fs.openSync(path.join(work, 'electron.log'), 'w')
let result
try {
  result = spawnSync(require('electron'), [path.join(work, 'bootstrap.cjs')], { cwd: repo, env, stdio: ['ignore', output, output], timeout: 180000 })
} finally { fs.closeSync(output) }
const log = fs.existsSync(path.join(work, 'ui.log')) ? fs.readFileSync(path.join(work, 'ui.log'), 'utf8') : ''
console.log(work)
console.log(log)
if (result.error) throw result.error
assert.equal(result.status, 0, fs.readFileSync(path.join(work, 'electron.log'), 'utf8'))
assert(fs.existsSync(path.join(work, 'quit.txt')))
assert(!log.includes('[harness] step failed'))
assert(log.includes('managed runtime doctor passed'))
console.log('FLOW_RUNTIME_UI passed with real Python/venv/pip and isolated user data; no account or generation used')
