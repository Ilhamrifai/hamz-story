/* Verify multimodal payloads and fallbacks without contacting any provider. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const root = path.resolve(__dirname, '..'), work = fs.mkdtempSync(path.join(root,'tmp','vision-check-'))
let checks=0
async function check(name,fn){await fn();checks++;console.log('PASS '+name)}
async function bundle(entry,name,mocks={}){
  const outfile=path.join(work,name+'.cjs')
  await esbuild.build({entryPoints:[path.join(root,entry)],outfile,bundle:true,platform:'node',format:'cjs',packages:'external',tsconfig:path.join(root,'tsconfig.node.json'),plugins:[{name:'fixture',setup(b){
    b.onResolve({filter:/^@google\/genai$/},()=>({path:'genai',namespace:'fixture'}))
    b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export class GoogleGenAI {models={generateContent:req=>globalThis.__visionGemini(req)}}',loader:'js'}))
    for(const [file,contents]of Object.entries(mocks))b.onLoad({filter:new RegExp(file.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replaceAll('/','[\\\\/]')+'$')},()=>({contents,loader:'ts'}))
  }}]})
  return require(outfile)
}
async function main(){
  const secrets="export const getSecret=()=> 'fixture-key';export const requireSecret=()=> 'fixture-key';export const PROVIDER_NAMES={custom:'Custom'};"
  const settings="export const getSettings=()=>({llmProvider:'custom',llmModels:{custom:'vision'},customBaseUrl:'https://fixture.invalid'});export const readCache=()=>null;export const writeCache=()=>{};"
  const common={'src/main/secrets.ts':secrets,'src/main/settings.ts':settings,'src/main/services/audio.ts':'export const isWav=()=>false;export const pcmToWav=()=>{};'}
  const llm=await bundle('src/main/services/llm.ts','llm',{...common,'src/main/services/elevenlabs.ts':'export const listModels=()=>[];','src/main/services/openaiImage.ts':'export const listModels=()=>[];'})
  const image={label:'Shot S1 opening',mimeType:'image/jpeg',data:'YWJj'}, request={name:'fixture',system:'Inspect',prompt:'Product brief',schema:{type:'object'},images:[image]}
  await check('OpenAI-compatible schema fallbacks retain image labels and data',async()=>{
    const calls=[]
    global.fetch=async(_url,init)=>{const body=JSON.parse(init.body);calls.push(body);return calls.length<3?new Response(JSON.stringify({error:{message:'response_format unsupported'}}),{status:400}):new Response(JSON.stringify({choices:[{message:{content:'{"ok":true}'},finish_reason:'stop'}]}),{headers:{'content-type':'application/json'}})}
    assert.deepEqual(await llm.generateJson(request),{ok:true});assert.equal(calls.length,3)
    for(const c of calls){assert.equal(c.messages[1].content[1].text,image.label);assert.equal(c.messages[1].content[2].image_url.url,'data:image/jpeg;base64,YWJj')}
  })
  await check('text-only requests retain a string payload and invalid images never reach fetch',async()=>{
    let count=0
    global.fetch=async(_url,init)=>{count++;assert.equal(JSON.parse(init.body).messages[1].content,'Product brief');return new Response(JSON.stringify({choices:[{message:{content:'{"ok":true}'}}]}))}
    await llm.generateJson({...request,images:undefined});assert.equal(count,1)
    await assert.rejects(llm.generateJson({...request,images:[{...image,data:'not a base64 image!'}]}),/tidak valid/);assert.equal(count,1)
  })
  const claude=await bundle('src/main/services/anthropic.ts','claude',common)
  await check('Claude schema/tool/plain fallbacks retain visual evidence and text-only mode',async()=>{
    const calls=[]
    global.fetch=async(_url,init)=>{const body=JSON.parse(init.body);calls.push(body);return calls.length<3?new Response(JSON.stringify({error:{message:'schema tools not supported'}}),{status:400}):new Response(JSON.stringify({content:[{type:'text',text:'{"ok":true}'}],stop_reason:'end_turn'}))}
    assert.deepEqual(await claude.generateJson('claude-fixture',request),{ok:true});assert.equal(calls.length,3)
    for(const c of calls){const content=c.messages[0].content;assert.equal(content[1].text,image.label);assert.deepEqual(content[2].source,{type:'base64',media_type:image.mimeType,data:image.data})}
    global.fetch=async(_url,init)=>{assert.equal(JSON.parse(init.body).messages[0].content,'Product brief');return new Response(JSON.stringify({content:[{type:'text',text:'{}'}],stop_reason:'end_turn'}))}
    await claude.generateJson('claude-fixture',{...request,images:undefined})
  })
  const gemini=await bundle('src/main/services/gemini.ts','gemini',common)
  await check('Gemini schema fallback keeps frames and abort signal; aborted requests never retry',async()=>{
    const calls=[],controller=new AbortController()
    global.__visionGemini=async req=>{calls.push(req);if(calls.length===1)throw Error('schema not supported');return{text:'{"ok":true}'}}
    assert.deepEqual(await gemini.generateJson('gemini-fixture','Inspect','Product brief',{},[image],controller.signal),{ok:true});assert.equal(calls.length,2)
    for(const c of calls){assert.equal(c.config.abortSignal,controller.signal);assert.deepEqual(c.contents[2].inlineData,{mimeType:image.mimeType,data:image.data})}
    let count=0
    global.__visionGemini=async()=>{count++;controller.abort();throw Error('schema aborted')}
    await assert.rejects(gemini.generateJson('gemini-fixture','Inspect','Product brief',{},[image],controller.signal));assert.equal(count,1)
  })
  console.log(`${checks} vision checks passed; no network requests`)
}
main().catch(e=>{console.error(e);process.exitCode=1})
