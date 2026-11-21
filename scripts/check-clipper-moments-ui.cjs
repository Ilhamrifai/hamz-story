// End-to-end Electron search through the actual preload/IPC/LLM route, with isolated data and no network or API quota.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { spawnSync } = require('node:child_process')
const esbuild = require('esbuild')
const root = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(root, 'tmp/clipper-moments-ui-'))
const userdata = path.join(work, 'userdata'), source = path.join(work, 'source.mp4')
const ffmpeg = require('ffmpeg-static')
const generated = spawnSync(ffmpeg, ['-v','error','-y','-f','lavfi','-i','color=c=0x24465f:s=640x360:r=2:d=450','-f','lavfi','-i','sine=frequency=440:duration=450','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',source], {windowsHide:true,encoding:'utf8'})
assert.equal(generated.status,0,generated.stderr)
const transcript = Array.from({length:1500},(_,i)=>[`Baris sumber ${i}.`,i*.3,i*.3+.25])
transcript[10][0]='Senjata emas saya hilang, nanti pengen cari mobil baru.'
transcript[200][0]='Misi selesai, akhirnya berhasil setelah gagal tiga kali!'
transcript[400][0]='Tenang, gue jago parkir, eh malah menabrak pagar!';
transcript[405][0]='Beloknya terlalu cepat, tunggu roda depan melewati pagar sebelum membelok.';
transcript[500][0]='NPC sudah turun, tetapi mobilnya malah jalan sendiri!';
transcript[800][0]='Akhirnya mobil merah baru terbuka, ini percobaan pertama saya!'
transcript[900][0]='Dapat mobil biru baru, ayo langsung coba!'
transcript[1100][0]='Baru menemukan motor hijau, ini percobaan pertama saya!'
const fixture=path.join(work,'fixture.cjs')
esbuild.buildSync({stdin:{contents:`
  import {createProject,listProjects,touchProject,patchEditor,insertAsset} from './src/main/repo';
  import {assetAbsPath} from './src/main/paths';import {setSettings,getSettings} from './src/main/settings';
  import {mkdirSync,copyFileSync,writeFileSync} from 'node:fs';import {dirname} from 'node:path';
  export function seed(){
    setSettings({llmProvider:'custom',customBaseUrl:'http://127.0.0.1:9/v1',llmModels:{...getSettings().llmModels,custom:'moments-fixture'}});
    if(listProjects().some(p=>p.title==='Moment search fixture'))return;
    const p=createProject({clipper:true});touchProject(p.id,{title:'Moment search fixture'});
    const file=assetAbsPath(p.id,'clipper/source.mp4');mkdirSync(dirname(file),{recursive:true});copyFileSync(${JSON.stringify(source)},file);
    writeFileSync(file+'.transcript.json',JSON.stringify({language:'id',source:'youtube',words:${JSON.stringify(transcript)}}));
    insertAsset({projectId:p.id,kind:'video',localPath:'clipper/source.mp4',width:640,height:360,durationMs:450000,meta:{clipperSource:true,hasAudio:true,transcript:{words:1500,source:'youtube',language:'id'}}});
    patchEditor(p.id,{captionStyle:'none',clipper:{hook:{show:false},subtitles:{show:false},moments:Array.from({length:8},(_,i)=>({id:'old-'+i,startMs:i*15000,endMs:i*15000+14000,title:'Klip lama '+i,hook:'',description:'',reason:'Pilihan sebelum pencarian baru.',score:80}))}});
  }`,resolveDir:root,loader:'ts'},outfile:fixture,bundle:true,packages:'external',platform:'node',format:'cjs',tsconfig:path.join(root,'tsconfig.node.json')})
// This fake provider enforces the categories received through the real wire protocol and records image counts.
function fakeProvider(body, transcript) {
  const system=body.messages[0].content,user=body.messages[1].content
  const prompt=typeof user==='string'?user:user[0].text
  const name=body.response_format.json_schema.name
  const selected=system.match(/Selected kinds: ([^.]+)\./)[1].split(', ')
  const images=Array.isArray(user)?user.filter(p=>p.type==='image_url').length:0
  if(name==='clipper_moments'){
    const rows=prompt.split('Transcript (line, start seconds, end seconds, text):\n')[1].split('\n').map(row=>{const cells=row.split('\t');return {n:Number(cells[0]),time:Number(cells[1]),text:cells[3]}})
    const moments=[]
    for(const [i,category] of [[10,'new_weapon'],[200,'achievement'],[400,'funny'],[400,'education'],[500,'absurd'],[800,'new_vehicle'],[900,'new_vehicle'],[1100,'new_vehicle']]){
      const row=rows.find(r=>r.text===transcript[i][0]);if(!row)continue
      const title=i===10?'Senjata hilang':i===200?'Misi selesai':i===400?'Jago parkir lalu menabrak pagar':i===500?'Mobil NPC jalan sendiri':`Kendaraan baru ${i}`
      moments.push({first:row.n-1,last:row.n+(category==='education'?10:4),eventLine:row.n,payoffLine:row.n+(category==='education'?9:3),eventKey:`source-event-${i}`,title,hook:'',description:'Reaksi pertama pemain.',categories:[category],evidenceSource:'transcript',evidenceLine:row.n+(category==='education'?5:0),evidenceQuote:category==='education'?transcript[405][0]:row.text,reason:`${title} memperlihatkan hasil dan reaksi pertama yang membuat penonton penasaran.`,score:90})
    }
    return {name,selected,images,answer:{moments},firstTime:rows[0].time,lastTime:rows.at(-1).time}
  }
  if(name==='clipper_moments_rank'){
    const candidates=JSON.parse(prompt)
    // Independent evidence check rejects the false loss claim; do not just trust its supplied category.
    return {name,selected,images,answer:{ids:candidates.filter(c=>!c.evidence.includes('saya hilang')).map(c=>c.id)}}
  }
  assert.equal(name,'clipper_moment_verify')
  assert(images>=3,'visual verification receives actual extracted frames')
  const c=JSON.parse(prompt)
  return {name,selected,images,answer:{confirmed:!c.candidate.title.includes('1100'),categories:c.candidate.categories,evidenceSource:'visual',evidenceLine:c.transcript[1].line,evidenceQuote:'Notifikasi kendaraan baru dan reaksi pertama pada frame bertanda waktu.',reason:'Kendaraan baru terbuka lalu langsung dicoba, sehingga hasil dan reaksinya jelas.',score:92}}
}
const bootstrap=path.join(work,'bootstrap.cjs')
fs.writeFileSync(bootstrap,`
  const {app}=require('electron'),fs=require('node:fs');app.setAppPath(${JSON.stringify(root)});
  const assert=require('node:assert/strict'),transcript=${JSON.stringify(transcript)},fakeProvider=${fakeProvider.toString()};
  global.fetch=async(url,opts)=>{
    if(String(url)!=='http://127.0.0.1:9/v1/chat/completions')throw Error('Network disabled by moment fixture');
    const result=fakeProvider(JSON.parse(opts.body),transcript),{answer,...record}=result;
    fs.appendFileSync(${JSON.stringify(path.join(work,'requests.jsonl'))},JSON.stringify(record)+'\\n');
    await new Promise(r=>setTimeout(r,180));
    return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(answer)},finish_reason:'stop'}]}),{headers:{'Content-Type':'application/json'}});
  };
  app.on('browser-window-created',(_e,w)=>{w.setSize(1180,720);w.webContents.on('console-message',e=>{
    if(e.message.startsWith('MOMENT_EXPORT ')){const a=JSON.parse(e.message.slice('MOMENT_EXPORT '.length));fs.copyFileSync(require('node:path').join(${JSON.stringify(userdata)},'projects',a.projectId,a.localPath),${JSON.stringify(path.join(work,'moment.mp4'))});fs.writeFileSync(${JSON.stringify(path.join(work,'moment-export.json'))},JSON.stringify(a));}
  })});
  require(${JSON.stringify(path.join(root,'out/main/index.js'))});app.whenReady().then(()=>require(${JSON.stringify(fixture)}).seed());`)
const button=t=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(t)})`
const clickKind=t=>({js:`document.querySelector('button[aria-label=${JSON.stringify(t)}]').click()`,wait:120})
const open={js:`[...document.querySelectorAll('article')].find(a=>a.textContent.includes('Moment search fixture')).querySelector('button').click()`,wait:900}
const bundle=`const p=(await window.api.projects.list()).find(p=>p.title==='Moment search fixture'),b=await window.api.projects.get(p.id);`
function waitResult(n){return {js:`(async()=>{for(let i=0;i<900;i++){const e=document.querySelector('[aria-label="Hasil pencarian momen"]');if(e?.textContent.startsWith('${n} dari 8')&&!document.querySelector('button[aria-label="Jenis momen"]').disabled){console.log('MOMENTS_UI result ${n} of 8');return}await new Promise(r=>setTimeout(r,100))}throw Error('Search did not complete: '+document.body.innerText)})()`,wait:1400}}
function run(name,plan){
  for(const step of plan)if(step.js)new vm.Script(step.js)
  const planPath=path.join(work,name+'.json'),logPath=path.join(work,name+'.log');fs.writeFileSync(planPath,JSON.stringify(plan,null,2))
  const env={...process.env,STUDIO_USER_DATA:userdata,STUDIO_CAPTURE_PLAN:planPath,STUDIO_LOG:logPath};delete env.ELECTRON_RUN_AS_NODE
  const result=spawnSync(require('electron'),[bootstrap],{cwd:root,env,windowsHide:true,encoding:'utf8',timeout:240000})
  fs.writeFileSync(path.join(work,name+'-stderr.log'),result.stderr??'')
  const log=fs.readFileSync(logPath,'utf8');console.log(log)
  if(result.error)throw result.error
  assert.equal(result.status,0,result.stderr);assert(!log.includes('step failed')&&!log.includes('screenshot failed'),log);return log
}
run('search',[
  open,clickKind('Jenis momen'),
  {js:`if(document.querySelector('button[aria-label="Otomatis"]').getAttribute('aria-pressed')!=='true')throw Error('Auto not initial selection');console.log('MOMENTS_UI compatible default auto')`,shot:path.join(work,'kind-menu.png')},
  clickKind('Kocak'),clickKind('Kendaraan baru'),
  {js:`if(['Kocak','Kendaraan baru'].some(k=>document.querySelector('button[aria-label="'+k+'"]').getAttribute('aria-pressed')!=='true')||document.querySelector('button[aria-label="Otomatis"]').getAttribute('aria-pressed')==='true')throw Error('Multi select failed')`},
  clickKind('Otomatis'),clickKind('Kendaraan baru'),clickKind('Pencapaian'),
  {js:`${button('Selesai')}.click()`,wait:1400},
  {js:`${button('Cari lagi')}.click()`,wait:150},
  {js:`${button('Cari momen baru')}.click()`,wait:80},
  {js:`if(!document.querySelector('button[aria-label="Jenis momen"]').disabled)throw Error('Category selection not locked during search')`},
  waitResult(4),
  {js:`(async()=>{${bundle}const s=b.project.editor.clipper;if(s.moments.length!==4||s.moments.some(m=>m.id.startsWith('old-'))||!s.moments.some(m=>m.categories.includes('achievement'))||!s.moments.some(m=>m.startMs>200000))throw Error('Multi search filtered old clips instead of finding source events');if(!document.body.textContent.includes('Kenapa AI memilihnya')||!document.body.textContent.includes('Kendaraan baru'))throw Error('Result category/reason absent in editor');console.log('MOMENTS_UI real IPC replaced 8 old clips with 4 new categorized source events and reasons');console.log(document.body.innerText)})()`,shot:path.join(work,'multi-results.png')},
  {js:`[...document.querySelectorAll('section')].find(e=>e.textContent.includes('Kenapa AI memilihnya')).scrollIntoView({block:'center'})`,wait:120,shot:path.join(work,'result-reason.png')},
  clickKind('Jenis momen'),clickKind('Pencapaian'),
  {js:`${button('Selesai')}.click()`,wait:120},
  {js:`${button('Cari lagi')}.click()`,wait:100},
  {js:`${button('Cari momen baru')}.click()`,wait:120},waitResult(3),
  {shot:path.join(work,'vehicle-results.png')},
  clickKind('Jenis momen'),clickKind('Cek gambar video'),
  {js:`${button('Selesai')}.click()`,wait:100},
  {js:`${button('Cari lagi')}.click()`,wait:100},
  {js:`${button('Cari momen baru')}.click()`,wait:100},waitResult(2),
  {js:`(async()=>{${bundle}const s=b.project.editor.clipper;if(s.moments.length!==2||!s.momentSearch.visual||s.moments.some(m=>!m.categories.includes('new_vehicle')))throw Error('Visual check not integrated');console.log('MOMENTS_UI visual verification rejected unsupported third candidate and preserved 2/8')})()`,shot:path.join(work,'visual-results.png')},
  {js:`(async()=>{${bundle}const m=b.project.editor.clipper.moments[0],j=await window.api.clipper.render(p.id,m.id,{always:null,hook:null});for(let i=0;i<1200;i++){const f=await window.api.projects.get(p.id),job=f.jobs.find(x=>x.id===j.id);if(job.status==='failed')throw Error(job.error);if(job.status==='done'){const a=f.assets.find(a=>a.id===job.resultAssetId);if(Math.abs(a.durationMs-(m.endMs-m.startMs))>40)throw Error('Export cut differs from searched moment');console.log('MOMENT_EXPORT '+JSON.stringify(a));return}await new Promise(r=>setTimeout(r,100))}throw Error('Moment export timeout')})()`,wait:100},
  {quit:true}
])
run('reopen-empty',[
  open,
  {js:`(async()=>{${bundle}const s=b.project.editor.clipper;if(s.momentSearch.kinds.join()!=='new_vehicle'||!s.momentSearch.visual||s.moments.length!==2||s.momentSearchReport.found!==2)throw Error('Search/options/result not persisted');console.log('MOMENTS_UI options, categories, reasons and result report survived reopen')})()`},
  clickKind('Jenis momen'),clickKind('Kendaraan baru'),clickKind('Senjata baru'),clickKind('Cek gambar video'),
  {js:`${button('Selesai')}.click()`,wait:120},
  {js:`${button('Cari lagi')}.click()`,wait:100},
  {js:`${button('Cari momen baru')}.click()`,wait:100},waitResult(0),
  {js:`(async()=>{${bundle}const s=b.project.editor.clipper;if(s.moments.length||s.momentSearchReport.found!==0)throw Error('Empty result not saved');if(document.body.innerText.includes('Model tidak menemukan momen'))throw Error('Empty result treated as crash');console.log('MOMENTS_UI discussing lost weapon produced empty search with an explanation')})()`,shot:path.join(work,'empty-results.png')},
  {quit:true}
])
run('new-kinds',[
  open,clickKind('Jenis momen'),clickKind('Senjata baru'),clickKind('Kocak'),clickKind('Konyol / Absurd'),clickKind('Edukasi / Tips'),
  {js:`if(['Kocak','Konyol / Absurd','Edukasi / Tips'].some(k=>document.querySelector('button[aria-label="'+k+'"]').getAttribute('aria-pressed')!=='true'))throw Error('New kinds not selectable');console.log('MOMENTS_UI Kocak/Absurd/Tips are selected')`,shot:path.join(work,'new-kinds.png')},
  {js:`${button('Selesai')}.click()`,wait:1400},
  {js:`${button('Cari momen (AI)')}.click()`,wait:100},waitResult(2),
  {js:`(async()=>{${bundle}const s=b.project.editor.clipper,m=s.moments.find(m=>m.title.includes('parkir'));if(s.moments.length!==2||!m||!m.categories.includes('funny')||!m.categories.includes('education')||!s.moments.some(m=>m.categories.includes('absurd')))throw Error('New kinds or merged labels missing');if(m.startMs>=120000||m.endMs<123000)throw Error('Merged clip omitted quip or explanation');if(!document.body.textContent.includes('Kocak')||!document.body.textContent.includes('Edukasi / Tips'))throw Error('Multi labels absent from editor');console.log('MOMENTS_UI one parking clip includes quip/reaction/explanation with two labels, plus one absurd NPC clip')})()`,shot:path.join(work,'new-kind-results.png')},
  {js:'location.reload()',wait:1600},open,
  {js:`(async()=>{${bundle}const s=b.project.editor.clipper;if(s.momentSearch.kinds.join()!=='funny,absurd,education'||!s.moments.some(m=>m.categories.includes('education')&&m.categories.includes('funny')))throw Error('New kind persistence failed');console.log('MOMENTS_UI new kinds and multiple labels survived reload')})()`},
  {quit:true}
])
const requests=fs.readFileSync(path.join(work,'requests.jsonl'),'utf8').trim().split('\n').map(JSON.parse)
for(const kinds of ['achievement,new_vehicle','new_vehicle','new_weapon']){
  const discovery=requests.filter(r=>r.name==='clipper_moments'&&r.selected.join()===kinds)
  assert(discovery.some(r=>r.firstTime===0)&&discovery.some(r=>r.lastTime>400),`category ${kinds} must search to source end`)
}
assert(requests.some(r=>r.name==='clipper_moments'&&r.images===8))
assert(requests.some(r=>r.name==='clipper_moment_verify'&&r.images>=3))
assert(!requests.some(r=>r.selected.includes('auto')&&r.selected.length>1))
const exported=JSON.parse(fs.readFileSync(path.join(work,'moment-export.json'),'utf8'))
const decode=spawnSync(ffmpeg,['-hide_banner','-i',path.join(work,'moment.mp4'),'-f','null','-'],{windowsHide:true,encoding:'utf8'})
assert.equal(decode.status,0,decode.stderr)
assert(decode.stderr.includes('Audio: aac')&&decode.stderr.includes('1080x1920'))
const duration=decode.stderr.match(/Duration: (\d+):(\d+):([\d.]+)/)
assert(Math.abs((Number(duration[1])*3600+Number(duration[2])*60+Number(duration[3]))*1000-exported.durationMs)<70)
console.log('PASS real moment kinds UI, multi selection, full-source IPC requests, frame extraction/vision, ranking, category labels/reasons, fewer/empty results and reopen: '+work)
