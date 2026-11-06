/* Explain one object across an adaptive sequence. No paid models or real user data. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),esbuild=require('esbuild')
const root=path.resolve(__dirname,'..'),work=fs.mkdtempSync(path.join(root,'tmp','explainer-check-'))
let checks=0
async function check(name,fn){await fn();checks++;console.log('PASS '+name)}
async function bundle(entry,name,mocks={}){
  const outfile=path.join(work,name+'.cjs')
  await esbuild.build({entryPoints:[path.join(root,entry)],outfile,bundle:true,platform:'node',format:'cjs',packages:'external',tsconfig:path.join(root,'tsconfig.node.json'),plugins:[{name:'fixture',setup(b){for(const[file,contents]of Object.entries(mocks))b.onLoad({filter:new RegExp(file.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replaceAll('/','[\\\\/]')+'$')},()=>({contents,loader:'ts'}))}}]})
  return require(outfile)
}
async function main(){
  const shared=await bundle('src/shared/explainer.ts','shared'),script=await bundle('src/shared/script.ts','timing')
  await check('total duration drives scene and word budgets; old narration timing stays compatible',()=>{
    for(const[seconds,scenes]of [[60,2],[90,3],[120,4],[600,20]])assert.equal(shared.explainerPlan(seconds).scenes,scenes)
    for(const scenes of [2,3])assert.equal(shared.explainerPlan(60,{style:'cutout',scenes}).scenes,scenes)
    assert.equal(shared.explainerPlan(180,{style:'cutout',scenes:2}).exceedsLimit,true)
    assert.deepEqual(shared.explainerSettings({style:'invalid'}),{style:'notebook'});assert.equal(shared.explainerSettings(null),undefined)
    const text=Array(140).fill('objek').join(' ')
    assert.equal(script.estimateNarrationMs(text),15000);assert(script.estimateNarrationMs(text,60)>50000)
    assert.equal(shared.explainerPlan(60).minWords,138)
  })
  await check('estimated cue ranges cover the narration without truncating after one sentence',()=>{
    const cues=shared.animationCues('Objek punya bagian. Bagian bergerak bersama. Lalu terlihat hasilnya.',10000)
    assert.equal(cues.timing,'estimated');assert.equal(cues.cues.length,3)
    assert.equal(cues.cues[0].start,0);assert.equal(cues.cues.at(-1).end,10)
    assert(cues.cues.every((c,i)=>c.end>c.start&&(!i||c.start===cues.cues[i-1].end)))
    assert.deepEqual(shared.animationCues('',1000).cues,[])
  })
  await check('real caption cues preserve pauses and offset only the selected picture span',()=>{
    const words=[{text:'Awal.',start:0,end:1},{text:'Bagian',start:2,end:3},{text:'bergerak.',start:3.2,end:4},{text:'Selesai.',start:5,end:5.5}]
    const value=shared.animationCues('Bagian bergerak.',2000,words,2)
    assert.equal(value.timing,'caption-words');assert.deepEqual(value.cues,[{start:0,end:2,text:'Bagian bergerak.'}])
  })
  global.__ex={project:{id:'p',title:'Objek',synopsis:'Jelaskan kamera dengan bagian dan cara kerjanya.',durationSec:60,language:'id',clipSec:null,editor:{explainer:{style:'notebook'}}},calls:[],saved:[]}
  const story=await bundle('src/main/story.ts','story',{
    'src/main/repo.ts':`export const getAsset=()=>null;export const getProject=()=>globalThis.__ex.project;export const getBundle=()=>({project:globalThis.__ex.project});export const replaceScript=(id,title,scenes)=>globalThis.__ex.saved=scenes;export const clipsOf=()=>[];export const getClip=()=>{};export const charactersOf=()=>[];export const applyVisuals=()=>{};export const patchEditor=()=>{};export const setShots=()=>{};export const patchClip=()=>{};export const patchClipText=()=>{};`,
    'src/main/events.ts':'export const emit={progress:()=>{}};',
    'src/main/services/llm.ts':`export const generateJson=async req=>{globalThis.__ex.calls.push(req);return globalThis.__ex.reply(req)};`,
    'src/main/cooking.ts':"export const generateCookingPlan=async()=>{throw new Error('Only cooking projects may reach the cooking planner')};",
    'src/main/geo.ts':"export const generateGeoPlan=async()=>{throw new Error('Only geo projects may reach the geo planner')};"
  })
  const scene=(n,words)=>({title:'Bagian '+n,story:'Satu objek yang sama.',narration:Array(words).fill('objek').join(' ')})
  await check('one-minute explainer requests flexible boundaries, total word budget and variable scene lengths',async()=>{
    global.__ex.reply=()=>({title:'Kamera',scenes:[scene(1,35),scene(2,70),scene(3,35)]})
    await story.generateScript('p')
    const req=global.__ex.calls.at(-1)
    assert.match(req.prompt,/Write 2 to 3 connected scenes/);assert.match(req.prompt,/138–156 spoken words in TOTAL/)
    assert.match(req.system,/TOTAL video duration/);assert.match(req.system,/ONE main object/)
    assert.doesNotMatch(req.schema.properties.scenes.items.properties.narration.description,/10 to 18/)
    assert.equal(global.__ex.saved.length,3);assert(global.__ex.saved[1].durationMs>global.__ex.saved[0].durationMs)
    assert.equal(global.__ex.saved.map(s=>s.narration).join(' ').split(' ').length,140)
  })
  await check('ordinary stories keep the previous scene count and narration schema',async()=>{
    delete global.__ex.project.editor.explainer
    await story.generateScript('p')
    const req=global.__ex.calls.at(-1)
    assert.match(req.prompt,/Write exactly 11 scenes/)
    assert.match(req.schema.properties.scenes.items.properties.narration.description,/10 to 18/)
    assert.doesNotMatch(req.system,/ONE main object/)
    global.__ex.project.editor.explainer={style:'diagram'}
  })
  await check('fixed scene counts preserve continuous scenes even with an old fast-cut setting',async()=>{
    global.__ex.project.editor.explainer={style:'cutout',scenes:2}
    global.__ex.project.clipSec=0.5
    global.__ex.reply=()=>({title:'Kamera',scenes:[scene(1,70),scene(2,70)]})
    await story.generateScript('p')
    assert.match(global.__ex.calls.at(-1).prompt,/Write exactly 2 continuous scenes/)
    assert.equal(global.__ex.saved.length,2)
    assert(global.__ex.saved.every(s=>s.durationMs>25000))
    const before=global.__ex.saved
    global.__ex.reply=()=>({title:'Salah',scenes:[scene(1,40),scene(2,40),scene(3,40)]})
    await assert.rejects(story.generateScript('p'),/di luar pilihan/)
    assert.equal(global.__ex.saved,before)
    global.__ex.project.durationSec=180
    await assert.rejects(story.generateScript('p'),/60 detik per adegan/)
    global.__ex.project.clipSec=null
  })
  await check('long explainers allocate fewer long scenes and retain the total word budget',async()=>{
    global.__ex.project.durationSec=600
    global.__ex.project.editor.explainer={style:'diagram',scenes:'auto'}
    global.__ex.calls=[]
    global.__ex.reply=()=>({title:'Kamera',scenes:Array.from({length:20},(_,i)=>scene(i,72))})
    await story.generateScript('p')
    const req=global.__ex.calls.at(-1)
    assert.match(req.schema.properties.scenes.items.properties.narration.description,/whole script targets 1380–1560 words/)
    assert.equal(global.__ex.saved.length,20)
  })
  console.log(`${checks} explainer checks passed; ${work}`)
}
main().catch(e=>{console.error(e);process.exitCode=1})
