// Real UI, persistence and FFmpeg checks with a synthetic source and an isolated profile; no accounts or API calls.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const esbuild = require('esbuild')
const vm = require('node:vm')
const root = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(root, 'tmp/clipper-rectangle-ui-'))
const userdata = path.join(work, 'userdata')
const ffmpeg = require('ffmpeg-static')
const source = path.join(work, 'source.mp4')
const generated = spawnSync(ffmpeg, ['-v','error','-y','-f','lavfi','-i','color=c=0x2070c0:s=1280x720:r=30:d=4','-f','lavfi','-i','sine=frequency=440:duration=4','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',source], { windowsHide: true, encoding: 'utf8' })
assert.equal(generated.status, 0, generated.stderr)
esbuild.buildSync({ entryPoints: [path.join(root,'src/shared/clipper.ts')], outfile: path.join(work,'shared.cjs'), bundle: true, platform: 'node', format: 'cjs' })
const shared = require(path.join(work,'shared.cjs'))
const fixture = path.join(work, 'fixture.cjs')
esbuild.buildSync({
  stdin: { contents: `
    import {createProject,listProjects,patchEditor,touchProject,insertAsset} from './src/main/repo';
    import {assetAbsPath} from './src/main/paths';
    import {mkdirSync,copyFileSync} from 'node:fs';
    import {dirname} from 'node:path';
    export function seed(){
      if(listProjects().some(p=>p.title==='Rectangle fixture'))return;
      const p=createProject({clipper:true});touchProject(p.id,{title:'Rectangle fixture'});
      const file=assetAbsPath(p.id,'clipper/source.mp4');mkdirSync(dirname(file),{recursive:true});
      copyFileSync(${JSON.stringify(source)},file);
      insertAsset({projectId:p.id,kind:'video',localPath:'clipper/source.mp4',width:1280,height:720,durationMs:4000,meta:{clipperSource:true,hasAudio:true}});
      const moment={startMs:0,endMs:3000,title:'Rectangle',hook:'',description:'',reason:'',score:0};
      patchEditor(p.id,{captionStyle:'none',clipper:{hook:{show:false},subtitles:{show:false},moments:[{...moment,id:'one'},{...moment,id:'two'}]}});
    }
  `, resolveDir: root, loader: 'ts' },
  outfile: fixture, bundle: true, packages: 'external', platform: 'node', format: 'cjs', tsconfig: path.join(root,'tsconfig.node.json')
})
const bootstrap = path.join(work, 'bootstrap.cjs')
fs.writeFileSync(bootstrap, `
const {app}=require('electron');app.setAppPath(${JSON.stringify(root)});
app.on('browser-window-created',(_e,w)=>{
  w.setSize(1180,720);
  w.webContents.on('console-message',e=>{
    if(!e.message.startsWith('RECTANGLE_EXPORT '))return;
    const entry=JSON.parse(e.message.slice('RECTANGLE_EXPORT '.length));
    const {copyFileSync}=require('node:fs'),{join}=require('node:path');
    copyFileSync(join(${JSON.stringify(userdata)},'projects',entry.projectId,entry.localPath),join(${JSON.stringify(work)},entry.name+'.mp4'));
  });
});
global.fetch=async()=>{throw Error('Network disabled by rectangle fixture')};
require(${JSON.stringify(path.join(root,'out/main/index.js'))});
app.whenReady().then(()=>require(${JSON.stringify(fixture)}).seed());
`)
const button = t => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(t)})`
const bundle = `const p=(await window.api.projects.list()).find(p=>p.title==='Rectangle fixture'),b=await window.api.projects.get(p.id);`
const input = (label,value) => `(()=>{const el=document.querySelector('input[aria-label="${label}"]');if(!el)throw Error('Missing ${label}');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${value});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))})()`
const open = { js: `[...document.querySelectorAll('article')].find(a=>a.textContent.includes('Rectangle fixture')).querySelector('button').click()`, wait: 1000 }
function run(name,plan) {
  for (const step of plan) if (step.js) new vm.Script(step.js)
  const planPath=path.join(work,name+'.json'),logPath=path.join(work,name+'.log')
  fs.writeFileSync(planPath,JSON.stringify(plan,null,2))
  const env={...process.env,STUDIO_USER_DATA:userdata,STUDIO_CAPTURE_PLAN:planPath,STUDIO_LOG:logPath}
  delete env.ELECTRON_RUN_AS_NODE
  const r=spawnSync(require('electron'),[bootstrap],{cwd:root,env,windowsHide:true,encoding:'utf8',timeout:240000})
  fs.writeFileSync(path.join(work,name+'-stderr.log'),r.stderr??'')
  const log=fs.existsSync(logPath)?fs.readFileSync(logPath,'utf8'):''
  console.log(log)
  if(r.error)throw r.error
  assert.equal(r.status,0,r.stderr)
  assert(!log.includes('step failed')&&!log.includes('screenshot failed'),log)
  return log
}
const setOwn = `document.querySelector('[role="switch"][aria-label="Tata letak khusus klip ini"]').click()`
run('edit',[
  open,
  { js: `${button('Layar')}.click()`, wait: 150 },
  { js: `${button('Rectangle')}.click()`, wait: 1600, shot: path.join(work,'rectangle-default.png') },
  { js: `(async()=>{${bundle}const f=b.project.editor.clipper.layout.fit;if(f.shape!=='rectangle'||f.bg!=='white'||f.radius!==36)throw Error('Rectangle defaults not saved');if(${button('Rectangle')}.getAttribute('aria-pressed')!=='true')throw Error('Rectangle not selected');console.log('RECTANGLE_UI default shape saved, controls visible');console.log(document.body.innerText)})()`, wait: 100 },
  { js: setOwn, wait: 150 },
  { js: input('Lengkung sudut',70), wait: 150 },
  { js: input('Ukuran gambar',.8), wait: 150 },
  { js: input('Posisi atas ke bawah',.4), wait: 1600, shot: path.join(work,'rectangle-custom.png') },
  { js: `(async()=>{${bundle}const s=b.project.editor.clipper,f=s.moments[0].layout.fit;if(f.radius!==70||f.zoom!==.8||Math.abs(f.y-.4)>.005)throw Error('Own layout not saved');if(s.layout.fit.radius!==36||s.moments[1].layout)throw Error('Own layout leaked');console.log('RECTANGLE_UI own radius, size and position saved without changing other clip')})()`, wait: 100 },
  { quit: true }
])
const render = (name,patch) => `(async()=>{${bundle}const s=b.project.editor.clipper,m=s.moments[0];${patch?`m.layout.fit={...m.layout.fit,...${JSON.stringify(patch)}};`:''}
s.hook.show=${name==='layers'};await window.api.projects.save({project:b.project,characters:b.characters,clips:b.clips});
const layers={always:null,hook:null};${name==='layers'?`for(const [key,color,y] of [['always','#00ff00',50],['hook','#ff0000',150]]){const c=document.createElement('canvas');c.width=1080;c.height=1920;const g=c.getContext('2d');g.fillStyle=color;g.fillRect(50,y,80,80);layers[key]=c.toDataURL('image/png')}`:''}
const j=await window.api.clipper.render(p.id,m.id,layers);
for(let i=0;i<900;i++){const fresh=await window.api.projects.get(p.id),job=fresh.jobs.find(x=>x.id===j.id);if(job.status==='failed')throw Error(job.error);if(job.status==='done'){const a=fresh.assets.find(a=>a.id===job.resultAssetId);console.log('RECTANGLE_EXPORT '+JSON.stringify({name:${JSON.stringify(name)},url:a.url,localPath:a.localPath,projectId:p.id,fit:m.layout.fit}));return}await new Promise(r=>setTimeout(r,100))}throw Error('Render timeout')})()`
const log=run('reload-render',[
  open,
  { js: `${button('Layar')}.click()`, wait: 150 },
  { js: `(()=>{if(${button('Rectangle')}.getAttribute('aria-pressed')!=='true'||Number(document.querySelector('input[aria-label="Lengkung sudut"]').value)!==70)throw Error('Rectangle lost on reopen');console.log('RECTANGLE_UI shape and own edits survive reopening')})()`, wait: 100 },
  { js: `${button('Hitam')}.click()`, wait: 1600, shot: path.join(work,'rectangle-black.png') },
  { js: `(async()=>{${bundle}if(b.project.editor.clipper.moments[0].layout.fit.bg!=='black')throw Error('Black background not saved')})()`, wait: 100 },
  { js: `${button('Putih')}.click()`, wait: 1600 },
  { js: render('white'), wait: 100 },
  { js: render('layers'), wait: 100 },
  { js: render('black',{bg:'black'}), wait: 100 },
  { js: render('blur',{bg:'blur'}), wait: 100 },
  { js: render('square',{bg:'white',radius:0}), wait: 100 },
  { js: render('clipped',{bg:'white',radius:70,zoom:3}), wait: 100 },
  { main: 'seed', wait: 100 },
  { js: `(async()=>{const p=(await window.api.projects.list()).find(p=>p.title!=='Rectangle fixture'),b=await window.api.projects.get(p.id);await window.api.projects.save({project:b.project,characters:b.characters,clips:b.clips.map(c=>({...c,durationMs:1000}))})})()`, wait: 100 },
  { main: 'export', exportTo: path.join(work,'demo-export'), wait: 100 },
  { js: `(async()=>{const p=(await window.api.projects.list()).find(p=>p.title!=='Rectangle fixture');for(let i=0;i<900;i++){const b=await window.api.projects.get(p.id),j=b.jobs.find(j=>j.kind==='export');if(j?.status==='failed')throw Error(j.error);if(j?.status==='done'){console.log('RECTANGLE_UI ordinary demo export passed');return}await new Promise(r=>setTimeout(r,100))}throw Error('Demo export timeout')})()`, wait: 100 },
  { quit: true }
])
const rendered=[...log.matchAll(/RECTANGLE_EXPORT (\{[^\n]+\})/g)].map(m=>JSON.parse(m[1]))
assert.equal(rendered.length,6)
for(const entry of rendered){
  const file=path.join(work,entry.name+'.mp4')
  assert(fs.existsSync(file),file)
  const probe=spawnSync(ffmpeg,['-hide_banner','-i',file,'-f','null','-'],{windowsHide:true,encoding:'utf8'})
  assert.equal(probe.status,0,probe.stderr)
  assert(probe.stderr.includes('1080x1920')&&probe.stderr.includes('Audio: aac'))
  const decoded=spawnSync(ffmpeg,['-v','error','-ss','1','-i',file,'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'],{windowsHide:true,maxBuffer:8*1024*1024})
  assert.equal(decoded.status,0)
  const pixels=decoded.stdout
  const pixel=(x,y)=>[...pixels.subarray((y*1080+x)*3,(y*1080+x)*3+3)]
  const {front,round}=shared.fitViews({w:1280,h:720},undefined,entry.fit)
  const isBlue=p=>p[2]>p[0]+80&&p[1]>p[0]+30
  const light=p=>p.every(n=>n>235)
  const dark=p=>p.every(n=>n<15)
  assert(isBlue(pixel(Math.round(front.dst.x+front.dst.w/2),Math.round(front.dst.y+front.dst.h/2))),'picture centre')
  if(entry.name==='white'){
    assert(light(pixel(8,8)),'white canvas')
    assert(light(pixel(front.dst.x+2,front.dst.y+2)),'rounded corner reveals background')
    assert(isBlue(pixel(front.dst.x+Math.round(round.radius)+5,front.dst.y+5)),'picture beside corner')
  }
  if(entry.name==='black')assert(dark(pixel(front.dst.x+2,front.dst.y+2)),'black rounded corner')
  if(entry.name==='layers'){
    const green=pixel(80,80),red=pixel(80,180)
    // The encoder may convert RGB primaries through a different YUV matrix; test channel dominance, not exact RGB.
    assert(green[1]>180&&green[0]<40&&green[2]<40,'banner input follows the mask input')
    assert(red[0]>220&&red[1]<40&&red[2]<40,'hook input follows the mask and banner inputs')
  }
  if(entry.name==='blur')assert(isBlue(pixel(8,8)),'blurred source fills background')
  if(entry.name==='square')assert(isBlue(pixel(front.dst.x+2,front.dst.y+2)),'radius zero is square')
  if(entry.name==='clipped')assert(isBlue(pixel(2,front.dst.y+2)),'oversized image has no false corner at crop edge')
  const audio=spawnSync(ffmpeg,['-v','error','-i',file,'-map','0:a:0','-ar','48000','-ac','1','-f','f32le','-'],{windowsHide:true,maxBuffer:2*1024*1024})
  assert.equal(audio.status,0)
  assert(Math.abs(audio.stdout.length/4/48000-3)<.06,'audio follows three-second clip')
  const frame=spawnSync(ffmpeg,['-v','error','-y','-ss','1','-i',file,'-frames:v','1',path.join(work,entry.name+'-frame.png')],{windowsHide:true,encoding:'utf8'})
  assert.equal(frame.status,0,frame.stderr)
  console.log('RECTANGLE_UI verified '+entry.name+' MP4 geometry, corner pixels and audio duration')
}
const demo=fs.readdirSync(path.join(work,'demo-export')).find(n=>n.endsWith('.mp4'))
assert(demo,'demo export exists')
const check=spawnSync(ffmpeg,['-v','error','-i',path.join(work,'demo-export',demo),'-f','null','-'],{windowsHide:true,encoding:'utf8'})
assert.equal(check.status,0,check.stderr)
console.log('RECTANGLE_UI all UI, reload, inheritance, six renders and ordinary demo export checks passed: '+work)
