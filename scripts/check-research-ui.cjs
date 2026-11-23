/* Real Electron/FFmpeg, isolated project data and fixed provider replies; no user accounts or network. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawn, spawnSync } = require('node:child_process')
const repo = path.resolve(__dirname, '..')
fs.mkdirSync(path.join(repo, 'tmp'), { recursive: true })
const work = fs.mkdtempSync(path.join(repo, 'tmp/research-ui-'))
require('esbuild').buildSync({ entryPoints: ['src/shared/research.ts'], absWorkingDir: repo, bundle: true, platform: 'node', format: 'cjs', outfile: path.join(work, 'shared.cjs'), tsconfig: 'tsconfig.node.json' })
const shared = require(path.join(work, 'shared.cjs'))
const direct = 'Arus di Selat Malaka berubah mengikuti fase pasang surut.'
const background = 'Konvergensi di estuari dapat dipengaruhi fase pasang surut.'
const rejected = 'Semua kecelakaan kapal di Selat Malaka disebabkan pertemuan arus.'
const idea = 'Bagaimana arus pasang surut memengaruhi Selat Malaka?'
const sources = [
  { id: 'unread', title: 'PDF belum terbaca', url: 'https://failed.test/reference.pdf', site: 'failed.test', readStatus: 'unavailable', manual: true, readNote: 'PDF langsung belum dibaca.' },
  { id: 'authority', title: 'Pengamatan pasang surut Selat Malaka', url: 'https://authority.test/tides', site: 'authority.test', readStatus: 'page', kind: 'institution' },
  { id: 'estuary', title: 'Studi konvergensi di estuari', url: 'https://estuary.test/study', site: 'estuary.test', readStatus: 'abstract', kind: 'journal', year: 2025 },
  { id: 'wrong', title: 'Studi kecelakaan di wilayah berbeda', url: 'https://wrong.test/study', site: 'wrong.test', readStatus: 'abstract', kind: 'journal' }
]
const facts = [
  { id: 'direct', text: direct, use: true, sourceIds: ['authority'], evidence: [{ sourceId: 'authority', quote: 'Currents in the Strait of Malacca reverse with the tidal phase; navigation conditions vary by location and time.', scope: 'direct' }] },
  { id: 'background', text: background, use: true, sourceIds: ['estuary'], evidence: [{ sourceId: 'estuary', quote: 'Convergence in an estuary can depend on tidal phase and the interaction of water masses.', scope: 'background' }] },
  { id: 'rejected', text: rejected, use: false, sourceIds: ['wrong'], evidence: [{ sourceId: 'wrong', quote: 'Maritime accidents may have different causes, with risk varying among individual events.' }] }
].map((f, i) => ({ ...f, review: { verdict: i === 0 ? 'direct' : i === 1 ? 'background' : 'rejected',
  note: i === 0 ? 'Lokasi dan perubahan arus didukung kutipan.' : i === 1 ? 'Mekanisme umum; bukan bukti penyebab kecelakaan di Selat Malaka.' : 'Kutipan tidak mendukung kata semua, lokasi, atau penyebab yang disebut.',
  revision: shared.researchFactRevision(idea, f, sources) } }))
const research = { searchedAt: Date.now(), engine: 'academic', useInScript: true, sources, facts }
const getBundle = 'const [p]=await window.api.projects.list(),b=await window.api.projects.get(p.id);'
const button = label => `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)})`
const exportWait = `(async()=>{${getBundle}for(let i=0;i<900;i++){const fresh=await window.api.projects.get(p.id),j=fresh.jobs.filter(j=>j.kind==='export').at(-1);if(j?.status==='failed')throw Error(j.error);if(j?.status==='done')return;await new Promise(r=>setTimeout(r,100))}throw Error('Export timed out')})()`
const plan = [
  { main: 'seed', wait: 100 }, { main: 'key', provider: 'anthropic', wait: 100 },
  { js: `(async()=>{${getBundle}const s=await window.api.settings.get();await window.api.settings.set({llmProvider:'anthropic',llmModels:{...s.llmModels,anthropic:'research-fixture'}});await window.api.projects.save({project:{...b.project,title:'Uji sumber fakta',synopsis:${JSON.stringify(idea)},step:1,editor:{...b.project.editor,research:${JSON.stringify(research)}}},characters:b.characters,clips:b.clips.slice(0,2).map((c,i)=>({...c,title:'Arus '+(i+1),story:'',narration:i?${JSON.stringify(background)}:${JSON.stringify(direct)},durationMs:2000,voiceOutMs:2000,transition:'cut',transitionMs:0}))});})()` },
  { js: 'location.reload()', wait: 700 }, { js: 'document.querySelector("article button").click()', wait: 600 },
  { js: `(()=>{const panel=[...document.querySelectorAll('fieldset')].find(e=>e.innerText.includes('Sumber fakta'));if(!panel)throw Error('Research panel missing');panel.scrollIntoView({block:'start'});for(const label of ['Bukti langsung','Latar penjelasan','Belum mendukung klaim'])if(!panel.innerText.includes(label))throw Error('Missing '+label);const bad=[...panel.querySelectorAll('li')].find(e=>e.innerText.includes(${JSON.stringify(rejected)}));if(!bad?.querySelector('[role="checkbox"]').disabled)throw Error('Unsupported fact can be selected');console.log('RESEARCH_UI labels and unsupported-fact guard passed')})()`, wait: 100, shot: path.join(work, 'research.png') },
  { js: `(async()=>{${getBundle}await window.api.projects.save({project:{...b.project,step:2},characters:b.characters,clips:b.clips})})()` },
  { js: 'location.reload()', wait: 700 }, { js: 'document.querySelector("article button").click()', wait: 500 },
  { js: `[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith('Cek fakta')).click()`, wait: 100 },
  { js: `${button('Periksa naskah')}.click()`, wait: 100 },
  { js: `(async()=>{for(let i=0;i<150;i++){${getBundle}if(b.project.editor.research.usageReview&&document.querySelector('input[aria-label="Sumber"]')){console.log('RESEARCH_UI final narration reviewed and saved through IPC');return}await new Promise(r=>setTimeout(r,100))}throw Error('Review did not save')})()`, shot: path.join(work, 'fact-check.png') },
  { js: `${button('Tandai sudah dicek')}.click()`, wait: 150 },
  { js: `(()=>{const input=document.querySelector('input[aria-label="Sumber"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'https://manual.test/confirmed');input.dispatchEvent(new Event('input',{bubbles:true}))})()`, wait: 150 },
  { js: `if(document.querySelector('button[aria-pressed="true"]')?.textContent.includes('Sudah dicek'))throw Error('Source edit kept confirmation');console.log('RESEARCH_UI editing manual source resets confirmation');${button('Tandai sudah dicek')}.click()`, wait: 300 },
  { key: 'Escape', wait: 100 },
  { js: `[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith('Simpan')).click()`, wait: 100 },
  { js: `(async()=>{for(let i=0;i<100;i++){${getBundle}if(b.project.editor.factCheck?.claims.some(c=>c.done&&c.verifiedRevision&&c.source==='https://manual.test/confirmed')){console.log('RESEARCH_UI manual confirmation saved before export');return}await new Promise(r=>setTimeout(r,100))}throw Error('Manual confirmation not saved')})()` },
  { main: 'export', resolution: 720, hardwareEncoding: false, exportTo: path.join(work, 'reviewed'), wait: 100 },
  { js: exportWait },
  { js: `(async()=>{${getBundle}await window.api.projects.save({project:b.project,characters:b.characters,clips:b.clips.map((c,i)=>i?c:{...c,narration:c.narration+' Penyebab kecelakaan belum diketahui.'})});console.log('RESEARCH_UI narration changed after review')})()` },
  { main: 'export', resolution: 720, hardwareEncoding: false, exportTo: path.join(work, 'edited'), wait: 100 },
  { js: exportWait },
  { js: `(async()=>{${getBundle}const fresh=await window.api.story.script(p.id);if(!Object.values(fresh.project.editor.research.usageReview??{}).some(r=>r.citations.length))throw Error('Generated script did not persist citation review');console.log('RESEARCH_UI generated script automatically reviewed')})()` },
  { quit: true }
]
fs.writeFileSync(path.join(work, 'plan.json'), JSON.stringify(plan, null, 2))
fs.writeFileSync(path.join(work, 'bootstrap.cjs'), `
const {app}=require('electron');app.setAppPath(${JSON.stringify(repo)});
global.fetch=async(url,init={})=>{
 if(new URL(url).origin!=='https://api.anthropic.com')throw Error('Network disabled in research fixture');
 if(!init.body)return new Response(JSON.stringify({data:[{id:'research-fixture'}]}));
 const body=JSON.parse(init.body),schema=body.output_config.format.schema,content=body.messages[0].content,raw=typeof content==='string'?content:content.find(c=>c.type==='text').text;
 let result;
 if(schema.properties.citations){const c=JSON.parse(raw);result={citations:c.scenes.flatMap(s=>c.facts.flatMap(f=>s.narration.includes(f.text)?[{scene:s.number,fact:f.number,evidence:[1],passage:f.text,scope:f.evidence[0].scope}]:[]))}}
 else if(schema.properties.claims)result={claims:[{scene:1,claim:${JSON.stringify(direct)},verdict:'check',note:'Periksa kutipan dan lokasinya.',query:'Malacca tides',fact:1},{scene:2,claim:${JSON.stringify(background)},verdict:'check',note:'Mekanisme umum, bukan bukti kecelakaan.',query:'estuary convergence',fact:2}]};
 else if(schema.properties.description)result={title:'Arus Selat Malaka',description:'Penjelasan arus. https://invented.test/paper',hashtags:[],tags:[],chapters:[]};
 else if(schema.properties.scenes){const count=Number(raw.match(/Write exactly (\\d+) scenes/)?.[1]??4);result={title:'Naskah terperiksa',scenes:Array.from({length:count},(_,i)=>({title:'Arus '+(i+1),story:'Narasi berbasis kutipan.',narration:i%2?${JSON.stringify(background)}:${JSON.stringify(direct)},facts:[i%2?2:1]}))}}
 else throw Error('Unexpected AI fixture schema '+JSON.stringify(Object.keys(schema.properties)));
 return new Response(JSON.stringify({content:[{type:'text',text:JSON.stringify(result)}],stop_reason:'end_turn'}));
};require(${JSON.stringify(path.join(repo, 'out/main/index.js'))});`)
const env = { ...process.env, STUDIO_USER_DATA: path.join(work, 'userdata'), STUDIO_CAPTURE_PLAN: path.join(work, 'plan.json'), STUDIO_LOG: path.join(work, 'ui.log') }
delete env.ELECTRON_RUN_AS_NODE; delete env.ELECTRON_RENDERER_URL
const output = fs.openSync(path.join(work, 'electron.log'), 'w')
const child = spawn(require('electron'), [path.join(work, 'bootstrap.cjs')], { cwd: repo, env, stdio: ['ignore', output, output] })
fs.closeSync(output)
const timer = setTimeout(() => child.kill('SIGKILL'), 5 * 60 * 1000)
console.log(work)
child.on('close', status => {
  clearTimeout(timer)
  try {
    const log = fs.readFileSync(path.join(work, 'ui.log'), 'utf8'); console.log(log.slice(-5000))
    assert.equal(status, 0); assert(!log.includes('[harness] step failed'), log)
    assert(log.includes('generated script automatically reviewed'))
    for (const phase of ['reviewed', 'edited']) for (const suffix of ['sumber', 'upload']) {
      const contents = fs.readFileSync(path.join(work, phase, 'demo-export-' + suffix + '.txt'), 'utf8')
      assert(contents.includes('https://estuary.test/study')); assert(contents.includes('Latar penjelasan'))
      for (const host of ['failed.test', 'wrong.test', 'invented.test']) assert(!contents.includes(host), host)
      assert.equal(contents.includes('https://authority.test/tides'), phase === 'reviewed')
      assert.equal(contents.includes('https://manual.test/confirmed'), phase === 'reviewed')
    }
    const ffmpeg = require('ffmpeg-static'), video = path.join(work, 'reviewed/demo-export.mp4')
    const decoded = spawnSync(ffmpeg, ['-hide_banner', '-i', video, '-f', 'null', '-'], { encoding: 'utf8', windowsHide: true })
    assert.equal(decoded.status, 0, decoded.stderr); assert.match(decoded.stderr, /Video:.*1280x720/); assert.match(decoded.stderr, /Audio:/)
    for (const stream of ['v:0', 'a:0']) {
      const check = spawnSync(ffmpeg, ['-v', 'error', '-i', video, '-map', '0:' + stream, '-progress', 'pipe:1', '-f', 'null', '-'], { encoding: 'utf8', windowsHide: true })
      assert.equal(check.status, 0, check.stderr)
      const duration = Number([...check.stdout.matchAll(/out_time_us=(\d+)/g)].at(-1)[1]) / 1e6
      assert(Math.abs(duration - 4) < .15, stream + ' duration ' + duration)
    }
    const frame = spawnSync(ffmpeg, ['-v', 'error', '-y', '-ss', '0.5', '-i', video, '-frames:v', '1', path.join(work, 'export.png')], { encoding: 'utf8', windowsHide: true })
    assert.equal(frame.status, 0, frame.stderr)
    console.log('PASS research UI, manual confirmation, generated-script review, real MP4 and identical export source filtering; ' + work)
  } catch (error) { console.error(error); process.exitCode = 1 }
})
