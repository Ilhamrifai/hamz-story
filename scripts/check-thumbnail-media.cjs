/* Offline media checks using temporary assets; no user database, API key or AI request. */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path')
const { execFileSync } = require('node:child_process')
const esbuild = require('esbuild'), ffmpeg = require('ffmpeg-static')
const repo = path.resolve(__dirname, '..')
const root = fs.mkdtempSync(path.join(repo, 'tmp/thumbnail-media-'))
let checks = 0
async function check(name, run) { await run(); checks++; console.log('PASS ' + name) }
async function bundle(entry, name) {
  const outfile = path.join(root, name + '.cjs')
  await esbuild.build({ entryPoints: [path.join(repo, entry)], outfile, bundle: true, platform: 'node', format: 'cjs', packages: 'external', tsconfig: path.join(repo, 'tsconfig.node.json'), plugins: [{ name: 'fixtures', setup(b) {
    b.onLoad({ filter: /src[\\/]main[\\/]paths\.ts$/ }, () => ({ contents: 'export const binPath=p=>p;export const assetAbsPath=(p,r)=>globalThis.__thumbnailPath(r)', loader: 'js' }))
    b.onLoad({ filter: /src[\\/]main[\\/]repo\.ts$/ }, () => ({ contents: 'export const getAsset=id=>globalThis.__thumbnailAssets[id];export const getProject=()=>({});export const insertAsset=()=>{};export const touchProject=()=>{}', loader: 'js' }))
    b.onLoad({ filter: /src[\\/]main[\\/]generation\.ts$/ }, () => ({ contents: 'export const IMPORT_EXTENSIONS={image:[]}', loader: 'js' }))
    b.onLoad({ filter: /src[\\/]main[\\/]events\.ts$/ }, () => ({ contents: 'export const emit={asset:()=>{}}', loader: 'js' }))
  } }] })
  return require(outfile)
}
async function main() {
  const { thumbnailBackgrounds } = await bundle('src/shared/thumbnails.ts', 'choices')
  const assets = {}, clips = []
  for (let i=0;i<11;i++) {
    const id='video-'+i
    assets[id]={id,projectId:'p',clipId:'clip-'+i,characterId:null,kind:'video',provider:'animation',width:1080,height:1920}
    clips.push({id:'clip-'+i,projectId:'p',motionType:'video',videoAssetId:id,imageAssetId:null,shots:[]})
  }
  await check('all 11 animation-only clips are offered in storyboard order', () => {
    assert.deepEqual(thumbnailBackgrounds('p',clips,assets,'shorts').map(a=>a.id),clips.map(c=>c.videoAssetId))
  })
  await check('further pictures, original images and imported video work without duplicate or foreign assets', () => {
    assets.image={id:'image',projectId:'p',clipId:'clip-0',kind:'image',width:1080,height:1920}
    assets.extra={id:'extra',projectId:'p',clipId:'clip-0',kind:'video',provider:'local',width:1080,height:1920}
    assets.foreign={id:'foreign',projectId:'another',kind:'image',width:1080,height:1920}
    assets.character={id:'character',projectId:'p',kind:'image',characterId:'person',width:1080,height:1920}
    clips[0].imageAssetId='image'
    clips[0].shots=[{motionType:'video',imageAssetId:'image',videoAssetId:'extra'}]
    const ids=thumbnailBackgrounds('p',clips,assets,'shorts').map(a=>a.id)
    assert.deepEqual(ids.slice(0,3),['video-0','image','extra'])
    assert.equal(ids.filter(id=>id==='image').length,1)
    assert.ok(!ids.includes('foreign'));assert.ok(!ids.includes('character'))
  })
  const source=path.join(root,'source.mp4')
  execFileSync(ffmpeg,['-v','error','-y','-f','lavfi','-i','testsrc2=size=320x180:rate=5','-t','0.6','-c:v','libx264','-pix_fmt','yuv420p',source],{windowsHide:true})
  const {videoFrameDataUrl}=await bundle('src/main/services/videoFrame.ts','frame')
  await check('real video first frame is a sharp PNG, concurrent requests share one decode and results are cached',async()=>{
    const first=videoFrameDataUrl(source), second=videoFrameDataUrl(source)
    assert.equal(first,second)
    const url=await first, bytes=Buffer.from(url.split(',')[1],'base64')
    assert.ok(url.startsWith('data:image/png;base64,'))
    assert.equal(bytes.readUInt32BE(16),320);assert.equal(bytes.readUInt32BE(20),180)
    assert.equal(await videoFrameDataUrl(source),url)
  })
  await check('multiple source videos and invalid media release the decode queue',async()=>{
    const paths=Array.from({length:5},(_,i)=>{const p=path.join(root,`copy-${i}.mp4`);fs.copyFileSync(source,p);return p})
    const bad=path.join(root,'bad.mp4');fs.writeFileSync(bad,'not a video')
    const results=await Promise.allSettled([...paths.slice(0,2).map(videoFrameDataUrl),videoFrameDataUrl(bad),...paths.slice(2).map(videoFrameDataUrl)])
    assert.equal(results.filter(r=>r.status==='fulfilled').length,5)
    assert.equal(results.filter(r=>r.status==='rejected').length,1)
    assert.equal(await videoFrameDataUrl(paths[4]),await videoFrameDataUrl(source))
  })
  global.__thumbnailPath=r=>path.join(root,r)
  global.__thumbnailAssets={video:{id:'video',projectId:'p',kind:'video',localPath:'source.mp4'},audio:{id:'audio',projectId:'p',kind:'audio',localPath:'source.mp4'}}
  const {assetDataUrl}=await bundle('src/main/thumbnail.ts','thumbnail')
  await check('thumbnail IPC media reader accepts video frames but refuses audio and missing assets',async()=>{
    assert.ok((await assetDataUrl('video')).startsWith('data:image/png;base64,'))
    await assert.rejects(assetDataUrl('audio'),/tidak ditemukan/)
    await assert.rejects(assetDataUrl('missing'),/tidak ditemukan/)
  })
  console.log(`${checks} thumbnail media checks passed. Artifacts: ${root}`)
}
main().catch(e=>{console.error(e);process.exitCode=1})
