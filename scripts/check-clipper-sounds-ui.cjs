// Real Electron IPC, imported audio and MP4 output; isolated data, no network.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { spawnSync } = require('node:child_process')
const esbuild = require('esbuild')
const root = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(root, 'tmp/clipper-sounds-ui-'))
const userdata = path.join(work, 'userdata'), downloads = path.join(work, 'downloads')
fs.mkdirSync(downloads)
const ffmpeg = require('ffmpeg-static')
function command(args, options = {}) {
  const r = spawnSync(ffmpeg, args, { windowsHide: true, encoding: 'utf8', ...options })
  assert.equal(r.status, 0, String(r.stderr)); return r
}
const source = path.join(work, 'source.mp4')
command(['-v','error','-y','-f','lavfi','-i','color=c=0x24465f:s=640x360:r=30:d=16','-f','lavfi','-i','sine=frequency=440:duration=16','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',source])
for (const [name, hz] of [['whoosh original',1000],['vine-boom',880],['unknown track',660],['Mas mau',1200]]) {
  command(['-v','error','-y','-f','lavfi','-i',`sine=frequency=${hz}:duration=0.8`,'-af','adelay=250:all=1','-c:a','pcm_s16le',path.join(downloads,name+'.wav')])
}
fs.copyFileSync(path.join(downloads,'whoosh original.wav'),path.join(downloads,'zz duplicate.wav'))
fs.writeFileSync(path.join(downloads,'not audio.txt'),'keep me')
const transcript = [['Tenang',0,.3],['gue',.35,.55],['jago',.6,.8],['parkir.',.85,1.2],['Wah',3,3.4],['menabrak',3.5,3.8],['pagar!',3.9,4.2],['Coba',7,7.3],['lagi.',7.4,7.8]]
const fixture = path.join(work,'fixture.cjs')
esbuild.buildSync({stdin:{contents:`
  import {createProject,listProjects,touchProject,patchEditor,insertAsset} from './src/main/repo';
  import {assetAbsPath} from './src/main/paths';import {setSettings,getSettings} from './src/main/settings';
  import {mkdirSync,copyFileSync,writeFileSync} from 'node:fs';import {dirname} from 'node:path';
  export function seed(){
    setSettings({llmProvider:'custom',customBaseUrl:'http://127.0.0.1:9/v1',llmModels:{...getSettings().llmModels,custom:'sounds-fixture'}});
    if(listProjects().some(p=>p.title==='Sound library fixture'))return;
    const p=createProject({clipper:true});touchProject(p.id,{title:'Sound library fixture'});
    const file=assetAbsPath(p.id,'clipper/source.mp4');mkdirSync(dirname(file),{recursive:true});copyFileSync(${JSON.stringify(source)},file);
    writeFileSync(file+'.transcript.json',JSON.stringify({language:'id',source:'youtube',words:${JSON.stringify(transcript)}}));
    insertAsset({projectId:p.id,kind:'video',localPath:'clipper/source.mp4',width:640,height:360,durationMs:16000,meta:{clipperSource:true,hasAudio:true,transcript:{words:9,source:'youtube',language:'id'}}});
    patchEditor(p.id,{captionStyle:'none',clipper:{hook:{show:false},subtitles:{show:false},moments:[{id:'one',startMs:0,endMs:14000,title:'Parkir',hook:'',description:'',reason:'',score:80}]}});
  }`,resolveDir:root,loader:'ts'},outfile:fixture,bundle:true,packages:'external',platform:'node',format:'cjs',tsconfig:path.join(root,'tsconfig.node.json')})
const bootstrap=path.join(work,'bootstrap.cjs')
fs.writeFileSync(bootstrap,`
  const {app,dialog}=require('electron'),fs=require('node:fs');app.setAppPath(${JSON.stringify(root)});
  const assert=require('node:assert/strict');
  dialog.showOpenDialog=async(...args)=>{const opts=args.at(-1);return {canceled:false,filePaths:opts.properties.includes('openDirectory')?[${JSON.stringify(downloads)}]:[${JSON.stringify(path.join(downloads,'whoosh original.wav'))}]}};
  global.fetch=async(url,opts)=>{
    assert.equal(String(url),'http://127.0.0.1:9/v1/chat/completions','Network disabled by fixture');
    const body=JSON.parse(opts.body);assert.equal(body.response_format.json_schema.name,'clipper_sounds');
    const prompt=body.messages[1].content,catalog=JSON.parse(prompt.split('Available sound files (key, name, category, usage):\\n')[1].split('\\n')[0]);
    assert(!catalog.some(f=>f.name.includes('unknown')),'Review files must not be offered');
    assert(catalog.some(f=>f.name==='whoosh original.wav'),'Original filename missing');
    assert(body.messages[0].content.includes('have not heard'),'Metadata limitation missing');
    const key=catalog.find(f=>f.name==='whoosh original.wav').key,dialogKey=catalog.find(f=>f.group==='dialog-meme').key;
    const rows=prompt.split('Lines (number, start in seconds, words):\\n')[1].split('\\n'),line=Number(rows.find(r=>r.includes('Wah')).split('\\t')[0]);
    fs.appendFileSync(${JSON.stringify(path.join(work,'requests.jsonl'))},JSON.stringify({key,line,catalog})+'\\n');
    const sounds=[{line,word:'Wah',kind:key,why:'whoosh original.wav menandai perubahan dari percaya diri menjadi kaget.'},{line,word:'kata-palsu',kind:key,why:'Must reject invalid word'},{line,word:'menabrak',kind:'file:'+ 'f'.repeat(64),why:'Must reject unknown file'},{line,word:'Wah',kind:dialogKey,why:'Must reject overlapping spoken meme'}];
    return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({musicFrom:1,mood:'ceria',sounds})},finish_reason:'stop'}]}),{headers:{'Content-Type':'application/json'}});
  };
  app.on('browser-window-created',(_e,w)=>{w.setSize(1180,720);w.webContents.on('console-message',e=>{
    if(e.message.startsWith('SOUND_EXPORT ')){const a=JSON.parse(e.message.slice(13));fs.copyFileSync(require('node:path').join(${JSON.stringify(userdata)},'projects',a.projectId,a.localPath),${JSON.stringify(path.join(work,'sound.mp4'))});fs.writeFileSync(${JSON.stringify(path.join(work,'export.json'))},JSON.stringify(a));}
  })});
  require(${JSON.stringify(path.join(root,'out/main/index.js'))});app.whenReady().then(()=>require(${JSON.stringify(fixture)}).seed());`)
const button=t=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(t)})`
const open={js:`[...document.querySelectorAll('article')].find(a=>a.textContent.includes('Sound library fixture')).querySelector('button').click()`,wait:1000}
const bundle=`const p=(await window.api.projects.list()).find(p=>p.title==='Sound library fixture'),b=await window.api.projects.get(p.id);`
const catalog=`const c=await window.api.clipperSoundLibrary.status();`
const waitIdle={js:`(async()=>{for(let i=0;i<700;i++){if(!document.body.innerText.includes('Menyiapkan efek suara')&&!document.querySelector('button[aria-label="Jenis bunyi"]')?.disabled)return;await new Promise(r=>setTimeout(r,100))}throw Error('Sound operation timeout')})()`,wait:1500}
function run(name,plan){
  for(const step of plan)if(step.js)new vm.Script(step.js)
  const planPath=path.join(work,name+'.json'),logPath=path.join(work,name+'.log');fs.writeFileSync(planPath,JSON.stringify(plan,null,2))
  const env={...process.env,STUDIO_USER_DATA:userdata,STUDIO_CAPTURE_PLAN:planPath,STUDIO_LOG:logPath};delete env.ELECTRON_RUN_AS_NODE
  const r=spawnSync(require('electron'),[bootstrap],{cwd:root,env,windowsHide:true,encoding:'utf8',timeout:240000})
  fs.writeFileSync(path.join(work,name+'-stderr.log'),r.stderr??'')
  const log=fs.readFileSync(logPath,'utf8');console.log(log)
  if(r.error)throw r.error
  assert.equal(r.status,0,r.stderr);assert(!log.includes('step failed')&&!log.includes('screenshot failed'),log);return log
}
run('import-and-ai',[
  {js:`(()=>{const Base=window.Audio;window.__effects=[];window.Audio=function(...args){const a=new Base(...args);a.addEventListener('play',()=>window.__effects.push(a.src));return a};window.Audio.prototype=Base.prototype})()`,wait:0},
  open,{js:`${button('Suara')}.click()`,wait:400},
  {js:`${button('Impor folder efek')}.click()`,wait:400},waitIdle,
  {js:`(async()=>{${catalog}if(c.files.length!==4||c.files.filter(f=>f.group==='perlu-ditinjau').length!==1)throw Error('Import/dedup/category failed '+JSON.stringify(c));console.log('SOUNDS_UI imported 4 originals, skipped duplicate/non-audio, review excluded')})()`,shot:path.join(work,'import.png')},
  {js:`${button('Impor file efek')}.click()`,wait:300},waitIdle,
  {js:`(async()=>{${catalog}if(c.files.length!==4)throw Error('Duplicate file imported twice')})()`},
  {js:`${button('Atur kategori dan kegunaan')}.click()`,wait:200},
  {js:`(()=>{const e=document.querySelector('textarea[aria-label="Kegunaan whoosh original.wav"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'Pergantian dari rencana parkir ke tabrakan.');e.dispatchEvent(new Event('input',{bubbles:true}))})()`,wait:100},
  {js:`document.querySelector('textarea[aria-label="Kegunaan whoosh original.wav"]').closest('div').querySelectorAll('button')[2].click()`,wait:200},waitIdle,
  {js:`(async()=>{${catalog}if(!c.files.find(f=>f.name==='whoosh original.wav').hint.includes('parkir'))throw Error('Metadata not saved');console.log('SOUNDS_UI editable usage persisted')})()`},
  {js:`${button('Tutup daftar efek')}.click();${button('Tambah efek di posisi ini')}.click()`,wait:200},
  {js:`document.querySelector('button[aria-label="Jenis bunyi"]').click()`,wait:150,shot:path.join(work,'choose.png')},
  {js:`[...document.querySelectorAll('[role="option"]')].find(e=>e.textContent.includes('vine-boom.wav')).click()`,wait:300},waitIdle,
  {js:`(async()=>{${bundle}const m=b.project.editor.clipper.moments[0];if(!m.sounds[0].fileKey||!b.assets.some(a=>a.meta.clipperSound===m.sounds[0].fileKey&&a.prompt==='vine-boom.wav'))throw Error('Manual choice missing original asset');console.log('SOUNDS_UI manual original selection persisted')})()`},
  {js:`${button('Minta saran AI lagi')}.click()`,wait:300},waitIdle,
  {js:`(async()=>{${bundle}${catalog}const m=b.project.editor.clipper.moments[0],key=c.files.find(f=>f.name==='whoosh original.wav').key;if(m.sounds.length!==1||m.sounds[0].fileKey!==key||m.sounds[0].at!==3)throw Error('AI did not choose exact file/word or reject invalid candidates '+JSON.stringify(m.sounds));const a=b.assets.find(a=>a.meta.clipperSound===key);if(!a||a.durationMs>900||a.durationMs<700)throw Error('Leading silence not removed');console.log('SOUNDS_UI AI picked exact original at 3s, invalid key/word and overlapping dialogue rejected');console.log(document.body.innerText)})()`,shot:path.join(work,'ai-result.png')},
  {js:`document.querySelector('button[aria-label="Dengarkan whoosh original.wav"]').click()`,wait:1000},
  {js:`(async()=>{${bundle}const a=b.assets.find(a=>a.prompt==='whoosh original.wav');if(!window.__effects.includes(a.url))throw Error('Audition did not use project original WAV');console.log('SOUNDS_UI audition plays same processed project WAV')})()`},
  {js:`(async()=>{const v=document.querySelector('video');v.currentTime=2.7;await new Promise(r=>setTimeout(r,150));await v.play();await new Promise(r=>setTimeout(r,800));v.pause()})()`,wait:200},
  {js:`(async()=>{${bundle}const a=b.assets.find(a=>a.prompt==='whoosh original.wav');if(window.__effects.filter(x=>x===a.url).length<2)throw Error('Preview did not play exact file');console.log('SOUNDS_UI preview exact file playback verified')})()`},
  {js:`(async()=>{${bundle}const d=await window.api.projects.duplicate(p.id),f=await window.api.projects.get(d.id),m=f.project.editor.clipper.moments[0];if(m.sounds[0].fileKey!==b.project.editor.clipper.moments[0].sounds[0].fileKey||!f.assets.some(a=>a.meta.clipperSound===m.sounds[0].fileKey))throw Error('Duplicate lost sound reference');const bank=await window.api.clipper.sounds(d.id);if(!bank[m.sounds[0].fileKey])throw Error('Duplicate exact file not available');console.log('SOUNDS_UI stable keys survive project duplication')})()`},
  {js:'location.reload()',wait:1200},open,{js:`${button('Suara')}.click()`,wait:300},
  {js:`(async()=>{${bundle}const m=b.project.editor.clipper.moments[0];if(!m.sounds[0].fileKey||!document.querySelector('button[aria-label="Jenis bunyi"]').textContent.includes('whoosh original'))throw Error('Reopen selection lost');console.log('SOUNDS_UI selection survives reopen')})()`},
  {quit:true}
])
// Only fixture library files are removed; project copies must still work.
const libraryDir=path.join(userdata,'sound-library','clipper')
for(const group of fs.readdirSync(libraryDir,{withFileTypes:true}).filter(e=>e.isDirectory())){
  for(const file of fs.readdirSync(path.join(libraryDir,group.name))){if(file.endsWith('.wav'))fs.unlinkSync(path.join(libraryDir,group.name,file))}
}
run('export-without-originals',[
  open,{js:`${button('Suara')}.click()`,wait:300},
  {js:`(async()=>{${bundle}const m=b.project.editor.clipper.moments[0],bank=await window.api.clipper.sounds(p.id);if(!bank[m.sounds[0].fileKey])throw Error('Lost copied sound after removal');const j=await window.api.clipper.render(p.id,m.id,{always:null,hook:null});for(let i=0;i<1200;i++){const f=await window.api.projects.get(p.id),job=f.jobs.find(x=>x.id===j.id);if(job.status==='failed')throw Error(job.error);if(job.status==='done'){console.log('SOUND_EXPORT '+JSON.stringify(f.assets.find(a=>a.id===job.resultAssetId)));return}await new Promise(r=>setTimeout(r,100))}throw Error('Render timeout')})()`,wait:100},
  {main:'seed',wait:300},
  {js:`(async()=>{const p=(await window.api.projects.list()).find(p=>p.title!=='Sound library fixture'&&!p.title.includes('salinan')),b=await window.api.projects.get(p.id);await window.api.projects.save({project:b.project,characters:b.characters,clips:b.clips.map(c=>({...c,durationMs:1000}))});})()`,wait:100},
  {main:'export',exportTo:path.join(work,'demo'),wait:100},
  {js:`(async()=>{for(let i=0;i<1200;i++){const all=await window.api.projects.list(),p=all.find(p=>p.title!=='Sound library fixture'&&!p.title.includes('salinan')),b=await window.api.projects.get(p.id),j=b.jobs.filter(j=>j.kind==='export').sort((a,b)=>b.createdAt-a.createdAt)[0];if(j?.status==='failed')throw Error(j.error);if(j?.status==='done'){console.log('SOUNDS_UI normal demo export passed');return}await new Promise(r=>setTimeout(r,100))}throw Error('Demo export timeout')})()`,wait:100},
  {quit:true}
])
const exported=JSON.parse(fs.readFileSync(path.join(work,'export.json'),'utf8'))
assert(Math.abs(exported.durationMs-14000)<70)
const decoded=command(['-v','error','-i',path.join(work,'sound.mp4'),'-vn','-ac','1','-ar','16000','-f','f32le','-'],{encoding:null,maxBuffer:4*1024*1024}).stdout
const samples=new Float32Array(decoded.buffer,decoded.byteOffset,decoded.length/4)
function power(freq,from,seconds){let re=0,im=0;for(let i=Math.round(from*16000);i<Math.round((from+seconds)*16000);i++){const a=2*Math.PI*freq*i/16000;re+=samples[i]*Math.cos(a);im+=samples[i]*Math.sin(a)}return Math.hypot(re,im)/(seconds*16000)}
assert(power(1000,3.1,.4)>power(1000,2,.4)*20,'Export must contain imported 1000 Hz sound at exact cue')
assert(power(880,3.1,.4)<power(1000,3.1,.4)/10,'Export must not substitute old manual sound')
assert(fs.readdirSync(path.join(work,'demo'),{recursive:true}).some(f=>f.endsWith('.mp4')),'Demo export absent')
assert.equal(fs.readdirSync(downloads).length,6,'Original downloads changed')
console.log('PASS imported effects UI/IPC/AI selection, metadata, deduplication, preview, duplication, reopen and MP4 audio timing; '+work)
