// Offline scheduling and preparation checks; no accounts, user files or network.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const root = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(root, 'tmp/transition-sound-'))
let checks = 0
async function check(name, run) { await run(); checks++; console.log('PASS ' + name) }
async function bundle(entry, name, mocks = {}) {
  const outfile = path.join(work, name + '.cjs')
  await esbuild.build({ entryPoints: [path.join(root, entry)], outfile, bundle: true, platform: 'node', format: 'cjs', packages: 'external',
    tsconfig: path.join(root, 'tsconfig.node.json'), plugins: [{ name: 'fixture', setup(build) {
      for (const [file, contents] of Object.entries(mocks)) build.onLoad({ filter: new RegExp(file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('/', '[\\\\/]') + '$') }, () => ({ contents, loader: 'ts' }))
    } }] })
  return require(outfile)
}
const clip = (id, transition = 'slideleft', durationMs = 3000) => ({ id, durationMs, transition, transitionMs: 400,
  motionType: 'camera', cameraPreset: 'static', motionStrength: 'halus', shots: [], imageAssetId: null, audioAssetId: null, videoAssetId: null })
const sound = (id, source) => ({ id, kind: 'audio', localPath: id + '.wav', durationMs: 750, meta: { motionSound: 'whoosh', ...(source ? { motionSoundSource: source } : {}) } })
async function main() {
  const core = await bundle('src/shared/motionSound.ts', 'shared')
  const clips = [clip('a'), clip('b', 'zoomin', 4000), clip('c', 'fade'), clip('d', 'cut'), clip('e')]
  const bank = { builtin: sound('builtin') }
  await check('still clips get only slide/zoom joints, at incoming clip time, with no final phantom sound', () => {
    const effects = core.allSoundEffects({}, clips, bank)
    assert.deepEqual(effects.map(e => [e.auto.key, e.startMs, e.durationMs]), [['transition:a:b', 3000, 400], ['transition:b:c', 7000, 400]])
    assert(effects.every(e => e.volumeDb === -19 && e.fadeOutMs > 0))
    assert.equal(core.transitionSoundCues([clip('short', 'zoomin', 90), clip('next', 'cut', 100)])[0].durationMs, 90)
    assert.equal(core.allSoundEffects({}, [clip('only')], bank).length, 0)
    assert.equal(core.allSoundEffects({}, clips, {}).length, 0)
  })
  await check('library files replace built-in audio deterministically and retired files fall back', () => {
    const assets = { ...bank, z: sound('z', 'z'), a: sound('a', 'a') }
    const effects = core.allSoundEffects({}, clips, assets)
    assert(effects.every(e => e.assetId !== 'builtin'))
    assert.deepEqual(core.allSoundEffects({}, clips, Object.fromEntries(Object.entries(assets).reverse())), effects)
    assets.z.meta.motionSoundRetired = true; assets.a.meta.motionSoundRetired = true
    assert(core.allSoundEffects({}, clips, assets).every(e => e.assetId === 'builtin'))
  })
  await check('transition edits and deletion follow the joint after timing changes; mute preserves manual effects', () => {
    const initial = core.allSoundEffects({}, clips, bank)[0]
    let editor = core.patchSoundEffect({}, initial, { startMs: 3100, volumeDb: -26, durationMs: 250 })
    const moved = [{ ...clips[0], durationMs: 5500 }, ...clips.slice(1)]
    const effect = core.allSoundEffects(editor, moved, bank)[0]
    assert.equal(effect.startMs, 5600); assert.equal(effect.volumeDb, -26); assert.equal(effect.durationMs, 250)
    assert.equal(effect.id, initial.id)
    editor = { ...editor, ...core.removeSoundEffect(editor, effect) }
    assert.equal(core.allSoundEffects(editor, moved, bank).length, 1)
    const manual = { id: 'manual', assetId: 'builtin', startMs: 0, durationMs: 100 }
    for (const motionSound of [{ off: true }, { transitionOff: true }]) assert.deepEqual(core.allSoundEffects({ soundEffects: [manual], motionSound }, clips, bank), [manual])
    assert(!core.allSoundEffects(editor, [clips[1], clips[0], ...clips.slice(2)], bank).some(e => e.auto.key === initial.auto.key))
  })
  await check('a video whoosh already at the joint suppresses the extra transition but other video sounds survive', () => {
    const video = { id: 'video', kind: 'video', localPath: 'video.mp4', meta: { motionSounds: [{ id: 'w', kind: 'whoosh', atMs: 0 }] } }
    const pair = [clip('a'), { ...clip('b'), motionType: 'video', videoAssetId: 'video' }]
    const assets = { ...bank, video }
    const effects = core.allSoundEffects({}, pair, assets)
    assert.equal(effects.length, 1); assert.equal(effects[0].auto.key, 'video:w')
    assert.equal(core.allSoundEffects({ motionSound: { transitionOff: true } }, pair, assets).length, 1)
    video.meta.motionSounds[0].atMs = 1000
    assert.equal(core.allSoundEffects({}, pair, assets).length, 2)
  })
  global.__transitionBundle = { clips: [clip('a', 'cut')], assets: [] }
  global.__transitionFiles = []; global.__transitionCopies = 0
  const main = await bundle('src/main/motionSounds.ts', 'main', {
    'src/main/repo.ts': `export const getBundle=()=>globalThis.__transitionBundle;export const insertAsset=value=>{const a={...value,id:'asset-'+globalThis.__transitionBundle.assets.length};globalThis.__transitionBundle.assets.push(a);return a};export const updateAssetMeta=(id,meta)=>{globalThis.__transitionBundle.assets.find(a=>a.id===id).meta=meta};`,
    'src/main/events.ts': 'export const emit={asset:()=>{}};',
    'src/main/paths.ts': `export const assetAbsPath=(id,rel)=>${JSON.stringify(work)}+'/'+rel;`,
    // Only the whoosh folder is filled, as when a user adds one file; the other transition kinds use the synth.
    'src/main/soundLibrary.ts': `export const libraryFiles=entry=>entry.id==='whoosh'?globalThis.__transitionFiles:[];export const copyLibrarySound=async()=>{globalThis.__transitionCopies++;return {rel:'sound-effects/library.wav',durationMs:600}};`
  })
  await check('opening an image-only editor prepares every transition sound for later picks, without duplicate assets on concurrent calls', async () => {
    await Promise.all([main.prepareMotionSounds('p'), main.prepareMotionSounds('p')])
    const assets = global.__transitionBundle.assets
    assert.deepEqual(assets.map(a => a.meta.motionSound).sort(), [...core.TRANSITION_SOUND_KINDS].sort())
    for (const a of assets) {
      assert(fs.existsSync(path.join(work, a.localPath)))
      assert.equal(fs.readFileSync(path.join(work, a.localPath)).toString('ascii', 0, 4), 'RIFF')
    }
  })
  await check('refresh copies library sound once and removal restores the synthesized fallback', async () => {
    global.__transitionBundle.clips.push(clip('b', 'cut'))
    global.__transitionFiles = [{ key: 'installed', name: 'Whoosh.wav' }]
    await main.prepareMotionSounds('p'); await main.prepareMotionSounds('p')
    assert.equal(global.__transitionCopies, 1)
    global.__transitionBundle.clips[0].transition = 'slideleft'
    const assets = () => Object.fromEntries(global.__transitionBundle.assets.map(a => [a.id, a]))
    const whoosh = source => global.__transitionBundle.assets.find(a => a.meta.motionSound === 'whoosh' && !!a.meta.motionSoundSource === source).id
    assert.equal(core.allSoundEffects({}, global.__transitionBundle.clips, assets())[0].assetId, whoosh(true))
    global.__transitionFiles = []
    await main.prepareMotionSounds('p')
    assert.equal(core.allSoundEffects({}, global.__transitionBundle.clips, assets())[0].assetId, whoosh(false))
    global.__transitionFiles = [{ key: 'installed', name: 'Whoosh.wav' }]
    await main.prepareMotionSounds('p')
    assert.equal(global.__transitionCopies, 1)
    assert.equal(core.allSoundEffects({}, global.__transitionBundle.clips, assets())[0].assetId, whoosh(true))
  })
  await check('the new transitions get their own hit, while fades and cuts stay quiet', async () => {
    const assets = Object.fromEntries(global.__transitionBundle.assets.map(a => [a.id, a]))
    const kinds = ['fadeblack', 'fadewhite', 'circleopen', 'slideup', 'fade', 'cut'].map(t => {
      const pair = [clip('x', t), clip('y', 'cut')]
      const effect = core.allSoundEffects({}, pair, assets)[0]
      return effect ? assets[effect.assetId].meta.motionSound : null
    })
    assert.deepEqual(kinds, ['subdrop', 'flash', 'pop', 'whoosh', null, null])
    // A hit keeps its tail instead of being cut to the 0.4-second transition.
    const bass = core.allSoundEffects({}, [clip('x', 'fadeblack'), clip('y', 'cut')], assets)[0]
    assert.equal(bass.startMs, 3000); assert.equal(bass.durationMs, assets[bass.assetId].durationMs)
  })
  console.log(`${checks} transition sound checks passed; ${work}`)
}
main().catch(e => { console.error(e); process.exitCode = 1 })
