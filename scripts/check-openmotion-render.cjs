const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawn, spawnSync } = require('node:child_process')
const repo = path.resolve(__dirname,'..'), ffmpeg = require('ffmpeg-static')
fs.mkdirSync(path.join(repo,'tmp'),{recursive:true})
const work = fs.mkdtempSync(path.join(repo,'tmp/openmotion-render-'))
require('esbuild').buildSync({entryPoints:['src/main/services/openMotionRender.ts'],absWorkingDir:repo,bundle:true,platform:'node',format:'cjs',outfile:path.join(work,'render.cjs'),external:['electron','ffmpeg-static'],tsconfig:'tsconfig.node.json',define:{__dirname:JSON.stringify(path.join(repo,'out/main'))}})
const fixture=require('./fixtures/openmotion-scene.cjs')
fs.writeFileSync(path.join(work,'bootstrap.cjs'),`
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {app,BrowserWindow}=require('electron');app.setPath('userData',${JSON.stringify(path.join(work,'userdata'))});
app.on('window-all-closed',()=>{});
const source=${JSON.stringify(fixture)},work=${JSON.stringify(work)};
app.whenReady().then(async()=>{
const {renderOpenMotion}=require('./render.cjs');
const win=new BrowserWindow({show:false,width:640,height:360,useContentSize:true,frame:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
await win.loadFile(${JSON.stringify(path.join(repo,'out/renderer/openmotion.html'))});
await win.webContents.executeJavaScript('window.__openMotion.load('+JSON.stringify(source)+',640,360,2)');
const take=async(t)=>{await win.webContents.executeJavaScript('window.__openMotion.frame('+t+')');const image=await win.webContents.capturePage({x:0,y:0,width:640,height:360},{stayHidden:true,stayAwake:true});return image;};
const first=await take(.4);await take(1.7);await take(.1);const again=await take(.4);
assert(first.toPNG().equals(again.toPNG()),'Forward/backward seeking changed the same frame');
const middle=await take(1.1);assert(!first.toPNG().equals(middle.toPNG()),'Animation did not move');
assert.equal(await win.webContents.executeJavaScript('typeof window.api'),'undefined');
fs.writeFileSync(path.join(work,'seek.png'),first.toPNG());win.destroy();console.log('PASS deterministic DOM/GSAP/Three.js seeking and no IPC bridge');
for(const [width,height,fps]of[[640,360,30],[360,640,60],[1080,1920,30]]){
 const portrait=width===1080,seconds=portrait?.3:.5,content=portrait?{...source,html:source.html+'<div class="footer"></div>',css:source.css+'#stage .footer{position:absolute;bottom:0;left:0;width:100%;height:100px;background:#ff0000;z-index:10}'}:source;
 const output=path.join(work,width+'x'+height+'.mp4');const result=await renderOpenMotion({source:content,duration:seconds,width,height,fps,output,signal:new AbortController().signal,progress:()=>{}});
 assert.equal(result.durationMs,seconds*1000);assert(result.poster.startsWith('data:image/png;base64,'));console.log('PASS render '+width+'x'+height+' '+fps+' fps');
}
const failed=path.join(work,'failed.mp4');await assert.rejects(renderOpenMotion({source:{...source,code:'return t=>{if(t>.3)throw Error("late fixture error")}'},duration:.5,width:320,height:180,fps:30,output:failed,signal:new AbortController().signal,progress:()=>{}}),/late fixture error/);assert(!fs.existsSync(failed));
const controller=new AbortController(),cancelled=path.join(work,'cancelled.mp4');await assert.rejects(renderOpenMotion({source,duration:2,width:320,height:180,fps:30,output:cancelled,signal:controller.signal,progress:p=>{if(p>0)controller.abort()}}),/dibatalkan/);assert(!fs.existsSync(cancelled));
console.log('PASS late-error preflight, cancellation and cleanup');app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
`)
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;delete env.ELECTRON_RENDERER_URL
const output=fs.openSync(path.join(work,'electron.log'),'w'),child=spawn(require('electron'),[path.join(work,'bootstrap.cjs')],{cwd:repo,env,stdio:['ignore',output,output]});fs.closeSync(output)
const timer=setTimeout(()=>child.kill('SIGKILL'),5*60*1000)
console.log(work)
child.on('close',status=>{
 clearTimeout(timer);console.log(fs.readFileSync(path.join(work,'electron.log'),'utf8').slice(-3500))
 try{
  assert.equal(status,0)
  for(const name of['640x360','360x640','1080x1920']){const video=path.join(work,name+'.mp4'),r=spawnSync(ffmpeg,['-hide_banner','-i',video,'-f','null','-'],{encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stderr);assert(r.stderr.includes(name));assert.match(r.stderr,name==='360x640'?/60 fps/:/30 fps/)}
  const bottom=spawnSync(ffmpeg,['-v','error','-i',path.join(work,'1080x1920.mp4'),'-vf','format=rgb24,crop=2:2:0:1900','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','pipe:1'],{windowsHide:true});assert.equal(bottom.status,0);assert(bottom.stdout[0]>200&&bottom.stdout[1]<50&&bottom.stdout[2]<50,'Full-HD portrait DOM footer was clipped');
  console.log('PASS OpenMotion real browser pixels, seek consistency, portrait/landscape 30/60 fps, errors and cancellation; '+work)
 }catch(error){console.error(error);process.exitCode=1}
})
