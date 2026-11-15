const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createHash } = require('node:crypto')
const ts = require('typescript')
const repo = path.resolve(__dirname, '..')
const work = fs.mkdtempSync(path.join(repo, 'tmp', 'upscaler-check-'))
const archive = Buffer.from('synthetic pinned upscaler package')
const digest = createHash('sha256').update(archive).digest('hex')
const source = fs.readFileSync(path.join(repo, 'src/main/upscaler.ts'), 'utf8')
  .replace(/45_474_481|51_817_124/g, String(archive.length))
  .replace(/abc02804e17982a3be33675e4d471e91ea374e65b70167abc09e31acb412802d|e0ad05580abfeb25f8d8fb55aaf7bedf552c375b5b4d9bd3c8d59764d2cc333a/g, digest)
const code = ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true })
const models = ['realesr-animevideov3-x2', 'realesr-animevideov3-x3', 'realesr-animevideov3-x4', 'realesrgan-x4plus']
let count = 0
async function check(name, fn) { await fn(); count++; console.log('PASS ' + name) }

function fixture(platform = 'darwin', arch = 'arm64') {
  const dir = fs.mkdtempSync(path.join(work, platform + '-'))
  const calls = [], events = [], requests = []
  const options = { fail: false, active: 0, peak: 0, corrupt: false, waitForAbort: false }
  const executable = platform === 'darwin' ? 'realesrgan-ncnn-vulkan' : 'realesrgan-ncnn-vulkan.exe'
  const tools = path.join(dir, 'tools/realesrgan')
  function unpack(to) {
    fs.mkdirSync(path.join(to, 'models'), { recursive: true })
    fs.writeFileSync(path.join(to, executable), 'binary', { mode: 0o644 })
    for (const model of models) for (const ext of ['bin', 'param']) fs.writeFileSync(path.join(to, 'models', model + '.' + ext), 'model')
  }
  const requireMock = name => {
    if (name === 'electron') return { shell: { openPath() {} } }
    if (name === './events') return { emit: { upscaler: e => events.push({ ...e }) } }
    if (name === './paths') return {
      dataDir: () => dir, binPath: p => p, projectDir: id => path.join(dir, 'projects', id),
      assetAbsPath: (id, rel) => path.join(dir, 'projects', id, rel)
    }
    if (name === 'node:child_process') return { execFile(file, args, _options, cb) {
      calls.push({ file, args })
      const extracting = args[0] === '-xf'
      if (!extracting) { options.active++; options.peak = Math.max(options.peak, options.active) }
      let finished = false
      const finish = error => {
        if (finished) return
        finished = true
        if (!extracting) options.active--
        cb(error, '', error ? error.message : '')
      }
      const timer = setTimeout(() => {
        if (extracting) unpack(args[args.indexOf('-C') + 1])
        else {
          const output = args[args.indexOf('-o') + 1]
          fs.writeFileSync(output, 'upscaled pixels')
          if (options.fail) return finish(new Error('Synthetic GPU failure'))
        }
        finish(null)
      }, 20)
      return { kill() { clearTimeout(timer); setTimeout(() => finish(new Error('killed')), 0) } }
    } }
    return require(name)
  }
  const module = { exports: {} }
  vm.runInNewContext(code, {
    require: requireMock, module, exports: module.exports, process: { platform, arch, env: { SystemRoot: 'C:/Windows' } },
    AbortController, console,
    fetch: async (url, init) => {
      requests.push({ url, headers: init.headers })
      if (options.waitForAbort) return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('Aborted')), { once: true }))
      const start = Number(init.headers.Range?.match(/bytes=(\d+)/)?.[1] ?? 0)
      return new Response(options.corrupt ? Buffer.alloc(archive.length, 0) : archive.subarray(start), { status: start ? 206 : 200 })
    }
  })
  return { api: module.exports, dir, tools, executable, unpack, calls, requests, options, events }
}
const image = id => ({ id, projectId: 'test', localPath: 'images/' + id + '.png', width: 32, height: 32 })

async function main() {
  for (const [platform, arch] of [['darwin', 'arm64'], ['darwin', 'x64'], ['win32', 'x64']]) {
    await check(`${platform}/${arch} selects its pinned package, extracts with the OS tool and verifies all models`, async () => {
      const f = fixture(platform, arch)
      assert.equal(f.api.upscalerStatus().state, 'missing')
      await f.api.downloadUpscaler()
      assert.equal(f.api.upscalerStatus().state, 'ready')
      assert(f.requests[0].url.endsWith(platform === 'darwin' ? '-macos.zip' : '-windows.zip'))
      assert(f.calls[0].file.endsWith(platform === 'darwin' ? '/usr/bin/tar' : 'System32/tar.exe'))
      assert(!fs.readdirSync(f.tools).some(p => p.startsWith('install-')))
      if (platform === 'darwin') assert.equal(fs.statSync(path.join(f.tools, f.executable)).mode & 0o777, 0o755)
      for (const state of ['downloading', 'verifying', 'installing', 'ready']) assert(f.events.some(e => e.state === state))
      const before = f.requests.length
      await f.api.downloadUpscaler()
      assert.equal(f.requests.length, before)
      fs.rmSync(path.join(f.tools, 'models/realesr-animevideov3-x3.param'))
      assert.equal(f.api.upscalerStatus().state, 'missing', 'missing parameter files must not count as installed')
    })
  }
  await check('unsupported systems reject before downloading a Windows package', async () => {
    for (const [platform, arch] of [['linux', 'x64'], ['win32', 'arm64']]) {
      const f = fixture(platform, arch)
      assert.equal(f.api.upscalerStatus().state, 'unsupported')
      await assert.rejects(f.api.downloadUpscaler(), /tersedia/)
      assert.equal(f.requests.length, 0)
    }
  })
  await check('a partial Mac archive resumes, while a corrupt package never executes', async () => {
    const f = fixture()
    fs.mkdirSync(f.tools, { recursive: true })
    fs.writeFileSync(path.join(f.tools, 'package-macos.zip.part'), archive.subarray(0, 5))
    await f.api.downloadUpscaler()
    assert.equal(f.requests[0].headers.Range, 'bytes=5-')
    const bad = fixture(); bad.options.corrupt = true
    await assert.rejects(bad.api.downloadUpscaler(), /rusak/)
    assert.equal(bad.calls.length, 0)
    assert.equal(bad.api.upscalerStatus().state, 'missing')
    assert(!fs.existsSync(path.join(bad.tools, 'package-macos.zip.part')))
  })
  await check('canceling a download reports missing without errors and blocks duplicate requests', async () => {
    const f = fixture(); f.options.waitForAbort = true
    const pending = f.api.downloadUpscaler()
    await f.api.downloadUpscaler()
    assert.equal(f.requests.length, 1)
    f.api.cancelUpscalerDownload(); await pending
    assert.equal(f.api.upscalerStatus().state, 'missing')
    assert.equal(f.api.upscalerStatus().error, null)
  })
  await check('manual and export upscales share one GPU worker and reuse completed cache files', async () => {
    const f = fixture(); f.unpack(f.tools)
    const a = image('one'), b = image('two')
    const [first, duplicate, second] = await Promise.all([f.api.upscaleBy(a, 2, false), f.api.upscaleBy(a, 2, false), f.api.upscaleBy(b, 2, false)])
    assert.equal(first, duplicate); assert.notEqual(first, second)
    assert.equal(f.calls.length, 2); assert.equal(f.options.peak, 1)
    const args = f.calls[0].args
    assert.equal(args[args.indexOf('-n') + 1], 'realesr-animevideov3')
    assert.equal(args[args.indexOf('-s') + 1], '2')
    assert.equal(args[args.indexOf('-t') + 1], '128')
    assert.equal(args[args.indexOf('-j') + 1], '1:1:1')
    assert(!fs.readdirSync(path.dirname(first)).some(p => p.includes('.part.')))
  })
  await check('failed and canceled renders do not poison the cache or stop subsequent queued images', async () => {
    const f = fixture(); f.unpack(f.tools); f.options.fail = true
    await assert.rejects(f.api.upscaleBy(image('fail'), 2, false), /GPU failure/)
    assert.equal(fs.readdirSync(path.join(f.dir, 'projects/test/upscaled')).length, 0)
    f.options.fail = false
    const ctrl = new AbortController()
    const pending = f.api.upscaleBy(image('cancel'), 2, false, ctrl.signal)
    await new Promise(r => setTimeout(r, 5)); ctrl.abort()
    await assert.rejects(pending, /Dibatalkan/)
    const before = f.calls.length
    await assert.rejects(f.api.upscaleBy(image('queued'), 2, false, ctrl.signal), /Dibatalkan/)
    assert.equal(f.calls.length, before)
    assert(fs.existsSync(await f.api.upscaleBy(image('recovered'), 2, false)))
    assert.equal(f.options.peak, 1)
  })
  console.log(`${count} upscaler checks passed; ${work}`)
}
main().catch(e => { console.error(e); process.exitCode = 1 })
