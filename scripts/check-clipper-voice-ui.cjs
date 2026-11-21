// Real RNNoise processing of synthetic speech + noise, Electron comparison/playback, cancellation and MP4 export.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const vm = require('node:vm')
const { spawnSync } = require('node:child_process')
const esbuild = require('esbuild')
const root = path.resolve(__dirname, '..')
const ffmpeg = require('ffmpeg-static')
const work = fs.mkdtempSync(path.join(root, 'tmp/clipper-voice-ui-'))
const userdata = path.join(work, 'userdata')
function command(exe,args,options={}) {
  const r=spawnSync(exe,args,{windowsHide:true,encoding:'utf8',...options})
  if(r.error)throw r.error
  assert.equal(r.status,0,r.stderr);return r
}
async function main(){
  const modelPath=path.join(root,'tmp/voice-focus-research/lq.rnnn')
  if(!fs.existsSync(modelPath)){
    const response=await fetch('https://raw.githubusercontent.com/GregorR/rnnoise-models/master/leavened-quisling-2018-08-31/lq.rnnn',{signal:AbortSignal.timeout(60000)})
    assert(response.ok);fs.mkdirSync(path.dirname(modelPath),{recursive:true});fs.writeFileSync(modelPath,Buffer.from(await response.arrayBuffer()))
  }
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(modelPath)).digest('hex'),'1957528b752799fddf06270bc5469af7cf54c3badc358544ae2abed730943ff9')
  const speech=path.join(work,'speech.wav'),source=path.join(work,'source.mp4')
  command('powershell.exe',['-NoProfile','-NonInteractive','-Command',`Add-Type -AssemblyName System.Speech; $voiceFixture = New-Object System.Speech.Synthesis.SpeechSynthesizer; $voiceFixture.SetOutputToWaveFile('${speech.replace(/'/g,"''")}'); $voiceFixture.Speak('Listen to the streamer. The game is too loud.'); $voiceFixture.Dispose()`])
  command(ffmpeg,['-v','error','-y','-f','lavfi','-i','color=c=0x24465f:s=1280x720:r=30:d=12','-i',speech,'-f','lavfi','-i','anoisesrc=color=white:amplitude=0.07:sample_rate=48000:duration=12:seed=42','-filter_complex','[1:a]aresample=48000,adelay=3000:all=1,volume=1.5[s];[s][2:a]amix=inputs=2:normalize=0:duration=longest[a]','-map','0:v','-map','[a]','-t','12','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',source])
  const fixture=path.join(work,'fixture.cjs')
  esbuild.buildSync({stdin:{contents:`
    import {createProject,listProjects,touchProject,patchEditor,insertAsset} from './src/main/repo';
    import {assetAbsPath} from './src/main/paths';import {mkdirSync,copyFileSync} from 'node:fs';import {dirname} from 'node:path';
    export function seed(){if(listProjects().some(p=>p.title==='Voice fixture'))return;
      const p=createProject({clipper:true});touchProject(p.id,{title:'Voice fixture'});
      const file=assetAbsPath(p.id,'clipper/source.mp4');mkdirSync(dirname(file),{recursive:true});copyFileSync(${JSON.stringify(source)},file);
      insertAsset({projectId:p.id,kind:'video',localPath:'clipper/source.mp4',durationMs:12000,width:1280,height:720,meta:{clipperSource:true,hasAudio:true}});
      const m={startMs:1000,endMs:10000,title:'Voice',hook:'',description:'',reason:'',score:0};
      patchEditor(p.id,{captionStyle:'none',clipper:{layout:{kind:'fit',fit:{bg:'white',shape:'rectangle',radius:36,x:.5,y:.38,zoom:.9}},hook:{show:false},subtitles:{show:false},moments:[{...m,id:'one'},{...m,id:'two'}]}});
    }`,resolveDir:root,loader:'ts'},outfile:fixture,bundle:true,packages:'external',platform:'node',format:'cjs',tsconfig:path.join(root,'tsconfig.node.json')})
  const bootstrap=path.join(work,'bootstrap.cjs')
  fs.writeFileSync(bootstrap,`
    const {app}=require('electron'),fs=require('node:fs'),path=require('node:path');app.setAppPath(${JSON.stringify(root)});
    let mode='bad',downloads=0;
    global.fetch=async(url)=>{
      if(!String(url).includes('GregorR/rnnoise-models/'))throw Error('Network disabled by voice fixture');
      const model=fs.readFileSync(${JSON.stringify(modelPath)});if(mode==='bad')model[0]^=255;
      fs.writeFileSync(${JSON.stringify(path.join(work,'downloads.txt'))},String(++downloads));return new Response(model);
    };
    app.on('browser-window-created',(_e,w)=>{w.setSize(1180,720);w.webContents.on('console-message',e=>{
      if(e.message==='VOICE_MODEL_GOOD')mode='good';
      if(e.message.startsWith('VOICE_EXPORT ')){const a=JSON.parse(e.message.slice('VOICE_EXPORT '.length));fs.copyFileSync(path.join(${JSON.stringify(userdata)},'projects',a.projectId,a.localPath),${JSON.stringify(path.join(work,'focused.mp4'))});}
    })});
    require(${JSON.stringify(path.join(root,'out/main/index.js'))});app.whenReady().then(()=>require(${JSON.stringify(fixture)}).seed());`)
  const button=t=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(t)})`
  const bundle=`const p=(await window.api.projects.list()).find(p=>p.title==='Voice fixture'),b=await window.api.projects.get(p.id);`
  const monitor=`(()=>{const Base=window.Audio;window.__voiceAudios=[];window.Audio=function(...args){const a=new Base(...args);window.__voiceAudios.push(a);return a};window.Audio.prototype=Base.prototype})()`
  const open={js:`[...document.querySelectorAll('article')].find(a=>a.textContent.includes('Voice fixture')).querySelector('button').click()`,wait:900}
  const waitFocus=status=>`(async()=>{${bundle}for(let i=0;i<600;i++){const f=await window.api.projects.get(p.id),j=f.jobs.filter(j=>j.provider==='voice-focus').sort((a,b)=>b.createdAt-a.createdAt)[0];if(j&&!['queued','running'].includes(j.status)){if(j.status!==${JSON.stringify(status)})throw Error(j.error||j.status);console.log('VOICE_UI focus job '+j.status);return}await new Promise(r=>setTimeout(r,100))}throw Error('Focus timeout')})()`
  const run=(name,plan)=>{
    for(const step of plan)if(step.js)new vm.Script(step.js)
    const planPath=path.join(work,name+'.json'),logPath=path.join(work,name+'.log');fs.writeFileSync(planPath,JSON.stringify(plan,null,2))
    const env={...process.env,STUDIO_USER_DATA:userdata,STUDIO_CAPTURE_PLAN:planPath,STUDIO_LOG:logPath};delete env.ELECTRON_RUN_AS_NODE
    const result=spawnSync(require('electron'),[bootstrap],{cwd:root,env,windowsHide:true,encoding:'utf8',timeout:240000})
    fs.writeFileSync(path.join(work,name+'-stderr.log'),result.stderr??'');const log=fs.readFileSync(logPath,'utf8');console.log(log)
    if(result.error)throw result.error
    assert.equal(result.status,0,result.stderr);assert(!log.includes('step failed')&&!log.includes('screenshot failed'),log);return log
  }
  run('process',[
    {js:monitor,wait:0},open,
    {js:`${button('Suara')}.click()`,wait:200,shot:path.join(work,'voice-controls.png')},
    {js:`${button('Proses klip ini')}.click()`,wait:150},
    {js:waitFocus('failed'),wait:300},
    {js:`(async()=>{${bundle}if(b.assets.some(a=>a.meta.clipperVoiceFocusKey)||b.project.editor.clipper.moments[0].voiceFocus?.enabled)throw Error('Bad model published audio');console.log('VOICE_UI corrupt model rejected without replacing original');console.log('VOICE_MODEL_GOOD')})()`,wait:100},
    {js:`${button('Proses klip ini')}.click()`,wait:150},
    {js:waitFocus('done'),wait:1600,shot:path.join(work,'voice-ready.png')},
    {js:`(async()=>{${bundle}const s=b.project.editor.clipper;if(!s.moments[0].voiceFocus?.enabled||s.moments[1].voiceFocus)throw Error('Result not activated per clip');if(${button('Hasil')}.getAttribute('aria-pressed')!=='true')throw Error('Result control inactive');console.log('VOICE_UI real model processed cut and selected result; other clip unchanged');console.log(document.body.innerText)})()`,wait:100},
    {js:`${button('Dengarkan pilihan ini')}.click()`,wait:600},
    {js:`(()=>{const v=document.querySelector('video'),a=window.__voiceAudios.find(a=>a.src.includes('/clipper/voice/')&&!a.paused);if(!v.muted||!a||Math.abs(a.currentTime-(v.currentTime-1))>.15)throw Error('Processed preview not synchronized/muted');console.log('VOICE_UI processed audio plays while source is muted');v.currentTime=6})()`,wait:350},
    {js:`(()=>{const v=document.querySelector('video'),a=window.__voiceAudios.find(a=>a.src.includes('/clipper/voice/')&&!a.paused);if(!a||Math.abs(a.currentTime-(v.currentTime-1))>.15)throw Error('Seek drift');v.pause();console.log('VOICE_UI seek keeps voice synchronized')})()`,wait:150},
    {js:`(()=>{if(window.__voiceAudios.some(a=>a.src.includes('/clipper/voice/')&&!a.paused))throw Error('Voice still playing after pause');${button('Asli')}.click()})()`,wait:1600},
    {js:`(()=>{if(document.querySelector('video').muted)throw Error('Original remains muted');console.log('VOICE_UI original comparison restores source sound');${button('Hasil')}.click()})()`,wait:1600},
    {js:`${button('Proses klip ini')}.click()`,wait:150},
    {js:waitFocus('done'),wait:1600},
    {js:`(async()=>{${bundle}if(b.assets.filter(a=>a.meta.clipperVoiceFocusKey).length!==1)throw Error('Cache hit created duplicate audio');console.log('VOICE_UI cached result survives fast job completion')})()`,wait:100},
    {quit:true}
  ])
  assert.equal(Number(fs.readFileSync(path.join(work,'downloads.txt'),'utf8')),2,'bad download retried, then model reused')
  const log=run('reopen-export',[
    {js:monitor,wait:0},open,
    {js:`${button('Suara')}.click()`,wait:200},
    {js:`(async()=>{${bundle}if(!b.project.editor.clipper.moments[0].voiceFocus?.enabled||${button('Hasil')}.getAttribute('aria-pressed')!=='true')throw Error('Voice choice lost on reopen');const copy=await window.api.projects.duplicate(p.id),d=await window.api.projects.get(copy.id);if(!d.project.editor.clipper.moments[0].voiceFocus?.enabled||!d.assets.some(a=>a.meta.clipperVoiceFocusKey))throw Error('Duplicate lost focus');await window.api.projects.remove(copy.id);console.log('VOICE_UI result persisted and project duplication copied the audio')})()`,wait:100},
    {js:`(async()=>{${bundle}const j=await window.api.clipper.render(p.id,'one',{always:null,hook:null});for(let i=0;i<900;i++){const f=await window.api.projects.get(p.id),job=f.jobs.find(x=>x.id===j.id);if(job.status==='failed')throw Error(job.error);if(job.status==='done'){console.log('VOICE_EXPORT '+JSON.stringify(f.assets.find(a=>a.id===job.resultAssetId)));return}await new Promise(r=>setTimeout(r,100))}throw Error('Render timeout')})()`,wait:100},
    {js:`(async()=>{${bundle}const s=b.project.editor.clipper;s.moments[0]={...s.moments[0],startMs:1100,voiceFocus:{strength:'strong',enabled:false}};await window.api.projects.save({project:b.project,characters:b.characters,clips:b.clips});const jobs=await Promise.all([window.api.clipper.focusVoice(p.id,'one','strong'),window.api.clipper.focusVoice(p.id,'one','strong')]);if(jobs[0].id!==jobs[1].id)throw Error('Duplicate jobs started');await window.api.generate.cancel(jobs[0].id);for(let i=0;i<200;i++){const f=await window.api.projects.get(p.id),j=f.jobs.find(j=>j.id===jobs[0].id);if(j.status==='canceled'){if(f.assets.filter(a=>a.meta.clipperVoiceFocusKey).length!==1)throw Error('Canceled job published audio');console.log('VOICE_UI duplicate clicks deduplicated and cancellation preserved old audio');return}if(j.status==='done')throw Error('Cancellation missed');await new Promise(r=>setTimeout(r,50))}throw Error('Cancel timeout')})()`,wait:100},
    {js:`(async()=>{${bundle}const j=await window.api.clipper.focusVoice(p.id,'one','strong');b.project.editor.clipper.moments[0].startMs=1200;await window.api.projects.save({project:b.project,characters:b.characters,clips:b.clips});for(let i=0;i<200;i++){const f=await window.api.projects.get(p.id),job=f.jobs.find(x=>x.id===j.id);if(job.status==='failed'){if(!job.error.includes('berubah')||f.assets.filter(a=>a.meta.clipperVoiceFocusKey).length!==1)throw Error('Stale result published');console.log('VOICE_UI changed cut rejected stale result');return}if(job.status==='done')throw Error('Stale result accepted');await new Promise(r=>setTimeout(r,50))}throw Error('Stale timeout')})()`,wait:100},
    {main:'seed',wait:100},
    {js:`(async()=>{const p=(await window.api.projects.list()).find(p=>p.title!=='Voice fixture'),b=await window.api.projects.get(p.id);await window.api.projects.save({project:b.project,characters:b.characters,clips:b.clips.map(c=>({...c,durationMs:1000}))})})()`,wait:100},
    {main:'export',exportTo:path.join(work,'demo'),wait:100},
    {js:`(async()=>{const p=(await window.api.projects.list()).find(p=>p.title!=='Voice fixture');for(let i=0;i<900;i++){const b=await window.api.projects.get(p.id),j=b.jobs.find(j=>j.kind==='export');if(j?.status==='failed')throw Error(j.error);if(j?.status==='done')return;await new Promise(r=>setTimeout(r,100))}throw Error('Demo timeout')})()`,wait:100},
    {quit:true}
  ])
  assert(log.includes('VOICE_EXPORT '))
  const entry=JSON.parse(log.match(/VOICE_EXPORT (\{[^\n]+\})/)[1])
  const audioDir=path.join(userdata,'projects',entry.projectId,'clipper/voice')
  const clean=path.join(audioDir,fs.readdirSync(audioDir).find(f=>f.endsWith('.wav')))
  const decode=(file,extra=[])=>{
    const r=command(ffmpeg,['-v','error',...extra,'-i',file,'-vn','-ac','1','-ar','16000','-f','f32le','-'],{encoding:null,maxBuffer:4*1024*1024})
    const b=r.stdout;return Float32Array.from({length:b.length/4},(_,i)=>b.readFloatLE(i*4))
  }
  const original=decode(source,['-ss','1','-t','9']),processed=decode(clean),exported=decode(path.join(work,'focused.mp4'))
  assert(Math.abs(processed.length/16000-9)<.001&&Math.abs(exported.length/16000-9)<.06,'duration preserved')
  const rms=(a,from,to)=>{let sum=0;for(let i=from*16000;i<to*16000;i++)sum+=a[i]*a[i];return Math.sqrt(sum/((to-from)*16000))}
  const oldRatio=rms(original,7,8)/rms(original,2.2,3.2),newRatio=rms(processed,7,8)/rms(processed,2.2,3.2)
  assert(newRatio<oldRatio*.8,`noise-to-speech ratio improved: ${oldRatio} -> ${newRatio}`)
  let cross=0,a2=0,b2=0
  for(let i=0;i<processed.length;i++){cross+=processed[i]*exported[i];a2+=processed[i]**2;b2+=exported[i]**2}
  assert(cross/Math.sqrt(a2*b2)>.97,'MP4 uses the same processed track as preview')
  let best={score:-1,lag:0}
  for(let lag=-640;lag<=640;lag+=4){let dot=0,x2=0,y2=0;for(let i=35200;i<51200;i+=2){const x=original[i],y=processed[i+lag];dot+=x*y;x2+=x*x;y2+=y*y}const score=dot/Math.sqrt(x2*y2);if(score>best.score)best={score,lag}}
  assert(Math.abs(best.lag)/16000<.005&&best.score>.3,'RNNoise frame delay is compensated against source picture')
  for(const [file,sec] of [[path.join(work,'focused.mp4'),9],[path.join(work,'demo/demo-export.mp4'),4]]){
    const r=command(ffmpeg,['-hide_banner','-i',file,'-f','null','-'])
    assert.equal(Number([...r.stderr.matchAll(/frame=\s*(\d+)/g)].at(-1)[1]),sec*30)
  }
  console.log('VOICE_UI noise/speech ratio '+oldRatio.toFixed(3)+' -> '+newRatio.toFixed(3)+', sync lag '+best.lag/16+'ms')
  console.log('VOICE_UI real RNNoise, checksum failure/retry, cache, playback/seek, persistence, duplication, cancel, stale cut and MP4 checks passed: '+work)
}
main().catch(error=>{console.error(error);process.exitCode=1})
