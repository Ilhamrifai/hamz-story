const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { execFileSync, spawnSync } = require('node:child_process')
const esbuild = require('esbuild')
const ts = require('typescript')
const ffmpeg = require('ffmpeg-static')
const root = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(root, 'tmp', 'audio-mix-check-'))
let checks = 0
async function check(name, fn) { await fn(); checks++; console.log('PASS ' + name) }

async function main() {
  const coreFile = path.join(work, 'shared.cjs')
  await esbuild.build({ entryPoints: [path.join(root, 'src/shared/audioMix.ts')], outfile: coreFile, bundle: true, platform: 'node', format: 'cjs' })
  const core = require(coreFile)
  const motionSoundFile = path.join(work, 'motion-sound.cjs')
  await esbuild.build({ entryPoints: [path.join(root, 'src/shared/motionSound.ts')], outfile: motionSoundFile, bundle: true, platform: 'node', format: 'cjs', tsconfig: path.join(root, 'tsconfig.node.json') })
  const { allSoundEffects } = require(motionSoundFile)
  const cue = { id: 'one', assetId: 'tone', startMs: 500, inMs: 1000, durationMs: 1000, volumeDb: -6, fadeInMs: 200, fadeOutMs: 300 }
  const assets = { tone: { id: 'tone', kind: 'audio', durationMs: 40000, localPath: 'tone.wav', meta: {} } }
  await check('old projects retain zero intro and two-second outro, bounded by the music cut', () => {
    assert.deepEqual(core.musicFades({}, 6), { fadeInSec: 0, fadeOutSec: 2 })
    assert.deepEqual(core.musicFades({}, .4), { fadeInSec: 0, fadeOutSec: .4 })
    assert.deepEqual(core.musicFades({ musicFadeInMs: 2000, musicFadeOutMs: 0 }, 1), { fadeInSec: 1, fadeOutSec: 0 })
  })
  await check('effects respect source in-points, source end, timeline end, and invalid audio', () => {
    assert.equal(core.soundEffectSpan(cue, null, 2), null)
    assert.equal(core.soundEffectSpan({ ...cue, startMs: 3000 }, 40000, 2), null)
    assert.equal(core.soundEffectSpan(cue, 1200, 2).endSec, .7)
    assert.equal(core.soundEffectSpan(cue, 40000, 1).endSec, 1)
    assert.equal(core.soundEffectSpan({ ...cue, inMs: 50000 }, 40000, 2), null)
  })
  await check('overlapping effects get separate lanes, adjacent effects reuse a lane, missing files are skipped', () => {
    const lanes = core.soundEffectLanes([cue, { ...cue, id: 'two' }, { ...cue, id: 'three', startMs: 1500 }, { ...cue, id: 'missing', assetId: 'missing' }], assets, 5)
    assert.equal(lanes.length, 2)
    assert.deepEqual(lanes[0].map(x => x.effect.id), ['one', 'three'])
  })
  await check('Shorts keep only retained sections and adjust source offsets across omitted scenes', () => {
    const long = { ...cue, startMs: 500, durationMs: 6000 }
    const out = core.soundEffectsForRanges([long], assets, [{ fromMs: 1000, toMs: 2000 }, { fromMs: 2000, toMs: 3000 }, { fromMs: 5000, toMs: 6000 }])
    assert.deepEqual(out.map(x => [x.startMs, x.inMs, x.durationMs]), [[0, 1500, 2000], [2000, 5500, 1000]])
    assert.equal(out[0].fadeInMs, 0)
  })
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'aevalsrc=0.1:s=48000:d=40', '-ac', '2', '-c:a', 'pcm_f32le', path.join(work, 'tone.wav')], { windowsHide: true })
  const decode = file => execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', '48000', '-'], { windowsHide: true, maxBuffer: 32 * 1024 * 1024 })
  await check('FFmpeg fade samples match the preview envelope, including overlapping fades', () => {
    for (const span of [core.soundEffectSpan(cue, 40000, 2), { startSec: 1, endSec: 1.5, fadeInSec: .5, fadeOutSec: .5 }]) {
      const output = path.join(work, 'fade.wav')
      const length = span.endSec - span.startSec
      execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', path.join(work, 'tone.wav'), '-af', [`atrim=0:${length}`, 'asetpts=PTS-STARTPTS', ...core.audioFadeFilters(span)].join(','), '-c:a', 'pcm_f32le', output], { windowsHide: true })
      const samples = decode(output)
      for (const fraction of [.05, .2, .5, .8, .95]) {
        const n = Math.round(length * fraction * 48000)
        const actual = samples.readFloatLE(n * 4)
        assert(Math.abs(actual - .1 * core.audioEnvelope(span, span.startSec + n / 48000)) < .00003)
      }
    }
  })
  // Execute the actual export function with filesystem paths redirected to synthetic fixtures.
  const source = fs.readFileSync(path.join(root, 'src/main/exporter.ts'), 'utf8')
  const start = source.indexOf('async function renderSoundEffects(')
  const end = source.indexOf('/** The exported file,', start)
  const code = ts.transpile(source.slice(start, end) + '\nmodule.exports = renderSoundEffects', { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS })
  const context = {
    module: { exports: {} }, allSoundEffects, soundEffectLanes: core.soundEffectLanes, audioFadeFilters: core.audioFadeFilters,
    EXPORT_BATCH_SIZE: 8, join: path.join, writeFileSync: fs.writeFileSync, rmSync: fs.rmSync,
    assetAbsPath: (_project, rel) => path.join(work, rel),
    runFfmpeg: async (args, cwd) => {
      assert(args.filter(x => x === '-i').length <= 8, 'bounded input count')
      execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-filter_complex_threads', '2', ...args], { cwd, windowsHide: true })
    }
  }
  vm.runInNewContext(code, context)
  const render = context.module.exports
  await check('final AAC mix keeps stereo and exact duration with normalization on/off, including mixed float WAVs', () => {
    const start = source.lastIndexOf('    if (aout) {')
    const end = source.indexOf("    writeFileSync(join(tmp, 'graph.txt')", start)
    assert(start >= 0 && end > start, 'actual final export audio graph is available')
    const finalAudio = ts.transpile(source.slice(start, end), { target: ts.ScriptTarget.ES2022 })
    const cases = [
      { name: 'narration', count: 1 },
      { name: 'effects', count: 1 },
      { name: 'narration-effects', count: 2 },
      { name: 'narration-music-effects', count: 3 },
      { name: 'silence', count: 0 }
    ]
    for (const { name, count } of cases) for (const normalizeAudio of [false, true]) {
      const graph = Array.from({ length: count }, (_, i) => `[${i}:a]anull[input${i}]`)
      let aout = null
      if (count === 1) aout = '[input0]'
      else if (count > 1) {
        graph.push(`${Array.from({ length: count }, (_, i) => `[input${i}]`).join('')}amix=inputs=${count}:normalize=0:dropout_transition=0[mix]`)
        aout = '[mix]'
      }
      vm.runInNewContext(finalAudio, { graph, aout, opts: { normalizeAudio }, total: 1.25 })
      const output = path.join(work, `final-${name}-${normalizeAudio}.m4a`)
      // Float WAV intermediates trigger the layout failure that direct lavfi inputs do not reproduce.
      execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y',
        ...Array.from({ length: count }, () => ['-i', path.join(work, 'tone.wav')]).flat(),
        '-filter_complex', graph.join(';'), '-map', '[aout]', '-c:a', 'aac', '-ar', '48000', output], { windowsHide: true })
      const decoded = spawnSync(ffmpeg, ['-hide_banner', '-i', output, '-f', 'f32le', '-'], { windowsHide: true })
      assert.equal(decoded.status, 0, decoded.stderr.toString())
      assert.match(decoded.stderr.toString(), /Audio: aac[^\n]*48000 Hz, stereo/)
      const samples = decoded.stdout
      // AAC pads the last frame; the container trims it to within one 1024-sample packet.
      assert(Math.abs(samples.length / (4 * 2) - 1.25 * 48000) <= 1024, `${name}: stereo 48 kHz duration`)
      console.log(`  AAC ${name}, normalize=${normalizeAudio}`)
    }
  })
  await check('export mixes more than eight effects across 30-second windows without restarting fades or source audio', async () => {
    const effects = [cue, ...Array.from({ length: 10 }, (_, i) => ({ ...cue, id: 'overlap-' + i, startMs: 29000, inMs: i * 500, durationMs: 3000, volumeDb: -20, fadeInMs: 2000, fadeOutMs: 1000 }))]
    const bundle = { project: { id: 'test', editor: { soundEffects: effects } }, clips: [], assets: Object.values(assets) }
    const output = await render(bundle, 33.1, work, { signal: new AbortController().signal, progress() {} })
    const samples = decode(path.join(work, output))
    assert.equal(samples.length / 4, Math.round(33.1 * 48000))
    for (const t of [.2, .55, .8, 1.3, 2, 29.5, 29.999, 30, 30.001, 30.5, 31.5, 32.5]) {
      const n = Math.round(t * 48000)
      const expected = effects.reduce((sum, e) => {
        const span = core.soundEffectSpan(e, 40000, 33.1)
        return sum + .1 * Math.pow(10, span.volumeDb / 20) * core.audioEnvelope(span, n / 48000)
      }, 0)
      assert(Math.abs(samples.readFloatLE(n * 4) - expected) < .00003, `sample at ${t}`)
    }
    assert.equal(await render({ ...bundle, project: { id: 'test', editor: {} } }, 1, work, { progress() {} }), null)
  })
  await check('transition audio export follows the same shared schedule and fades as playback, including mute', async () => {
    const clips = [{ id:'a', durationMs:1000, transition:'slideleft', transitionMs:400, motionType:'camera', shots:[] },
      { id:'b', durationMs:1000, transition:'cut', transitionMs:400, motionType:'camera', shots:[] }]
    const bank = { tone:{ ...assets.tone, meta:{ motionSound:'whoosh' } } }
    const bundle = { project:{ id:'test', editor:{} }, clips, assets:Object.values(bank) }
    const effects = allSoundEffects({}, clips, bank)
    assert.equal(effects.length, 1)
    const output = await render(bundle, 2, work, { signal:new AbortController().signal, progress(){} })
    const samples = decode(path.join(work, output)), span = core.soundEffectSpan(effects[0], 40000, 2)
    for (const t of [.8, 1.005, 1.1, 1.35, 1.39, 1.5]) {
      const expected = .1 * Math.pow(10, span.volumeDb / 20) * core.audioEnvelope(span, t)
      assert(Math.abs(samples.readFloatLE(Math.round(t*48000)*4)-expected)<.00003, `transition sample at ${t}`)
    }
    assert.equal(await render({ ...bundle, project:{ id:'test', editor:{ motionSound:{ transitionOff:true } } } }, 2, work, { progress(){} }), null)
  })
  console.log(`${checks} audio checks passed; ${work}`)
}
main().catch(e => { console.error(e); process.exitCode = 1 })
