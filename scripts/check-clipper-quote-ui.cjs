// Real Clipper text controls, exact preview-layer parity and timed MP4 overlays, with isolated local fixtures.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { spawnSync } = require('node:child_process')
const esbuild = require('esbuild')
const root = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(root, 'tmp/clipper-quote-ui-'))
const userdata = path.join(work, 'userdata')
const ffmpeg = require('ffmpeg-static')
const source = path.join(work, 'source.mp4')
const text = 'Harumkan nama Indo\ndi YT Official Bang\nWindah live\nlaunching GTA VI'
const generated = spawnSync(ffmpeg, ['-v','error','-y','-f','lavfi','-i','color=c=0x24465f:s=1280x720:r=30:d=4','-f','lavfi','-i','sine=frequency=440:duration=4','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',source], { windowsHide:true, encoding:'utf8' })
assert.equal(generated.status,0,generated.stderr)
const fixture = path.join(work,'fixture.cjs')
esbuild.buildSync({ stdin:{contents:`
  import {createProject,listProjects,touchProject,patchEditor,insertAsset} from './src/main/repo';
  import {assetAbsPath} from './src/main/paths';
  import {mkdirSync,copyFileSync} from 'node:fs';import {dirname} from 'node:path';
  export function seed(){
    if(listProjects().some(p=>p.title==='Quote fixture'))return;
    const p=createProject({clipper:true});touchProject(p.id,{title:'Quote fixture'});
    const file=assetAbsPath(p.id,'clipper/source.mp4');mkdirSync(dirname(file),{recursive:true});copyFileSync(${JSON.stringify(source)},file);
    insertAsset({projectId:p.id,kind:'video',localPath:'clipper/source.mp4',width:1280,height:720,durationMs:4000,meta:{clipperSource:true,hasAudio:true}});
    patchEditor(p.id,{captionStyle:'none',clipper:{hook:{show:true,sec:3},subtitles:{show:false},moments:[{id:'one',startMs:0,endMs:4000,title:'Quote',hook:${JSON.stringify(text)},description:'',reason:'',score:0}]}});
  }`,resolveDir:root,loader:'ts'}, outfile:fixture,bundle:true,packages:'external',platform:'node',format:'cjs',tsconfig:path.join(root,'tsconfig.node.json') })
const draw = esbuild.buildSync({entryPoints:[path.join(root,'src/renderer/src/pages/project/clipper/draw.ts')],bundle:true,write:false,platform:'browser',format:'iife',globalName:'QuoteDrawFixture',tsconfig:path.join(root,'tsconfig.web.json')}).outputFiles[0].text
const bootstrap=path.join(work,'bootstrap.cjs')
fs.writeFileSync(bootstrap,`
const {app}=require('electron');app.setAppPath(${JSON.stringify(root)});
app.on('browser-window-created',(_e,w)=>{w.setSize(1180,720);w.webContents.on('console-message',e=>{
  if(!e.message.startsWith('QUOTE_EXPORT '))return;
  const a=JSON.parse(e.message.slice('QUOTE_EXPORT '.length));
  require('node:fs').copyFileSync(require('node:path').join(${JSON.stringify(userdata)},'projects',a.projectId,a.localPath),${JSON.stringify(path.join(work,'quote.mp4'))});
})});
global.fetch=async()=>{throw Error('Network disabled by quote fixture')};
require(${JSON.stringify(path.join(root,'out/main/index.js'))});
app.whenReady().then(()=>require(${JSON.stringify(fixture)}).seed());`)
const button=t=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(t)})`
const bundle=`const p=(await window.api.projects.list()).find(p=>p.title==='Quote fixture'),b=await window.api.projects.get(p.id);`
const open={js:`[...document.querySelectorAll('article')].find(a=>a.textContent.includes('Quote fixture')).querySelector('button').click()`,wait:1000}
const input=(label,value)=>`(()=>{const e=document.querySelector('input[aria-label="${label}"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${value});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`
function run(name,plan){
  for(const step of plan)if(step.js)new vm.Script(step.js)
  const planPath=path.join(work,name+'.json'),logPath=path.join(work,name+'.log')
  fs.writeFileSync(planPath,JSON.stringify(plan,null,2))
  const env={...process.env,STUDIO_USER_DATA:userdata,STUDIO_CAPTURE_PLAN:planPath,STUDIO_LOG:logPath};delete env.ELECTRON_RUN_AS_NODE
  const result=spawnSync(require('electron'),[bootstrap],{cwd:root,env,windowsHide:true,encoding:'utf8',timeout:180000})
  fs.writeFileSync(path.join(work,name+'-stderr.log'),result.stderr??'')
  const log=fs.readFileSync(logPath,'utf8');console.log(log)
  if(result.error)throw result.error
  assert.equal(result.status,0,result.stderr);assert(!log.includes('step failed')&&!log.includes('screenshot failed'),log)
  return log
}
const dragSelector = '[aria-label="Geser teks hook"]'
const rememberBounds = `(()=>{const e=document.querySelector('${dragSelector}'),r=e.getBoundingClientRect();window.__beforeHook={x:r.x,y:r.y,w:r.width,h:r.height}})()`
const editLog=run('edit',[
  open,
  {js:`${button('Teks')}.click()`,wait:150},
  {js:`${button('Kutipan berita')}.click()`,wait:1600,shot:path.join(work,'quote-default.png')},
  {js:`(async()=>{${bundle}if(b.project.editor.clipper.hook.look!=='quote')throw Error('Quote not saved');if(${button('Kutipan berita')}.getAttribute('aria-pressed')!=='true')throw Error('Quote not selected');console.log('QUOTE_UI selected and saved quote style');console.log(document.body.innerText)})()`,wait:100},
  {js:input('Ukuran',1.1),wait:100},
  {js:input('Posisi',.62),wait:1600,shot:path.join(work,'quote-custom.png')},
  {js:rememberBounds},
  {drag:{selector:dragSelector,dx:12,dy:-30},wait:1400,shot:path.join(work,'quote-dragged.png')},
  {js:`(async()=>{${bundle}const e=document.querySelector('${dragSelector}'),r=e.getBoundingClientRect(),before=window.__beforeHook;if(Math.abs(r.x-before.x-12)>1||Math.abs(r.y-before.y+30)>1)throw Error('Hook did not follow pointer');const f=e.parentElement.getBoundingClientRect(),h=b.project.editor.clipper.hook;if(Math.abs(h.x-(r.x+r.width/2-f.x)/f.width)>0.001||Math.abs(h.y-(r.y+r.height/2-f.y)/f.height)>0.001)throw Error('Drag centre not persisted');console.log('QUOTE_UI real drag moves whole block and persists visible centre')})()`},
  {drag:{selector:dragSelector,dx:-150,dy:-200},wait:1400},
  {js:`(()=>{const e=document.querySelector('${dragSelector}'),r=e.getBoundingClientRect(),f=e.parentElement.getBoundingClientRect();if(r.x<f.x||r.y<f.y||r.right>f.right||r.bottom>f.bottom)throw Error('Hook left frame');console.log('QUOTE_UI edge drag stays inside video')})()`},
  {js:`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Kembalikan ke posisi otomatis')).click()`,wait:1400},
  {js:`(async()=>{${bundle}const h=b.project.editor.clipper.hook;if(h.x!==undefined||h.y!==null)throw Error('Reset did not restore both axes');console.log('QUOTE_UI reset restores automatic alignment on both axes')})()`},
  {js:`${button('Putih')}.click()`,wait:200},
  {js:rememberBounds},
  {drag:{selector:dragSelector,dx:8,dy:16},wait:1400},
  {js:`(()=>{const r=document.querySelector('${dragSelector}').getBoundingClientRect(),b=window.__beforeHook;if(Math.abs(r.x-b.x-8)>1||Math.abs(r.y-b.y-16)>1)throw Error('Rounded hook drag failed');console.log('QUOTE_UI rounded hook also follows pointer')})()`},
  {js:`${button('Pita atas')}.click()`,wait:200},
  {js:`if(document.querySelector('${dragSelector}'))throw Error('Reserved title band must stay pinned')`},
  {js:`${button('Kutipan berita')}.click()`,wait:200},
  {js:`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Kembalikan ke posisi otomatis')).click()`,wait:200},
  {js:input('Posisi',.62),wait:200},
  {drag:{selector:dragSelector,dx:10,dy:-25},wait:1400},
  {key:'Right',wait:1400},
  {js:`(async()=>{${bundle}console.log('QUOTE_POSITION '+JSON.stringify(b.project.editor.clipper.hook));console.log('QUOTE_UI final position saved for reopen/export')})()`},
  {quit:true}
])
const expectedHook=JSON.parse(editLog.match(/QUOTE_POSITION (\{[^\n]+\})/)[1])
const log=run('reopen-render',[
  open,
  {js:`${button('Teks')}.click()`,wait:200},
  {js:draw,wait:100},
  {js:`(async()=>{${bundle}const s=b.project.editor.clipper,h=s.hook;if(JSON.stringify(h)!==${JSON.stringify(JSON.stringify(expectedHook))})throw Error('Quote edits lost after reopen');const layers=await QuoteDrawFixture.layersFor(s,s.moments[0]);if(![...document.querySelectorAll('canvas')].some(c=>c.width===1080&&c.height===1920&&c.toDataURL('image/png')===layers.hook))throw Error('Preview differs from exported PNG');window.__quoteLayers=layers;console.log('QUOTE_UI reopen preserved style, size, dragged position and manual newlines; preview matches export PNG exactly')})()`,wait:100,shot:path.join(work,'quote-reopened.png')},
  {js:`document.querySelector('video').currentTime=3.5`,wait:300},
  {js:`(()=>{const c=[...document.querySelectorAll('canvas')].find(c=>c.width===1080&&c.height===1920&&c.toDataURL('image/png')===window.__quoteLayers.hook);if(c.style.visibility!=='hidden'||document.querySelector('${dragSelector}'))throw Error('Hook and drag target should hide after three seconds');console.log('QUOTE_UI timed hook hides in preview')})()`,wait:100},
  {js:`(async()=>{${bundle}const j=await window.api.clipper.render(p.id,'one',window.__quoteLayers);for(let i=0;i<900;i++){const f=await window.api.projects.get(p.id),job=f.jobs.find(x=>x.id===j.id);if(job.status==='failed')throw Error(job.error);if(job.status==='done'){const a=f.assets.find(a=>a.id===job.resultAssetId);console.log('QUOTE_EXPORT '+JSON.stringify(a));return}await new Promise(r=>setTimeout(r,100))}throw Error('Render timeout')})()`,wait:100},
  {main:'seed',wait:100},
  {js:`(async()=>{const p=(await window.api.projects.list()).find(p=>p.title!=='Quote fixture'),b=await window.api.projects.get(p.id);await window.api.projects.save({project:b.project,characters:b.characters,clips:b.clips.map(c=>({...c,durationMs:1000}))})})()`,wait:100},
  {main:'export',exportTo:path.join(work,'demo'),wait:100},
  {js:`(async()=>{const p=(await window.api.projects.list()).find(p=>p.title!=='Quote fixture');for(let i=0;i<900;i++){const b=await window.api.projects.get(p.id),j=b.jobs.find(j=>j.kind==='export');if(j?.status==='failed')throw Error(j.error);if(j?.status==='done')return;await new Promise(r=>setTimeout(r,100))}throw Error('Demo export timeout')})()`,wait:100},
  {quit:true}
])
assert(log.includes('QUOTE_EXPORT '))
const file=path.join(work,'quote.mp4')
const frame=t=>{
  const result=spawnSync(ffmpeg,['-v','error','-ss',String(t),'-i',file,'-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],{windowsHide:true,maxBuffer:8*1024*1024})
  assert.equal(result.status,0);return result.stdout
}
const early=frame(1),late=frame(3.5)
let paper=0,ink=0,green=0,latePaper=0
for(let i=0;i<early.length;i+=3){
  const [r,g,b]=early.subarray(i,i+3)
  if(r>235&&g>235&&b>235)paper++
  if(r<35&&g<35&&b<35)ink++
  if(g>r+40&&g>b&&g>100)green++
  if(late[i]>235&&late[i+1]>235&&late[i+2]>235)latePaper++
}
assert(paper>40000&&ink>5000&&green>2000,'white rows, dark text and green quote badge are baked into MP4')
assert.equal(latePaper,0,'timed text disappears in exported video')
for(const f of [file,path.join(work,'demo/demo-export.mp4')]){
  const result=spawnSync(ffmpeg,['-hide_banner','-i',f,'-f','null','-'],{windowsHide:true,encoding:'utf8'})
  assert.equal(result.status,0,result.stderr)
  assert(result.stderr.includes('Duration: 00:00:04.00')&&result.stderr.includes('Audio: aac'))
  assert.equal(Number([...result.stderr.matchAll(/frame=\s*(\d+)/g)].at(-1)[1]),120)
}
const snapshot=spawnSync(ffmpeg,['-v','error','-y','-ss','1','-i',file,'-frames:v','1',path.join(work,'quote-export.png')],{windowsHide:true,encoding:'utf8'})
assert.equal(snapshot.status,0,snapshot.stderr)
console.log('QUOTE_UI text style, exact preview PNG, reopen, timed overlay and both MP4 exports passed: '+work)
