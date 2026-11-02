/* Offline orchestration checks; --render also exercises the real sandbox, FFmpeg and decoded frames. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync, spawn, spawnSync } = require('node:child_process')
const esbuild = require('esbuild')
const repo = path.resolve(__dirname, '..')
fs.mkdirSync(path.join(repo, 'tmp'), { recursive: true })
const work = fs.mkdtempSync(path.join(repo, 'tmp/animation-check-'))
let checks = 0
async function check(name, run) { await run(); checks++; console.log('PASS ' + name) }
const clip = { id: 'clip', projectId: 'project', title: 'Garam laut', story: 'Air dan garam', narration: 'Garam larut dalam air.', durationMs: 4000, shots: [], imageAssetId: null, videoAssetId: null, audioAssetId: null, motionType: 'camera' }
const project = { id: 'project', aspectRatio: '16:9', language: 'id', styleId: 'stickman' }
let currentClip, currentProject, currentJob, currentAudio, task, renders, attachments, assets
function reset() { currentClip = structuredClone(clip); currentProject = structuredClone(project); currentJob = null; currentAudio = null; task = null; renders = 0; attachments = []; assets = [] }
reset()
global.__animationRepo = {
  getClip: () => currentClip, getProject: () => currentProject, getAsset: () => currentAudio,
  activeJobFor: () => currentJob,
  insertJob: value => currentJob = { id: 'job', ...value, status: 'queued' },
  insertAsset: value => { const asset = { id: 'asset', ...value }; assets.push(asset); return asset },
  touchProject: () => {}
}
global.__animationJobs = { runJob: (job, queue, action) => { assert.equal(queue, 'animation'); task = action; return job } }
global.__animationAttach = { attachToClip: (...args) => attachments.push(args), attachToShot: (...args) => attachments.push(args) }
global.__animationGenerate = async () => ({ title: 'Garam', code: "ctx.fillStyle='#58bde8';ctx.fillRect(0,0,w,h);" })
global.__animationRender = async options => { renders++; fs.writeFileSync(options.output, 'mock'); return { durationMs: Math.ceil(options.durationMs / 1000 * 30) / 30 * 1000, encoder: 'fixture' } }
global.__animationPath = (projectId, rel) => path.join(work, projectId, rel)
global.__animationProbeSize = async () => currentProject.aspectRatio === '16:9' ? { width: 1920, height: 1080 } : { width: 1080, height: 1920 }
global.__animationProbeDuration = async () => currentClip.shots.length ? 2000 : 4000
const ctx = () => ({ signal: new AbortController().signal, progress: () => {} })
async function main() {
  const outfile = path.join(work, 'animation.cjs')
  await esbuild.build({ entryPoints: [path.join(repo, 'src/main/animation.ts')], outfile, bundle: true, platform: 'node', format: 'cjs', packages: 'external', tsconfig: path.join(repo, 'tsconfig.node.json'), plugins: [{ name: 'fixtures', setup(b) {
    const stub = (filter, contents) => b.onLoad({ filter }, () => ({ contents, loader: 'js' }))
    stub(/src[\\/]main[\\/]repo\.ts$/, 'export const {activeJobFor,getAsset,getClip,getProject,insertAsset,insertJob,touchProject}=globalThis.__animationRepo')
    stub(/src[\\/]main[\\/]jobs\.ts$/, 'export const {runJob}=globalThis.__animationJobs')
    stub(/src[\\/]main[\\/]generation\.ts$/, 'export const {attachToClip,attachToShot}=globalThis.__animationAttach')
    stub(/src[\\/]main[\\/]events\.ts$/, 'export const emit={job:()=>{},asset:()=>{}}')
    stub(/src[\\/]main[\\/]paths\.ts$/, 'export const assetAbsPath=(...args)=>globalThis.__animationPath(...args)')
    stub(/src[\\/]main[\\/]services[\\/]llm\.ts$/, "export const activeLlm=()=>({provider:'anthropic',model:'claude-fixture'});export const generateJson=(o)=>globalThis.__animationGenerate(o)")
    stub(/src[\\/]main[\\/]services[\\/]animationRender\.ts$/, 'export const renderAnimation=o=>globalThis.__animationRender(o)')
    stub(/src[\\/]main[\\/]services[\\/]audio\.ts$/, 'export const probeSize=(...args)=>globalThis.__animationProbeSize(...args);export const probeDurationMs=(...args)=>globalThis.__animationProbeDuration(...args)')
  } }] })
  const core = require(outfile)
  const sharedFile = path.join(work, 'shared-animation.cjs')
  await esbuild.build({ entryPoints: [path.join(repo, 'src/shared/animation.ts')], outfile: sharedFile, bundle: true, platform: 'node', format: 'cjs' })
  const { hasAnimationVisual, animationPoster } = require(sharedFile)
  await check('bad code, invalid targets and unsupported durations fail before rendering', async () => {
    for (const code of [null, {}, { code: '' }, { code: 'x'.repeat(40001) }]) assert.throws(() => core.animationCode(code))
    assert.equal(core.animationCode({ title: 'Test', code: '```js\nctx.fillRect(0,0,w,h);\n```' }).code, 'ctx.fillRect(0,0,w,h);')
    assert.throws(() => core.generateAnimation('clip', '', 'missing'))
    currentClip.durationMs = 61000; assert.throws(() => core.generateAnimation('clip', '')); reset()
  })
  await check('duplicate clicks share one job and conflicting video generation cannot be replaced', async () => {
    const job = core.generateAnimation('clip', 'diagram')
    assert.equal(core.generateAnimation('clip', 'diagram'), job)
    currentJob.provider = 'gflow'; assert.throws(() => core.generateAnimation('clip', 'diagram')); reset()
  })
  await check('rendered MP4 and code are saved and attached, including a picture that has no source image', async () => {
    const originalGenerate = global.__animationGenerate
    global.__animationGenerate = async options => {
      assert.equal(options.maxOutputTokens, 16384)
      assert.ok(options.system.includes('under 18000 characters'))
      return originalGenerate(options)
    }
    core.generateAnimation('clip', 'Show particles')
    assert.equal(await task(ctx()), 'asset')
    assert.equal(renders, 1); assert.equal(attachments.length, 1); assert.equal(assets[0].provider, 'animation')
    const ready = { ...currentClip, videoAssetId: assets[0].id, motionType: 'video' }, byId = { [assets[0].id]: assets[0] }
    assert.equal(hasAnimationVisual(ready, byId), true)
    assert.equal(hasAnimationVisual({ ...ready, narration: 'Changed narration' }, byId), false)
    assert.equal(hasAnimationVisual({ ...ready, story: 'Changed story' }, byId), false)
    assert.equal(hasAnimationVisual({ ...ready, motionType: 'camera' }, byId), false)
    assert.equal(animationPoster({ provider: 'animation', meta: { animationPoster: 'https://example.com/image.png' } }), undefined)
    const spec = JSON.parse(fs.readFileSync(global.__animationPath('project', assets[0].meta.animation.codePath), 'utf8'))
    assert.equal(spec.provider, 'anthropic'); assert.equal(spec.fps, 30); assert.equal(spec.width, 1920)
    assert.ok(fs.existsSync(global.__animationPath('project', assets[0].localPath)))
    global.__animationGenerate = originalGenerate; reset()
  })
  await check('further pictures render only their own span and attach to the selected shot', async () => {
    currentClip.shots = [{ id: 'shot2', prompt: 'Air', imageAssetId: null, videoAssetId: null, motionType: 'camera' }]
    const original = global.__animationRender
    global.__animationRender = async o => { assert.equal(o.durationMs, 2000); return original(o) }
    core.generateAnimation('clip', '', 'shot2'); await task(ctx())
    assert.equal(attachments[0][1], 'shot2'); assert.equal(assets[0].meta.shot, true)
    global.__animationRender = original; reset()
  })
  await check('edits during AI generation or rendering never overwrite newer work', async () => {
    const originalGenerate = global.__animationGenerate, originalRender = global.__animationRender
    global.__animationGenerate = async () => { currentClip.narration += ' Changed'; return originalGenerate() }
    core.generateAnimation('clip', ''); await assert.rejects(task(ctx()), /berubah/)
    assert.equal(renders, 0); assert.equal(attachments.length, 0); reset()
    global.__animationGenerate = originalGenerate
    global.__animationRender = async o => { const result = await originalRender(o); currentClip.videoAssetId = 'new-import'; return result }
    core.generateAnimation('clip', ''); await assert.rejects(task(ctx()), /berubah/)
    assert.equal(attachments.length, 0); assert.equal(assets.length, 0)
    assert.equal(fs.readdirSync(path.join(work, 'project/videos')).some(p => p.startsWith('.animation-')), false)
    global.__animationRender = originalRender; reset()
  })
  await check('caption words from old audio never replace the meaning of an edited narration', async () => {
    const originalGenerate = global.__animationGenerate
    currentClip.audioAssetId = 'old-audio'
    currentAudio = { prompt: 'Old history narration', durationMs: 4000, meta: { words: [{ text: 'History', start: 0, end: 3 }] } }
    global.__animationGenerate = async options => { assert.equal(JSON.parse(options.prompt).narration, clip.narration); return originalGenerate(options) }
    core.generateAnimation('clip', ''); await task(ctx())
    assert.equal(attachments.length, 1)
    global.__animationGenerate = originalGenerate; reset()
  })
  await check('cancellation and failed media verification leave the original clip untouched', async () => {
    const context = ctx(); core.generateAnimation('clip', '');
    const controller = new AbortController(); context.signal = controller.signal; controller.abort()
    await assert.rejects(task(context)); assert.equal(attachments.length, 0); reset()
    const originalProbe = global.__animationProbeSize; global.__animationProbeSize = async () => null
    core.generateAnimation('clip', ''); await assert.rejects(task(ctx()), /tidak sesuai/)
    assert.equal(attachments.length, 0); global.__animationProbeSize = originalProbe; reset()
  })
  if (process.argv.includes('--render')) {
    const rendererBundle = path.join(work, 'renderer.cjs')
    await esbuild.build({ entryPoints: [path.join(repo, 'src/main/services/animationRender.ts')], outfile: rendererBundle, bundle: true, platform: 'node', format: 'cjs', packages: 'external', tsconfig: path.join(repo, 'tsconfig.node.json') })
    const profile = path.join(work, 'electron-profile'); fs.mkdirSync(profile)
    const runner = path.join(work, 'render-runner.cjs')
    fs.writeFileSync(runner, `
      const {app}=require('electron'),assert=require('node:assert/strict');app.setPath('userData',${JSON.stringify(profile)});app.on('window-all-closed',()=>{});
      app.whenReady().then(async()=>{try{
        const {renderAnimation}=require('./renderer.cjs');
        const code="if(typeof require!=='undefined'||typeof process!=='undefined'||typeof window.api!=='undefined')throw Error('Sandbox missing');if(t===0){fetch('https://example.com').catch(()=>{});window.open('https://example.com')}ctx.fillStyle='#10223b';ctx.fillRect(0,0,w,h);ctx.fillStyle='#56d4ff';ctx.beginPath();ctx.arc(w*(0.2+0.6*t/duration),h*0.45,Math.min(w,h)*0.12,0,Math.PI*2);ctx.fill();ctx.fillStyle='#ffffff';ctx.font='bold '+Math.round(Math.min(w,h)*0.07)+'px Arial';ctx.fillText('GARAM LAUT',w*0.12,h*0.2);";
        for(const [name,width,height]of [['landscape',1920,1080],['portrait',1080,1920]]){
          const result=await renderAnimation({code,width,height,durationMs:600,output:require('path').join(__dirname,name+'.mp4'),signal:new AbortController().signal,progress:()=>{}});
          assert.equal(result.durationMs,600);assert.ok(result.poster.startsWith('data:image/png;base64,'));assert.ok(result.poster.length<600000);console.log('REAL_ANIMATION '+JSON.stringify({name,width,height,durationMs:result.durationMs,encoder:result.encoder}));
        }
        await assert.rejects(renderAnimation({code:'while(true){}',width:320,height:180,durationMs:300,output:require('path').join(__dirname,'hung.mp4'),signal:new AbortController().signal,progress:()=>{}}));
        const controller=new AbortController();setTimeout(()=>controller.abort(),200);
        await assert.rejects(renderAnimation({code,width:320,height:180,durationMs:10000,output:require('path').join(__dirname,'canceled.mp4'),signal:controller.signal,progress:()=>{}}));
        console.log('REAL_ANIMATION_GUARDS passed');app.exit(0);
      }catch(error){console.error(error);app.exit(1)}});
    `)
    await check('real sandbox renders landscape/portrait MP4 and stops hanging or canceled code', async () => {
      const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE
      await new Promise((resolve, reject) => {
        const child = spawn(require('electron'), [runner], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
        let tail = ''; child.stdout.on('data', b => process.stdout.write(b)); child.stderr.on('data', b => { tail = (tail + b.toString()).slice(-3000) })
        child.on('error', reject); child.on('close', code => code === 0 ? resolve() : reject(new Error(tail)))
      })
      const ffmpeg = require('ffmpeg-static')
      for (const [name, width, height] of [['landscape',1920,1080],['portrait',1080,1920]]) {
        const file = path.join(work, name + '.mp4')
        const probe = spawnSync(ffmpeg, ['-hide_banner','-i',file,'-f','null','-'], { windowsHide:true, encoding:'utf8' })
        assert.equal(probe.status, 0); assert.match(probe.stderr, /Video: h264/); assert.ok(probe.stderr.includes(width+'x'+height)); assert.match(probe.stderr, /Duration: 00:00:00.60/); assert.ok(!probe.stderr.includes('Audio:'))
        const first = execFileSync(ffmpeg, ['-v','error','-i',file,'-frames:v','1','-vf','scale=160:90','-f','rawvideo','-pix_fmt','rgb24','pipe:1'], { windowsHide: true })
        const last = execFileSync(ffmpeg, ['-v','error','-ss','0.5','-i',file,'-frames:v','1','-vf','scale=160:90','-f','rawvideo','-pix_fmt','rgb24','pipe:1'], { windowsHide: true })
        assert.equal(first.length, 160*90*3); assert.equal(last.length, first.length); assert.notDeepEqual(first, last)
      }
      assert.equal(fs.existsSync(path.join(work, 'hung.mp4')), false); assert.equal(fs.existsSync(path.join(work, 'canceled.mp4')), false)
    })
  }
  console.log(`${checks} animation checks passed. Artifacts: ${work}`)
}
main().catch(error => { console.error(error); process.exitCode = 1 })
