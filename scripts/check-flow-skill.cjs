/* Exercises the real main-process adapter with an isolated data folder and fake Flow responses. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const Module = require('node:module')
const { EventEmitter } = require('node:events')
const processTools = require('node:child_process')
const esbuild = require('esbuild')

async function main() {
  const repo = path.resolve(__dirname, '..')
  const work = fs.mkdtempSync(path.join(repo, 'tmp', 'flow-contract-'))
  fs.mkdirSync(path.join(work, 'resources'), { recursive: true })
  fs.cpSync(path.join(repo, 'resources', 'flow-skill'), path.join(work, 'resources', 'flow-skill'), { recursive: true })
  const settings = { gflowBackend: 'flow-skill', gflowPython: '', gflowProfile: 'akun-2', gflowModel: 'veo-lite', gflowImageModel: 'nano-banana-2', gflowResolution: '720p', gflowMaxCredits: 20 }
  const built = path.join(work, 'service.cjs')
  global.__flowCheckSettings = settings
  global.__flowCheckData = path.join(work, 'data')
  await esbuild.build({
    entryPoints: [path.join(repo, 'src/main/services/flowSkill.ts')], outfile: built,
    bundle: true, platform: 'node', format: 'cjs', external: ['electron', 'ffmpeg-static'], tsconfig: path.join(repo, 'tsconfig.node.json'),
    plugins: [{ name: 'isolated-data', setup(build) {
      build.onLoad({ filter: /src[\\/]main[\\/]settings\.ts$/ }, () => ({ contents: 'export const getSettings = () => globalThis.__flowCheckSettings', loader: 'js' }))
      build.onLoad({ filter: /src[\\/]main[\\/]paths\.ts$/ }, () => ({ contents: 'export const dataDir = () => globalThis.__flowCheckData; export const binPath = p => p', loader: 'js' }))
    }}]
  })
  let fake = false
  let response = { ok: true }
  let capture
  let pending
  let killed = false
  let hold = false
  const fixture = path.join(work, 'fixture.mp4')
  const imageFixture = path.join(work, 'fixture.png')
  let invalidImage = false
  const originalLoad = Module._load
  Module._load = function(name, ...args) {
    if (name === 'electron') return { app: { isPackaged: false, getAppPath: () => work } }
    if (name === 'node:child_process') return { ...processTools, execFile(exe, argv, options, callback) {
      if (fake && argv.some(a => a.endsWith('bridge.py'))) {
        const child = new EventEmitter()
        child.pid = 987654321
        child.kill = () => { killed = true; if (process.platform !== 'win32') setImmediate(() => pending()); return true }
        child.stdin = new EventEmitter()
        child.stdin.end = input => {
          capture = { request: JSON.parse(input), env: options.env, argv, options }
          const finish = () => {
            if (response.ok && capture.request.command === 'video') fs.copyFileSync(fixture, capture.request.out)
            if (response.ok && capture.request.command === 'image') fs.copyFileSync(invalidImage ? fixture : imageFixture, capture.request.out)
            callback(null, JSON.stringify(response), '')
          }
          pending = () => callback({ code: 1 }, '', '')
          if (!hold) setImmediate(finish)
        }
        return child
      }
      if (fake && exe.endsWith('taskkill.exe')) {
        assert.deepEqual(argv, ['/PID', '987654321', '/T', '/F'])
        setImmediate(() => { callback(null); pending() })
        return new EventEmitter()
      }
      return processTools.execFile(exe, argv, options, callback)
    }}
    return originalLoad.call(this, name, ...args)
  }
  try {
    const durationBundle = path.join(work, 'durations.cjs')
    await esbuild.build({ entryPoints: [path.join(repo, 'src/shared/gflow.ts')], outfile: durationBundle, bundle: true, platform: 'node', format: 'cjs' })
    const { gflowDuration } = require(durationBundle)
    for (const model of ['veo-fast', 'veo-lite', 'veo-quality'])
      for (const seconds of [3, 5, 9]) assert.equal(gflowDuration(seconds, model, 'flow-skill'), 8)
    assert.equal(gflowDuration(3, 'veo-fast', 'gflow-cli'), 4)
    assert.equal(gflowDuration(5, 'veo-fast', 'gflow-cli'), 6)
    assert.equal(gflowDuration(9, 'omni-flash', 'flow-skill'), 10)
    const service = require(built)
    assert.equal((await service.skillStatus()).state, 'missing')
    if (process.argv.includes('--install')) {
      console.log('Installing pinned dependencies in isolated test data...')
      settings.gflowPython = process.env.FLOW_INSTALL_PYTHON || ''
      await service.installSkill()
      settings.gflowPython = ''
      assert.equal((await service.skillStatus()).state, 'signedOut')
      console.log('Real venv installation, dependency doctor and unsigned profile checks passed.')
    }
    settings.gflowPython = process.env.FLOW_TEST_PYTHON || (process.argv.includes('--install')
      ? path.join(global.__flowCheckData, 'tools/flow-skill/runtime', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
      : processTools.execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-I', '-c', 'import sys;print(sys.executable)'], { encoding: 'utf8' }).trim())
    assert.equal((await service.skillStatus()).state, 'signedOut')
    const ffmpeg = require('ffmpeg-static')
    processTools.execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=320x180:r=24:d=1', '-c:v', 'libx264', fixture])
    processTools.execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', fixture, '-frames:v', '1', imageFixture])
    fake = true
    process.env.FLOW_RECORD_DIR = 'SHOULD_NOT_PASS'
    process.env.GEMINI_API_KEY = 'SHOULD_NOT_PASS'
    process.env.HTTPS_PROXY = 'SHOULD_NOT_PASS'
    const opts = { image: path.join(work, 'gambar \u6d77 spasi.png'), prompt: 'King \u2605 $(echo bad) & | narasi', aspect: '16:9', seconds: 3, out: path.join(work, 'result.mp4'), signal: new AbortController().signal }
    await service.skillImageToVideo(opts)
    assert.equal(capture.request.duration, 8)
    assert.equal(capture.request.model, 'Veo 3.1 - Lite')
    assert.equal(capture.request.image, opts.image)
    assert.equal(capture.request.prompt, opts.prompt)
    assert.equal(capture.request.maxCredits, 20)
    assert.equal(capture.request.resolution, '720p')
    assert.equal(capture.env.GEMINI_API_KEY, undefined)
    assert.equal(capture.env.FLOW_RECORD_DIR, undefined)
    assert.equal(capture.env.HTTPS_PROXY, undefined)
    assert.equal(path.basename(capture.env.BANG_STORY_FLOW_HOME), 'akun-2')
    assert.ok(!capture.argv.includes(opts.prompt))
    assert.ok(!capture.options.shell)
    for (const model of ['veo-fast', 'veo-quality']) {
      settings.gflowModel = model
      await service.skillImageToVideo(opts)
      assert.equal(capture.request.duration, 8)
    }
    settings.gflowModel = 'veo-lite'
    const imageOpts = { prompt: opts.prompt, aspect: '9:16', refs: [opts.image], out: path.join(work, 'result.png'), signal: opts.signal }
    const imageResult = await service.skillGenerateImage(imageOpts)
    assert.equal(imageResult.contentType, 'image/png')
    assert.equal(imageResult.model, 'Nano Banana 2.1')
    assert.deepEqual(capture.request.refs, [opts.image])
    assert.equal(capture.request.aspect, '9:16')
    invalidImage = true
    await assert.rejects(service.skillGenerateImage(imageOpts), /Format gambar/)
    invalidImage = false
    response = { ok: false, error: 'setting_unavailable' }
    await assert.rejects(service.skillImageToVideo(opts), /Generasi belum dikirim/)
    response = { ok: false, error: 'price_limit' }
    await assert.rejects(service.skillImageToVideo(opts), /melebihi batas kredit/)
    await assert.rejects(service.skillGenerateImage(imageOpts), /melebihi batas kredit/)
    response = { ok: false, error: 'project_unavailable' }
    await assert.rejects(service.skillImageToVideo(opts), /Generasi belum dikirim/)
    await assert.rejects(service.skillGenerateImage(imageOpts), /Generasi belum dikirim/)
    response = { ok: false, error: 'agent_mode' }
    await assert.rejects(service.skillImageToVideo(opts), /mode agen.*Generasi belum dikirim/)
    await assert.rejects(service.skillGenerateImage(imageOpts), /mode agen.*Generasi belum dikirim/)
    const bridgeFile = path.join(work, 'resources/flow-skill/bridge.py')
    const original = fs.readFileSync(bridgeFile)
    fs.appendFileSync(bridgeFile, '\n# tampered\n')
    await assert.rejects(service.skillStatus(), /berubah atau rusak/)
    fs.writeFileSync(bridgeFile, original)
    settings.gflowProfile = '../personal-chrome'
    await assert.rejects(service.skillStatus(), /Nama profil/)
    settings.gflowProfile = 'akun-2'
    hold = true
    const abort = new AbortController()
    const running = service.skillImageToVideo({ ...opts, signal: abort.signal })
    await new Promise(resolve => setTimeout(resolve, 50))
    assert.equal((await service.skillStatus()).state, 'busy')
    abort.abort()
    await assert.rejects(running, /Dibatalkan/)
    assert.ok(killed)
    console.log('Main adapter passed: valid MP4, Unicode/argument transport, environment isolation, credit refusal, tamper refusal, profile traversal refusal, mutual exclusion and cancellation tree cleanup.')
  } finally {
    Module._load = originalLoad
    delete process.env.FLOW_RECORD_DIR
    delete process.env.GEMINI_API_KEY
    delete process.env.HTTPS_PROXY
    // Keep the isolated runtime for inspection; no user profile or account was opened.
    console.log('Test artifacts: ' + work)
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
